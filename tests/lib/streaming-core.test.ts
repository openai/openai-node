import { runInNewContext } from 'node:vm';
import { vi } from 'vitest';
import OpenAI from 'openai';
import { APIError, APIUserAbortError, OpenAIError } from 'openai/core/error';
import { Stream, _iterSSEMessages } from 'openai/core/streaming';
import * as lineDecoders from 'openai/internal/decoders/line';
import { ReadableStreamFrom } from 'openai/internal/shims';
import type { ResponseTextDeltaEvent } from 'openai/resources/responses/responses';

const encoder = new TextEncoder();

function responseForSSE(value: string): Response {
  return new Response(ReadableStreamFrom([encoder.encode(value)]));
}

async function collect<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const result: T[] = [];
  for await (const item of iterable) {
    result.push(item);
  }
  return result;
}

function settlesSoon<T>(promise: Promise<T>): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  // oxlint-disable-next-line promise/avoid-new -- Bound regression fixtures that intentionally never settle.
  const expired = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => reject(new Error('Aborted SSE stream did not settle')), 1500);
  });
  return Promise.race([promise, expired]).finally(() => clearTimeout(timeout));
}

describe('Stream.fromSSEResponse', () => {
  test('keeps named events and payloads intact across a run of ignored keepalives', async () => {
    const comments = ': keepalive\n\n'.repeat(1024);
    const response = responseForSSE(
      `${comments}event: thread.message.delta\n: ${'x'.repeat(60_000)}\ndata: {"i":1}\n\n`,
    );
    const stream = Stream.fromSSEResponse(response, new AbortController());
    await expect(collect(stream)).resolves.toEqual([{ event: 'thread.message.delta', data: { i: 1 } }]);
  });

  test('reads an ArrayBuffer supplied by a different realm', async () => {
    const chunk = runInNewContext('new Uint8Array(bytes).buffer', { bytes: encoder.encode('data: 42\n\n') });
    const body = new ReadableStream({
      start(c) {
        c.enqueue(chunk);
        c.close();
      },
    });
    await expect(collect(Stream.fromSSEResponse(new Response(body), new AbortController()))).resolves.toEqual(
      [42],
    );
  });

  test('preserves a read error even when the caller aborts in the same turn', async () => {
    const controller = new AbortController();
    const error = new Error('transport failed');
    const body = new ReadableStream<Uint8Array>(
      {
        pull(source) {
          controller.abort();
          source.error(error);
        },
      },
      { highWaterMark: 0 },
    );
    const stream = Stream.fromSSEResponse(new Response(body), controller);
    await expect(collect(stream)).rejects.toBe(error);
    expect(body.locked).toBe(false);
  });

  test('aborting a read does not depend on a prototype wrapper delegating cancel', async () => {
    const body = new ReadableStream<Uint8Array>();
    const controller = new AbortController();
    const events = Stream.fromSSEResponse(new Response(body), controller);
    const cancel = vi
      .spyOn(ReadableStreamDefaultReader.prototype, 'cancel')
      .mockRejectedValue(new Error('cancel rejected'));
    try {
      const first = events[Symbol.asyncIterator]().next();
      expect(body.locked).toBe(true);
      controller.abort();
      await expect(settlesSoon(first)).resolves.toMatchObject({ done: true });
      expect(body.locked).toBe(false);
    } finally {
      cancel.mockRestore();
    }
  });

  test('draining a response does not inspect an unused cancel method', async () => {
    const body = ReadableStreamFrom([encoder.encode('data: 42\n\n')]);
    const response = new Response(body);
    const reader = body.getReader();
    Object.defineProperty(reader, 'cancel', {
      get() {
        throw new Error('unexpected cancel access');
      },
    });
    const factory = vi.spyOn(ReadableStream.prototype, 'getReader').mockReturnValue(reader);
    try {
      await expect(collect(Stream.fromSSEResponse(response, new AbortController()))).resolves.toEqual([42]);
      expect(body.locked).toBe(false);
    } finally {
      factory.mockRestore();
    }
  });

  test('does not inspect a custom read result after abort', async () => {
    const controller = new AbortController();
    const body = new ReadableStream<Uint8Array>();
    const response = new Response(body);
    const reader = body.getReader();
    Object.defineProperty(body, 'getReader', { value: () => reader });
    vi.spyOn(reader, 'read').mockImplementation(async () => {
      controller.abort();
      return {
        done: false,
        get value(): Uint8Array {
          throw new Error('read after abort');
        },
      };
    });
    await expect(collect(Stream.fromSSEResponse(response, controller))).resolves.toEqual([]);
    expect(body.locked).toBe(false);
  });

  test('keeps deeply nested provider errors typed without losing the payload', async () => {
    const nested = `${'['.repeat(12_000)}1${']'.repeat(12_000)}`;
    const response = responseForSSE(`data: {"error":{"code":"nested","message":${nested}}}\n\n`);
    const stream = Stream.fromSSEResponse(response, new AbortController());
    const result = collect(stream);
    await expect(result).rejects.toBeInstanceOf(APIError);
    await expect(result).rejects.toMatchObject({ code: 'nested', error: { message: expect.any(Array) } });
  });

  test('aborts the parsed request if opening the response body fails', async () => {
    const response = new Response();
    const controller = new AbortController();
    const error = new Error('read failed');
    vi.spyOn(response, 'body', 'get').mockImplementation(() => {
      throw error;
    });
    const stream = Stream.fromSSEResponse(response, controller);
    await expect(collect(stream)).rejects.toBe(error);
    expect(controller.signal.aborted).toBe(true);
  });

  test('parses data events and ignores events after the completion sentinel', async () => {
    const response = responseForSSE('data: {"id":1}\n\ndata: {"id":2}\n\ndata: [DONE]\n\ndata: not-json\n\n');
    const stream = Stream.fromSSEResponse<{ id: number }>(response, new AbortController());

    await expect(collect(stream)).resolves.toEqual([{ id: 1 }, { id: 2 }]);
  });

  test('skips event-only blocks between Responses events and at EOF', async () => {
    const wire =
      'data: {"type":"response.created"}\n\n' +
      'event: response.output_text.delta\n\n' +
      'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"hi"}\n\n' +
      'data: {"type":"response.completed"}\n\n' +
      'event: response.completed';
    const client = new OpenAI({
      apiKey: 'test-key',
      fetch: async () => new Response(wire, { headers: { 'content-type': 'text/event-stream' } }),
    });
    const stream = await client.responses.create({ model: 'gpt-4o', input: 'hello', stream: true });

    await expect(collect(stream)).resolves.toEqual([
      { type: 'response.created' },
      { type: 'response.output_text.delta', delta: 'hi' },
      { type: 'response.completed' },
    ]);
    expect(stream.controller.signal.aborted).toBe(false);
  });

  test.each(['update', ''])('clears the skipped event name %j before an unnamed block', async (name) => {
    const bytes = encoder.encode(`event: ${name}\r\n\r\ndata: 42\r\n\r\n`);
    const response = new Response(ReadableStreamFrom(Array.from(bytes, (byte) => Uint8Array.of(byte))));
    const stream = Stream.fromSSEResponse(response, new AbortController(), undefined, true, 'events');

    await expect(collect(stream)).resolves.toEqual([{ event: null, data: 42 }]);
  });

  test.each(['data:', 'data'])('rejects an explicit empty %j field as malformed JSON', async (field) => {
    const client = new OpenAI({ apiKey: 'test-key', logLevel: 'off' });
    const response = responseForSSE(`event: update\n${field}\n\n`);
    const stream = Stream.fromSSEResponse(response, new AbortController(), client);

    await expect(collect(stream)).rejects.toThrow(SyntaxError);
  });

  test.each(['before', 'registration', 'buffered'])('hides data after %s abort', async (stage) => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(source) {
        source.enqueue(encoder.encode('data: {"id":1}\n\ndata: {"private":"never expose"}\n\n'));
      },
      cancel,
    });
    const controller = new AbortController();
    const reason = new Error('private abort reason');
    const removeListener = vi.spyOn(controller.signal, 'removeEventListener');
    if (stage === 'registration') {
      const addListener = controller.signal.addEventListener.bind(controller.signal);
      vi.spyOn(controller.signal, 'addEventListener').mockImplementation((...args) => {
        controller.abort(reason);
        addListener(...args);
      });
    }
    const iterator = Stream.fromSSEResponse(new Response(body), controller)[Symbol.asyncIterator]();
    if (stage === 'buffered') {
      await expect(iterator.next()).resolves.toEqual({ value: { id: 1 }, done: false });
    }
    if (stage !== 'registration') {
      controller.abort(reason);
    }

    await expect(iterator.next()).resolves.toEqual({ value: undefined, done: true });
    expect(cancel).toHaveBeenCalledWith(undefined);
    expect(removeListener).toHaveBeenCalledWith('abort', expect.any(Function));
    expect(body.locked).toBe(false);
  });

  test.each([
    ['rejects', () => Promise.reject(new Error('private cancellation failure'))],
    ['never resolves', () => Promise.race([])],
  ])('settles an aborted pending response read when source cancellation %s', async (_, cancellation) => {
    const cancel = vi.fn(cancellation);
    const body = new ReadableStream<Uint8Array>({ cancel });
    const controller = new AbortController();
    const iterator = Stream.fromSSEResponse(new Response(body), controller)[Symbol.asyncIterator]();
    const pending = settlesSoon(iterator.next());
    await vi.waitFor(() => expect(body.locked).toBe(true));
    controller.abort(new Error('private abort reason'));

    await expect(pending).resolves.toEqual({ value: undefined, done: true });
    expect(cancel.mock.calls).toEqual([[undefined]]);
    expect(body.locked).toBe(false);
  });

  test('settles public raw Responses aborts', async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    const client = new OpenAI({
      apiKey: 'test-key',
      fetch: async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
    });
    const caller = new AbortController();
    const onabort = vi.fn();
    // oxlint-disable-next-line unicorn/prefer-add-event-listener -- Existing caller handlers must survive streaming.
    caller.signal.onabort = onabort;
    const params = { model: 'gpt-4o', input: 'hello' };
    const completion = client.responses
      .create({ ...params, stream: true }, { signal: caller.signal })
      .then((stream) => stream[Symbol.asyncIterator]().next());
    const assertion = expect(settlesSoon(completion)).resolves.toEqual({ value: undefined, done: true });
    const reason = new Error('private caller abort reason');

    await vi.waitFor(() => expect(body.locked).toBe(true));
    caller.abort(reason);

    await assertion;
    expect(caller.signal.reason).toBe(reason);
    expect(caller.signal.onabort).toBe(onabort);
    expect(cancel).toHaveBeenCalledWith(undefined);
    expect(body.locked).toBe(false);
  });

  test.each(['ChatCompletionStream', 'ResponseStream', 'AssistantStream'] as const)(
    'preserves the abort reason when %s is reading a response body',
    async (kind) => {
      const cancel = vi.fn();
      const body = new ReadableStream<Uint8Array>({ cancel });
      const client = new OpenAI({
        apiKey: 'test-key',
        fetch: async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
      });
      const caller = new AbortController();
      const removeListener = vi.spyOn(caller.signal, 'removeEventListener');
      const options = { signal: caller.signal };
      const onAbort = vi.fn();
      const createStream = {
        ChatCompletionStream: () =>
          client.chat.completions.stream({ model: 'gpt-4o', messages: [] }, options).on('abort', onAbort),
        ResponseStream: () =>
          client.responses.stream({ model: 'gpt-4o', input: 'hello' }, options).on('abort', onAbort),
        AssistantStream: () =>
          client.beta.threads.runs
            .stream('thread_123', { assistant_id: 'asst_123' }, options)
            .on('abort', onAbort),
      };
      const stream = createStream[kind]();
      const completion = (async () => {
        try {
          await settlesSoon(stream.done());
        } catch (error) {
          return error;
        }
        return undefined;
      })();
      const reason = new Error('private caller abort reason');

      await vi.waitFor(() => expect(body.locked).toBe(true));
      caller.abort(reason);

      const error = await completion;
      expect(error).toBeInstanceOf(APIUserAbortError);
      expect(error).toMatchObject({ cause: reason });
      expect(onAbort.mock.calls).toEqual([[error]]);
      expect(stream.aborted).toBe(true);
      expect(stream.controller.signal.reason).toBe(reason);
      expect(removeListener).toHaveBeenCalledWith('abort', expect.any(Function));
      expect(cancel.mock.calls).toEqual([[undefined]]);
      expect(body.locked).toBe(false);
    },
  );

  test.each([
    ['a data event', ''],
    ['an event-only block', 'event: ping\n\n'],
  ])('finishes at [DONE] after %s while the response body is still open', async (_, beforeDone) => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>(
      {
        start(controller) {
          controller.enqueue(encoder.encode(`data: {"id":1}\n\n${beforeDone}data: [DONE]\n\n`));
        },
        pull() {
          throw new Error('Attempted to read past the [DONE] completion sentinel');
        },
        cancel,
      },
      { highWaterMark: 0 },
    );
    const controller = new AbortController();
    const iterator = Stream.fromSSEResponse<{ id: number }>(new Response(body), controller)[
      Symbol.asyncIterator
    ]();

    await expect(iterator.next()).resolves.toEqual({ value: { id: 1 }, done: false });
    await expect(iterator.next()).resolves.toEqual({ value: undefined, done: true });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
    expect(controller.signal.aborted).toBe(false);
  });

  test('abort interrupts a stalled cancellation after [DONE] without another read', async () => {
    const cancel = vi.fn(() => Promise.race([]));
    const body = new ReadableStream<Uint8Array>({
      start(source) {
        source.enqueue(encoder.encode('data: 42\n\ndata: [DONE]\n\ndata: bad\n\n'));
      },
      cancel,
    });
    const controller = new AbortController();
    const stream = Stream.fromSSEResponse(new Response(body), controller);
    const result = collect(stream);
    await vi.waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    controller.abort();
    await expect(settlesSoon(result)).resolves.toEqual([42]);
    expect(body.locked).toBe(false);
  });

  test('reports a failed transport cancellation before delivering completion', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(source) {
        source.enqueue(encoder.encode('data: [DONE]\n\n'));
      },
      async cancel() {
        await Promise.resolve();
        throw new Error('cancel failed');
      },
    });
    const controller = new AbortController();
    const stream = Stream.fromSSEResponse(new Response(body), controller);
    const end = await stream[Symbol.asyncIterator]().next();
    expect(controller.signal.aborted).toBe(true);
    expect(end.done).toBe(true);
    expect(body.locked).toBe(false);
  });

  test('finishes at the completion sentinel and aborts when response cancellation rejects', async () => {
    const cancel = vi.fn().mockRejectedValue(new Error('Response body cancellation failed'));
    const body = new ReadableStream<Uint8Array>(
      {
        start(controller) {
          controller.enqueue(encoder.encode('data: {"id":1}\n\ndata: [DONE]\n\n'));
        },
        pull() {
          throw new Error('Attempted to read past the [DONE] completion sentinel');
        },
        cancel,
      },
      { highWaterMark: 0 },
    );
    const controller = new AbortController();
    const iterator = Stream.fromSSEResponse<{ id: number }>(new Response(body), controller)[
      Symbol.asyncIterator
    ]();

    await expect(iterator.next()).resolves.toEqual({ value: { id: 1 }, done: false });
    await expect(iterator.next()).resolves.toEqual({ value: undefined, done: true });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
    expect(controller.signal.aborted).toBe(true);
  });

  test('optionally preserves the event name alongside its parsed data', async () => {
    const response = responseForSSE('event: response.output_text.delta\ndata: {"delta":"hello"}\n\n');
    const stream = Stream.fromSSEResponse(response, new AbortController(), undefined, true);

    await expect(collect(stream)).resolves.toEqual([
      { event: 'response.output_text.delta', data: { delta: 'hello' } },
    ]);
  });

  test('preserves thread events as event/data envelopes', async () => {
    const response = responseForSSE('event: thread.run.completed\ndata: {"id":"run_123"}\n\n');
    const stream = Stream.fromSSEResponse(response, new AbortController());

    await expect(collect(stream)).resolves.toEqual([
      { event: 'thread.run.completed', data: { id: 'run_123' } },
    ]);
  });

  test('raises typed API errors embedded in streamed data', async () => {
    const response = responseForSSE('data: {"error":{"message":"stream failed","code":"bad_request"}}\n\n');
    const controller = new AbortController();
    const stream = Stream.fromSSEResponse(response, controller);

    await expect(collect(stream)).rejects.toThrow(APIError);
    expect(controller.signal.aborted).toBe(true);
  });

  test('reports malformed JSON from normal and thread events', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const ordinary = Stream.fromSSEResponse(responseForSSE('data: {bad-json}\n\n'), new AbortController());
      const thread = Stream.fromSSEResponse(
        responseForSSE('event: thread.message.delta\ndata: {bad-json}\n\n'),
        new AbortController(),
      );

      await expect(collect(ordinary)).rejects.toThrow(SyntaxError);
      await expect(collect(thread)).rejects.toThrow(SyntaxError);
      expect(consoleError).toHaveBeenCalledTimes(4);
    } finally {
      consoleError.mockRestore();
    }
  });

  test('prevents iterating over an already consumed response stream', async () => {
    const stream = Stream.fromSSEResponse(responseForSSE('data: {"id":1}\n\n'), new AbortController());

    await collect(stream);

    await expect(collect(stream)).rejects.toThrow('Cannot iterate over a consumed stream');
  });

  test('aborts the request if the caller stops consuming early', async () => {
    const controller = new AbortController();
    const stream = Stream.fromSSEResponse(responseForSSE('data: {"id":1}\n\ndata: {"id":2}\n\n'), controller);

    for await (const _item of stream) {
      break;
    }

    expect(controller.signal.aborted).toBe(true);
  });

  test.each([
    ['a trailing blank line', '\n\n'],
    ['a single trailing newline', '\n'],
    ['no trailing newline', ''],
  ])('delivers the terminal finish_reason event when the stream ends with %s', async (_, ending) => {
    const response = responseForSSE(
      `data: {"choices":[{"delta":{"content":"hi"},"finish_reason":null}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}${ending}`,
    );
    const stream = Stream.fromSSEResponse(response, new AbortController());

    await expect(collect(stream)).resolves.toEqual([
      { choices: [{ delta: { content: 'hi' }, finish_reason: null }] },
      { choices: [{ delta: {}, finish_reason: 'stop' }] },
    ]);
  });

  test('delivers response.completed when the server omits the trailing blank line', async () => {
    const response = responseForSSE(
      'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"hi"}\n\n' +
        'event: response.completed\ndata: {"type":"response.completed"}',
    );
    const stream = Stream.fromSSEResponse(response, new AbortController(), undefined, true);

    await expect(collect(stream)).resolves.toEqual([
      { event: 'response.output_text.delta', data: { type: 'response.output_text.delta', delta: 'hi' } },
      { event: 'response.completed', data: { type: 'response.completed' } },
    ]);
  });
});

