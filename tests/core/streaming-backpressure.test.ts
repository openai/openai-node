import { afterEach, vi } from 'vitest';
import OpenAI from 'openai';
import { Stream } from 'openai/core/streaming';
import { LineDecoder } from 'openai/internal/decoders/line';

const encoder = new TextEncoder();

function packedBody(prefix: string) {
  const tail = 'data: {"unused":true}\n\n'.repeat(100_000);
  const bytes = encoder.encode(prefix + tail);
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>(
    {
      start(controller) {
        controller.enqueue(bytes);
      },
      pull() {
        throw new Error('Read beyond the packed transport chunk');
      },
      cancel,
    },
    { highWaterMark: 0 },
  );
  return { body, cancel };
}

afterEach(() => vi.restoreAllMocks());

test('does not decode packed SSE records ahead of the consumer', async () => {
  const first = 'data: {"type":"response.output_text.delta","delta":"hello"}\n\n';
  const { body, cancel } = packedBody(first);
  const decode = vi.spyOn(LineDecoder.prototype, 'decode');
  const client = new OpenAI({
    apiKey: 'test-key',
    maxRetries: 0,
    fetch: async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
  });
  const stream = await client.responses.create({ model: 'gpt-5.6-luna', input: 'Hello', stream: true });
  const iterator = stream[Symbol.asyncIterator]();

  try {
    await expect(iterator.next()).resolves.toMatchObject({ value: { delta: 'hello' }, done: false });
    expect(decode).toHaveBeenCalledTimes(1);
    const chunk = decode.mock.calls[0]?.[0];
    expect(chunk instanceof Uint8Array ? chunk.byteLength : null).toBe(encoder.encode(first).byteLength);
  } finally {
    await iterator.return?.();
  }

  expect(cancel).toHaveBeenCalledTimes(1);
  expect(body.locked).toBe(false);
});

test('does not decode the packed tail after the completion sentinel', async () => {
  const first = 'data: {"id":1}\n\n';
  const done = 'data: [DONE]\n\n';
  const { body, cancel } = packedBody(first + done);
  const decode = vi.spyOn(LineDecoder.prototype, 'decode');
  const controller = new AbortController();
  const iterator = Stream.fromSSEResponse(new Response(body), controller)[Symbol.asyncIterator]();

  try {
    await expect(iterator.next()).resolves.toEqual({ value: { id: 1 }, done: false });
    await expect(iterator.next()).resolves.toEqual({ value: undefined, done: true });
    expect(
      decode.mock.calls.map(([chunk]) => (chunk instanceof Uint8Array ? chunk.byteLength : null)),
    ).toEqual([encoder.encode(first).byteLength, encoder.encode(done).byteLength]);
  } finally {
    await iterator.return?.();
  }

  expect(cancel).toHaveBeenCalledTimes(1);
  expect(body.locked).toBe(false);
  expect(controller.signal.aborted).toBe(false);
});

test('decodes in place and releases an oversized frame before continuing a split record', async () => {
  const first = `data: {"text":"${'a'.repeat(256 * 1024)}"}\r\n\r\n`;
  const bytes = encoder.encode(`${first}data: {"text":"🌏"}\r\n\r\ndata: {"id":3}`);
  const split = encoder.encode(`${first}data: {"text":"`).length + 1;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes.subarray(0, split));
      controller.enqueue(bytes.subarray(split));
      controller.close();
    },
  });
  const decode = vi.spyOn(LineDecoder.prototype, 'decode');
  const events = Stream.fromSSEResponse(new Response(body), new AbortController());
  const iterator = events[Symbol.asyncIterator]();

  try {
    await expect(iterator.next()).resolves.toMatchObject({ value: { text: 'a'.repeat(256 * 1024) } });
    const frame = decode.mock.calls[0]?.[0];
    // The decoder borrows a view into the frame buffer, including room for the split tail.
    expect(frame instanceof Uint8Array && frame.buffer.byteLength).toBeGreaterThanOrEqual(split);
    await expect(iterator.next()).resolves.toMatchObject({ value: { text: '🌏' } });
    const next = decode.mock.calls[1]?.[0];
    expect(next instanceof Uint8Array && next.buffer.byteLength).toBeLessThanOrEqual(64 * 1024);
    await expect(iterator.next()).resolves.toMatchObject({ value: { id: 3 } });
    await expect(iterator.next()).resolves.toMatchObject({ done: true });
  } finally {
    await iterator.return?.();
  }
});
