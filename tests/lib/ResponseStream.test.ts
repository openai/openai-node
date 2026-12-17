import { expectTypeOf, vi } from 'vitest';
import OpenAI, { APIError, APIUserAbortError, OpenAIError } from 'openai';
import { ReadableStreamFrom } from 'openai/internal/shims';
import { ResponseStream } from 'openai/lib/responses/ResponseStream';
import * as responseAccumulator from 'openai/internal/responses/response-accumulator';
import { ResponsesToolRunner } from 'openai/helpers/responses-tool-runner';
import type {
  ParsedResponseStreamEvent,
  ResponseFunctionCallArgumentsDeltaEvent,
  ResponseTextDeltaEvent,
} from 'openai/lib/responses/EventTypes';
import type { Response as APIResponse, ResponseStreamEvent } from 'openai/resources/responses/responses';
import { makeStreamSnapshotRequest } from '../utils/mock-snapshots';

test('parsed response events include every API event with unchanged non-delta shapes', () => {
  type SnapshotDelta = ResponseTextDeltaEvent | ResponseFunctionCallArgumentsDeltaEvent;

  expectTypeOf<ParsedResponseStreamEvent['type']>().toEqualTypeOf<ResponseStreamEvent['type']>();
  expectTypeOf<Exclude<ParsedResponseStreamEvent, { type: SnapshotDelta['type'] }>>().toEqualTypeOf<
    Exclude<ResponseStreamEvent, { type: SnapshotDelta['type'] }>
  >();
});

test('parsed response deltas retain their required snapshots', () => {
  expectTypeOf<ResponseTextDeltaEvent['snapshot']>().toEqualTypeOf<string>();
  expectTypeOf<ResponseFunctionCallArgumentsDeltaEvent['snapshot']>().toEqualTypeOf<string>();
  expectTypeOf<
    Extract<ParsedResponseStreamEvent, { type: 'response.output_text.delta' }>
  >().toEqualTypeOf<ResponseTextDeltaEvent>();
  expectTypeOf<
    Extract<ParsedResponseStreamEvent, { type: 'response.function_call_arguments.delta' }>
  >().toEqualTypeOf<ResponseFunctionCallArgumentsDeltaEvent>();
});

