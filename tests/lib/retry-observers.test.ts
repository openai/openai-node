import { once } from 'node:events';
import { createServer } from 'node:http';
import { vi } from 'vitest';
import OpenAI, {
  APIConnectionTimeoutError,
  APIUserAbortError,
  RateLimitError,
  SubjectTokenProviderError,
} from 'openai';
import type { CallFinishedEvent, RetryEvent } from 'openai';
import { buildHeaders } from 'openai/internal/headers';
import type { FinalRequestOptions } from 'openai/internal/request-options';

test('a paginated call correlates two retry decisions with three HTTP sends', async () => {
  const timeline: string[] = [];
  const retries: RetryEvent[] = [];
  const finished: CallFinishedEvent[] = [];
  let sends = 0;
  const server = createServer((req, res) => {
    timeline.push(`send ${req.headers['x-stainless-retry-count']}`);
    sends += 1;
    res.writeHead([429, 503, 200][sends - 1] ?? 500, {
      'content-type': 'application/json',
      'x-request-id': `req_${sends}`,
      'retry-after-ms': sends === 1 ? '10' : '0',
      'retry-after': '90',
      'x-private': 'synthetic-secret',
    });
    res.end(sends === 3 ? '{"object":"list","data":[]}' : '{"error":{"message":"synthetic-secret"}}');
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Expected a TCP socket');
    }
    const client = new OpenAI({
      baseURL: `http://127.0.0.1:${address.port}/v1`,
      apiKey: 'synthetic-secret',
      logLevel: 'off',
      onRetry(event) {
        retries.push(event);
        timeline.push(`wait ${event.plannedDelayMs}`);
      },
      onCallFinished(event) {
        finished.push(event);
        timeline.push(event.outcome);
      },
    });
    const result = await client.models.list().withResponse();
    expect(result.request_id).toBe('req_3');
    expect(timeline).toEqual(['send 0', 'wait 10', 'send 1', 'wait 0', 'send 2', 'success']);
    expect(retries[0]).toEqual({
      callId: expect.any(String),
      attempt: 1,
      nextAttempt: 2,
      maxAttempts: 3,
      reason: 'http',
      status: 429,
      requestId: 'req_1',
      serverDelayMs: 10,
      plannedDelayMs: 10,
      delaySource: 'retry-after-ms',
    });
    expect(retries[1]).toMatchObject({
      callId: retries[0]?.callId,
      attempt: 2,
      nextAttempt: 3,
      status: 503,
      requestId: 'req_2',
      serverDelayMs: 0,
    });
    expect(finished).toEqual([
      {
        callId: retries[0]?.callId,
        attemptsSent: 3,
        retriesSent: 2,
        outcome: 'success',
        stopReason: 'success',
        totalWaitMs: expect.any(Number),
        elapsedMs: expect.any(Number),
        status: 200,
        requestId: 'req_3',
      },
    ]);
    const [summary] = finished;
    if (!summary) {
      throw new Error('Missing summary');
    }
    expect(summary.totalWaitMs).toBeGreaterThan(0);
    expect(summary.elapsedMs).toBeGreaterThanOrEqual(summary.totalWaitMs);
    expect([...retries, ...finished].every(Object.isFrozen)).toBe(true);
  } finally {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
  }
});

const defaults = { apiKey: 'synthetic-key', logLevel: 'off' } as const;

