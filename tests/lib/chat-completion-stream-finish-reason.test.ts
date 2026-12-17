import { vi } from 'vitest';
import OpenAI from 'openai';
import { ChatCompletionStream } from 'openai/lib/ChatCompletionStream';
import { Stream } from 'openai/streaming';
import { expectType } from '../utils/typing';

const audioFrames = [
  {
    id: 'chatcmpl-audio',
    object: 'chat.completion.chunk',
    created: 1,
    model: 'audio-test',
    choices: [
      { index: 0, delta: { role: 'assistant', audio: { id: 'audio-1', data: 'ab', transcript: 'Hi' } } },
    ],
  },
  {
    id: 'chatcmpl-audio',
    object: 'chat.completion.chunk',
    created: 1,
    model: 'audio-test',
    choices: [{ index: 0, delta: { audio: { data: 'cd', transcript: '!' } }, finish_reason: 'stop' }],
  },
  {
    id: 'chatcmpl-audio',
    object: 'chat.completion.chunk',
    created: 1,
    model: 'audio-test',
    choices: [{ index: 0, delta: { audio: { expires_at: 0 } } }],
  },
];

test('the public create stream supplies the published nullable finish reason, including before and after stop', async () => {
  const client = new OpenAI({
    apiKey: 'test-key',
    fetch: async () =>
      new Response(
        `${audioFrames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')}data: [DONE]\n\n`,
        { headers: { 'Content-Type': 'text/event-stream', 'x-request-id': 'test-request' } },
      ),
  });
  const { data: stream, request_id } = await client.chat.completions
    .create({
      model: 'audio-test',
      messages: [{ role: 'user', content: 'Hi' }],
      stream: true,
    })
    .withResponse();
  const reasons: (OpenAI.Chat.ChatCompletion.Choice['finish_reason'] | null)[] = [];
  for await (const chunk of stream) {
    for (const choice of chunk.choices) {
      expectType<OpenAI.Chat.ChatCompletion.Choice['finish_reason'] | null>(choice.finish_reason);
      reasons.push(choice.finish_reason);
    }
  }
  expect(request_id).toBe('test-request');
  expect(reasons).toEqual([null, 'stop', null]);
});

test('transported chat streams normalize emitted chunks without erasing the final stop or audio', async () => {
  const wire = new Stream(async function* wire() {
    yield* audioFrames;
  }, new AbortController());
  const stream = ChatCompletionStream.fromReadableStream(wire.toReadableStream());
  const emitted: unknown[] = [];
  stream.on('chunk', (chunk) => emitted.push(chunk.choices[0]?.finish_reason));
  const final = await stream.finalChatCompletion();
  expect(emitted).toEqual([null, 'stop', null]);
  expect(final.choices[0]).toMatchObject({
    finish_reason: 'stop',
    message: { audio: { id: 'audio-1', data: 'abcd', transcript: 'Hi!', expires_at: 0 } },
  });
});

test('create preserves a supplied stream instance and normalizes its iterator', async () => {
  let supplied: Stream<unknown> | undefined;
  class CustomStream<T> extends Stream<T> {
    marker() {
      return this.controller.signal.aborted ? 'aborted' : 'custom';
    }
    static override fromSSEResponse<T>(
      response: Response,
      controller: AbortController,
      client?: OpenAI,
      synthesizeEventData?: boolean,
    ): Stream<T> {
      const decoded = Stream.fromSSEResponse<T>(response, controller, client, synthesizeEventData);
      const custom = new CustomStream(() => decoded[Symbol.asyncIterator](), controller);
      supplied = custom;
      return custom;
    }
  }
  const client = new OpenAI({
    apiKey: 'test-key',
    fetch: async () =>
      new Response(
        `${audioFrames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')}data: [DONE]\n\n`,
        { headers: { 'Content-Type': 'text/event-stream' } },
      ),
  });
  const stream = await client.chat.completions.create(
    { model: 'audio-test', messages: [], stream: true },
    { __streamClass: CustomStream },
  );
  expect(stream).toBe(supplied);
  if (!(stream instanceof CustomStream)) {
    throw new Error('Custom stream replaced');
  }
  expect(stream.marker()).toBe('custom');
  const reasons = [];
  for await (const chunk of stream) {
    reasons.push(chunk.choices[0]?.finish_reason);
  }
  expect(reasons).toEqual([null, 'stop', null]);
});