describe('Stream.fromReadableStream', () => {
  test('parses newline-separated JSON while ignoring blank lines and flushing the final line', async () => {
    const readable = ReadableStreamFrom([encoder.encode('{"id":1}\n\n'), encoder.encode('{"id":2}')]);
    const stream = Stream.fromReadableStream<{ id: number }>(readable, new AbortController());

    await expect(collect(stream)).resolves.toEqual([{ id: 1 }, { id: 2 }]);
  });

  test('prevents reading the same newline-delimited stream twice', async () => {
    const stream = Stream.fromReadableStream(
      ReadableStreamFrom([encoder.encode('{"id":1}\n')]),
      new AbortController(),
    );

    await collect(stream);

    await expect(collect(stream)).rejects.toThrow('Cannot iterate over a consumed stream');
  });

  test('cancels readers that were already aborted before consumption', async () => {
    const controller = new AbortController();
    controller.abort();
    const reader = {
      read: vi.fn(),
      cancel: vi.fn().mockResolvedValue(undefined),
      releaseLock: vi.fn(),
    };
    // SAFETY: The stream adapter calls only getReader and the instrumented reader methods here; the partial fake exposes cancellation and lock-release ordering.
    const stream = Stream.fromReadableStream({ getReader: () => reader } as any, controller);

    await expect(collect(stream)).resolves.toEqual([]);
    expect(reader.cancel).toHaveBeenCalledTimes(1);
    expect(reader.releaseLock).toHaveBeenCalledTimes(1);
    expect(reader.read).not.toHaveBeenCalled();
  });

  test('cancels readers when an abort arrives while a chunk is being read', async () => {
    const controller = new AbortController();
    const reader = {
      read: vi.fn().mockImplementation(async () => {
        controller.abort();
        return { done: false, value: encoder.encode('{"ignored":true}\n') };
      }),
      cancel: vi.fn().mockResolvedValue(undefined),
      releaseLock: vi.fn(),
    };
    // SAFETY: The stream adapter calls only getReader and the instrumented reader methods here; the partial fake exposes cancellation and lock-release ordering.
    const stream = Stream.fromReadableStream({ getReader: () => reader } as any, controller);

    await expect(collect(stream)).resolves.toEqual([]);
    expect(reader.cancel).toHaveBeenCalledTimes(1);
    expect(reader.releaseLock).toHaveBeenCalledTimes(1);
  });

  test('aborts and reports malformed newline-delimited JSON', async () => {
    const controller = new AbortController();
    const stream = Stream.fromReadableStream(
      ReadableStreamFrom([encoder.encode('{not-json}\n')]),
      controller,
    );

    await expect(collect(stream)).rejects.toThrow(SyntaxError);
    expect(controller.signal.aborted).toBe(true);
  });

  test('cancels and aborts the source if iteration is interrupted', async () => {
    const controller = new AbortController();
    const stream = Stream.fromReadableStream(
      ReadableStreamFrom([encoder.encode('{"id":1}\n{"id":2}\n')]),
      controller,
    );

    for await (const _item of stream) {
      break;
    }

    expect(controller.signal.aborted).toBe(true);
  });
});