test.each([false, true])(
  'a billing stop before stream handoff preserves the final 429 (temporary first: %s)',
  async (temporaryFirst) => {
    const sends: string[] = [];
    const retries: RetryEvent[] = [];
    const finished: CallFinishedEvent[] = [];
    const client = new OpenAI({
      ...defaults,
      fetch: async (_url, init) => {
        sends.push(new Headers(init?.headers).get('x-stainless-retry-count') ?? 'missing');
        if (temporaryFirst && sends.length === 1) {
          return new Response(null, {
            status: 429,
            headers: { 'retry-after-ms': '1', 'x-request-id': 'req_wait' },
          });
        }
        return Response.json(
          { error: { code: 'credit_balance_exhausted', type: 'insufficient_quota', message: 'empty' } },
          {
            status: 429,
            headers: { 'x-should-retry': 'false', 'retry-after': '1', 'x-request-id': 'req_stop' },
          },
        );
      },
      onRetry: (event) => {
        retries.push(event);
      },
      onCallFinished: (event) => {
        finished.push(event);
      },
    });

    const result = client.responses.create({ model: 'synthetic', input: 'test', stream: true });
    await expect(result).rejects.toBeInstanceOf(RateLimitError);
    await expect(result).rejects.toMatchObject({
      code: 'credit_balance_exhausted',
      status: 429,
      requestID: 'req_stop',
    });
    expect(sends).toEqual(temporaryFirst ? ['0', '1'] : ['0']);
    expect(retries.map((event) => event.requestId)).toEqual(temporaryFirst ? ['req_wait'] : []);
    expect(finished).toEqual([
      expect.objectContaining({
        attemptsSent: sends.length,
        retriesSent: retries.length,
        outcome: 'error',
        stopReason: 'non_retryable',
        requestId: 'req_stop',
      }),
    ]);
  },
);

test('a long server hint falls back to jitter without changing the delay or the result', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'retry-after': '90' } }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  const onRetry = vi.fn();
  const onCallFinished = vi.fn();
  const override = vi.fn((_event: RetryEvent) => {
    throw new Error('synthetic observer failure');
  });
  const client = new OpenAI({ ...defaults, fetch, onRetry, onCallFinished }).withOptions({});
  await expect(client.get('/test', { onRetry: override })).resolves.toEqual({ ok: true });
  expect(onRetry).not.toHaveBeenCalled();
  expect(override).toHaveBeenCalledTimes(1);
  const plannedDelayMs = override.mock.calls[0]?.[0].plannedDelayMs;
  expect(plannedDelayMs).toBeGreaterThanOrEqual(375);
  expect(plannedDelayMs).toBeLessThanOrEqual(500);
  expect(override).toHaveBeenCalledWith(
    expect.objectContaining({
      serverDelayMs: 90_000,
      plannedDelayMs: expect.any(Number),
      delaySource: 'backoff',
    }),
  );
  expect(onCallFinished).toHaveBeenCalledWith(
    expect.objectContaining({
      attemptsSent: 2,
      outcome: 'success',
    }),
  );
});

test.each([
  ['-1', '2', 'retry-after', 2000],
  ['7junk', 'Thu, 01 Jan 2026 00:00:02 GMT', 'retry-after', 2000],
  ['Infinity', '10', 'retry-after', 10_000],
  ['1e309', 'Thursday, 01-Jan-26 00:00:02 GMT', 'retry-after', 2000],
  ['-Infinity', 'Thu Jan  1 00:00:02 2026', 'retry-after', 2000],
  ['0', '2', 'retry-after-ms', 0],
  ['-1', '2junk', 'backoff', -1],
  ['7junk', 'Fri, 01 Jan 2026 00:00:02 GMT', 'backoff', null],
] as const)(
  'retry-after-ms %s and retry-after %s use %s',
  async (milliseconds, after, delaySource, serverDelayMs) => {
    const start = Date.UTC(2026, 0, 1);
    vi.useFakeTimers({ now: start });
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const sends: number[] = [];
      const onRetry = vi.fn();
      const client = new OpenAI({
        ...defaults,
        maxRetries: 1,
        onRetry,
        fetch: async () => {
          sends.push(Date.now() - start);
          return sends.length === 1
            ? new Response(null, {
                status: 429,
                headers: { 'retry-after-ms': milliseconds, 'retry-after': after },
              })
            : Response.json({ ok: true });
        },
      });
      const request = client.get('/test');
      await vi.runAllTimersAsync();
      await expect(request).resolves.toEqual({ ok: true });
      const plannedDelayMs = delaySource === 'backoff' ? 500 : serverDelayMs;
      expect(sends).toEqual([0, plannedDelayMs]);
      expect(onRetry).toHaveBeenCalledTimes(1);
      expect(onRetry).toHaveBeenCalledWith(
        expect.objectContaining({ delaySource, serverDelayMs, plannedDelayMs }),
      );
    } finally {
      random.mockRestore();
      vi.useRealTimers();
    }
  },
);