describe('.stream()', () => {
  it.each(
    (['readable', 'client'] as const).flatMap((entrypoint) =>
      (['same', 'changed', 'enriched', 'dropped', 'replacement'] as const).map((identity) => ({
        entrypoint,
        identity,
      })),
    ),
  )(
    'validates retained completed call identity ($entrypoint, $identity)',
    async ({ entrypoint, identity }) => {
      const item: APIResponse['output'][number] = {
        type: 'function_call',
        call_id: 'call_original',
        name: 'lookup',
        arguments: '{}',
        status: 'completed',
        ...(identity === 'enriched' ? {} : { id: 'fc_original' }),
      };
      const finalItem = {
        ...item,
        id: identity === 'changed' || identity === 'enriched' ? 'fc_final' : 'fc_original',
        call_id: identity === 'replacement' ? 'call_replacement' : item.call_id,
      };
      const output = identity === 'dropped' ? [] : [finalItem];
      const events: ResponseStreamEvent[] = [
        { type: 'response.created', sequence_number: 0, response: makeResponse() },
        { type: 'response.output_item.added', sequence_number: 1, output_index: 7, item },
        { type: 'response.output_item.done', sequence_number: 2, output_index: 7, item },
        {
          type: 'response.completed',
          sequence_number: 3,
          response: makeResponse({ status: 'completed', output }),
        },
      ];
      const client = new OpenAI({
        apiKey: 'local-test',
        fetch: async () =>
          new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
            headers: { 'content-type': 'text/event-stream' },
          }),
      });
      const stream =
        entrypoint === 'client'
          ? client.responses.stream({ model: '', input: 'read' })
          : ResponseStream.fromReadableStream(readableStreamFromEvents(events));
      await (identity === 'changed'
        ? expect(stream.finalResponse()).rejects.toThrow(
            "expected output item id 'fc_original', got 'fc_final'",
          )
        : expect(stream.finalResponse()).resolves.toMatchObject({ output }));
    },
  );

  it.each(
    (['readable', 'client'] as const).flatMap((entrypoint) =>
      ([null, 'completed', 'failed', 'incomplete'] as const).flatMap((terminal) =>
        (terminal ? [false, true] : [false]).map((explicitText) => ({ entrypoint, terminal, explicitText })),
      ),
    ),
  )(
    'orders sparse clean EOF output and preserves terminal order ($entrypoint, $terminal, $explicitText)',
    async ({ entrypoint, terminal, explicitText }) => {
      const first: APIResponse['output'][number] = {
        id: 'msg_first',
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text: 'Alpha', annotations: [], logprobs: [] }],
      };
      const second: APIResponse['output'][number] = {
        ...first,
        id: 'msg_second',
        content: [{ type: 'output_text', text: 'Beta', annotations: [], logprobs: [] }],
      };
      const events: ResponseStreamEvent[] = [
        { type: 'response.created', sequence_number: 0, response: makeResponse() },
        { type: 'response.output_item.added', sequence_number: 1, output_index: 7, item: second },
        { type: 'response.output_item.added', sequence_number: 2, output_index: 3, item: first },
        { type: 'response.output_item.done', sequence_number: 3, output_index: 7, item: second },
        { type: 'response.output_item.done', sequence_number: 4, output_index: 3, item: first },
      ];
      if (terminal) {
        const response = makeResponse({ status: terminal, output: [second, first] });
        if (explicitText) {
          response.output_text = 'supplied terminal text';
        } else {
          Reflect.deleteProperty(response, 'output_text');
        }
        events.push({ type: `response.${terminal}`, sequence_number: 5, response });
      }
      const client = new OpenAI({
        apiKey: 'local-test',
        fetch: async () =>
          new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
            headers: { 'content-type': 'text/event-stream' },
          }),
      });
      const stream =
        entrypoint === 'client'
          ? client.responses.stream({ model: '', input: 'read' })
          : ResponseStream.fromReadableStream(readableStreamFromEvents(events));
      const final = await stream.finalResponse();
      expect(final.output.map((item) => item.id)).toEqual(
        terminal ? ['msg_second', 'msg_first'] : ['msg_first', 'msg_second'],
      );
      const derivedText = terminal ? 'BetaAlpha' : 'AlphaBeta';
      expect(final.output_text).toBe(explicitText ? 'supplied terminal text' : derivedText);
    },
  );

  it('shares one detached non-delta event across generic and typed listeners', async () => {
    const events: ResponseStreamEvent[] = [
      { type: 'response.created', sequence_number: 0, response: makeResponse() },
      {
        type: 'response.completed',
        sequence_number: 1,
        response: makeResponse({ status: 'completed', model: 'fixture' }),
      },
    ];
    const stream = ResponseStream.fromReadableStream(readableStreamFromEvents(events));
    const raw: ResponseStreamEvent[] = [];
    const named: ResponseStreamEvent[] = [];
    const annotations = new WeakMap<object, string>();
    stream.on('event', (event) => {
      raw.push(event);
      annotations.set(event, 'observed');
      if (event.type === 'response.completed') {
        event.response.model = 'observer-value';
      }
    });
    stream.on('response.completed', (event) => named.push(event));
    const final = await stream.finalResponse();
    expect(named[0]).toBe(raw[1]);
    expect(named.map((event) => annotations.get(event))).toEqual(['observed']);
    expect(named[0]).toMatchObject({ response: { model: 'observer-value' } });
    expect(final.model).toBe('fixture');
  });

  it('AM emits admitted hidden image partial fields and ignores private hidden transport metadata', async () => {
    const item: APIResponse['output'][number] = {
      type: 'image_generation_call',
      id: 'image_fixture',
      status: 'in_progress',
      result: null,
    };
    const partial: ResponseStreamEvent = {
      type: 'response.image_generation_call.partial_image',
      sequence_number: 2,
      output_index: 0,
      item_id: 'image_fixture',
      partial_image_index: 0,
      partial_image_b64: 'c3ludGhldGlj',
    };
    for (const key of ['partial_image_index', 'partial_image_b64'] as const) {
      Object.defineProperty(partial, key, {
        ...Object.getOwnPropertyDescriptor(partial, key),
        enumerable: false,
      });
    }
    Object.defineProperty(partial, 'hiddenTransportCallback', { value: () => 'internal' });
    const internalTrace = vi.fn(() => ({ tag: 'transport metadata' }));
    Object.defineProperty(partial, 'internalTrace', { get: internalTrace });
    const events: ResponseStreamEvent[] = [
      { type: 'response.created', sequence_number: 0, response: makeResponse() },
      { type: 'response.output_item.added', sequence_number: 1, output_index: 0, item },
      partial,
      {
        type: 'response.failed',
        sequence_number: 3,
        response: makeResponse({ status: 'failed', output: [] }),
      },
    ];
    const client = new OpenAI({ apiKey: 'local-test' });
    const transport = {
      controller: new AbortController(),
      async *[Symbol.asyncIterator]() {
        yield* events;
      },
    };
    vi.spyOn(client.responses, 'create').mockImplementation(
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- SAFETY: The finite local iterator supplies only the native streaming overload this regression calls.
      () => transport as unknown as ReturnType<OpenAI['responses']['create']>,
    );
    const raw: ResponseStreamEvent[] = [];
    const named: ResponseStreamEvent[] = [];
    const stream = client.responses.stream({ model: '', input: 'read' });
    stream.on('event', (event) => raw.push(event));
    stream.on('response.image_generation_call.partial_image', (event) => named.push(event));
    await stream.finalResponse();
    expect(raw[2]).toMatchObject({
      output_index: 0,
      partial_image_index: 0,
      partial_image_b64: 'c3ludGhldGlj',
    });
    expect(named).toEqual([raw[2]]);
    expect(raw[2]).not.toHaveProperty('hiddenTransportCallback');
    expect(raw[2]).not.toHaveProperty('internalTrace');
    expect(internalTrace).not.toHaveBeenCalled();
  });

  it('retains admitted hidden native payload fields for raw and named listeners', async () => {
    const first: APIResponse['output'][number] = {
      id: 'msg_payload',
      type: 'message',
      role: 'assistant',
      status: 'in_progress',
      content: [{ type: 'output_text', text: '', annotations: [], logprobs: [] }],
    };
    const second: APIResponse['output'][number] = {
      id: 'call_payload',
      type: 'function_call',
      call_id: 'call_data',
      name: 'record',
      arguments: '',
      status: 'in_progress',
    };
    const textDelta: ResponseStreamEvent = {
      type: 'response.output_text.delta',
      sequence_number: 3,
      output_index: 3,
      item_id: first.id,
      content_index: 0,
      delta: 'Alpha',
      logprobs: [],
    };
    const textDone: ResponseStreamEvent = {
      type: 'response.output_text.done',
      sequence_number: 4,
      output_index: 3,
      item_id: first.id,
      content_index: 0,
      text: 'Alpha',
      logprobs: [],
    };
    const callDelta: ResponseStreamEvent = {
      type: 'response.function_call_arguments.delta',
      sequence_number: 5,
      output_index: 7,
      item_id: 'call_payload',
      delta: '{}',
    };
    for (const [event, fields] of [
      [textDelta, ['delta', 'logprobs']],
      [textDone, ['text', 'logprobs']],
      [callDelta, ['delta']],
    ] as const) {
      for (const field of fields) {
        const descriptor = Object.getOwnPropertyDescriptor(event, field);
        Object.defineProperty(event, field, { ...descriptor, enumerable: false });
      }
      Object.defineProperty(event, 'hiddenTransportCallback', { value: () => 'internal' });
    }
    const events: ResponseStreamEvent[] = [
      { type: 'response.created', sequence_number: 0, response: makeResponse() },
      { type: 'response.output_item.added', sequence_number: 1, output_index: 3, item: first },
      { type: 'response.output_item.added', sequence_number: 2, output_index: 7, item: second },
      textDelta,
      textDone,
      callDelta,
      {
        type: 'response.failed',
        sequence_number: 6,
        response: makeResponse({ status: 'failed', output: [] }),
      },
    ];
    const transport = {
      controller: new AbortController(),
      async *[Symbol.asyncIterator]() {
        yield* events;
      },
    };
    const client = new OpenAI({ apiKey: 'local-test' });
    vi.spyOn(client.responses, 'create').mockImplementation(
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- SAFETY: The local native transport only implements responses.create's stream iterator.
      () => transport as unknown as ReturnType<OpenAI['responses']['create']>,
    );
    const raw: ResponseStreamEvent[] = [];
    const namedText: ResponseTextDeltaEvent[] = [];
    const namedCalls: ResponseFunctionCallArgumentsDeltaEvent[] = [];
    const namedDone: ResponseStreamEvent[] = [];
    const stream = client.responses.stream({ model: '', input: 'read' });
    stream.on('event', (event) => raw.push(event));
    stream.on('response.output_text.delta', (event) => namedText.push(event));
    stream.on('response.function_call_arguments.delta', (event) => namedCalls.push(event));
    stream.on('response.output_text.done', (event) => namedDone.push(event));
    await stream.finalResponse();
    expect(raw[3]).toMatchObject({ delta: 'Alpha', logprobs: [], output_index: 3, sequence_number: 3 });
    expect(raw[4]).toMatchObject({ text: 'Alpha', logprobs: [], output_index: 3 });
    expect(raw[5]).toMatchObject({ delta: '{}', output_index: 7 });
    expect(namedText).toMatchObject([
      { delta: 'Alpha', logprobs: [], snapshot: 'Alpha', sequence_number: 3 },
    ]);
    expect(namedDone).toMatchObject([{ text: 'Alpha', logprobs: [] }]);
    expect(namedCalls).toMatchObject([{ delta: '{}', snapshot: '{}', sequence_number: 5 }]);
    expect(namedText[0]?.logprobs).not.toBe(textDelta.logprobs);
    expect(namedText[0]?.logprobs).not.toBe(
      raw[3]?.type === 'response.output_text.delta' ? raw[3].logprobs : undefined,
    );
  });

  it.each(
    (['readable', 'client'] as const).flatMap((entrypoint) =>
      (['failed', 'incomplete'] as const).map((terminal) => ({ entrypoint, terminal })),
    ),
  )(
    'keeps established output order across partial lifecycle ($entrypoint, $terminal)',
    async ({ entrypoint, terminal }) => {
      const first: APIResponse['output'][number] = {
        id: 'msg_order_a',
        type: 'message',
        role: 'assistant',
        status: 'in_progress',
        content: [{ type: 'output_text', text: 'A', annotations: [], logprobs: [] }],
      };
      const second: APIResponse['output'][number] = {
        ...first,
        id: 'msg_order_b',
        content: [{ type: 'output_text', text: 'B', annotations: [], logprobs: [] }],
      };
      const finish = makeResponse({ status: terminal });
      Reflect.set(finish, 'output', null);
      const events: ResponseStreamEvent[] = [
        { type: 'response.created', sequence_number: 0, response: makeResponse() },
        { type: 'response.output_item.added', sequence_number: 1, output_index: 3, item: first },
        { type: 'response.output_item.added', sequence_number: 2, output_index: 7, item: second },
        {
          type: 'response.in_progress',
          sequence_number: 3,
          response: makeResponse({ output: [second], output_text: 'B' }),
        },
        {
          type: 'response.output_text.delta',
          sequence_number: 4,
          output_index: 3,
          item_id: first.id,
          content_index: 0,
          delta: '+',
          logprobs: [],
        },
        {
          type: 'response.output_text.delta',
          sequence_number: 5,
          output_index: 7,
          item_id: second.id,
          content_index: 0,
          delta: '!',
          logprobs: [],
        },
        { type: `response.${terminal}`, sequence_number: 6, response: finish },
      ];
      const client = new OpenAI({
        apiKey: 'local-test',
        fetch: async () =>
          new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
            headers: { 'content-type': 'text/event-stream' },
          }),
      });
      const stream =
        entrypoint === 'client'
          ? client.responses.stream({ model: '', input: 'read' })
          : ResponseStream.fromReadableStream(readableStreamFromEvents(events));
      const progress: string[][] = [];
      const emitted: string[][] = [];
      stream.on('response.in_progress', (event) =>
        progress.push(event.response.output.map((item) => item.id ?? '')),
      );
      stream.on('event', (event) => {
        if (event.type === `response.${terminal}` && 'response' in event) {
          emitted.push(event.response.output.map((item) => item.id ?? ''));
        }
      });
      const final = await stream.finalResponse();
      expect(progress).toEqual([['msg_order_b']]);
      expect(emitted).toEqual([['msg_order_a', 'msg_order_b']]);
      expect(final.output.map((item) => item.id)).toEqual(['msg_order_a', 'msg_order_b']);
      expect(final.output_text).toBe('A+B!');
    },
  );

  it.each(['readable', 'client'] as const)(
    'refreshes only supplied completed outputs over successive partial frames (%s)',
    async (entrypoint) => {
      const first: APIResponse['output'][number] = {
        id: 'msg_first',
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text: 'A', annotations: [] }],
      };
      const second: APIResponse['output'][number] = {
        id: 'call_second',
        type: 'function_call',
        call_id: 'call_fixture',
        name: 'lookup',
        arguments: '{"answer":1}',
        status: 'completed',
      };
      const interim = makeResponse({ output: [{ ...second, arguments: '{"answer":2}' }] });
      Reflect.deleteProperty(interim, 'output_text');
      const next = makeResponse({ output: [{ ...second, arguments: '{"answer":3}' }] });
      Reflect.set(next, 'output_text', null);
      const finish = makeResponse({ status: 'completed' });
      Reflect.set(finish, 'output', null);
      const events: ResponseStreamEvent[] = [
        { type: 'response.created', sequence_number: 0, response: makeResponse() },
        { type: 'response.output_item.added', sequence_number: 1, output_index: 3, item: first },
        { type: 'response.output_item.done', sequence_number: 2, output_index: 3, item: first },
        { type: 'response.output_item.added', sequence_number: 3, output_index: 7, item: second },
        { type: 'response.output_item.done', sequence_number: 4, output_index: 7, item: second },
        { type: 'response.queued', sequence_number: 5, response: interim },
        { type: 'response.in_progress', sequence_number: 6, response: next },
        { type: 'response.completed', sequence_number: 7, response: finish },
      ];
      const client = new OpenAI({
        apiKey: 'synthetic',
        fetch: async () =>
          new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
            headers: { 'content-type': 'text/event-stream' },
          }),
      });
      const stream =
        entrypoint === 'client'
          ? client.responses.stream({ model: '', input: 'read' })
          : ResponseStream.fromReadableStream(readableStreamFromEvents(events));
      const progress: string[][] = [];
      stream.on('event', (event) => {
        if (event.type === 'response.queued' || event.type === 'response.in_progress') {
          progress.push(event.response.output.map((item) => item.id ?? ''));
          event.response.output.length = 0;
        }
      });
      const result = await stream.finalResponse();
      expect(progress).toEqual([['call_second'], ['call_second']]);
      expect(result.output).toMatchObject([first, { ...second, arguments: '{"answer":3}' }]);
      expect(result.output_text).toBe('A');
    },
  );
  it.each(
    (['readable', 'client'] as const).flatMap((entrypoint) =>
      (['missing', 'null', 'provided'] as const).map((text) => ({ entrypoint, text })),
    ),
  )(
    'keeps aggregate consistent when a partial stream ends ($entrypoint, $text)',
    async ({ entrypoint, text }) => {
      const first: APIResponse['output'][number] = {
        id: 'msg_order_a',
        type: 'message',
        role: 'assistant',
        status: 'in_progress',
        content: [{ type: 'output_text', text: 'A', annotations: [], logprobs: [] }],
      };
      const second: APIResponse['output'][number] = {
        ...first,
        id: 'msg_order_b',
        content: [{ type: 'output_text', text: 'B', annotations: [], logprobs: [] }],
      };
      const progress = makeResponse({ output: [second], output_text: 'server text' });
      if (text === 'missing') {
        Reflect.deleteProperty(progress, 'output_text');
      } else if (text === 'null') {
        Reflect.set(progress, 'output_text', null);
      }
      const events: ResponseStreamEvent[] = [
        { type: 'response.created', sequence_number: 0, response: makeResponse() },
        { type: 'response.output_item.added', sequence_number: 1, output_index: 3, item: first },
        { type: 'response.output_item.added', sequence_number: 2, output_index: 7, item: second },
        { type: 'response.in_progress', sequence_number: 3, response: progress },
      ];
      const client = new OpenAI({
        apiKey: 'local-test',
        fetch: async () =>
          new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
            headers: { 'content-type': 'text/event-stream' },
          }),
      });
      const stream =
        entrypoint === 'client'
          ? client.responses.stream({ model: '', input: 'read' })
          : ResponseStream.fromReadableStream(readableStreamFromEvents(events));
      const final = await stream.finalResponse();
      expect(final.output.map((item) => item.id)).toEqual(['msg_order_a', 'msg_order_b']);
      expect(final.output_text).toBe(text === 'provided' ? 'server text' : 'AB');
    },
  );

  it.each(['readable', 'client'] as const)(
    'recovers full text after explicit then omitted matched interim text (%s)',
    async (entrypoint) => {
      const first: APIResponse['output'][number] = {
        id: 'msg_text_a',
        type: 'message',
        role: 'assistant',
        status: 'in_progress',
        content: [{ type: 'output_text', text: 'A', annotations: [], logprobs: [] }],
      };
      const second: APIResponse['output'][number] = {
        ...first,
        id: 'msg_text_b',
        content: [{ type: 'output_text', text: 'B', annotations: [], logprobs: [] }],
      };
      const updated = {
        ...second,
        content: [{ type: 'output_text' as const, text: 'New B', annotations: [], logprobs: [] }],
      };
      const omitted = makeResponse({ output: [updated] });
      Reflect.deleteProperty(omitted, 'output_text');
      const events: ResponseStreamEvent[] = [
        { type: 'response.created', sequence_number: 0, response: makeResponse() },
        { type: 'response.output_item.added', sequence_number: 1, output_index: 7, item: second },
        { type: 'response.output_item.added', sequence_number: 2, output_index: 3, item: first },
        {
          type: 'response.in_progress',
          sequence_number: 3,
          response: makeResponse({ output: [second], output_text: 'wire text one' }),
        },
        {
          type: 'response.queued',
          sequence_number: 4,
          response: makeResponse({ output: [second], output_text: 'wire text two' }),
        },
        { type: 'response.in_progress', sequence_number: 5, response: omitted },
        {
          type: 'response.output_text.delta',
          sequence_number: 6,
          output_index: 3,
          item_id: first.id,
          content_index: 0,
          delta: '+',
          logprobs: [],
        },
      ];
      const client = new OpenAI({
        apiKey: 'synthetic',
        fetch: async () =>
          new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
            headers: { 'content-type': 'text/event-stream' },
          }),
      });
      const stream =
        entrypoint === 'client'
          ? client.responses.stream({ model: '', input: 'read' })
          : ResponseStream.fromReadableStream(readableStreamFromEvents(events));
      const emitted: (string | undefined)[] = [];
      stream.on('event', (event) => {
        if (event.type === 'response.queued' || event.type === 'response.in_progress') {
          emitted.push(event.response.output_text);
        }
      });
      const result = await stream.finalResponse();
      expect(emitted).toEqual(['wire text one', 'wire text two', undefined]);
      expect(result.output.map((item) => item.id)).toEqual([first.id, second.id]);
      expect(result.output_text).toBe('A+New B');
    },
  );

  it.each(
    (['readable', 'client'] as const).flatMap((entrypoint) =>
      (['completed', 'failed', 'incomplete'] as const).flatMap((terminal) =>
        (['null', 'missing', 'empty'] as const).map((output) => ({ entrypoint, terminal, output })),
      ),
    ),
  )(
    'rebuilds text with recovered terminal output ($entrypoint, $terminal, $output)',
    async ({ entrypoint, terminal, output }) => {
      const first: APIResponse['output'][number] = {
        id: 'message_0',
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text: 'Alpha', annotations: [], logprobs: [] }],
      };
      const second: APIResponse['output'][number] = {
        ...first,
        id: 'message_1',
        content: [{ type: 'output_text', text: 'Beta', annotations: [], logprobs: [] }],
      };
      const finished = makeResponse({ status: terminal, output: [], output_text: '' });
      if (output === 'null') {
        Reflect.set(finished, 'output', null);
      } else if (output === 'missing') {
        Reflect.deleteProperty(finished, 'output');
      }
      const events: ResponseStreamEvent[] = [
        { type: 'response.created', sequence_number: 0, response: makeResponse() },
        { type: 'response.output_item.added', sequence_number: 1, output_index: 3, item: first },
        { type: 'response.output_item.added', sequence_number: 2, output_index: 7, item: second },
        { type: 'response.output_item.done', sequence_number: 3, output_index: 7, item: second },
        { type: 'response.output_item.done', sequence_number: 4, output_index: 3, item: first },
        { type: `response.${terminal}`, sequence_number: 5, response: finished },
      ];
      const client = new OpenAI({
        apiKey: 'local-test',
        fetch: async () =>
          new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
            headers: { 'content-type': 'text/event-stream' },
          }),
      });
      const stream =
        entrypoint === 'client'
          ? client.responses.stream({ model: '', input: 'read' })
          : ResponseStream.fromReadableStream(readableStreamFromEvents(events));
      let terminalText: string | undefined;
      stream.on('event', (event) => {
        if (event.type === `response.${terminal}` && 'response' in event) {
          terminalText = event.response.output_text;
        }
      });
      const final = await stream.finalResponse();
      const expected = output === 'empty' ? '' : 'AlphaBeta';
      expect(final.output_text).toBe(expected);
      expect(terminalText).toBe(expected);
      expect(final.output.map((item) => item.id)).toEqual(
        output === 'empty' ? [] : ['message_0', 'message_1'],
      );
    },
  );

  it.each(
    (['readable', 'client'] as const).flatMap((entrypoint) =>
      (['completed', 'failed', 'incomplete'] as const).map((terminal) => ({ entrypoint, terminal })),
    ),
  )(
    'keeps native outputs indexed through empty lifecycle snapshots ($entrypoint, $terminal)',
    async ({ entrypoint, terminal }) => {
      const first: APIResponse['output'][number] = {
        id: 'msg_first',
        type: 'message',
        role: 'assistant',
        status: 'in_progress',
        content: [{ type: 'output_text', text: 'first', annotations: [], logprobs: [] }],
      };
      const second: APIResponse['output'][number] = {
        id: 'msg_second',
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text: 'second', annotations: [], logprobs: [] }],
      };
      const progress = makeResponse({ status: 'in_progress', metadata: { current: 'yes' } });
      Reflect.deleteProperty(progress, 'output');
      Reflect.deleteProperty(progress, 'output_text');
      const finished = makeResponse({ status: terminal, output: [first, second] });
      if (terminal !== 'completed') {
        Reflect.deleteProperty(finished, 'output');
        Reflect.deleteProperty(finished, 'output_text');
      }
      const events: ResponseStreamEvent[] = [
        { type: 'response.created', sequence_number: 0, response: makeResponse() },
        { type: 'response.output_item.added', sequence_number: 1, output_index: 3, item: first },
        { type: 'response.output_item.added', sequence_number: 2, output_index: 7, item: second },
        { type: 'response.in_progress', sequence_number: 3, response: progress },
        {
          type: 'response.queued',
          sequence_number: 4,
          response: { ...progress, status: 'queued', output: [] },
        },
        { type: 'response.created', sequence_number: 5, response: progress },
        {
          type: 'response.output_text.delta',
          sequence_number: 6,
          output_index: 3,
          content_index: 0,
          item_id: 'msg_first',
          delta: '!',
          logprobs: [],
        },
        { type: `response.${terminal}`, sequence_number: 7, response: finished },
      ];
      const retain = vi.fn();
      const accumulate = responseAccumulator.accumulateResponseWithContext;
      vi.spyOn(responseAccumulator, 'accumulateResponseWithContext').mockImplementation(
        (event, snapshot, context, reject, prepare) => {
          const result = accumulate(event, snapshot, context, reject, prepare);
          if (event.sequence_number >= 3 && event.sequence_number <= 5) {
            retain(result === snapshot, result.output, result.metadata);
          }
          return result;
        },
      );
      const client = new OpenAI({
        apiKey: 'local-test',
        fetch: async () =>
          new Response(
            events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''),
            {
              headers: { 'content-type': 'text/event-stream' },
            },
          ),
      });
      const stream =
        entrypoint === 'client'
          ? client.responses.stream({ model: '', input: 'read' })
          : ResponseStream.fromReadableStream(readableStreamFromEvents(events));
      const deltas: string[] = [];
      stream.on('response.output_text.delta', (event) => deltas.push(event.snapshot));
      stream.on('event', (event) => {
        if (event.sequence_number >= 3 && event.sequence_number <= 5 && 'response' in event) {
          expect(event.response.output).toEqual([]);
          event.response.output.push(second);
          event.response.metadata = { consumer: 'changed' };
        }
      });
      try {
        const final = await stream.finalResponse();
        expect(final).toMatchObject({ status: terminal });
        expect(final.output.map((item) => item.id)).toEqual(['msg_first', 'msg_second']);
        if (terminal !== 'completed') {
          expect(final.output_text).toBe('first!second');
        }
        expect(deltas).toEqual(['first!']);
        expect(retain).toHaveBeenCalledTimes(3);
        for (const [same, output, metadata] of retain.mock.calls) {
          expect(same).toBe(true);
          expect(output).toHaveLength(2);
          expect(metadata).toEqual({ current: 'yes' });
        }
      } finally {
        vi.restoreAllMocks();
      }
    },
  );
  it.each([false, true])(
    'eager dispatch reads the item accumulated by a native stream (changed final=%s)',
    async (changedFinal) => {
      const original: APIResponse['output'][number] = {
        type: 'function_call',
        id: 'fc_one',
        call_id: 'call_one',
        name: 'record',
        arguments: '{"value":"original"}',
        status: 'completed',
      };
      const changed = { ...original, arguments: '{"value":"changed"}' };
      const message: APIResponse['output'][number] = {
        type: 'message',
        id: 'msg_done',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text: 'done', annotations: [], logprobs: [] }],
      };
      const readItem = vi.fn(() => (readItem.mock.calls.length === 1 ? original : changed));
      const readIndex = vi.fn(() => (readIndex.mock.calls.length === 1 ? 99 : 0));
      const execute = vi.fn(() => 'recorded');
      let request = 0;
      const client = new OpenAI({ apiKey: 'test-key' });
      const rawTransport = {
        controller: new AbortController(),
        async *[Symbol.asyncIterator]() {
          const first = request++ === 0;
          yield { type: 'response.created', sequence_number: 0, response: makeResponse() };
          if (first) {
            yield {
              type: 'response.output_item.added',
              sequence_number: 1,
              output_index: 99,
              item: original,
            };
            yield {
              type: 'response.output_item.done',
              sequence_number: 2,
              get output_index() {
                return readIndex();
              },
              get item() {
                return readItem();
              },
            };
          } else {
            yield { type: 'response.output_item.added', sequence_number: 1, output_index: 0, item: message };
            yield { type: 'response.output_item.done', sequence_number: 2, output_index: 0, item: message };
          }
          yield {
            type: 'response.completed',
            sequence_number: 3,
            response: makeResponse({
              status: 'completed',
              output: first ? [changedFinal ? changed : original] : [message],
            }),
          };
        },
      };
      vi.spyOn(client.responses, 'create').mockImplementation(
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- SAFETY: This native stream test implements the responses.create transport contract only.
        () => rawTransport as unknown as ReturnType<OpenAI['responses']['create']>,
      );
      const runner = new ResponsesToolRunner({
        functions: [{ tool: { type: 'function', name: 'record', parameters: {}, strict: false }, execute }],
        earlyExecution: { functions: ['record'] },
      });
      const observed: { index: number; arguments: string }[] = [];
      const run = runner.run(
        client,
        { model: '', input: 'record' },
        {
          stream: true,
          eager: true,
          onEvent: async (event) => {
            await Promise.resolve();
            if (event.type === 'response.output_item.done' && event.item.type === 'function_call') {
              observed.push({ index: event.output_index, arguments: event.item.arguments });
            }
          },
        },
      );
      if (changedFinal) {
        await expect(run).rejects.toThrow();
        expect(execute).not.toHaveBeenCalled();
      } else {
        await expect(run).resolves.toMatchObject({ status: 'completed' });
        expect(execute).toHaveBeenCalledWith({ value: 'original' });
        expect(execute).toHaveBeenCalledTimes(1);
      }
      expect(observed).toEqual([{ index: 99, arguments: '{"value":"original"}' }]);
      expect(readItem).toHaveBeenCalledTimes(1);
      expect(readIndex).toHaveBeenCalledTimes(1);
    },
  );

  it('uses one captured lifecycle response for completion validation and accumulation', async () => {
    const item = { id: 'cmp_123', type: 'compaction', encrypted_content: '' } as const;
    const full = makeResponse({ status: 'completed', output: [item] });
    const readResponse = vi.fn(() => (readResponse.mock.calls.length === 1 ? full : makeResponse()));
    const completion: ResponseStreamEvent = {
      type: 'response.completed',
      sequence_number: 2,
      get response() {
        return readResponse();
      },
    };
    const transport = {
      controller: new AbortController(),
      async *[Symbol.asyncIterator]() {
        yield { type: 'response.created', sequence_number: 0, response: makeResponse() };
        yield { type: 'response.output_item.added', sequence_number: 1, output_index: 99, item };
        yield completion;
      },
    };
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- SAFETY: Only responses.create is used by this controlled stream transport.
    const client = { responses: { create: vi.fn(async () => transport) } } as unknown as OpenAI;
    const stream = ResponseStream.createResponse(client, { model: '', input: 'read' });
    const completed = vi.fn();
    stream.on('response.completed', completed);
    const final = await stream.finalResponse();
    expect(readResponse).toHaveBeenCalledTimes(1);
    expect(final.output).toEqual([item]);
    expect(completed).toHaveBeenCalledWith(
      expect.objectContaining({
        response: expect.objectContaining({ output: [item] }),
      }),
    );
  });

  it.each([
    { type: 'response.created', output: 'missing', id: 'changed' },
    { type: 'response.queued', output: 'null', id: 'changed' },
    { type: 'response.in_progress', output: 'supplied', id: 'changed' },
    { type: 'response.failed', output: 'null', id: 'null' },
    { type: 'response.incomplete', output: 'missing', id: 'missing' },
    { type: 'response.completed', output: 'missing', id: 'changed' },
    { type: 'response.completed', output: 'null', id: 'changed' },
    { type: 'response.completed', output: 'supplied', id: 'changed' },
  ] as const)(
    'refuses a foreign response at $type with $output output and $id id',
    async ({ type, output, id }) => {
      const item = {
        id: 'fc_identity',
        type: 'function_call',
        call_id: 'call_identity',
        name: 'lookup',
        arguments: '{}',
        status: 'completed',
      } as const;
      const replacement = makeResponse({ id: 'resp_other', status: 'completed', output: [item] });
      if (output === 'missing') {
        Reflect.deleteProperty(replacement, 'output');
      }
      if (output === 'null') {
        Reflect.set(replacement, 'output', null);
      }
      if (id === 'missing') {
        Reflect.deleteProperty(replacement, 'id');
      }
      if (id === 'null') {
        Reflect.set(replacement, 'id', null);
      }
      const events: ResponseStreamEvent[] = [
        { type: 'response.created', sequence_number: 0, response: makeResponse() },
        { type: 'response.output_item.added', sequence_number: 1, output_index: 3, item },
        { type: 'response.output_item.done', sequence_number: 2, output_index: 3, item },
        { type, sequence_number: 3, response: replacement },
      ];
      const stream = ResponseStream.fromReadableStream(readableStreamFromEvents(events));
      const emitted: ResponseStreamEvent[] = [];
      stream.on('event', (event) => emitted.push(event));
      await expect(stream.finalResponse()).rejects.toThrow('Lifecycle response identity changed');
      expect(emitted.map((event) => event.sequence_number)).toEqual([0, 1, 2]);
    },
  );

  it.each([0, 2])('forwards %i compaction progress events over SSE', async (count) => {
    const item = { id: 'cmp_123', type: 'compaction', encrypted_content: '' } as const;
    const completed = { ...item, encrypted_content: 'encrypted-test-summary' };
    const progress = Array.from({ length: count }, (_, index) => ({
      type: 'response.compaction.compacting' as const,
      sequence_number: index + 2,
      output_index: 0,
      item_id: item.id,
    }));
    const events: ResponseStreamEvent[] = [
      { type: 'response.created', sequence_number: 0, response: makeResponse() },
      { type: 'response.output_item.added', sequence_number: 1, output_index: 0, item },
      ...progress,
      { type: 'response.output_item.done', sequence_number: count + 2, output_index: 0, item: completed },
      {
        type: 'response.completed',
        sequence_number: count + 3,
        response: makeResponse({ status: 'completed', output: [completed] }),
      },
    ];
    const client = new OpenAI({
      apiKey: 'test-key',
      fetch: async () =>
        new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
          headers: { 'content-type': 'text/event-stream' },
        }),
    });
    const stream = client.responses.stream({ model: 'test-model', input: [{ type: 'compaction_trigger' }] });
    const named = vi.fn();
    const generic = vi.fn();
    stream.on('response.compaction.compacting', named);
    stream.on('event', generic);
    const received = [];
    for await (const event of stream) {
      received.push(event);
    }
    expect(received).toEqual(events);
    expect(named.mock.calls).toEqual(progress.map((event) => [event]));
    expect(generic.mock.calls).toEqual(events.map((event) => [event]));
    const final = await stream.finalResponse();
    expect(final.output).toEqual([completed]);
  });

  it.each(['on', 'once'] as const)('preserves callback receivers for %s listeners', async (method) => {
    const events: ResponseStreamEvent[] = [
      { type: 'response.created', sequence_number: 0, response: makeResponse() },
      { type: 'response.completed', sequence_number: 1, response: makeResponse({ status: 'completed' }) },
    ];
    const stream = ResponseStream.fromReadableStream(readableStreamFromEvents(events));
    const unbound = vi.fn();
    const bound = vi.fn();
    const context = { name: 'caller-owned context' };

    stream[method]('event', unbound);
    stream[method]('event', bound.bind(context));
    await stream.done();

    const calls = (method === 'once' ? events.slice(0, 1) : events).map((event) => [event]);
    expect(bound.mock.calls).toEqual(calls);
    expect(bound.mock.contexts).toEqual(calls.map(() => context));
    expect(unbound.mock.calls).toEqual(calls);
    expect(unbound.mock.contexts).toHaveLength(calls.length);
    expect(unbound.mock.contexts.every((receiver) => receiver === undefined)).toBe(true);
  });

  it('replays prior events when resuming by ID so snapshots stay complete', async () => {
    const requests: string[] = [];
    const response = {
      id: 'resp_123',
      object: 'response',
      created_at: 0,
      model: 'gpt-4o',
      output: [],
      error: null,
      incomplete_details: null,
      instructions: null,
      metadata: null,
      parallel_tool_calls: false,
      temperature: null,
      tools: [],
      top_p: null,
      status: 'completed',
      usage: null,
    };
    const events = [
      {
        type: 'response.created',
        sequence_number: 0,
        response: { ...response, status: 'in_progress' },
      },
      {
        type: 'response.output_item.added',
        sequence_number: 1,
        output_index: 0,
        item: {
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          status: 'in_progress',
          content: [],
        },
      },
      {
        type: 'response.output_item.done',
        sequence_number: 2,
        output_index: 0,
        item: {
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          status: 'completed',
          content: [],
        },
      },
      { type: 'response.completed', sequence_number: 3, response: { ...response, output: null } },
    ];
    const openai = new OpenAI({
      apiKey: 'My API Key',
      baseURL: 'https://api.openai.com/v1',
      fetch: async (url) => {
        const requestURL = String(url);
        requests.push(requestURL);
        // Match the API's cursor behavior: forwarding `starting_after` omits the prefix needed
        // by the accumulator, while omitting it replays the complete event sequence.
        const streamEvents = requestURL.includes('starting_after=') ? events.slice(1) : events;
        const body = `${streamEvents
          .map((event) => `data: ${JSON.stringify(event)}`)
          .join('\n\n')}\n\ndata: [DONE]\n\n`;
        return new Response(body, {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        });
      },
    });

    const emittedEvents: number[] = [];
    const stream = openai.responses
      .stream({ response_id: 'resp_123', starting_after: 0 })
      .on('event', (event) => emittedEvents.push(event.sequence_number));
    const final = await stream.finalResponse();

    expect(requests).toEqual(['https://api.openai.com/v1/responses/resp_123?stream=true']);
    expect(emittedEvents).toEqual([1, 2, 3]);
    expect(final.id).toBe('resp_123');
  });

  it.each(
    (['readable', 'client'] as const).flatMap((entrypoint) =>
      (['none', 'raw', 'typed', 'both', 'reentrant'] as const).map((listeners) => ({
        entrypoint,
        listeners,
      })),
    ),
  )(
    'clones only observable JSON deltas with $listeners listeners ($entrypoint)',
    async ({ entrypoint, listeners }) => {
      const events: ResponseStreamEvent[] = [
        {
          type: 'response.created',
          sequence_number: 0,
          response: makeResponse({
            output: [
              {
                id: 'msg_1',
                type: 'message',
                role: 'assistant',
                status: 'in_progress',
                content: [{ type: 'output_text', text: '', annotations: [] }],
              },
            ],
          }),
        },
        {
          type: 'response.output_text.delta',
          sequence_number: 1,
          item_id: 'msg_1',
          output_index: 0,
          content_index: 0,
          delta: 'abc',
          logprobs: [],
        },
      ];
      const stream =
        entrypoint === 'client'
          ? new OpenAI({
              apiKey: 'local-test',
              fetch: async () =>
                new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
                  headers: { 'content-type': 'text/event-stream' },
                }),
            }).responses.stream({ model: 'test', input: 'read' })
          : ResponseStream.fromReadableStream(readableStreamFromEvents(events));
      const typed = vi.fn();
      const raw = vi.fn();
      if (listeners === 'both' || listeners === 'typed') {
        stream.on('response.output_text.delta', typed);
      }
      if (listeners === 'both' || listeners === 'raw' || listeners === 'reentrant') {
        stream.on('event', (event) => {
          if (event.type === 'response.output_text.delta') {
            raw(event);
            event.delta = 'modified';
            if (listeners === 'reentrant') {
              stream.once('response.output_text.delta', typed);
            }
          }
        });
      }
      const clone = vi.spyOn(globalThis, 'structuredClone');
      try {
        const final = await stream.finalResponse();
        expect(final.output_text).toBe('abc');
        const wantsTyped = listeners !== 'none' && listeners !== 'raw';
        const wantsRaw = listeners !== 'none' && listeners !== 'typed';
        expect(typed).toHaveBeenCalledTimes(Number(wantsTyped));
        expect(raw).toHaveBeenCalledTimes(Number(wantsRaw));
        if (wantsTyped) {
          expect(typed).toHaveBeenCalledWith(expect.objectContaining({ delta: 'abc', snapshot: 'abc' }));
        }
        const deltas = clone.mock.calls.filter(
          ([value]) =>
            value !== null &&
            typeof value === 'object' &&
            'type' in value &&
            value.type === 'response.output_text.delta',
        );
        expect(deltas).toHaveLength(Number(wantsTyped) + Number(wantsRaw));
      } finally {
        clone.mockRestore();
      }
    },
  );

  it('creates a response stream from a readable stream', async () => {
    const events: ResponseStreamEvent[] = [
      {
        type: 'response.created',
        sequence_number: 0,
        response: makeResponse(),
      },
      {
        type: 'response.output_item.added',
        sequence_number: 1,
        output_index: 0,
        item: {
          id: 'msg_123',
          type: 'message',
          role: 'assistant',
          status: 'in_progress',
          content: [],
        },
      },
      {
        type: 'response.content_part.added',
        sequence_number: 2,
        item_id: 'msg_123',
        output_index: 0,
        content_index: 0,
        part: {
          type: 'output_text',
          annotations: [],
          text: '',
        },
      },
      {
        type: 'response.output_text.delta',
        sequence_number: 3,
        item_id: 'msg_123',
        output_index: 0,
        content_index: 0,
        delta: 'Hello world',
        logprobs: [],
      },
      {
        type: 'response.completed',
        sequence_number: 4,
        response: makeResponse({
          status: 'completed',
          output_text: 'Hello world',
          output: [
            {
              id: 'msg_123',
              type: 'message',
              role: 'assistant',
              status: 'completed',
              content: [{ type: 'output_text', annotations: [], text: 'Hello world' }],
            },
          ],
        }),
      },
    ];
    const snapshots: string[] = [];
    const stream = ResponseStream.fromReadableStream(readableStreamFromEvents(events)).on(
      'response.output_text.delta',
      (event) => snapshots.push(event.snapshot),
    );
    const emittedEvents: ResponseStreamEvent[] = [];

    for await (const event of stream) {
      emittedEvents.push(event);
    }

    const final = await stream.finalResponse();

    expect(emittedEvents).toEqual(events);
    expect(snapshots).toEqual(['Hello world']);
    expect(final.output_text).toBe('Hello world');
    expect(final.output[0]).toMatchObject({
      type: 'message',
      content: [{ type: 'output_text', text: 'Hello world' }],
    });
  });

  it.each([
    { field: 'output_index', mutation: 'changes' },
    { field: 'content_index', mutation: 'changes' },
    { field: 'output_index', mutation: 'deletes' },
    { field: 'content_index', mutation: 'deletes' },
    { field: 'output_index', mutation: 'hides' },
    { field: 'content_index', mutation: 'hides' },
  ] as const)(
    'dispatches the originally validated text route when a raw listener $mutation $field',
    async ({ field, mutation }) => {
      const output: APIResponse['output'] = [
        {
          id: 'msg_first',
          type: 'message',
          role: 'assistant',
          status: 'in_progress',
          content: [
            { type: 'output_text', annotations: [], text: 'first' },
            { type: 'output_text', annotations: [], text: 'second' },
          ],
        },
        {
          id: 'msg_other',
          type: 'message',
          role: 'assistant',
          status: 'in_progress',
          content: [{ type: 'output_text', annotations: [], text: 'foreign' }],
        },
      ];
      const events: ResponseStreamEvent[] = [
        {
          type: 'response.created',
          sequence_number: 0,
          response: makeResponse({ output, output_text: 'firstsecondforeign' }),
        },
        {
          type: 'response.output_text.delta',
          sequence_number: 1,
          item_id: 'msg_first',
          output_index: 0,
          content_index: 0,
          delta: '!',
          logprobs: [],
        },
      ];
      const emitted = vi.fn();
      const raw: ResponseStreamEvent[] = [];
      const stream = ResponseStream.fromReadableStream(readableStreamFromEvents(events));
      stream.on('event', (event) => {
        raw.push(event);
        if (event.type === 'response.output_text.delta') {
          if (mutation === 'deletes') {
            Reflect.deleteProperty(event, field);
          } else if (mutation === 'hides') {
            Object.defineProperty(event, field, { configurable: true, enumerable: false, value: 1 });
          } else {
            event[field] = 1;
          }
        }
      });
      stream.on('response.output_text.delta', emitted);

      await expect(stream.finalResponse()).resolves.toBeDefined();

      expect(raw[1]).toBeDefined();
      expect(emitted).toHaveBeenCalledTimes(1);
      expect(emitted).toHaveBeenCalledWith(
        expect.objectContaining({
          output_index: 0,
          content_index: 0,
          snapshot: 'first!',
        }),
      );
    },
  );

  it('dispatches validated function-call routes even when raw listeners alter their identities', async () => {
    const output: APIResponse['output'] = [
      {
        id: 'function_first',
        type: 'function_call',
        call_id: 'call_first',
        name: 'first',
        arguments: '{"first":',
        status: 'in_progress',
      },
      {
        id: 'function_other',
        type: 'function_call',
        call_id: 'call_other',
        name: 'other',
        arguments: '{"other":',
        status: 'in_progress',
      },
    ];
    const events: ResponseStreamEvent[] = [
      { type: 'response.created', sequence_number: 0, response: makeResponse({ output }) },
      {
        type: 'response.function_call_arguments.delta',
        sequence_number: 1,
        item_id: 'function_first',
        output_index: 0,
        delta: 'true}',
      },
    ];
    const emitted = vi.fn();
    const stream = ResponseStream.fromReadableStream(readableStreamFromEvents(events));
    stream.on('event', (event) => {
      if (event.type === 'response.function_call_arguments.delta') {
        event.output_index = 1;
        event.item_id = 'function_other';
      }
    });
    stream.on('response.function_call_arguments.delta', emitted);

    await expect(stream.finalResponse()).resolves.toBeDefined();

    expect(emitted).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'response.function_call_arguments.delta',
        item_id: 'function_first',
        output_index: 0,
        snapshot: '{"first":true}',
      }),
    );
  });

  it.each([true, false])(
    'captures a custom-transport routing accessor once (enumerable=%s)',
    async (enumerable) => {
      const output: APIResponse['output'] = [
        {
          id: 'msg_first',
          type: 'message',
          role: 'assistant',
          status: 'in_progress',
          content: [{ type: 'output_text', annotations: [], text: 'first' }],
        },
        {
          id: 'msg_other',
          type: 'message',
          role: 'assistant',
          status: 'in_progress',
          content: [{ type: 'output_text', annotations: [], text: 'foreign' }],
        },
      ];
      const delta = {
        type: 'response.output_text.delta' as const,
        sequence_number: 1,
        item_id: 'msg_first',
        output_index: 0,
        content_index: 0,
        delta: '!',
        logprobs: [],
      };
      const readIndex = vi.fn(() => (readIndex.mock.calls.length === 1 ? 0 : 1));
      Object.defineProperties(delta, {
        type: { configurable: true, value: delta.type, enumerable },
        output_index: { configurable: true, enumerable, get: readIndex },
        hiddenTransportCallback: { value: () => 'implementation detail' },
      });
      const readType = vi.fn();
      const events: ResponseStreamEvent[] = [
        {
          type: 'response.created',
          sequence_number: 0,
          response: makeResponse({ output, output_text: 'firstforeign' }),
        },
        new Proxy(delta, {
          get(target, key, receiver) {
            if (key === 'type') {
              readType();
            }
            // oxlint-disable-next-line anti-slop/no-reflect-get -- Preserve the original transport accessor receiver.
            return Reflect.get(target, key, receiver);
          },
        }),
      ];
      const transport = {
        controller: new AbortController(),
        async *[Symbol.asyncIterator]() {
          yield* events;
        },
      };
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- SAFETY: The test client implements only responses.create to supply the controlled transport.
      const client = { responses: { create: vi.fn(async () => transport) } } as unknown as OpenAI;
      const stream = ResponseStream.createResponse(client, { model: 'gpt-test', input: 'route safely' });
      const emitted = vi.fn();
      const raw = vi.fn();
      stream.on('response.output_text.delta', emitted);
      stream.on('event', raw);

      await expect(stream.finalResponse()).resolves.toBeDefined();

      expect(readIndex).toHaveBeenCalledTimes(1);
      expect(readType).toHaveBeenCalledTimes(1);
      expect(raw).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'response.output_text.delta',
          output_index: 0,
          content_index: 0,
          delta: '!',
        }),
      );
      expect(emitted).toHaveBeenCalledWith(
        expect.objectContaining({ output_index: 0, content_index: 0, snapshot: 'first!' }),
      );
    },
  );

  describe.each(['SSE', 'serialized stream'])('%s shell output collections', (transport) => {
    function shellStream(commands: unknown, commandIndex: number, eventType: 'delta' | 'done') {
      const events = [
        {
          type: 'response.created',
          sequence_number: 0,
          response: {
            ...makeResponse(),
            output: [
              {
                id: 'sh_123',
                type: 'shell_call',
                call_id: 'call_123',
                status: 'in_progress',
                action: { commands },
              },
              {
                id: 'sho_123',
                type: 'shell_call_output',
                call_id: 'call_123',
                status: 'in_progress',
                output: [],
              },
            ],
          },
        },
        {
          type: `response.shell_call_output_content.${eventType}`,
          sequence_number: 1,
          item_id: 'sho_123',
          output_index: 1,
          command_index: commandIndex,
          ...(eventType === 'delta'
            ? { delta: { stdout: 'result' } }
            : { output: [{ stdout: 'result', stderr: '', outcome: { type: 'exit', exit_code: 0 } }] }),
        },
      ];
      if (transport === 'serialized stream') {
        const encoder = new TextEncoder();
        return ResponseStream.fromReadableStream(
          ReadableStreamFrom(events.map((event) => encoder.encode(`${JSON.stringify(event)}\n`))),
        );
      }
      const client = new OpenAI({
        apiKey: 'test-key',
        fetch: async () =>
          new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
            headers: { 'content-type': 'text/event-stream' },
          }),
      });
      return client.responses.stream({ model: 'gpt-4o', input: 'test' });
    }

    it.each(['delta', 'done'] as const)(
      'rejects an array-like command collection before %s',
      async (type) => {
        const stream = shellStream({ length: 4, 3: 'echo test' }, 3, type);
        const emitted = vi.fn();
        stream.on(`response.shell_call_output_content.${type}`, emitted);

        await expect(stream.finalResponse()).rejects.toThrow('missing command at index 3');
        expect(emitted).not.toHaveBeenCalled();
      },
    );

    it.each(['delta', 'done'] as const)('preserves large command arrays for %s', async (type) => {
      const commandIndex = 100_000;
      const stream = shellStream(
        Array.from({ length: commandIndex + 1 }, () => 'echo test'),
        commandIndex,
        type,
      );
      const response = await stream.finalResponse();
      const output = response.output[1];
      expect(output?.type).toBe('shell_call_output');
      if (output?.type === 'shell_call_output') {
        expect(output.output).toHaveLength(commandIndex + 1);
        expect(output.output[commandIndex]?.stdout).toBe('result');
      }
    });
  });

  it('replays hosted shell events, dispatches typed listeners, and preserves each command output', async () => {
    const events: ResponseStreamEvent[] = [
      {
        type: 'response.created',
        sequence_number: 0,
        response: makeResponse(),
      },
      {
        type: 'response.output_item.added',
        sequence_number: 1,
        output_index: 0,
        item: {
          id: 'sh_123',
          type: 'shell_call',
          call_id: 'call_123',
          environment: null,
          status: 'in_progress',
          action: { commands: [], timeout_ms: null, max_output_length: null },
        },
      },
      {
        type: 'response.shell_call_command.added',
        sequence_number: 2,
        output_index: 0,
        command_index: 0,
        command: '',
      },
      {
        type: 'response.shell_call_command.added',
        sequence_number: 3,
        output_index: 0,
        command_index: 1,
        command: '',
      },
      {
        type: 'response.shell_call_command.delta',
        sequence_number: 4,
        output_index: 0,
        command_index: 1,
        delta: 'echo second',
        obfuscation: 'padding',
      },
      {
        type: 'response.shell_call_command.delta',
        sequence_number: 5,
        output_index: 0,
        command_index: 0,
        delta: 'echo first draft',
      },
      {
        type: 'response.shell_call_command.done',
        sequence_number: 6,
        output_index: 0,
        command_index: 0,
        command: 'echo first',
      },
      {
        type: 'response.shell_call_command.done',
        sequence_number: 7,
        output_index: 0,
        command_index: 1,
        command: 'echo second',
      },
      {
        type: 'response.output_item.added',
        sequence_number: 8,
        output_index: 1,
        item: {
          id: 'sho_123',
          type: 'shell_call_output',
          call_id: 'call_123',
          status: 'in_progress',
          max_output_length: null,
          output: [],
        },
      },
      {
        type: 'response.shell_call_output_content.delta',
        sequence_number: 9,
        item_id: 'sho_123',
        output_index: 1,
        command_index: 1,
        delta: { stdout: 'second output' },
      },
      {
        type: 'response.shell_call_output_content.delta',
        sequence_number: 10,
        item_id: 'sho_123',
        output_index: 1,
        command_index: 0,
        delta: { stdout: 'first output', stderr: 'first warning' },
      },
      {
        type: 'response.shell_call_output_content.done',
        sequence_number: 11,
        item_id: 'sho_123',
        output_index: 1,
        command_index: 1,
        output: [{ stdout: 'second final', stderr: '', outcome: { type: 'timeout' } }],
      },
      {
        type: 'response.shell_call_output_content.done',
        sequence_number: 12,
        item_id: 'sho_123',
        output_index: 1,
        command_index: 0,
        output: [{ stdout: 'first final', stderr: 'final warning', outcome: { type: 'exit', exit_code: 7 } }],
      },
    ];
    const emittedTypes: ResponseStreamEvent['type'][] = [];
    const obfuscation: (string | undefined)[] = [];
    const stream = ResponseStream.fromReadableStream(readableStreamFromEvents(events))
      .on('response.shell_call_command.added', (event) => emittedTypes.push(event.type))
      .on('response.shell_call_command.delta', (event) => {
        emittedTypes.push(event.type);
        obfuscation.push(event.obfuscation);
      })
      .on('response.shell_call_command.done', (event) => emittedTypes.push(event.type))
      .on('response.shell_call_output_content.delta', (event) => emittedTypes.push(event.type))
      .on('response.shell_call_output_content.done', (event) => emittedTypes.push(event.type));

    const final = await stream.finalResponse();

    expect(emittedTypes).toEqual(
      events
        .filter((event) => event.type !== 'response.created' && event.type !== 'response.output_item.added')
        .map((event) => event.type),
    );
    expect(obfuscation).toEqual(['padding', undefined]);
    expect(final.output).toMatchObject([
      { type: 'shell_call', action: { commands: ['echo first', 'echo second'] } },
      {
        type: 'shell_call_output',
        output: [
          { stdout: 'first final', stderr: 'final warning', outcome: { type: 'exit', exit_code: 7 } },
          { stdout: 'second final', stderr: '', outcome: { type: 'timeout' } },
        ],
      },
    ]);
  });

  it.each(
    (
      [
        'response.shell_call_command.added',
        'response.shell_call_command.delta',
        'response.shell_call_command.done',
      ] as const
    ).flatMap((type) =>
      (['message', 'reasoning', 'shell_call_output'] as const).map((itemType) => ({ type, itemType })),
    ),
  )('rejects public $type targeting $itemType before any emission', async ({ type, itemType }) => {
    const outputByType: Record<typeof itemType, APIResponse['output'][number]> = {
      message: {
        id: 'msg_123',
        type: 'message',
        role: 'assistant',
        status: 'in_progress',
        content: [],
      },
      reasoning: { id: 'reasoning_123', type: 'reasoning', summary: [] },
      shell_call_output: {
        id: 'shell_output_123',
        type: 'shell_call_output',
        call_id: 'call_123',
        max_output_length: null,
        output: [],
        status: 'in_progress',
      },
    };
    const output = outputByType[itemType];
    const shellEvent: ResponseStreamEvent =
      type === 'response.shell_call_command.delta'
        ? { type, sequence_number: 1, output_index: 0, command_index: 0, delta: 'injected' }
        : { type, sequence_number: 1, output_index: 0, command_index: 0, command: 'injected' };
    const events: ResponseStreamEvent[] = [
      { type: 'response.created', sequence_number: 0, response: makeResponse({ output: [output] }) },
      shellEvent,
    ];
    const emitted = vi.fn();
    const rawEvents: string[] = [];
    const stream = ResponseStream.fromReadableStream(readableStreamFromEvents(events));
    stream.on(type, emitted).on('event', (event) => rawEvents.push(event.type));

    await expect(stream.finalResponse()).rejects.toThrow(
      `expected output item type 'shell_call', got '${itemType}'`,
    );
    expect(emitted).not.toHaveBeenCalled();
    expect(rawEvents).toEqual(['response.created']);
  });

  it('converts an error event into an APIError', async () => {
    const events: ResponseStreamEvent[] = [
      {
        type: 'response.created',
        sequence_number: 0,
        response: makeResponse(),
      },
      {
        type: 'error',
        sequence_number: 1,
        code: 'server_error',
        message: 'The server had an error while processing your request.',
        param: null,
      },
    ];
    const stream = ResponseStream.fromReadableStream(readableStreamFromEvents(events));
    const listenerErrors: OpenAIError[] = [];
    stream.on('error', (error) => listenerErrors.push(error));

    // oxlint-disable-next-line promise/prefer-catch -- Keep fulfillment and rejection outcomes separate, including callback failures and settlement timing.
    const rejection = await stream.finalResponse().then(
      () => {
        throw new Error('expected finalResponse() to reject');
      },
      (error: unknown) => error,
    );

    expect(rejection).toBeInstanceOf(OpenAIError);
    expect(rejection).toBeInstanceOf(APIError);
    // SAFETY: The preceding instance assertion establishes the error class; inspect its diagnostic fields and optional cause without changing the captured rejection.
    expect((rejection as APIError).message).toBe('The server had an error while processing your request.');
    // SAFETY: The preceding instance assertion establishes the error class; inspect its diagnostic fields and optional cause without changing the captured rejection.
    expect((rejection as APIError).code).toBe('server_error');
    // `.on('error')` must observe the converted error, not the raw stream frame.
    expect(listenerErrors).toHaveLength(1);
    expect(listenerErrors[0]).toBe(rejection);
  });

  it('converts an initial error event into an APIError', async () => {
    const event = {
      type: 'error',
      sequence_number: 0,
      code: 'server_error',
      message: 'The server had an error before creating a response.',
      param: 'input',
    } satisfies ResponseStreamEvent;
    const stream = ResponseStream.fromReadableStream(readableStreamFromEvents([event]));

    // oxlint-disable-next-line promise/prefer-catch -- Keep fulfillment and rejection outcomes separate, including callback failures and settlement timing.
    const rejection = await stream.finalResponse().then(
      () => {
        throw new Error('expected finalResponse() to reject');
      },
      (error: unknown) => error,
    );

    expect(rejection).toBeInstanceOf(APIError);
    expect(rejection).toMatchObject({
      message: 'The server had an error before creating a response.',
      code: 'server_error',
      param: 'input',
    });
  });

  it.each([false, true])(
    'preserves nested provider errors after a response was created: %s',
    async (createdFirst) => {
      const created = {
        type: 'response.created',
        sequence_number: 0,
        response: makeResponse(),
      } satisfies ResponseStreamEvent;
      const payload = {
        type: 'invalid_request_error',
        code: 'rate_limit_exceeded',
        message: 'The provider rejected the streamed response.',
        param: 'input',
        headers: { 'retry-after': '300' },
      };
      const error = {
        type: 'error',
        sequence_number: createdFirst ? 1 : 0,
        error: payload,
      };
      const events = createdFirst ? [created, error] : [error];
      const readable = ReadableStreamFrom(
        events.map((event) => new TextEncoder().encode(`${JSON.stringify(event)}\n`)),
      );
      const stream = ResponseStream.fromReadableStream(readable);
      const emittedEvents: ResponseStreamEvent[] = [];
      const emittedErrors: OpenAIError[] = [];
      stream.on('event', (event) => emittedEvents.push(event));
      stream.on('error', (streamError) => emittedErrors.push(streamError));

      // oxlint-disable-next-line promise/prefer-catch -- Keep fulfillment and rejection outcomes separate, including callback failures and settlement timing.
      const rejection = await stream.finalResponse().then(
        () => {
          throw new Error('expected finalResponse() to reject');
        },
        (streamError: unknown) => streamError,
      );

      expect(rejection).toBeInstanceOf(APIError);
      expect(rejection).toMatchObject({
        message: payload.message,
        code: payload.code,
        param: payload.param,
        type: payload.type,
        error: payload,
        status: undefined,
        headers: undefined,
      });
      expect(emittedErrors).toEqual([rejection]);
      expect(emittedEvents).toEqual(createdFirst ? [created] : []);
    },
  );

  it('propagates real nested SSE errors to a delayed async iterator', async () => {
    const encoder = new TextEncoder();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({
      start(readableController) {
        controller = readableController;
      },
    });
    const created = {
      type: 'response.created',
      sequence_number: 0,
      response: makeResponse(),
    } satisfies ResponseStreamEvent;
    const payload = {
      type: 'invalid_request_error',
      code: 'rate_limit_exceeded',
      message: 'The model is currently over capacity.',
      param: 'input',
      headers: { 'retry-after': '300' },
    };
    const error = { type: 'error', sequence_number: 1, error: payload };
    const openai = new OpenAI({
      apiKey: 'My API Key',
      fetch: async () =>
        new Response(readable, {
          status: 200,
          headers: { 'content-type': 'text/event-stream', 'x-request-id': 'req_nested_stream' },
        }),
    });
    const stream = openai.responses.stream({ model: 'gpt-4o', input: 'Hello' });
    const errorEmitted = stream.emitted('error');
    const received: ResponseStreamEvent[] = [];
    let resolveCreatedRead!: () => void;
    const createdRead = new Promise<void>((resolve) => {
      resolveCreatedRead = resolve;
    });
    let releaseCreatedRead!: () => void;
    const createdReadReleased = new Promise<void>((resolve) => {
      releaseCreatedRead = resolve;
    });
    const consuming = (async () => {
      for await (const event of stream) {
        received.push(event);
        resolveCreatedRead();
        await createdReadReleased;
      }
    })();

    controller.enqueue(encoder.encode(`event: response.created\ndata: ${JSON.stringify(created)}\n\n`));
    await createdRead;
    controller.enqueue(encoder.encode(`event: error\ndata: ${JSON.stringify(error)}\n\n`));
    const emittedError = await errorEmitted;
    releaseCreatedRead();

    await expect(consuming).rejects.toBe(emittedError);
    expect(emittedError).toBeInstanceOf(APIError);
    expect(emittedError).toMatchObject({
      message: payload.message,
      code: payload.code,
      param: payload.param,
      type: payload.type,
      requestID: 'req_nested_stream',
      error: payload,
    });
    expect(received).toEqual([created]);
  });

  it('converts documented flat SSE error events before accumulating them', async () => {
    const created = {
      type: 'response.created',
      sequence_number: 0,
      response: makeResponse(),
    } satisfies ResponseStreamEvent;
    const error = {
      type: 'error',
      sequence_number: 1,
      code: 'provider_error',
      message: 'The provider returned a documented flat error.',
      param: 'model',
    } satisfies ResponseStreamEvent;
    const openai = new OpenAI({
      apiKey: 'My API Key',
      fetch: async () =>
        new Response([created, error].map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        }),
    });
    const stream = openai.responses.stream({ model: 'gpt-4o', input: 'Hello' });
    const received: ResponseStreamEvent[] = [];
    stream.on('event', (event) => received.push(event));

    await expect(stream.finalResponse()).rejects.toMatchObject({
      message: error.message,
      code: error.code,
      param: error.param,
    });
    expect(received).toEqual([created]);
  });

  it('rejects async iteration when an error event arrives with no pending read', async () => {
    const encoder = new TextEncoder();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({
      start(readableController) {
        controller = readableController;
      },
    });
    const created = {
      type: 'response.created',
      sequence_number: 0,
      response: makeResponse(),
    } satisfies ResponseStreamEvent;
    const error = {
      type: 'error',
      sequence_number: 1,
      code: 'server_error',
      message: 'The server had an error while streaming a response.',
      param: null,
    } satisfies ResponseStreamEvent;
    let resolveCreatedRead!: () => void;
    const createdRead = new Promise<void>((resolve) => {
      resolveCreatedRead = resolve;
    });
    let releaseCreatedRead!: () => void;
    const createdReadReleased = new Promise<void>((resolve) => {
      releaseCreatedRead = resolve;
    });
    const stream = ResponseStream.fromReadableStream(readable);
    const errorEmitted = stream.emitted('error');
    const received: ResponseStreamEvent[] = [];
    const consuming = (async () => {
      for await (const event of stream) {
        received.push(event);
        resolveCreatedRead();
        await createdReadReleased;
      }
    })();

    controller.enqueue(encoder.encode(JSON.stringify(created) + '\n'));
    await createdRead;
    controller.enqueue(encoder.encode(JSON.stringify(error) + '\n'));
    controller.close();
    const emittedError = await errorEmitted;
    releaseCreatedRead();

    await expect(consuming).rejects.toBe(emittedError);
    expect(emittedError).toBeInstanceOf(APIError);
    expect(emittedError).toMatchObject({
      message: 'The server had an error while streaming a response.',
      code: 'server_error',
      param: null,
    });
    expect(received).toEqual([created]);
  });

  it('drains queued response events before surfacing a nested stream error', async () => {
    const created = {
      type: 'response.created',
      sequence_number: 0,
      response: makeResponse(),
    } satisfies ResponseStreamEvent;
    const inProgress = {
      type: 'response.in_progress',
      sequence_number: 1,
      response: makeResponse(),
    } satisfies ResponseStreamEvent;
    const payload = {
      type: 'server_error',
      code: 'server_error',
      message: 'The response failed after queued events.',
      param: null,
    };
    const error = { type: 'error', sequence_number: 2, error: payload };
    const readable = ReadableStreamFrom(
      [created, inProgress, error].map((event) => new TextEncoder().encode(`${JSON.stringify(event)}\n`)),
    );
    const stream = ResponseStream.fromReadableStream(readable);
    const iterator = stream[Symbol.asyncIterator]();
    const errorEmitted = stream.emitted('error');
    const emittedError = await errorEmitted;

    await expect(iterator.next()).resolves.toEqual({ value: created, done: false });
    await expect(iterator.next()).resolves.toEqual({ value: inProgress, done: false });
    await expect(iterator.next()).rejects.toBe(emittedError);
    await expect(iterator.next()).resolves.toEqual({ value: undefined, done: true });
  });

  it('finishes immediately when iteration begins after the stream has ended', async () => {
    const created = {
      type: 'response.created',
      sequence_number: 0,
      response: makeResponse(),
    } satisfies ResponseStreamEvent;
    const stream = ResponseStream.fromReadableStream(readableStreamFromEvents([created]));

    await stream.finalResponse();

    await expect(stream[Symbol.asyncIterator]().next()).resolves.toEqual({ value: undefined, done: true });
  });

  it.each([
    'response.created',
    'response.queued',
    'response.in_progress',
    'response.completed',
    'response.failed',
    'response.incomplete',
  ] as const)('rejects a nonobject %s response instead of fabricating an empty one', async (type) => {
    const events: ResponseStreamEvent[] = [];
    if (type !== 'response.created') {
      events.push({ type: 'response.created', sequence_number: 0, response: makeResponse() });
    }
    // @ts-expect-error Simulate malformed provider JSON at the public replay boundary.
    events.push({ type, sequence_number: 1, response: null });
    const stream = ResponseStream.fromReadableStream(readableStreamFromEvents(events));
    await expect(stream.finalResponse()).rejects.toBeInstanceOf(OpenAIError);
  });

  it.each([{ response: false }, { response: 42 }, { response: 'malformed' }, { response: [] }])(
    'rejects nonrecord created response value $response',
    async ({ response }) => {
      const events: ResponseStreamEvent[] = [
        // @ts-expect-error Simulate invalid scalar or array JSON at the public replay boundary.
        { type: 'response.created', sequence_number: 0, response },
      ];
      const stream = ResponseStream.fromReadableStream(readableStreamFromEvents(events));
      await expect(stream.finalResponse()).rejects.toBeInstanceOf(OpenAIError);
    },
  );

  it('preserves failed response snapshots when no separate error event is sent', async () => {
    const created = {
      type: 'response.created',
      sequence_number: 0,
      response: makeResponse(),
    } satisfies ResponseStreamEvent;
    const failed = {
      type: 'response.failed',
      sequence_number: 1,
      response: makeResponse({
        status: 'failed',
        error: { code: 'server_error', message: 'The response failed.' },
      }),
    } satisfies ResponseStreamEvent;
    const stream = ResponseStream.fromReadableStream(readableStreamFromEvents([created, failed]));
    const received: ResponseStreamEvent[] = [];

    for await (const event of stream) {
      received.push(event);
    }

    await expect(stream.finalResponse()).resolves.toMatchObject({
      status: 'failed',
      error: { code: 'server_error', message: 'The response failed.' },
    });
    expect(received).toEqual([created, failed]);
  });

  it('cancels a stalled readable stream when iteration stops early', async () => {
    const encoder = new TextEncoder();
    const created = {
      type: 'response.created',
      sequence_number: 0,
      response: makeResponse(),
    } satisfies ResponseStreamEvent;
    let resolvePullStarted!: () => void;
    const pullStarted = new Promise<void>((resolve) => {
      resolvePullStarted = resolve;
    });
    let resolveCancelled!: () => void;
    const cancelled = new Promise<void>((resolve) => {
      resolveCancelled = resolve;
    });
    const cancel = vi.fn(() => resolveCancelled());
    let pulls = 0;
    const readable = new ReadableStream({
      pull(controller) {
        if (pulls++ === 0) {
          controller.enqueue(encoder.encode(`${JSON.stringify(created)}\n`));
          return;
        }

        resolvePullStarted();
        return new Promise<void>(() => {});
      },
      cancel,
    });
    const stream = ResponseStream.fromReadableStream(readable);
    const aborted = new Promise<void>((resolve) => {
      stream.once('abort', () => resolve());
    });

    const iterator = stream[Symbol.asyncIterator]();
    await expect(iterator.next()).resolves.toEqual({ value: created, done: false });
    await pullStarted;
    await iterator.return?.();

    await cancelled;
    await aborted;
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(stream.aborted).toBe(true);
  }, 5000);

  it('cancels a stalled readable stream when aborted', async () => {
    const encoder = new TextEncoder();
    const created = {
      type: 'response.created',
      sequence_number: 0,
      response: makeResponse(),
    } satisfies ResponseStreamEvent;

    let resolvePullStarted!: () => void;
    const pullStarted = new Promise<void>((resolve) => {
      resolvePullStarted = resolve;
    });
    let resolveCancelled!: () => void;
    const cancelled = new Promise<void>((resolve) => {
      resolveCancelled = resolve;
    });
    const cancel = vi.fn(() => resolveCancelled());
    let pulls = 0;
    const readable = new ReadableStream({
      pull(controller) {
        if (pulls++ === 0) {
          controller.enqueue(encoder.encode(`${JSON.stringify(created)}\n`));
          return;
        }

        resolvePullStarted();
        return new Promise<void>(() => {});
      },
      cancel,
    });
    const stream = ResponseStream.fromReadableStream(readable);

    await stream.emitted('response.created');
    await pullStarted;

    const done = expect(stream.done()).rejects.toThrow(APIUserAbortError);
    stream.abort();

    await cancelled;
    await done;
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(stream.aborted).toBe(true);
  }, 5000);

  it('standard text works', async () => {
    const deltas: string[] = [];

    const request = await makeStreamSnapshotRequest((openai) =>
      openai.responses.stream({
        model: 'gpt-4o-2024-08-06',
        input: 'Say hello world',
      }),
    );
    const stream = request.on('response.output_text.delta', (e) => {
      deltas.push(e.snapshot);
    });

    const final = await stream.finalResponse();
    // The raw stream omits the SDK-only `output_text` convenience field.
    expect(final.output_text).toBe('Hello world');
    expect(deltas).toEqual(['Hello ', 'Hello world']);

    // basic shape checks
    expect(final.object).toBe('response');
    expect(final.output[0]?.type).toBe('message');
    // message should contain a single output_text part with the final text
    const msg = final.output[0];
    if (msg?.type === 'message') {
      expect(msg.content[0]).toMatchObject({ type: 'output_text', text: 'Hello world' });
    }
  });

  it('reasoning works', async () => {
    const stream = await makeStreamSnapshotRequest((openai) =>
      openai.responses.stream({
        model: 'o3',
        input: 'Compute 6 * 7',
        reasoning: { effort: 'medium' },
      }),
    );

    const final = await stream.finalResponse();
    expect(final.object).toBe('response');
    // first item should be reasoning with accumulated text
    expect(final.output[0]?.type).toBe('reasoning');
    if (final.output[0]?.type === 'reasoning') {
      expect(final.output[0].content?.[0]).toMatchObject({
        type: 'reasoning_text',
        text: 'Chain: Step 1. Step 2.',
      });
    }
    // second item should be the assistant message with the final text
    expect(final.output[1]?.type).toBe('message');
    if (final.output[1]?.type === 'message') {
      expect(final.output[1].content[0]).toMatchObject({ type: 'output_text', text: 'The answer is 42' });
    }
    expect(final.output_text).toBe('The answer is 42');
  });

  it('surfaces a mid-stream error when events are buffered before consumption', async () => {
    // Two valid events, then a malformed delta that references a missing output
    // index so accumulation throws mid-stream (the stream itself closes cleanly,
    // so the two earlier events are delivered).
    const validEvents: ResponseStreamEvent[] = [
      { type: 'response.created', sequence_number: 0, response: makeResponse() },
      {
        type: 'response.output_item.added',
        sequence_number: 1,
        output_index: 0,
        item: { id: 'msg_1', type: 'message', role: 'assistant', status: 'in_progress', content: [] },
      },
    ];
    const malformedEvent: ResponseStreamEvent = {
      type: 'response.output_text.delta',
      sequence_number: 2,
      item_id: 'msg_1',
      output_index: 99,
      content_index: 0,
      delta: 'boom',
      logprobs: [],
    };

    const stream = ResponseStream.fromReadableStream(
      readableStreamFromEvents([...validEvents, malformedEvent]),
    );
    // Grab the iterator (registering its listeners) but do not consume yet, so
    // the valid events and the error land while no reader is waiting: they
    // buffer in the iterator's internal queue instead of rejecting a pending
    // reader.
    const iterator = stream[Symbol.asyncIterator]();
    // Wait for the stream's terminal signal so the events and the error have
    // definitely been emitted before we start reading.
    await expect(stream.done()).rejects.toThrow('missing output at index 99');

    await expect(iterator.next()).resolves.toEqual({ value: validEvents[0], done: false });
    await expect(iterator.next()).resolves.toEqual({ value: validEvents[1], done: false });

    // oxlint-disable-next-line promise/prefer-catch -- Keep fulfillment and rejection outcomes separate, including callback failures and settlement timing.
    const failure = await iterator.next().then(
      () => {
        throw new Error('Expected the response iterator to reject');
      },
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(OpenAIError);
    // SAFETY: The preceding instance assertion establishes the error class; inspect its diagnostic fields and optional cause without changing the captured rejection.
    expect((failure as OpenAIError).message).toBe('missing output at index 99');
    await expect(iterator.next()).resolves.toEqual({ value: undefined, done: true });
  });
});

function readableStreamFromEvents(events: ResponseStreamEvent[]) {
  const encoder = new TextEncoder();
  return ReadableStreamFrom(events.map((event) => encoder.encode(JSON.stringify(event) + '\n')));
}

function makeResponse(overrides: Partial<APIResponse> = {}): APIResponse {
  // SAFETY: This synthetic wire response intentionally uses nullable legacy metadata defaults; the stream tests exercise its lifecycle and output.
  return {
    id: 'resp_123',
    object: 'response',
    created_at: 1,
    error: null,
    incomplete_details: null,
    instructions: null,
    metadata: null,
    model: 'gpt-5',
    output: [],
    output_text: '',
    parallel_tool_calls: false,
    status: 'in_progress',
    temperature: null,
    tool_choice: 'auto',
    tools: [],
    top_p: null,
    max_output_tokens: null,
    previous_response_id: null,
    reasoning: { effort: null, summary: null },
    service_tier: null,
    store: true,
    text: { format: { type: 'text' }, verbosity: null },
    truncation: 'disabled',
    usage: null,
    user: null,
    ...overrides,
  } as APIResponse;
}