describe('Stream.tee', () => {
  test('preserves wire order when a pull immediately reads from the sibling branch', async () => {
    let pending: Promise<IteratorResult<number>> | undefined;
    const source = new Stream(async function* source() {
      pending = sibling.next();
      yield 0;
      yield 1;
    }, new AbortController());
    const [left, right] = source.tee();
    const sibling = right[Symbol.asyncIterator]();
    const reader = left[Symbol.asyncIterator]();
    const first = reader.next();
    await expect(Promise.all([first, pending, reader.next(), sibling.next()])).resolves.toEqual(
      [0, 0, 1, 1].map((value) => ({ value, done: false })),
    );
  });

  test('lets both readers consume every item at independent speeds', async () => {
    const controller = new AbortController();
    const source = new Stream(
      () =>
        (async function* sourceItems() {
          yield 1;
          yield 2;
          yield 3;
        })(),
      controller,
    );
    const [left, right] = source.tee();
    const leftIterator = left[Symbol.asyncIterator]();
    const rightIterator = right[Symbol.asyncIterator]();

    await expect(leftIterator.next()).resolves.toEqual({ value: 1, done: false });
    await expect(leftIterator.next()).resolves.toEqual({ value: 2, done: false });
    await expect(rightIterator.next()).resolves.toEqual({ value: 1, done: false });
    await expect(rightIterator.next()).resolves.toEqual({ value: 2, done: false });
    await expect(rightIterator.next()).resolves.toEqual({ value: 3, done: false });
    await expect(leftIterator.next()).resolves.toEqual({ value: 3, done: false });
    await expect(leftIterator.next()).resolves.toEqual({ value: undefined, done: true });
    await expect(rightIterator.next()).resolves.toEqual({ value: undefined, done: true });
    expect(left.controller).toBe(controller);
    expect(right.controller).toBe(controller);
  });
});

