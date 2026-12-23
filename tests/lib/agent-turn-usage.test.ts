import { afterEach, describe, expect, test, vi } from 'vitest';

import OpenAI, { APIUserAbortError, NotFoundError, OpenAIError } from 'openai';
import { waitForTurnUsage } from 'openai/lib/beta/agents/turn-usage';
import type { Turn } from 'openai/resources/beta/agents/sessions/turns';

const turn: Turn = {
  id: 'turn_test',
  session_id: 'session_test',
  agent_id: 'agent_test',
  object: 'agent.session.turn',
  status: 'completed',
  created_at: 1,
  started_at: 1,
  completed_at: 2,
  subagent_id: null,
  error: null,
  usage: null,
};
const usage = {
  input_tokens: 20,
  input_tokens_details: { cached_tokens: 4 },
  output_tokens: 5,
  output_tokens_details: { reasoning_tokens: 1 },
  total_tokens: 25,
};

function setup(read: (request: Request, count: number) => Response | Promise<Response>) {
  const requests: Request[] = [];
  const client = new OpenAI({
    apiKey: 'synthetic',
    maxRetries: 0,
    fetch: (url, init) => {
      const request = new Request(url, init);
      requests.push(request);
      return Promise.resolve(read(request, requests.length));
    },
  });
  return { client, requests };
}

describe('waitForTurnUsage', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('collects late usage without changing finalResult or deleting the session', async () => {
    const events = [
      { type: 'agent.session.turn.created', turn: { ...turn, status: 'in_progress', completed_at: null } },
      { type: 'agent.session.turn.completed', turn },
      { type: 'agent.session.idle', session: { id: turn.session_id, required_actions: [] } },
    ];
    const { client, requests } = setup((_request, count) => {
      if (count === 1) {
        const body = events
          .map(
            (event, index) =>
              `data: ${JSON.stringify({ event_id: String(index), session_id: turn.session_id, turn_id: turn.id, ...event })}\n\n`,
          )
          .join('');
        return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
      }
      return Response.json({ ...turn, usage: count === 2 ? null : usage });
    });
    const stream = await client.beta.agents.sessions.create({
      agent: { model: 'gpt-6-sol' },
      environment: { type: 'none' },
      input: 'Hello',
      stream: true,
    });
    const result = await stream.finalResult();
    expect(result.turn.usage).toBeNull();
    expect(requests).toHaveLength(1);
    const counts = await waitForTurnUsage(client, result.turn, {
      pollIntervalMs: 1,
      headers: { 'x-application': 'test' },
    });
    expect(counts).toEqual(usage);
    expect(result.turn.usage).toBeNull();
    expect(
      requests
        .slice(1)
        .map((request) => [
          request.method,
          new URL(request.url).pathname,
          request.headers.get('x-application'),
        ]),
    ).toEqual([
      ['GET', '/v1/agents/sessions/session_test/turns/turn_test', 'test'],
      ['GET', '/v1/agents/sessions/session_test/turns/turn_test', 'test'],
    ]);
  });
  test('uses existing counts without a request', async () => {
    const { client, requests } = setup(() => Response.error());
    expect(await waitForTurnUsage(client, { ...turn, usage })).toBe(usage);
    expect(requests).toHaveLength(0);
  });

  test('bounds reads and preserves the original identity while accounting stays unknown', async () => {
    vi.useFakeTimers();
    const { client, requests } = setup(() => Response.json(turn));
    const snapshot = { ...turn, status: 'failed' as const };
    const pending = waitForTurnUsage(client, snapshot, { maxAttempts: 2, pollIntervalMs: 100 });
    await vi.advanceTimersByTimeAsync(99);
    expect(requests).toHaveLength(1);
    snapshot.id = 'other_turn';
    snapshot.session_id = 'other_session';
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toBeNull();
    expect(requests).toHaveLength(2);
    expect(requests[1]?.url).toBe(requests[0]?.url);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('propagates a missing turn instead of treating deletion as pending usage', async () => {
    const { client, requests } = setup(() => Response.json({ error: { message: 'gone' } }, { status: 404 }));
    await expect(waitForTurnUsage(client, turn)).rejects.toBeInstanceOf(NotFoundError);
    expect(requests).toHaveLength(1);
  });

  test('cancels between reads and releases the timer', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const { client, requests } = setup(() => Response.json(turn));
    const pending = waitForTurnUsage(client, turn, { signal: controller.signal });
    await vi.advanceTimersByTimeAsync(1);
    expect(requests).toHaveLength(1);
    const reason = new Error('stop');
    controller.abort(reason);
    await expect(pending).rejects.toBeInstanceOf(APIUserAbortError);
    await expect(pending).rejects.toMatchObject({ cause: reason });
    expect(vi.getTimerCount()).toBe(0);
    expect(requests).toHaveLength(1);
  });

  test('passes cancellation to a pending retrieval', async () => {
    const controller = new AbortController();
    const { client, requests } = setup((request) => {
      controller.abort();
      return Promise.reject(request.signal.reason);
    });
    await expect(waitForTurnUsage(client, turn, { signal: controller.signal })).rejects.toBeInstanceOf(
      APIUserAbortError,
    );
    expect(requests).toHaveLength(1);
    expect(requests[0]?.signal.aborted).toBe(true);
  });

  test('does not start a read after cancellation', async () => {
    const { client, requests } = setup(() => Response.error());
    await expect(waitForTurnUsage(client, turn, { signal: AbortSignal.abort() })).rejects.toBeInstanceOf(
      APIUserAbortError,
    );
    expect(requests).toHaveLength(0);
  });

  test('defaults to five reads spaced 500 ms apart without a trailing delay', async () => {
    vi.useFakeTimers();
    const { client, requests } = setup(() => Response.json(turn));
    const pending = waitForTurnUsage(client, turn);
    await vi.advanceTimersByTimeAsync(1999);
    expect(requests).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toBeNull();
    expect(requests).toHaveLength(5);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('keeps transport retries within one retrieval attempt', async () => {
    const { client, requests } = setup((_request, count) =>
      count === 1
        ? Response.json({ error: { message: 'retry' } }, { status: 503, headers: { 'retry-after-ms': '1' } })
        : Response.json({ ...turn, usage }),
    );
    expect(await waitForTurnUsage(client, turn, { maxAttempts: 1, maxRetries: 1, timeout: 5000 })).toEqual(
      usage,
    );
    expect(requests).toHaveLength(2);
  });

  test.each([
    { maxAttempts: 0 },
    { maxAttempts: Infinity },
    { pollIntervalMs: 0 },
    { pollIntervalMs: 2 ** 31 },
  ])('rejects invalid polling options %j before retrieval', async (options) => {
    const { client, requests } = setup(() => Response.error());
    await expect(waitForTurnUsage(client, turn, options)).rejects.toBeInstanceOf(OpenAIError);
    expect(requests).toHaveLength(0);
  });
});