test.each(['return', 'throw'])(
  'the chat stream normalizes and releases its reader on iterator %s',
  async (method) => {
    const body = new ReadableStream<Uint8Array>({
      start(source) {
        source.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(audioFrames[0])}\n\n`));
      },
    });
    const client = new OpenAI({
      apiKey: 'test-key',
      fetch: async () => new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }),
    });
    const stream = await client.chat.completions.create({ model: 'audio-test', messages: [], stream: true });
    const owner = stream[Symbol.asyncIterator]();
    const unused = stream[Symbol.asyncIterator]();
    await unused.return?.();
    await expect(owner.next()).resolves.toMatchObject({
      value: { choices: [{ finish_reason: null }] },
    });
    await expect(stream[Symbol.asyncIterator]().next()).rejects.toThrow('consumed stream');
    expect(stream.controller.signal.aborted).toBe(false);
    if (method === 'throw') {
      const error = new DOMException('injected by consumer', 'AbortError');
      await expect(owner.throw?.(error)).rejects.toBe(error);
    } else {
      await owner.return?.();
    }
    expect(stream.controller.signal.aborted).toBe(true);
    expect(body.locked).toBe(false);
  },
);

test.each(['prototype', 'late decorator'])('preserves the %s when an iterator is wrapped', async (kind) => {
  const client = new OpenAI({
    apiKey: 'test-key',
    fetch: async () => new Response(`data: ${JSON.stringify(audioFrames[0])}\n\n`),
  });
  const observed = vi.fn();
  const spy = kind === 'prototype' ? vi.spyOn(Stream.prototype, Symbol.asyncIterator) : undefined;
  try {
    const stream = await client.chat.completions.create({ model: 'audio-test', messages: [], stream: true });
    const iterator = stream[Symbol.asyncIterator]();
    if (kind === 'late decorator') {
      stream.__betaTransformIterator((start) => () => {
        observed();
        return start();
      });
    }
    await expect(iterator.next()).resolves.toMatchObject({ value: { choices: [{ finish_reason: null }] } });
    await iterator.return?.();
    expect(spy ?? observed).toHaveBeenCalledTimes(1);
  } finally {
    spy?.mockRestore();
  }
});

test('a rejected return after late decoration closes the chat stream without reading ahead', async () => {
  const response = new Response('data: {"choices":[]}\n\ndata: {"choices":[]}\n\n');
  const client = new OpenAI({ apiKey: 'test-key', fetch: async () => response });
  const stream = await client.chat.completions.create({ model: 'test', messages: [], stream: true });
  const iterator = stream[Symbol.asyncIterator]();
  stream.__betaTransformIterator((start) => start);
  await iterator.next();
  const failure = new Error('failed consumer');
  await expect(iterator.return?.(Promise.reject(failure))).rejects.toBe(failure);
  expect(stream.controller.signal.aborted).toBe(true);
  expect(response.body?.locked).toBe(false);
});

test('both chat branches normalize omitted finish reasons', async () => {
  const client = new OpenAI({
    apiKey: 'test-key',
    fetch: async () =>
      new Response(audioFrames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')),
  });
  const stream = await client.chat.completions.create({ model: 'audio-test', messages: [], stream: true });
  await Promise.all(
    stream.tee().map(async (branch) => {
      const reasons = [];
      for await (const chunk of branch) {
        reasons.push(chunk.choices[0]?.finish_reason);
      }
      expect(reasons).toEqual([null, 'stop', null]);
    }),
  );
});

test('an abort while parsing a malformed chat event ends the stream', async () => {
  const logger = {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(() => {
      throw new DOMException('aborted', 'AbortError');
    }),
  };
  const client = new OpenAI({
    apiKey: 'test-key',
    logger,
    logLevel: 'error',
    fetch: async () => new Response('data: {\n\n'),
  });
  const stream = await client.chat.completions.create({ model: 'audio-test', messages: [], stream: true });
  await expect(stream[Symbol.asyncIterator]().next()).resolves.toMatchObject({ done: true });
  expect(logger.error).toHaveBeenCalledTimes(1);
});