describe('Stream.toReadableStream', () => {
  const event: ResponseTextDeltaEvent = {
    type: 'response.output_text.delta',
    sequence_number: 0,
    item_id: 'msg_test',
    output_index: 0,
    content_index: 0,
    delta: 'hello',
    logprobs: [],
  };

  test('round-trips structured values as newline-delimited JSON', async () => {
    const original = new Stream(
      () =>
        (async function* originalItems() {
          yield { id: 1 };
          yield { id: 2 };
        })(),
      new AbortController(),
    );
    const roundTripped = Stream.fromReadableStream<{ id: number }>(
      original.toReadableStream(),
      new AbortController(),
    );

    await expect(collect(roundTripped)).resolves.toEqual([{ id: 1 }, { id: 2 }]);
  });

  test.each([false, true])('closes the source iterator (return rejects: %s)', async (rejects) => {
    const failure = new OpenAIError('source cleanup failed');
    const returned = vi.fn().mockResolvedValue({ done: true, value: undefined });
    if (rejects) {
      returned.mockRejectedValue(failure);
    }
    const source = new Stream(
      () => ({
        next: vi.fn().mockResolvedValue({ done: false, value: { id: 1 } }),
        return: returned,
      }),
      new AbortController(),
    );
    const reader = source.toReadableStream().getReader();

    await reader.read();
    await (rejects ? expect(reader.cancel()).rejects.toBe(failure) : reader.cancel());

    expect(returned).toHaveBeenCalledTimes(1);
    reader.releaseLock();
  });

  test('reads an iterator return hook once and preserves its receiver', async () => {
    const returned = vi.fn().mockResolvedValue({ done: true, value: undefined });
    let returnReads = 0;
    const iterator = {
      next: vi.fn().mockResolvedValue({ done: false, value: { id: 1 } }),
      get return() {
        returnReads += 1;
        if (returnReads > 1) {
          throw new OpenAIError('return hook was read more than once');
        }
        return returned;
      },
    };
    const source = new Stream(() => iterator, new AbortController());
    const reader = source.toReadableStream().getReader();

    try {
      await reader.read();
      await expect(reader.cancel()).resolves.toBeUndefined();
      expect(returnReads).toBe(1);
      expect(returned).toHaveBeenCalledTimes(1);
      expect(returned.mock.contexts[0]).toBe(iterator);
    } finally {
      reader.releaseLock();
    }
  });

  test.each([
    ['SSE', false],
    ['SSE', true],
    ['NDJSON', false],
    ['NDJSON', true],
  ] as const)('cancels a pending %s read (after one event: %s)', async (format, afterEvent) => {
    const cancel = vi.fn();
    const pull = vi.fn((controller: ReadableStreamDefaultController<Uint8Array>) => {
      if (afterEvent && pull.mock.calls.length === 1) {
        const json = JSON.stringify(event);
        controller.enqueue(encoder.encode(format === 'SSE' ? `data: ${json}\n\n` : `${json}\n`));
      }
    });
    const body = new ReadableStream<Uint8Array>({ pull, cancel }, { highWaterMark: 0 });
    const fetch = vi.fn(async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }));
    const client = new OpenAI({ apiKey: 'test-key', maxRetries: 0, fetch });
    const stream =
      format === 'SSE'
        ? await client.responses.create({ model: 'gpt-4o', input: 'hello', stream: true })
        : Stream.fromReadableStream(body, new AbortController());
    const reader = stream.toReadableStream().getReader();
    let pending: ReturnType<typeof reader.read> | undefined;
    let cancellation: Promise<void> | undefined;

    try {
      if (afterEvent) {
        const first = await reader.read();
        expect(new TextDecoder().decode(first.value)).toBe(`${JSON.stringify(event)}\n`);
      }
      pending = reader.read();
      await vi.waitFor(() => expect(pull).toHaveBeenCalledTimes(afterEvent ? 2 : 1));
      cancellation = reader.cancel();

      await expect(settlesSoon(cancellation)).resolves.toBeUndefined();
      await expect(pending).resolves.toEqual({ done: true, value: undefined });
      expect(stream.controller.signal.aborted).toBe(true);
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(body.locked).toBe(false);
      expect(fetch).toHaveBeenCalledTimes(format === 'SSE' ? 1 : 0);
    } finally {
      stream.controller.abort();
      await (cancellation ?? reader.cancel());
      await pending;
      reader.releaseLock();
    }
  });

  test('canceling a pending tee branch leaves its sibling usable', async () => {
    const cancel = vi.fn();
    const pull = vi.fn();
    let sendEvent = () => {};
    const body = new ReadableStream<Uint8Array>(
      {
        start(controller) {
          sendEvent = () => {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            controller.close();
          };
        },
        pull,
        cancel,
      },
      { highWaterMark: 0 },
    );
    const client = new OpenAI({
      apiKey: 'test-key',
      maxRetries: 0,
      fetch: async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
    });
    const stream = await client.responses.create({ model: 'gpt-4o', input: 'hello', stream: true });
    const [left, right] = stream.tee();
    const reader = left.toReadableStream().getReader();
    const sibling = right[Symbol.asyncIterator]();
    const pending = reader.read();

    try {
      await vi.waitFor(() => expect(pull).toHaveBeenCalledTimes(1));
      await expect(settlesSoon(reader.cancel())).resolves.toBeUndefined();
      expect(stream.controller.signal.aborted).toBe(false);
      expect(cancel).not.toHaveBeenCalled();

      sendEvent();
      await expect(settlesSoon(sibling.next())).resolves.toEqual({ done: false, value: event });
      await expect(settlesSoon(sibling.next())).resolves.toEqual({ done: true, value: undefined });
      expect(stream.controller.signal.aborted).toBe(false);
      expect(body.locked).toBe(false);
    } finally {
      stream.controller.abort();
      await reader.cancel();
      await pending;
      reader.releaseLock();
    }
  });

  test.each([false, true])(
    'keeps a long-running sibling usable after tee cancellation (nested: %s)',
    async (nested) => {
      const cancel = vi.fn();
      let sequence = 0;
      const body = new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ ...event, sequence_number: sequence })}\n\n`),
            );
            sequence += 1;
          },
          cancel,
        },
        { highWaterMark: 0 },
      );
      const client = new OpenAI({
        apiKey: 'test-key',
        maxRetries: 0,
        fetch: async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
      });
      const stream = await client.responses.create({ model: 'gpt-4o', input: 'hello', stream: true });
      const [left, right] = stream.tee();
      const branches = nested ? left.tee() : [left];
      const readers = branches.map((branch) => branch.toReadableStream().getReader());
      const sibling = right[Symbol.asyncIterator]();

      try {
        await Promise.all(readers.map((reader) => reader.read()));
        await Promise.all(readers.map((reader) => reader.cancel()));

        const results = await Promise.all(Array.from({ length: 2048 }, () => sibling.next()));
        expect(results.every((result) => !result.done)).toBe(true);
        expect(results.map((result) => result.value.sequence_number)).toEqual(
          Array.from({ length: 2048 }, (_, index) => index),
        );
        await expect(Promise.all(readers.map((reader) => reader.read()))).resolves.toEqual(
          readers.map(() => ({ done: true, value: undefined })),
        );
        expect(stream.controller.signal.aborted).toBe(false);
        expect(cancel).not.toHaveBeenCalled();
        await expect(sibling.next()).resolves.toMatchObject({
          done: false,
          value: { sequence_number: 2048 },
        });
      } finally {
        stream.controller.abort();
        await sibling.next();
        await Promise.all(readers.map((reader) => reader.cancel()));
        for (const reader of readers) {
          reader.releaseLock();
        }
      }
    },
  );

  test('canceling both pending tee branches closes their response once', async () => {
    const cancel = vi.fn();
    const pull = vi.fn();
    const body = new ReadableStream<Uint8Array>({ pull, cancel }, { highWaterMark: 0 });
    const client = new OpenAI({
      apiKey: 'test-key',
      maxRetries: 0,
      fetch: async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
    });
    const stream = await client.responses.create({ model: 'gpt-4o', input: 'hello', stream: true });
    const [left, right] = stream.tee();
    const first = left.toReadableStream().getReader();
    const second = right.toReadableStream().getReader();
    const readers = [first, second];
    const pending = readers.map((reader) => reader.read());

    try {
      await vi.waitFor(() => expect(pull).toHaveBeenCalledTimes(1));
      await expect(settlesSoon(first.cancel())).resolves.toBeUndefined();
      expect(stream.controller.signal.aborted).toBe(false);
      expect(cancel).not.toHaveBeenCalled();
      await expect(settlesSoon(second.cancel())).resolves.toBeUndefined();

      expect(stream.controller.signal.aborted).toBe(true);
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(body.locked).toBe(false);
      await expect(Promise.all(pending)).resolves.toEqual([
        { done: true, value: undefined },
        { done: true, value: undefined },
      ]);
      await Promise.all(readers.map((reader) => reader.cancel()));
      expect(cancel).toHaveBeenCalledTimes(1);
    } finally {
      stream.controller.abort();
      await Promise.all(readers.map((reader) => reader.cancel()));
      await Promise.all(pending);
      for (const reader of readers) {
        reader.releaseLock();
      }
    }
  });

  test('propagates iterator failures through the readable stream', async () => {
    const failure = new OpenAIError('source failed');
    const source = new Stream(() => ({ next: vi.fn().mockRejectedValue(failure) }), new AbortController());

    await expect(source.toReadableStream().getReader().read()).rejects.toBe(failure);
  });
});

describe('_iterSSEMessages', () => {
  test('rejects responses without readable bodies and aborts their controller', async () => {
    const controller = new AbortController();

    await expect(collect(_iterSSEMessages(new Response(null), controller))).rejects.toThrow(
      'Attempted to iterate over a response with no body',
    );
    expect(controller.signal.aborted).toBe(true);
  });

  test.each([
    ['rejects', () => Promise.reject(new Error('private iterable cancellation failure'))],
    [
      'throws',
      () => {
        throw new Error('private iterable cancellation failure');
      },
    ],
    ['never resolves', () => Promise.race<IteratorResult<Uint8Array>>([])],
  ])('settles an aborted async-only response when iterator cancellation %s', async (_, cancellation) => {
    const returned = vi.fn(cancellation);
    const source: AsyncIterableIterator<Uint8Array> = {
      next: vi
        .fn()
        .mockResolvedValueOnce({ value: encoder.encode('data: {"id":1}\n\n'), done: false })
        .mockImplementation(() => Promise.race<IteratorResult<Uint8Array>>([])),
      return: returned,
      [Symbol.asyncIterator]() {
        return this;
      },
    };
    const body = new ReadableStream<Uint8Array>();
    const response = new Response(body);
    Object.defineProperties(body, {
      getReader: { value: undefined },
      [Symbol.asyncIterator]: { value: () => source },
    });
    const controller = new AbortController();
    const events = _iterSSEMessages(response, controller);
    await expect(events.next()).resolves.toMatchObject({ value: { data: '{"id":1}' }, done: false });
    const pending = settlesSoon(events.next());

    await vi.waitFor(() => expect(source.next).toHaveBeenCalledTimes(2));
    controller.abort(new Error('private iterable abort reason'));

    await expect(pending).resolves.toEqual({ value: undefined, done: true });
    expect(returned.mock.calls).toEqual([[]]);
  });

  test('supports a custom reader factory with a shadowed call property', async () => {
    const body = ReadableStreamFrom([encoder.encode('data: 42\n\n')]);
    const response = new Response(body);
    const getReader = body.getReader.bind(body);
    Object.defineProperty(getReader, 'call', { value: null });
    Object.defineProperty(body, 'getReader', { value: getReader });
    await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toMatchObject([
      { data: '42' },
    ]);
    expect(body.locked).toBe(false);
  });

  test.each(['body', 'prototype'])('interrupts a stalled reader installed on the %s', async (target) => {
    const body = new ReadableStream<Uint8Array>();
    const response = new Response(body);
    const reader = body.getReader();
    const factory = vi.spyOn(target === 'body' ? body : ReadableStream.prototype, 'getReader');
    factory.mockReturnValue(reader);
    const read = vi.spyOn(reader, 'read').mockImplementation(() => Promise.race([]));
    const cancel = vi.spyOn(reader, 'cancel').mockImplementation(() => Promise.race([]));
    const controller = new AbortController();
    const events = _iterSSEMessages(response, controller);
    const pending = settlesSoon(events.next());
    factory.mockRestore();

    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    controller.abort();

    await expect(pending).resolves.toEqual({ done: true, value: undefined });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
  });

  test('preserves a primary reader failure when cancellation and lock release also fail', async () => {
    const primary = new Error('original response read failure');
    const body = new ReadableStream<Uint8Array>();
    const response = new Response(body);
    const reader = body.getReader();
    Object.defineProperty(body, 'getReader', { value: () => reader });
    vi.spyOn(reader, 'read').mockRejectedValue(primary);
    const cancel = vi.spyOn(reader, 'cancel').mockRejectedValue(new Error('secondary cancellation failure'));
    const release = vi.spyOn(reader, 'releaseLock').mockImplementation(() => {
      throw new Error('secondary lock-release failure');
    });

    await expect(collect(_iterSSEMessages(response, new AbortController()))).rejects.toBe(primary);
    expect(cancel.mock.calls).toEqual([[]]);
    expect(release).toHaveBeenCalledTimes(1);
  });

  test.each(['\n\n', '\r\r', '\r\n\r\n'])(
    'keeps large events separate when a %j separator precedes a final LF-delimited event',
    async (separator) => {
      const text = '界'.repeat(20_000);
      const response = responseForSSE(`data: ${text}${separator}data: next\n\n`);
      const events = await collect(_iterSSEMessages(response, new AbortController()));
      expect(events.map((event) => event.data)).toEqual([text, 'next']);
    },
  );

  test('ignores comments and handles CRLF-delimited multiline data', async () => {
    const response = responseForSSE(': keepalive\r\nevent: update\r\ndata: first\r\ndata: second\r\n\r\n');

    await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toEqual([
      {
        event: 'update',
        data: 'first\nsecond',
        raw: [': keepalive', 'event: update', 'data: first', 'data: second'],
      },
    ]);
  });

  test.each(
    ['\n', '\r', '\r\n'].flatMap((firstEnding) =>
      ['\n', '\r', '\r\n']
        .filter((secondEnding) => firstEnding !== '\r' || secondEnding !== '\n')
        .map((secondEnding) => [firstEnding, secondEnding]),
    ),
  )(
    'decodes byte-fragmented %j + %j separators before the stream ends',
    async (firstEnding, secondEnding) => {
      const delimiter = firstEnding + secondEnding;
      const firstEvent = encoder.encode(`data: first${delimiter}`);
      const secondEvent = encoder.encode(`data: second${delimiter}`);
      let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
      const response = new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            streamController = controller;
          },
        }),
      );
      const events = _iterSSEMessages(response, new AbortController());
      const first = events.next();

      for (const byte of firstEvent) {
        streamController?.enqueue(Uint8Array.of(byte));
      }

      await expect(first).resolves.toMatchObject({ done: false, value: { event: null, data: 'first' } });

      const second = events.next();
      for (const byte of secondEvent) {
        streamController?.enqueue(Uint8Array.of(byte));
      }

      await expect(second).resolves.toMatchObject({
        done: false,
        value: { event: null, data: 'second' },
      });

      streamController?.close();
      await expect(events.next()).resolves.toMatchObject({ done: true });
    },
  );

  test('decodes carriage-return separators split into individual bytes', async () => {
    const events = encoder.encode('data: first\r\rdata: second\r\r');
    const response = new Response(ReadableStreamFrom(Array.from(events, (byte) => Uint8Array.of(byte))));

    await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toMatchObject([
      { event: null, data: 'first' },
      { event: null, data: 'second' },
    ]);
  });

  test('delivers LF followed by CRLF before the stream closes', async () => {
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller;
        },
      }),
    );
    const events = _iterSSEMessages(response, new AbortController());
    const first = events.next();

    streamController?.enqueue(encoder.encode('data: first\n\r\n'));
    await expect(first).resolves.toMatchObject({ done: false, value: { event: null, data: 'first' } });

    const second = events.next();
    streamController?.enqueue(encoder.encode('data: second\r\n\n'));
    await expect(second).resolves.toMatchObject({
      done: false,
      value: { event: null, data: 'second' },
    });

    streamController?.close();
    await expect(events.next()).resolves.toMatchObject({ done: true });
  });

  test('does not emit a phantom event when CRLF is split after an immediate CR delimiter', async () => {
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller;
        },
      }),
    );
    const events = _iterSSEMessages(response, new AbortController());
    const first = events.next();

    streamController?.enqueue(encoder.encode('data: first\r\r'));
    await expect(first).resolves.toMatchObject({ done: false, value: { event: null, data: 'first' } });

    const second = events.next();
    streamController?.enqueue(encoder.encode('\ndata: second\r\r'));
    await expect(second).resolves.toMatchObject({
      done: false,
      value: { event: null, data: 'second' },
    });

    streamController?.enqueue(encoder.encode('\n'));
    streamController?.close();
    await expect(events.next()).resolves.toMatchObject({ done: true });
  });

  test.each([
    ['\r', '\n', '\r'],
    ['\r\n', '\r', '\r\n'],
    ['\n', '\r\n', '\r'],
  ])('preserves byte-fragmented multiline data with %j, %j, and %j endings', async (first, second, third) => {
    const bytes = encoder.encode(`data: first${first}data: second${second}${third}`);
    const response = new Response(ReadableStreamFrom(Array.from(bytes, (byte) => Uint8Array.of(byte))));

    await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toMatchObject([
      { event: null, data: 'first\nsecond' },
    ]);
  });

  test('finds consecutive events after scanning an earlier fragmented prefix', async () => {
    const response = new Response(
      ReadableStreamFrom([
        encoder.encode('data: first with a fragmented prefix'),
        encoder.encode('\r\n\r\ndata: second\r\n\r\ndata: third\r\n\r\n'),
      ]),
    );

    await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toMatchObject([
      { event: null, data: 'first with a fragmented prefix' },
      { event: null, data: 'second' },
      { event: null, data: 'third' },
    ]);
  });

  test('preserves event boundaries across fragmented, aligned and packed reads', async () => {
    const aligned = encoder.encode('xxdata: one\n\nyy').subarray(2, -2);
    const body = ReadableStreamFrom([
      encoder.encode('data: pre'),
      encoder.encode('fix\n\n'),
      aligned,
      encoder.encode('data: two\n\ndata: th'),
      encoder.encode('ree\n\n'),
      encoder.encode('data: last'),
    ]);

    const events = await collect(_iterSSEMessages(new Response(body), new AbortController()));
    expect(events.map((event) => event.data)).toEqual(['prefix', 'one', 'two', 'three', 'last']);
  });

  test('preserves raw comments and strips only the first optional space in data records', async () => {
    const wire = ': keepalive\n\ndata:  first\n\ndata:second\n\ndata:\n\n';
    const events = _iterSSEMessages(responseForSSE(wire), new AbortController());
    await expect(collect(events)).resolves.toEqual([
      { event: null, data: ' first', raw: [': keepalive', 'data:  first'] },
      { event: null, data: 'second', raw: ['data:second'] },
      { event: null, data: '', raw: ['data:'] },
    ]);
  });

  test('raw readers retain the sentinel and trailing records that a parsed stream ignores', async () => {
    const wire = 'data: {"id":1}\n\ndata: [DONE]\n\nevent: extra\ndata: tail';
    const raw = _iterSSEMessages(responseForSSE(wire), new AbortController());
    await expect(collect(raw)).resolves.toEqual([
      { event: null, data: '{"id":1}', raw: ['data: {"id":1}'] },
      { event: null, data: '[DONE]', raw: ['data: [DONE]'] },
      { event: 'extra', data: 'tail', raw: ['event: extra', 'data: tail'] },
    ]);
    const parsed = Stream.fromSSEResponse(responseForSSE(wire), new AbortController());
    await expect(collect(parsed)).resolves.toEqual([{ id: 1 }]);
  });

  test('preserves unread events and a split UTF-8 character when a packed read is reused', async () => {
    const bytes = encoder.encode('data: first\n\ndata: second\n\ndata: 🌊');
    const chunk = bytes.subarray(0, -1);
    const tail = bytes.subarray(-1);
    const body = ReadableStreamFrom([chunk, tail]);
    const events = _iterSSEMessages(new Response(body), new AbortController());

    await expect(events.next()).resolves.toMatchObject({ value: { data: 'first' } });
    chunk.fill(0);
    await expect(collect(events)).resolves.toMatchObject([{ data: 'second' }, { data: '🌊' }]);
  });

  test('retains the longest partial separator between separately scanned chunks', async () => {
    const response = new Response(
      ReadableStreamFrom([
        encoder.encode('data: first\r\n\r'),
        encoder.encode('\ndata: second\r\n'),
        encoder.encode('\r\n'),
      ]),
    );

    await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toMatchObject([
      { event: null, data: 'first' },
      { event: null, data: 'second' },
    ]);
  });

  test('only rescans delimiter overlap when receiving one byte at a time', async () => {
    const findDelimiter = vi.spyOn(lineDecoders, 'findDoubleNewlineIndex');
    const payload = 'x'.repeat(256);
    const event = encoder.encode(`data: ${payload}\n\n`);
    const response = new Response(ReadableStreamFrom(Array.from(event, (byte) => Uint8Array.of(byte))));

    try {
      await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toMatchObject([
        { event: null, data: payload },
      ]);

      expect(findDelimiter).toHaveBeenCalled();
      const scannedBytes = findDelimiter.mock.calls.reduce((total, [buffer]) => total + buffer.byteLength, 0);
      expect(scannedBytes).toBeLessThan(event.byteLength * 5);
    } finally {
      findDelimiter.mockRestore();
    }
  });

  test('copies fragmented SSE data a linear number of times', async () => {
    const payload = 'x'.repeat(4096);
    const event = encoder.encode(`data: ${payload}\n\n`);
    const response = new Response(ReadableStreamFrom(Array.from(event, (byte) => Uint8Array.of(byte))));
    const copyBytes = vi.spyOn(Uint8Array.prototype, 'set');

    try {
      await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toMatchObject([
        { event: null, data: payload },
      ]);

      const copiedBytes = copyBytes.mock.calls.reduce((total, [source]) => total + source.length, 0);
      expect(copiedBytes).toBeLessThan(event.byteLength * 8);
    } finally {
      copyBytes.mockRestore();
    }
  });

  test('compacts consumed prefixes without overwriting retained SSE frames', async () => {
    const firstFrame = encoder.encode('data: first\r\n\r\n');
    const response = new Response(
      ReadableStreamFrom([
        encoder.encode('data: first\r\n\r\ndata: second\r\n\r'),
        encoder.encode('\n'),
        encoder.encode('data: third\r\n\r\n'),
      ]),
    );
    const compactBytes = vi.spyOn(Uint8Array.prototype, 'copyWithin');
    const decodeLines = vi.spyOn(lineDecoders.LineDecoder.prototype, 'decode');

    try {
      await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toMatchObject([
        { event: null, data: 'first' },
        { event: null, data: 'second' },
        { event: null, data: 'third' },
      ]);

      expect(compactBytes).toHaveBeenCalled();
      expect(decodeLines.mock.calls[0]?.[0]).toEqual(firstFrame);
    } finally {
      decodeLines.mockRestore();
      compactBytes.mockRestore();
    }
  });

  test('does not compact a large live event to reclaim a small consumed prefix', async () => {
    const payload = 'x'.repeat(4096);
    const response = new Response(
      ReadableStreamFrom([encoder.encode(`data: first\n\ndata: ${payload}`), encoder.encode('\n\n')]),
    );
    const compactBytes = vi.spyOn(Uint8Array.prototype, 'copyWithin');

    try {
      await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toMatchObject([
        { event: null, data: 'first' },
        { event: null, data: payload },
      ]);

      expect(compactBytes).not.toHaveBeenCalled();
    } finally {
      compactBytes.mockRestore();
    }
  });

  test.each([
    ['no trailing newline', 'data: {"flushed":true}'],
    ['a single LF', 'data: {"flushed":true}\n'],
    ['a single CR', 'data: {"flushed":true}\r'],
    ['a single CRLF', 'data: {"flushed":true}\r\n'],
  ])('emits an SSE message that ends with %s', async (_, wire) => {
    const response = responseForSSE(wire);

    await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toMatchObject([
      { event: null, data: '{"flushed":true}' },
    ]);
  });

  test('emits exactly one SSE message that ends with two carriage returns', async () => {
    const response = responseForSSE('data: {"flushed":true}\r\r');

    await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toMatchObject([
      { event: null, data: '{"flushed":true}' },
    ]);
  });

  test.each([
    ['a trailing blank line', '\n\n'],
    ['a single trailing newline', '\n'],
    ['no trailing newline', ''],
  ])('delivers every event when the final record ends with %s', async (_, ending) => {
    const response = responseForSSE(`data: {"id":1}\n\ndata: {"id":2}${ending}`);

    await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toMatchObject([
      { event: null, data: '{"id":1}' },
      { event: null, data: '{"id":2}' },
    ]);
  });

  test('does not emit a comment-only trailer after a completed event', async () => {
    const response = responseForSSE('data: {"id":1}\n\n: keepalive');

    await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toMatchObject([
      { event: null, data: '{"id":1}' },
    ]);
  });

  test('does not emit a comment-only stream at EOF', async () => {
    const response = responseForSSE(': keepalive');

    await expect(collect(_iterSSEMessages(response, new AbortController()))).resolves.toEqual([]);
  });

  test('does not flush a leftover event after abort', async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(source) {
        source.enqueue(encoder.encode('data: {"id":1}\n\ndata: {"id":2}'));
      },
      cancel,
    });
    const controller = new AbortController();
    const events = _iterSSEMessages(new Response(body), controller);

    await expect(events.next()).resolves.toMatchObject({ value: { data: '{"id":1}' }, done: false });
    controller.abort();
    await expect(events.next()).resolves.toEqual({ value: undefined, done: true });
    expect(cancel).toHaveBeenCalled();
  });
});