test('aborting during backoff reports a partial wait without counting another send', async () => {
  const controller = new AbortController();
  const fetch = vi.fn(async () => new Response(null, { status: 429, headers: { 'retry-after': '10' } }));
  const onCallFinished = vi.fn<(event: CallFinishedEvent) => void>();
  const client = new OpenAI({ ...defaults, fetch, onCallFinished });
  const onRetry = vi.fn(() => {
    setTimeout(() => controller.abort(), 10);
  });
  await expect(client.get('/test', { onRetry, signal: controller.signal })).rejects.toBeInstanceOf(
    APIUserAbortError,
  );
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(onRetry).toHaveBeenCalledWith(
    expect.objectContaining({
      plannedDelayMs: 10_000,
      delaySource: 'retry-after',
    }),
  );
  expect(onCallFinished).toHaveBeenCalledWith(
    expect.objectContaining({
      attemptsSent: 1,
      retriesSent: 0,
      outcome: 'cancelled',
      stopReason: 'cancelled',
    }),
  );
  const summary = onCallFinished.mock.calls[0]?.[0];
  expect(summary?.totalWaitMs).toBeGreaterThan(0);
  expect(summary?.totalWaitMs).toBeLessThan(10_000);
});

test.each([
  { status: 503, maxRetries: 2, sends: 3, stopReason: 'retries_exhausted' },
  { status: 429, maxRetries: 0, sends: 1, stopReason: 'retries_exhausted' },
  { status: 400, maxRetries: 2, sends: 1, stopReason: 'non_retryable' },
])('reports HTTP $status after $sends sends', async ({ status, maxRetries, sends, stopReason }) => {
  const fetch = vi.fn(async () =>
    Response.json(
      { error: { message: 'synthetic-secret' } },
      {
        status,
        headers: { 'retry-after-ms': '0', 'x-request-id': 'req_last' },
      },
    ),
  );
  const onRetry = vi.fn();
  const onCallFinished = vi.fn(async () => {
    throw new Error('synthetic observer failure');
  });
  const client = new OpenAI({ ...defaults, fetch, maxRetries, onRetry, onCallFinished });
  await expect(client.get('/test')).rejects.toMatchObject({ status, requestID: 'req_last' });
  expect(fetch).toHaveBeenCalledTimes(sends);
  expect(onRetry).toHaveBeenCalledTimes(sends - 1);
  expect(onCallFinished).toHaveBeenCalledWith(
    expect.objectContaining({
      attemptsSent: sends,
      retriesSent: sends - 1,
      status,
      stopReason,
      outcome: 'error',
    }),
  );
});

test('network failures have no HTTP metadata and concurrent calls have independent IDs', async () => {
  const retries: RetryEvent[] = [];
  const finished: CallFinishedEvent[] = [];
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new Error('synthetic-secret'))
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  const client = new OpenAI({
    ...defaults,
    fetch,
    onRetry(event) {
      retries.push(event);
    },
    onCallFinished(event) {
      finished.push(event);
    },
  });
  const options = { method: 'get', path: '/test?key=synthetic-secret' } as const;
  await Promise.all([client.request(options), client.request(options)]);
  expect(retries).toHaveLength(1);
  expect(retries[0]).toMatchObject({
    reason: 'connection',
    status: null,
    requestId: null,
    serverDelayMs: null,
  });
  expect(new Set(finished.map((event) => event.callId)).size).toBe(2);
  expect(finished.find((event) => event.attemptsSent === 2)?.callId).toBe(retries[0]?.callId);
  expect(JSON.stringify([...retries, ...finished])).not.toContain('synthetic-secret');
});

