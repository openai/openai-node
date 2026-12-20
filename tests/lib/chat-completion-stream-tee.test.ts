import { vi } from 'vitest';
import OpenAI from 'openai';
import { Stream } from 'openai/streaming';

test.each([
  { read: false, override: false, separate: false },
  { read: true, override: false, separate: false },
  { read: true, override: true, separate: false },
  { read: false, override: false, separate: true },
  { read: true, override: false, separate: true },
])(
  'closing both Chat branches cancels the queue (pending: $read, override: $override, separate SDK: $separate)',
  async ({ read, override, separate }) => {
    const cancel = vi.fn();
    class QueueStream<T> extends Stream<T> {
      static override fromSSEResponse<T>(response: Response, controller: AbortController): Stream<T> {
        const start = (): AsyncIterator<T> => {
          const reader = new ReadableStream<T>({ cancel }, { highWaterMark: 0 }).getReader();
          return {
            next: () => reader.read(),
            async return() {
              await reader.cancel();
              return { done: true, value: undefined };
            },
          };
        };
        if (override) {
          const stream = super.fromSSEResponse<T>(response, controller);
          stream[Symbol.asyncIterator] = start;
          return stream;
        }
        return new QueueStream<T>(start, controller);
      }
    }

    // Loading the client separately models a CommonJS Stream with an ESM client.
    let Client = OpenAI;
    if (separate) {
      vi.resetModules();
      const sdk = await import('openai');
      Client = sdk.default;
    }
    const client = new Client({ apiKey: 'test-key', fetch: async () => new Response('') });
    const stream = await client.chat.completions.create(
      { model: 'test', messages: [], stream: true },
      { __streamClass: QueueStream },
    );
    const [left, right] = stream.tee();
    const a = left[Symbol.asyncIterator]();
    const b = right[Symbol.asyncIterator]();
    const pending = read ? a.next() : undefined;
    await a.return?.();
    expect(cancel).not.toHaveBeenCalled();
    await expect(b.return?.()).resolves.toMatchObject({ done: true });
    if (pending) {
      await expect(pending).resolves.toMatchObject({ done: true });
    }
    expect(cancel).toHaveBeenCalledTimes(1);
  },
);
