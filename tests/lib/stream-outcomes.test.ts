import { once } from 'node:events';
import { createServer } from 'node:http';
import OpenAI, { APIConnectionError, APIError, APIUserAbortError } from 'openai';
import type { CallFinishedEvent } from 'openai';

type SSEFixture = Record<string, unknown>;

describe.each(['responses', 'chat'] as const)('%s stream helper', (route) => {
  test.each(['interrupted', 'cleanup_failed', 'user_stop'] as const)('distinguishes %s', async (kind) => {
    const caller = new AbortController();
    const response = { id: 'resp_test', output: [] };
    const chunk = { id: 'chatcmpl_test', object: 'chat.completion.chunk', created: 1, model: 'test' };
    const [first, last] =
      route === 'responses'
        ? [
            { type: 'response.created', response: { ...response, status: 'in_progress' } },
            { type: 'response.completed', response: { ...response, status: 'completed' } },
          ]
        : [
            {
              ...chunk,
              choices: [{ index: 0, delta: { role: 'assistant', content: 'Hi' }, finish_reason: null }],
            },
            { ...chunk, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
          ];
    const events = kind === 'interrupted' ? [first] : [first, last];
    const data = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
    const body = new ReadableStream<Uint8Array>(
      {
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(data + (kind === 'interrupted' ? '' : 'data: [DONE]\n\n')),
          );
        },
        pull(controller) {
          controller.error(new DOMException('Transport closed', 'AbortError'));
        },
        cancel() {
          if (kind === 'user_stop') {
            caller.abort();
          }
          throw new Error('Cleanup failed');
        },
      },
      { highWaterMark: 0 },
    );
    let sends = 0;
    const client = new OpenAI({
      apiKey: 'synthetic-key',
      fetch: async () => {
        sends += 1;
        return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
      },
    });
    const stream =
      route === 'responses'
        ? client.responses.stream({ model: 'test', input: 'Hi' }, { signal: caller.signal })
        : client.chat.completions.stream({ model: 'test', messages: [] }, { signal: caller.signal });
    if (kind === 'user_stop') {
      await expect(stream.done()).rejects.toBeInstanceOf(APIUserAbortError);
    } else if (kind === 'interrupted') {
      await expect(stream.done()).rejects.toBeInstanceOf(APIConnectionError);
    } else if ('finalResponse' in stream) {
      await expect(stream.finalResponse()).resolves.toMatchObject({ id: 'resp_test', status: 'completed' });
    } else {
      await expect(stream.finalChatCompletion()).resolves.toMatchObject({
        choices: [{ finish_reason: 'stop', message: { content: 'Hi' } }],
      });
    }
    expect(stream.aborted).toBe(kind === 'user_stop');
    expect(sends).toBe(1);
    expect(body.locked).toBe(false);
  });
});

test.each([
  'completed',
  'user_stop',
  'timeout',
  'incomplete',
  'disconnect',
  'nested_error',
  'top_level_error',
  'failed',
])('stream lifecycle %s preserves its outcome and sends once after HTTP handoff', async (kind) => {
  let sends = 0;
  let cancelledBeforeEnd = false;
  let disconnect: () => void = () => {
    throw new Error(`No connected response for ${kind}`);
  };
  let closed: Promise<unknown> | undefined;
  const finished: CallFinishedEvent[] = [];
  const code = 'billing_not_active';
  const server = createServer((req, res) => {
    req.resume();
    sends += 1;
    closed = once(res, 'close', { signal: AbortSignal.timeout(1000) });
    res.on('close', () => {
      cancelledBeforeEnd = !res.writableFinished;
    });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const emit = (event: SSEFixture) => res.write(`data: ${JSON.stringify(event)}\n\n`);
    emit({ type: 'response.output_text.delta', delta: 'synthetic-private' });
    if (kind === 'completed' || kind === 'failed') {
      emit({
        type: `response.${kind}`,
        response: {
          id: 'resp_test',
          status: kind,
          output: [],
          ...(kind === 'failed' ? { error: { code, message: 'synthetic-private' } } : {}),
        },
      });
    } else if (kind === 'nested_error') {
      emit({ error: { code, type: 'billing_error', message: 'synthetic-private' } });
    }
    if (kind === 'top_level_error') {
      emit({ type: 'error', code, message: 'synthetic-private', param: null });
    }
    disconnect = () => res.destroy();
    if (!['disconnect', 'timeout', 'user_stop'].includes(kind)) {
      res.end();
    }
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Expected TCP');
    }
    const client = new OpenAI({
      apiKey: 'synthetic-key',
      logLevel: 'off',
      maxRetries: 2,
      baseURL: `http://127.0.0.1:${address.port}/v1`,
      onCallFinished: (event) => {
        finished.push(event);
      },
    });
    const controller = new AbortController();
    const stream = await client.responses.create(
      { model: 'synthetic-model', input: 'Hello', stream: true },
      { signal: controller.signal },
    );
    let outcome = 'incomplete';
    let disconnectError: unknown;
    let deltas = 0;
    let observedCode: string | null | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = () => {
      outcome = 'timeout';
      controller.abort();
    };
    try {
      for await (const event of stream) {
        if (event.type === 'response.output_text.delta') {
          deltas += 1;
          if (kind === 'disconnect') {
            disconnect();
          }
        }
        if (kind === 'user_stop') {
          outcome = 'user_stop';
          controller.abort();
          break;
        }
        // A caller-owned deadline stays distinguishable from its stop button.
        if (kind === 'timeout') {
          timer = setTimeout(deadline, 20);
        }
        if (event.type === 'error') {
          outcome = 'top_level_error';
          observedCode = event.code;
        }
        if (event.type === 'response.completed') {
          outcome = 'completed';
        }
        if (event.type === 'response.failed') {
          outcome = 'failed';
          observedCode = event.response.error?.code;
        }
      }
    } catch (error) {
      if (error instanceof APIError) {
        outcome = 'nested_error';
        observedCode = error.code;
      } else if (kind === 'disconnect') {
        disconnectError = error;
        outcome = 'disconnect';
      } else if (!controller.signal.aborted) {
        throw error;
      }
    } finally {
      clearTimeout(timer);
      stream.controller.abort();
    }
    await closed;
    expect(cancelledBeforeEnd).toBe(['user_stop', 'timeout', 'disconnect'].includes(kind));
    expect(deltas).toBe(1);
    if (kind === 'disconnect') {
      expect(disconnectError).toBeInstanceOf(Error);
    }
    expect(outcome).toBe(kind);
    expect(observedCode).toBe(
      kind === 'failed' || kind === 'nested_error' || kind === 'top_level_error' ? code : undefined,
    );
    expect(sends).toBe(1);
    // HTTP success hands off the stream; it does not prove lifecycle completion.
    expect(finished).toHaveLength(1);
    expect(finished[0]).toMatchObject({ outcome: 'success', attemptsSent: 1, retriesSent: 0 });
    expect(JSON.stringify(finished)).not.toContain('synthetic-private');
  } finally {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
  }
});