test.each(['vertex', 'bedrock'])('cancelling a separate SDK copy of %s before dispatch', async (name) => {
  // Load a second copy of the provider and its error classes, as in a mixed ESM/CommonJS app.
  vi.resetModules();
  const { APIUserAbortError: ProviderAbortError } = await import('openai/core/error');
  expect(ProviderAbortError).not.toBe(APIUserAbortError);
  const controller = new AbortController();
  const options = {
    baseURL: 'https://trusted.invalid/v1',
    tokenProvider: async () => {
      controller.abort();
      return 'synthetic-token';
    },
  };
  const { vertex } = await import('openai/providers/vertex');
  const { bedrock } = await import('openai/providers/bedrock');
  const provider = name === 'vertex' ? vertex(options) : bedrock(options);
  const fetch = vi.fn();
  const onCallFinished = vi.fn();
  const client = new OpenAI({ provider, fetch, onCallFinished });
  await expect(client.get('/test', { signal: controller.signal })).rejects.toBeInstanceOf(ProviderAbortError);
  expect(fetch).not.toHaveBeenCalled();
  expect(onCallFinished).toHaveBeenCalledTimes(1);
  expect(onCallFinished).toHaveBeenCalledWith(
    expect.objectContaining({
      outcome: 'cancelled',
      stopReason: 'cancelled',
      attemptsSent: 0,
      retriesSent: 0,
    }),
  );
});

test('cancelling a replacement request signal while reading JSON preserves the native error', async () => {
  const replacement = new AbortController();
  const error = new DOMException('Cancelled while reading', 'AbortError');
  const onCallFinished = vi.fn();
  const client = new OpenAI({
    ...defaults,
    onCallFinished,
    fetch: async (_url, init) => {
      const body = new ReadableStream(
        {
          pull(controller) {
            init?.signal?.addEventListener('abort', () => controller.error(error), { once: true });
            replacement.abort();
          },
        },
        { highWaterMark: 0 },
      );
      return new Response(body, { headers: { 'content-type': 'application/json' } });
    },
  });
  Object.defineProperty(client, 'prepareRequest', {
    value: async (request: RequestInit) => {
      request.signal = replacement.signal;
    },
  });
  const original = new AbortController();
  await expect(client.get('/test', { signal: original.signal })).rejects.toBe(error);
  expect(original.signal.aborted).toBe(false);
  expect(onCallFinished).toHaveBeenCalledTimes(1);
  expect(onCallFinished).toHaveBeenCalledWith(
    expect.objectContaining({
      outcome: 'cancelled',
      stopReason: 'cancelled',
      attemptsSent: 1,
      retriesSent: 0,
    }),
  );
});

test('body timeout is part of the same call and withResponse sees the retried body', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(new ReadableStream(), {
        headers: { 'content-type': 'application/json', 'x-request-id': 'req_stalled' },
      }),
    )
    .mockResolvedValueOnce(Response.json({ ok: true }, { headers: { 'x-request-id': 'req_last' } }));
  const onCallFinished = vi.fn();
  const onRetry = vi.fn();
  const client = new OpenAI({ ...defaults, fetch, onRetry, onCallFinished, timeout: 100 });
  const result = await client.get('/test').withResponse();
  expect(result.request_id).toBe('req_last');
  expect(onRetry).toHaveBeenCalledWith(
    expect.objectContaining({ reason: 'timeout', status: 200, requestId: 'req_stalled' }),
  );
  expect(onCallFinished).toHaveBeenCalledWith(
    expect.objectContaining({ attemptsSent: 2, requestId: 'req_last', outcome: 'success' }),
  );
});

test('a body timeout reports the one-shot body installed after request encoding', async () => {
  const fetch = vi.fn(
    async () => new Response(new ReadableStream(), { headers: { 'content-type': 'application/json' } }),
  );
  const onRetry = vi.fn();
  const onCallFinished = vi.fn();
  const client = new OpenAI({
    ...defaults,
    fetch,
    onRetry,
    onCallFinished,
    timeout: 100,
    maxRetries: 1,
  });
  Object.defineProperty(client, 'prepareRequest', {
    value: async (request: RequestInit, { options }: { options: FinalRequestOptions }) => {
      const stream = new ReadableStream();
      request.body = stream;
      options.body = stream;
    },
  });
  await expect(client.post('/test', { body: {} })).rejects.toBeInstanceOf(APIConnectionTimeoutError);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(onRetry).not.toHaveBeenCalled();
  expect(onCallFinished).toHaveBeenCalledTimes(1);
  expect(onCallFinished).toHaveBeenCalledWith(
    expect.objectContaining({ attemptsSent: 1, retriesSent: 0, stopReason: 'streaming_body' }),
  );
});

