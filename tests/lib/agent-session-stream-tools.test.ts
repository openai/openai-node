import { describe, expect, test, vi } from 'vitest';

import { APIUserAbortError } from 'openai';
import type { AgentSessionEvent } from 'openai/resources/beta/agents/agents';
import type { AgentToolHandler } from 'openai/lib/agents/agent-session-stream';
import { z } from 'zod/v4';
import { zodResponsesFunction } from 'openai/helpers/zod';
import { functionTool, withToolContext } from 'openai/lib/beta/agents/function-tool';
import type { AgentToolError } from 'openai/lib/beta/agents/tool-error';
import {
  call,
  collect,
  deferred,
  ending,
  event,
  posts,
  transport,
  turn,
} from './agent-session-stream-test-utils';

describe('agents sessions.stream tool handlers', () => {
  test('binds a catalog lookup without exposing local dependencies', async () => {
    const catalog = {
      catalogID: 'catalog_local',
      lookup: vi.fn(async (item_id: string) => ({ item_id, price: '12.50' })),
    };
    const tool = functionTool(
      zodResponsesFunction({
        name: 'lookup_item',
        description: 'Look up an item in the connected catalog.',
        defer_loading: true,
        parameters: z.object({ item_id: z.string() }),
        function: ({ item_id }) => catalog.lookup(item_id),
      }),
    );
    const valid = call('valid', { item_id: 'ITEM_A' }, 'turn_main', tool.name);
    const { client, requests } = transport([
      turn(),
      valid,
      valid,
      call('invalid', { item_id: 12 }, 'turn_main', tool.name),
      call('legacy', '{"item_id":"ITEM_B"}', 'turn_main', tool.name),
      call('raw', {}, 'turn_main', 'raw'),
      ...ending(),
    ]);
    await collect(
      client.beta.agents.sessions.stream(
        'session_test',
        {
          input: 'Look up catalog item ITEM_A.',
          toolHandlers: { [tool.name]: tool.handler, raw: () => 'raw' },
        },
        { headers: { 'x-application': 'catalog' } },
      ),
    );
    expect(catalog.lookup.mock.calls).toEqual([['ITEM_A'], ['ITEM_B']]);
    expect(
      posts(requests)
        .slice(1)
        .map(({ body }) => body.events?.[0]),
    ).toEqual([
      expect.objectContaining({
        call_id: 'valid',
        success: true,
        output: '{"item_id":"ITEM_A","price":"12.50"}',
      }),
      expect.objectContaining({ call_id: 'invalid', success: false, error: 'Tool handler failed.' }),
      expect.objectContaining({
        call_id: 'legacy',
        success: true,
        output: '{"item_id":"ITEM_B","price":"12.50"}',
      }),
      expect.objectContaining({ call_id: 'raw', success: true, output: 'raw' }),
    ]);
    expect(requests.every(({ request }) => request.headers.get('x-application') === 'catalog')).toBe(true);
    expect(JSON.stringify(tool.definition)).not.toContain('catalog_local');
  });

  test.each([false, true])(
    'preserves schema validation inside withToolContext (observer=%s)',
    async (observe) => {
      const execute = vi.fn(({ value }: { value: number }) => String(value));
      const tool = functionTool(
        zodResponsesFunction({
          name: 'lookup',
          parameters: z.object({ value: z.number() }),
          function: execute,
        }),
      );
      const onToolError = vi.fn();
      const { client, requests } = transport([
        turn(),
        call('invalid', { value: 'invalid' }),
        call('valid', { value: 42 }),
        ...ending(),
      ]);
      await collect(
        client.beta.agents.sessions.stream('session_test', {
          input: 'x',
          toolHandlers: { lookup: withToolContext(tool.handler) },
          ...(observe ? { onToolError } : {}),
        }),
      );
      expect(execute.mock.calls).toEqual([[{ value: 42 }]]);
      expect(
        posts(requests)
          .slice(1)
          .map(({ body }) => body.events?.[0]),
      ).toEqual([
        expect.objectContaining({ call_id: 'invalid', success: false, error: 'Tool handler failed.' }),
        expect.objectContaining({ call_id: 'valid', success: true, output: '42' }),
      ]);
      expect(onToolError).toHaveBeenCalledTimes(observe ? 1 : 0);
      if (observe) {
        expect(onToolError).toHaveBeenCalledWith(expect.objectContaining({ stage: 'arguments' }));
      }
    },
  );

  test('shares normalized accessor-backed request options with tool submissions', async () => {
    const { signal } = new AbortController();
    const alternate = AbortSignal.abort();
    const signalGetter = vi.fn().mockReturnValueOnce(signal).mockReturnValue(alternate);
    const headersGetter = vi
      .fn()
      .mockReturnValueOnce({ 'x-application': 'first' })
      .mockReturnValue({ 'x-application': 'later' });
    const { client, requests } = transport([turn(), call(), ...ending()]);
    await collect(
      client.beta.agents.sessions.stream(
        'session_test',
        {
          input: 'Look up A123',
          toolHandlers: { lookup: () => 'found' },
        },
        {
          get signal() {
            return signalGetter();
          },
          get headers() {
            return headersGetter();
          },
        },
      ),
    );
    expect(signalGetter).toHaveBeenCalledOnce();
    expect(requests).toHaveLength(4);
    expect(requests.every(({ request }) => request.headers.get('x-application') === 'first')).toBe(true);
    expect(
      requests
        .filter(
          ({ request }) => request.method === 'GET' && new URL(request.url).pathname.endsWith('/events'),
        )
        .map(({ request }) => new URL(request.url).search),
    ).toEqual(['']);
  });

  test('runs async handlers sequentially, preserves events, and leaves unknown names manual', async () => {
    const first = call('a', { nested: { value: 1 } });
    const events = [turn(), first, call('unknown', {}, 'turn_main', 'toString'), call('b'), ...ending()];
    const order: string[] = [];
    const handler: AgentToolHandler = async (args) => {
      order.push('handler');
      await Promise.resolve();
      if (args['nested']) {
        // SAFETY: The only handler call with nested arguments comes from call(a, { nested: { value: 1 } }) above; this mutation tests argument isolation.
        (args['nested'] as Record<string, unknown>)['value'] = 2;
      }
      return { answer: 'ok' };
    };
    const { client, requests } = transport(events);
    const seen: AgentSessionEvent[] = [];
    for await (const value of client.beta.agents.sessions.stream('session_test', {
      input: 'x',
      toolHandlers: { lookup: handler },
    })) {
      order.push(value.event_id);
      seen.push(value);
    }
    expect(seen).toEqual(events);
    expect(order.indexOf('event_turn_main_a')).toBeLessThan(order.indexOf('handler'));
    expect(order.filter((value) => value === 'handler')).toHaveLength(2);
    expect(posts(requests).map(({ body }) => body.events?.[0]?.['output'])).toEqual([
      undefined,
      '{"answer":"ok"}',
      '{"answer":"ok"}',
    ]);
  });

  test('consumer mutation of a yielded call cannot change dispatch or result identity', async () => {
    const handler = vi.fn(() => 'original result');
    const redirected = vi.fn(() => 'wrong result');
    const { client, requests } = transport([turn(), call('original', { nested: { value: 1 } }), ...ending()]);
    for await (const value of client.beta.agents.sessions.stream('session_test', {
      input: 'x',
      toolHandlers: { lookup: withToolContext(handler), redirected },
    })) {
      if (value.type === 'agent.session.turn.item.added' && value.item.type === 'function_call') {
        value.item.name = 'redirected';
        value.item.turn_id = 'wrong_turn';
        value.item.call_id = 'wrong_call';
        // SAFETY: The synthetic function-call event above contains { nested: { value: 1 } }; changing the yielded copy tests dispatch isolation.
        (value.item.arguments as { nested: { value: number } }).nested.value = 99;
      }
    }
    expect(handler).toHaveBeenCalledWith(
      { nested: { value: 1 } },
      { session_id: 'session_test', turn_id: 'turn_main', call_id: 'original', tool_name: 'lookup' },
    );
    expect(redirected).not.toHaveBeenCalled();
    expect(posts(requests)[1]?.body.events?.[0]).toMatchObject({
      turn_id: 'turn_main',
      call_id: 'original',
      output: 'original result',
      success: true,
    });
  });

  test('identifies calls in different turns even when their call IDs match', async () => {
    const { client, requests } = transport([
      turn(),
      call('shared'),
      call('shared', {}, 'turn_child'),
      ...ending(),
    ]);
    await collect(
      client.beta.agents.sessions.stream('session_test', {
        input: 'x',
        toolHandlers: {
          lookup: withToolContext((_args, context) => {
            expect(Object.isFrozen(context)).toBe(true);
            return [context.session_id, context.turn_id, context.call_id].join('/');
          }),
        },
      }),
    );
    expect(
      posts(requests)
        .slice(1)
        .map(({ body }) => body.events?.[0]?.['output']),
    ).toEqual(['session_test/turn_main/shared', 'session_test/turn_child/shared']);
  });

  test('accepts interface-typed JSON object handler results', async () => {
    interface SumResult {
      sum: number;
    }
    const { client, requests } = transport([turn(), call(), ...ending()]);
    await collect(
      client.beta.agents.sessions.stream('session_test', {
        input: 'x',
        toolHandlers: {
          lookup: async (): Promise<SumResult> => ({ sum: 4 }),
        },
      }),
    );
    expect(posts(requests)[1]?.body.events?.[0]).toMatchObject({ success: true, output: '{"sum":4}' });
  });

  test.each([null, '', 'text', [{ type: 'input_text', text: 'content' }]])(
    'preserves supported output %j',
    async (output) => {
      const { client, requests } = transport([turn(), call(), ...ending()]);
      await collect(
        client.beta.agents.sessions.stream('session_test', {
          input: 'x',
          toolHandlers: { lookup: () => output },
        }),
      );
      expect(posts(requests)[1]?.body.events?.[0]).toMatchObject({ success: true, output });
    },
  );

  test('redacts unsupported function results accepted by the broad object type', async () => {
    const { client, requests } = transport([turn(), call(), ...ending()]);
    await collect(
      client.beta.agents.sessions.stream('session_test', {
        input: 'x',
        toolHandlers: { lookup: () => () => 'unsupported' },
      }),
    );
    expect(posts(requests)[1]?.body.events?.[0]).toMatchObject({
      success: false,
      error: 'Tool handler failed.',
    });
  });

  test.each([
    { output: [1] },
    { output: [null] },
    { output: [{ type: 'unknown' }] },
    { output: [{ type: 'input_text' }] },
    { output: [{ type: 'input_text', text: 1 }] },
    { output: [{ type: 'input_image', image_url: null }] },
    { output: [Object.create({ type: 'input_text', text: 'inherited' })] },
  ])('redacts malformed serialized content arrays %j', async ({ output }) => {
    const { client, requests } = transport([turn(), call(), ...ending()]);
    await collect(
      client.beta.agents.sessions.stream('session_test', {
        input: 'x',
        toolHandlers: { lookup: () => output },
      }),
    );
    expect(posts(requests)[1]?.body.events?.[0]).toMatchObject({
      success: false,
      error: 'Tool handler failed.',
    });
  });

  test('accepts valid image and text content after serialization', async () => {
    const output = [
      { type: 'input_image', image_url: 'data:image/png;base64,AAA=' },
      { type: 'input_text', text: '' },
    ];
    const { client, requests } = transport([turn(), call(), ...ending()]);
    await collect(
      client.beta.agents.sessions.stream('session_test', {
        input: 'x',
        toolHandlers: { lookup: () => output },
      }),
    );
    expect(posts(requests)[1]?.body.events?.[0]).toMatchObject({ success: true, output });
  });

  test('deduplicates recent deliveries and full-invocation tool calls after event ID eviction', async () => {
    const first = call();
    const events = [
      turn(),
      first,
      first,
      ...Array.from({ length: 1025 }, (_, index) => event('agent.session.in_progress', `progress_${index}`)),
      first,
      call('call_test', '{}', 'child'),
      ...ending(),
    ];
    const handler = vi.fn(() => 'ok');
    const { client, requests } = transport(events);
    const seen = await collect(
      client.beta.agents.sessions.stream('session_test', { input: 'x', toolHandlers: { lookup: handler } }),
    );
    expect(seen).toHaveLength(events.length - 1);
    expect(handler).toHaveBeenCalledTimes(2);
    expect(posts(requests)).toHaveLength(3);
  });

  test.each(['invalid JSON', '[]', 'null', '3'])('redacts invalid arguments %s', async (arguments_) => {
    const handler = vi.fn(() => 'ok');
    const { client, requests } = transport([turn(), call('a', arguments_), ...ending()]);
    await collect(
      client.beta.agents.sessions.stream('session_test', { input: 'x', toolHandlers: { lookup: handler } }),
    );
    expect(handler).not.toHaveBeenCalled();
    expect(posts(requests)[1]?.body.events?.[0]).toMatchObject({
      success: false,
      error: 'Tool handler failed.',
    });
  });

  test('only sends an explicit tool failure reason, including across SDK module instances', async () => {
    vi.resetModules();
    const { toolFailure } = await import('openai/lib/beta/agents/function-tool');
    const onToolError = vi.fn();
    const data = { success: false, error: 'business data' };
    const { client, requests } = transport([
      turn(),
      call('denied'),
      call('ordinary'),
      call('unexpected'),
      ...ending(),
    ]);
    const lookup = vi
      .fn<AgentToolHandler>()
      .mockResolvedValueOnce(toolFailure('Ask the user for permission first.'))
      .mockReturnValueOnce(data)
      .mockRejectedValueOnce(new Error('private details'));
    await collect(
      client.beta.agents.sessions.stream('session_test', {
        input: 'x',
        toolHandlers: { lookup },
        onToolError,
      }),
    );
    expect(
      posts(requests)
        .slice(1)
        .map(({ body }) => body.events?.[0]),
    ).toEqual([
      {
        type: 'agent.session.input.tool_result',
        turn_id: 'turn_main',
        call_id: 'denied',
        success: false,
        error: 'Ask the user for permission first.',
      },
      expect.objectContaining({ call_id: 'ordinary', success: true, output: JSON.stringify(data) }),
      expect.objectContaining({ call_id: 'unexpected', success: false, error: 'Tool handler failed.' }),
    ]);
    expect(onToolError).toHaveBeenCalledTimes(1);
    expect(onToolError).toHaveBeenCalledWith(expect.objectContaining({ call_id: 'unexpected' }));
  });

  test('does not forward inherited or unserializable failure details', async () => {
    const { toolFailure } = await import('openai/lib/beta/agents/function-tool');
    const { client, requests } = transport([turn(), call('inherited'), call('invalid'), ...ending()]);
    const lookup = vi
      .fn<AgentToolHandler>()
      .mockReturnValueOnce(Object.create(toolFailure('private inherited detail')))
      // @ts-expect-error JavaScript callers can supply a non-string with a serialization hook.
      .mockReturnValueOnce(toolFailure({ toJSON: () => 'private serialized detail' }));
    await collect(
      client.beta.agents.sessions.stream('session_test', { input: 'x', toolHandlers: { lookup } }),
    );
    expect(
      posts(requests)
        .slice(1)
        .map(({ body }) => body.events?.[0]),
    ).toEqual([
      expect.objectContaining({ success: true, output: '{}' }),
      expect.objectContaining({ success: false, error: 'Tool handler failed.' }),
    ]);
    expect(JSON.stringify(requests.map(({ body }) => body))).not.toContain('private');
  });

  test('redacts handler exceptions and serialization failures', async () => {
    const handler = vi
      .fn<AgentToolHandler>()
      .mockRejectedValueOnce(new Error('synthetic-secret'))
      .mockReturnValueOnce({ number: 1n });
    const { client, requests } = transport([turn(), call('a'), call('b'), ...ending()]);
    await collect(
      client.beta.agents.sessions.stream('session_test', { input: 'x', toolHandlers: { lookup: handler } }),
    );
    expect(
      posts(requests)
        .slice(1)
        .map(({ body }) => body.events?.[0]?.['error']),
    ).toEqual(['Tool handler failed.', 'Tool handler failed.']);
    expect(JSON.stringify(requests.map(({ body }) => body))).not.toContain('synthetic-secret');
  });

  test.each([false, true])(
    'observes tool stages without exposing errors to the model (typed=%s)',
    async (typed) => {
      const executionError = new Error('synthetic-secret');
      const outputError = new Error('synthetic-output-secret');
      const invalidOutput = {
        toJSON() {
          throw outputError;
        },
      };
      const execute = vi
        .fn()
        .mockRejectedValueOnce(executionError)
        .mockReturnValueOnce(typed ? [invalidOutput] : invalidOutput)
        .mockReturnValueOnce('ok');
      // A separately loaded helper models mixed ESM/CJS package instances.
      vi.resetModules();
      const { functionTool: separateFunctionTool } = await import('openai/lib/beta/agents/function-tool');
      const handler = typed
        ? separateFunctionTool(
            zodResponsesFunction({
              name: 'lookup',
              parameters: z.object({ value: z.number() }),
              function: execute,
            }),
          ).handler
        : execute;
      const onToolError = vi.fn<(failure: AgentToolError) => Promise<void>>(async () => {
        throw new Error('observer failure');
      });
      const failedCall = call('execution');
      const { client, requests } = transport([
        turn(),
        call('arguments', typed ? { value: 'wrong type' } : 'invalid JSON'),
        failedCall,
        failedCall,
        call('output'),
        call('success'),
        ...ending(),
      ]);
      await collect(
        client.beta.agents.sessions.stream('session_test', {
          input: 'x',
          toolHandlers: { lookup: handler },
          onToolError,
        }),
      );
      const failures = onToolError.mock.calls.map(([failure]) => failure);
      expect(failures).toEqual([
        expect.objectContaining({ stage: 'arguments', error: expect.any(Error) }),
        expect.objectContaining({ stage: 'execution', error: executionError }),
        expect.objectContaining({ stage: 'output', error: outputError }),
      ]);
      for (const failure of failures) {
        expect(failure).toMatchObject({
          session_id: 'session_test',
          turn_id: 'turn_main',
          tool_name: 'lookup',
          call_id: failure.stage,
        });
        expect(new Set(Object.keys(failure))).toEqual(
          new Set(['call_id', 'error', 'session_id', 'stage', 'tool_name', 'turn_id']),
        );
      }
      expect(failures[1]?.error).toBe(executionError);
      expect(failures[2]?.error).toBe(outputError);
      expect(execute).toHaveBeenCalledTimes(3);
      expect(
        posts(requests)
          .slice(1)
          .map(({ body }) => body.events?.[0]),
      ).toEqual([
        ...['arguments', 'execution', 'output'].map((call_id) => ({
          type: 'agent.session.input.tool_result',
          turn_id: 'turn_main',
          call_id,
          success: false,
          error: 'Tool handler failed.',
        })),
        expect.objectContaining({ success: true, output: 'ok' }),
      ]);
    },
  );

  test.each([false, true])('invokes wrapped typed handlers with observer=%s', async (observe) => {
    const execute = vi.fn(({ value }: { value: number }) => ({ value }));
    const tool = functionTool(
      zodResponsesFunction({
        name: 'lookup',
        parameters: z.object({ value: z.number() }),
        function: execute,
      }),
    );
    const apply = vi.fn(async (target, thisArg, argumentsList) => {
      if (argumentsList[0].value === 0) {
        return { cached: true };
      }
      // oxlint-disable-next-line anti-slop/no-reflect-apply -- Regression for transparent Proxy forwarding, including the internal stage reporter argument.
      return { wrapped: await Reflect.apply(target, thisArg, argumentsList) };
    });
    const handler = new Proxy(tool.handler, { apply });
    const onToolError = vi.fn();
    const { client, requests } = transport([
      turn(),
      call('cached', { value: 0 }),
      call('wrapped', { value: 1 }),
      call('invalid', { value: 'invalid' }),
      ...ending(),
    ]);
    await collect(
      client.beta.agents.sessions.stream('session_test', {
        input: 'x',
        toolHandlers: { lookup: handler },
        ...(observe ? { onToolError } : {}),
      }),
    );
    expect(apply).toHaveBeenCalledTimes(3);
    expect(apply.mock.calls.every((invocation) => invocation[2].length === (observe ? 2 : 1))).toBe(true);
    expect(execute.mock.calls).toEqual([[{ value: 1 }]]);
    expect(
      posts(requests)
        .slice(1)
        .map(({ body }) => body.events?.[0]),
    ).toEqual([
      expect.objectContaining({ call_id: 'cached', success: true, output: '{"cached":true}' }),
      expect.objectContaining({ call_id: 'wrapped', success: true, output: '{"wrapped":{"value":1}}' }),
      expect.objectContaining({ call_id: 'invalid', success: false, error: 'Tool handler failed.' }),
    ]);
    expect(onToolError).toHaveBeenCalledTimes(observe ? 1 : 0);
    if (observe) {
      expect(onToolError).toHaveBeenCalledWith(expect.objectContaining({ stage: 'arguments' }));
    }
  });

  test('notifies once across submission retries and propagates submission errors', async () => {
    const error = { reason: 'application failure' };
    const onToolError = vi.fn();
    const { client, requests } = transport([turn(), call(), ...ending()], {
      post: (_entry, index) =>
        index === 1
          ? new Response(null, { status: 204 })
          : Response.json(
              { error: { message: 'submit failed' } },
              { status: 500, headers: { 'retry-after-ms': '1' } },
            ),
    });
    await expect(
      collect(
        client.beta.agents.sessions.stream(
          'session_test',
          {
            input: 'x',
            toolHandlers: {
              lookup: () => {
                throw error;
              },
            },
            onToolError,
          },
          { maxRetries: 1 },
        ),
      ),
    ).rejects.toThrow('submit failed');
    expect(onToolError).toHaveBeenCalledOnce();
    expect(onToolError.mock.calls[0]?.[0].error).toBe(error);
    expect(posts(requests)).toHaveLength(3);
  });

  test('aborts a pending error observer without submitting or waiting for it', async () => {
    const waiting = deferred<undefined>();
    const started = deferred<boolean>();
    const { client, requests } = transport([turn(), call(), ...ending()]);
    const onToolError = vi.fn(() => {
      started.resolve(true);
      return waiting.promise;
    });
    const stream = client.beta.agents.sessions.stream('session_test', {
      input: 'x',
      toolHandlers: {
        lookup: () => {
          throw new Error('failure');
        },
      },
      onToolError,
    });
    const result = collect(stream);
    await started.promise;
    stream.abort();
    await expect(result).rejects.toBeInstanceOf(APIUserAbortError);
    waiting.reject(new Error('late observer rejection'));
    expect(onToolError).toHaveBeenCalledOnce();
    expect(posts(requests)).toHaveLength(1);
  });
});