test.each(['delayed_headers', 'headers_without_events', 'stalled_delta'] as const)(
  'cancellation at %s closes upstream without replay',
  async (stage) => {
    let sends = 0;
    let work = 0;
    let workAtClose = -1;
    let advanceWork: (() => void) | undefined;
    let closed: Promise<unknown> | undefined;
    const finished: CallFinishedEvent[] = [];
    const server = createServer((req, res) => {
      req.resume();
      sends += 1;
      // Drive synthetic generation explicitly so this test needs no timing budget.
      let generating = true;
      advanceWork = () => {
        if (generating) {
          work += 1;
        }
      };
      advanceWork();
      closed = once(res, 'close', { signal: AbortSignal.timeout(5000) });
      res.on('close', () => {
        generating = false;
        workAtClose = work;
      });
      if (stage !== 'delayed_headers') {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.flushHeaders();
      }
      if (stage === 'stalled_delta') {
        res.write('data: {"type":"response.output_text.delta","delta":"synthetic-private"}\n\n');
      }
    });
    const controller = new AbortController();
    try {
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') {
        throw new Error('Expected TCP');
      }
      const client = new OpenAI({
        apiKey: 'synthetic-key',
        logLevel: 'off',
        maxRetries: 2,
        baseURL: `http://127.0.0.1:${address.port}/v1`,
        onCallFinished: (event) => {
          finished.push(event);
        },
      });
      const received = once(server, 'request', { signal: AbortSignal.timeout(5000) });
      const request = client.responses.create(
        { model: 'synthetic-model', input: 'Hello', stream: true },
        { signal: controller.signal },
      );
      // Attach rejection handling before opening-stage cancellation.
      const opening = (async () => {
        try {
          return { stream: await request };
        } catch (error) {
          return { error };
        }
      })();
      await received;
      let iterator: AsyncIterator<OpenAI.Responses.ResponseStreamEvent> | undefined;
      if (stage !== 'delayed_headers') {
        const result = await opening;
        if (!('stream' in result)) {
          throw result.error;
        }
        // Header handoff completes the observer before the first event.
        expect(finished).toHaveLength(1);
        iterator = result.stream[Symbol.asyncIterator]();
        if (stage === 'stalled_delta') {
          const delta = await iterator.next();
          expect(delta.done).toBe(false);
          expect(delta.value).toMatchObject({ type: 'response.output_text.delta' });
        }
      }
      const pending = iterator?.next();
      const workAtAbort = work;
      controller.abort();
      // One explicit worker step can occur before the transport close reaches the server.
      advanceWork?.();
      if (pending) {
        expect(await pending).toMatchObject({ done: true });
      } else {
        expect(await opening).toMatchObject({ error: expect.any(APIUserAbortError) });
      }
      await closed;
      expect(workAtClose - workAtAbort).toBe(1);
      // A generation step after server cancellation must do no work.
      advanceWork?.();
      expect(work).toBe(workAtClose);
      expect(sends).toBe(1);
      expect(finished).toHaveLength(1);
      expect(finished[0]).toMatchObject({
        outcome: stage === 'delayed_headers' ? 'cancelled' : 'success',
        attemptsSent: 1,
        retriesSent: 0,
      });
    } finally {
      controller.abort();
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    }
  },
);