test('a raw response is handed off unread and reported once', async () => {
  const onCallFinished = vi.fn();
  const client = new OpenAI({ ...defaults, onCallFinished, fetch: async () => Response.json({ ok: true }) });
  const call = client.models.list();
  const response = await call.asResponse();
  expect(response.bodyUsed).toBe(false);
  expect(await call.asResponse()).toBe(response);
  expect(onCallFinished).toHaveBeenCalledTimes(1);
  await response.body?.cancel();
});

test('does not replay a stream when reading fails after handoff', async () => {
  const onRetry = vi.fn();
  const onCallFinished = vi.fn();
  const fetch = vi.fn(
    async () => new Response('data: invalid-json\n\n', { headers: { 'content-type': 'text/event-stream' } }),
  );
  const client = new OpenAI({ ...defaults, fetch, onRetry, onCallFinished });
  const stream = await client.chat.completions.create({ model: 'synthetic', messages: [], stream: true });
  expect(onCallFinished).toHaveBeenCalledWith(
    expect.objectContaining({ outcome: 'success', attemptsSent: 1 }),
  );
  await expect(stream[Symbol.asyncIterator]().next()).rejects.toThrow();
  expect(onRetry).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(onCallFinished).toHaveBeenCalledTimes(1);
});

test('a one-shot upload is never scheduled for replay', async () => {
  const onRetry = vi.fn();
  const onCallFinished = vi.fn();
  const fetch = vi.fn(async () => new Response(null, { status: 503 }));
  const client = new OpenAI({ ...defaults, fetch, onRetry, onCallFinished });
  await expect(client.post('/upload', { body: new ReadableStream() })).rejects.toMatchObject({ status: 503 });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(onRetry).not.toHaveBeenCalled();
  expect(onCallFinished).toHaveBeenCalledWith(expect.objectContaining({ stopReason: 'streaming_body' }));
});

test('a pre-aborted call never reaches fetch', async () => {
  const fetch = vi.fn();
  const onCallFinished = vi.fn<(event: CallFinishedEvent) => void>();
  const client = new OpenAI({ ...defaults, fetch, onCallFinished });
  await expect(client.models.list({ signal: AbortSignal.abort() })).rejects.toBeInstanceOf(APIUserAbortError);
  expect(fetch).not.toHaveBeenCalled();
  expect(onCallFinished).toHaveBeenCalledWith(
    expect.objectContaining({ attemptsSent: 0, retriesSent: 0, outcome: 'cancelled' }),
  );
});

test('a JSON parse failure does not report success at headers', async () => {
  const onCallFinished = vi.fn();
  const client = new OpenAI({
    ...defaults,
    onCallFinished,
    fetch: async () => new Response('{', { headers: { 'content-type': 'application/json' } }),
  });
  await expect(client.get('/test')).rejects.toBeInstanceOf(SyntaxError);
  expect(onCallFinished).toHaveBeenCalledTimes(1);
  expect(onCallFinished).toHaveBeenCalledWith(expect.objectContaining({ status: 200, outcome: 'error' }));
});

test.each(['success', 'error'] as const)('elapsed time includes deferred options on %s', async (outcome) => {
  const onCallFinished = vi.fn();
  const client = new OpenAI({
    ...defaults,
    fetch: async () => Response.json({}),
    onCallFinished: outcome === 'error' ? onCallFinished : undefined,
  });
  const error = new Error('synthetic preparation failure');
  const now = vi.spyOn(performance, 'now').mockReturnValue(100);
  try {
    const call =
      outcome === 'error'
        ? client.request(Promise.reject(error))
        : client.get('/test', Promise.resolve({ onCallFinished }));
    now.mockReturnValue(350);
    await (outcome === 'error' ? expect(call).rejects.toBe(error) : expect(call).resolves.toEqual({}));
    expect(onCallFinished).toHaveBeenCalledTimes(1);
    expect(onCallFinished).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome,
        elapsedMs: 250,
        totalWaitMs: 0,
        attemptsSent: outcome === 'error' ? 0 : 1,
        status: outcome === 'error' ? null : 200,
        requestId: null,
      }),
    );
  } finally {
    now.mockRestore();
  }
});

