import { vi } from 'vitest';

import OpenAI from 'openai';
import type { AgentSessionEvent } from 'openai/resources/beta/agents/agents';

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  // oxlint-disable-next-line promise/avoid-new -- Tests explicitly control completion of pending transport and handler work.
  const promise = new Promise<T>((_resolve, _reject) => {
    resolve = _resolve;
    reject = _reject;
  });
  return { promise, resolve, reject };
}

export const session = { id: 'session_test', status: 'idle' };
export function event(type: string, id = type, fields: Record<string, unknown> = {}) {
  return { type, event_id: id, session, ...fields };
}
export function turn(type = 'created', id = 'turn_main', subagentID: string | null = null) {
  return event(`agent.session.turn.${type}`, `${type}_${id}`, {
    turn_id: id,
    turn: { id, subagent_id: subagentID },
  });
}
export function call(
  id = 'call_test',
  arguments_: unknown = '{"value":1}',
  turnID = 'turn_main',
  name = 'lookup',
) {
  return event('agent.session.turn.item.added', `event_${turnID}_${id}`, {
    turn_id: turnID,
    item: {
      id: `item_${id}`,
      type: 'function_call',
      call_id: id,
      turn_id: turnID,
      name,
      arguments: arguments_,
      status: 'in_progress',
    },
  });
}
export const idle = () => event('agent.session.idle', 'idle_final');
export const ending = () => [turn('completed'), idle()];
type WireEvent = ReturnType<typeof event>;

interface RecordedRequest {
  request: Request;
  body: { events?: Record<string, unknown>[] };
}
export function transport(
  events: WireEvent[],
  config: {
    status?: string;
    eof?: boolean;
    post?: (entry: RecordedRequest, index: number) => Response | Promise<Response>;
  } = {},
) {
  const requests: RecordedRequest[] = [];
  const cancel = vi.fn();
  let controller: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(value) {
      controller = value;
    },
    cancel,
  });
  const encoder = new TextEncoder();
  let postIndex = 0;
  const client = new OpenAI({
    apiKey: 'sk-synthetic-agents-test',
    maxRetries: 0,
    fetch: async (url, init) => {
      const request = new Request(url, init);
      const entry: RecordedRequest = {
        request,
        // SAFETY: The intercepted request is produced by this test client; the recorded body is inspected against its expected session-event wire fields.
        body: request.method === 'POST' ? ((await request.json()) as RecordedRequest['body']) : {},
      };
      requests.push(entry);
      if (request.method === 'GET') {
        if (new URL(request.url).pathname.endsWith('/events')) {
          return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
        }
        return Response.json({ ...session, status: config.status ?? 'idle' });
      }
      postIndex += 1;
      if (postIndex === 1) {
        for (const value of events) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(value)}\n\n`));
        }
        if (config.eof) {
          controller.close();
        }
      }
      return config.post ? await config.post(entry, postIndex) : new Response(null, { status: 204 });
    },
  });
  return { client, requests, cancel, body };
}
export async function collect(events: AsyncIterable<AgentSessionEvent>): Promise<AgentSessionEvent[]> {
  const result: AgentSessionEvent[] = [];
  for await (const value of events) {
    result.push(value);
  }
  return result;
}
export function posts(requests: RecordedRequest[]) {
  return requests.filter(({ request }) => request.method === 'POST');
}