// Exercise the legacy placeholder resolved by fetchWithAuth, after request preparation.
class DeferredTokenClient extends OpenAI {
  protected override async bearerAuth() {
    return buildHeaders([this._options.defaultHeaders]);
  }
}

test('legacy token failure before dispatch reports zero API sends', async () => {
  const error = new SubjectTokenProviderError('synthetic failure', 'synthetic');
  const fetch = vi.fn();
  const onRetry = vi.fn();
  const onCallFinished = vi.fn();
  const client = new DeferredTokenClient({
    defaultHeaders: { Authorization: 'Bearer workload-identity-auth' },
    apiKey: null,
    workloadIdentity: {
      identityProviderId: 'synthetic-provider',
      serviceAccountId: 'synthetic-account',
      provider: {
        tokenType: 'jwt',
        getToken: async () => {
          throw error;
        },
      },
    },
    fetch,
    maxRetries: 0,
    onRetry,
    onCallFinished,
  });
  await expect(client.models.list()).rejects.toBe(error);
  expect(fetch).not.toHaveBeenCalled();
  expect(onRetry).not.toHaveBeenCalled();
  expect(onCallFinished).toHaveBeenCalledTimes(1);
  expect(onCallFinished).toHaveBeenCalledWith(
    expect.objectContaining({
      outcome: 'error',
      attemptsSent: 0,
      retriesSent: 0,
      status: null,
      requestId: null,
    }),
  );
});

test('a recovered legacy token failure still makes just one API send', async () => {
  const getToken = vi
    .fn()
    .mockRejectedValueOnce(new Error('synthetic failure'))
    .mockResolvedValueOnce('synthetic-token');
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ access_token: 'synthetic-access', expires_in: 3600 }))
    .mockResolvedValueOnce(Response.json({ object: 'list', data: [] }));
  const onRetry = vi.fn();
  const onCallFinished = vi.fn();
  const client = new DeferredTokenClient({
    defaultHeaders: { Authorization: 'Bearer workload-identity-auth' },
    apiKey: null,
    workloadIdentity: {
      identityProviderId: 'synthetic-provider',
      serviceAccountId: 'synthetic-account',
      provider: { tokenType: 'jwt', getToken },
    },
    fetch,
    maxRetries: 1,
    onRetry,
    onCallFinished,
  });
  await client.models.list();
  expect(getToken).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(onRetry).toHaveBeenCalledWith(
    expect.objectContaining({
      reason: 'authentication',
      attempt: 0,
      nextAttempt: 1,
      maxAttempts: 2,
      status: null,
      requestId: null,
    }),
  );
  expect(onCallFinished).toHaveBeenCalledWith(
    expect.objectContaining({ outcome: 'success', attemptsSent: 1, retriesSent: 0, status: 200 }),
  );
});

test.each(['fetchWithAuth', 'fetchWithTimeout'] as const)(
  'counts each dispatch through a custom %s transport',
  async (hook) => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'retry-after-ms': '0' } }))
      .mockResolvedValueOnce(Response.json({ object: 'list', data: [] }));
    const onRetry = vi.fn();
    const onCallFinished = vi.fn();
    const client = new OpenAI({ ...defaults, maxRetries: 1, onRetry, onCallFinished });
    Object.defineProperty(client, hook, { value: send });
    await client.models.list();
    expect(send).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledWith(
      expect.objectContaining({ attempt: 1, nextAttempt: 2, maxAttempts: 2 }),
    );
    expect(onCallFinished).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'success', attemptsSent: 2, retriesSent: 1 }),
    );
  },
);

test.each([
  [429, 401],
  [401, 429],
])('accounts for one legacy refresh during %i then %i', async (first, second) => {
  const onRetry = vi.fn();
  const onCallFinished = vi.fn();
  const statuses = [first, second, 200];
  let sends = 0;
  const client = new OpenAI({
    apiKey: null,
    workloadIdentity: {
      identityProviderId: 'synthetic-provider',
      serviceAccountId: 'synthetic-account',
      provider: { tokenType: 'jwt', getToken: async () => 'synthetic-token' },
    },
    fetch: async (url) => {
      if (!String(url).endsWith('/models')) {
        return Response.json({ access_token: 'synthetic-access', expires_in: 3600 });
      }
      const status = statuses[sends] ?? 500;
      sends += 1;
      return Response.json({ object: 'list', data: [] }, { status, headers: { 'retry-after-ms': '0' } });
    },
    maxRetries: 1,
    onRetry,
    onCallFinished,
  });
  await client.models.list();
  expect(sends).toBe(3);
  expect(onRetry).toHaveBeenCalledTimes(1);
  expect(onRetry).toHaveBeenCalledWith(
    expect.objectContaining({ status: 429, attempt: first === 429 ? 1 : 2, maxAttempts: 3 }),
  );
  expect(onCallFinished).toHaveBeenCalledWith(
    expect.objectContaining({ outcome: 'success', attemptsSent: 3, retriesSent: 2 }),
  );
});

test('a synchronous dispatch failure after backoff counts the send and preserves the error', async () => {
  const error = new Error('synthetic transport failure');
  const onCallFinished = vi.fn();
  const send = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'retry-after-ms': '0' } }))
    .mockImplementation(() => {
      throw error;
    });
  const client = new OpenAI({ ...defaults, maxRetries: 2, onCallFinished });
  Object.defineProperty(client, 'fetchWithAuth', { value: send });
  await expect(client.models.list()).rejects.toBe(error);
  expect(send).toHaveBeenCalledTimes(2);
  expect(onCallFinished).toHaveBeenCalledTimes(1);
  expect(onCallFinished).toHaveBeenCalledWith(
    expect.objectContaining({
      outcome: 'error',
      attemptsSent: 2,
      retriesSent: 1,
      status: null,
      requestId: null,
    }),
  );
});

test.each(['files', 'audio', 'containers'] as const)(
  'a failed %s upload completes the local callback before dispatch',
  async (resource) => {
    const failure = new Error('synthetic download failure');
    const file = new Response(
      new ReadableStream({
        start(controller) {
          controller.error(failure);
        },
      }),
    );
    const local = vi.fn();
    const inherited = vi.fn();
    // Supply the constructor so FormData support needs no data: URL probe.
    const fetch = Object.assign(
      vi.fn(async () => Response.json({})),
      { Response },
    );
    const client = new OpenAI({ ...defaults, fetch, onCallFinished: inherited });
    const options = { onCallFinished: local };
    const calls = {
      files: () => client.files.create({ file, purpose: 'fine-tune' }, options),
      containers: () => client.containers.files.create('test-container', { file }, options),
      audio: () => client.audio.transcriptions.create({ file, model: 'whisper-1' }, options),
    };
    await expect(calls[resource]()).rejects.toBe(failure);
    expect(local).toHaveBeenCalledTimes(1);
    expect(local).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'error',
        attemptsSent: 0,
        retriesSent: 0,
        totalWaitMs: 0,
        status: null,
        requestId: null,
      }),
    );
    expect(inherited).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  },
);

test.each(['files', 'batches'] as const)(
  'list shorthand on %s keeps observer options off the wire',
  async (resource) => {
    const onRetry = vi.fn();
    const onCallFinished = vi.fn();
    const urls: string[] = [];
    const client = new OpenAI({
      ...defaults,
      fetch: async (url) => {
        urls.push(String(url));
        if (urls.length === 1) {
          return Response.json({}, { status: 429, headers: { 'retry-after-ms': '0' } });
        }
        return Response.json({ object: 'list', data: [], has_more: false });
      },
    });
    const options = { timeout: 5000, onRetry, onCallFinished } satisfies OpenAI.RequestOptions;
    await client[resource].list(options);
    await client[resource].list({ onCallFinished });
    expect(urls).toHaveLength(3);
    for (const url of urls) {
      expect(new URL(url).search).toBe('');
    }
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onCallFinished).toHaveBeenCalledTimes(2);
  },
);
