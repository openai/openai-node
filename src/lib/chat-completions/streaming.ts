import type { Stream } from '../../core/streaming';
import { mappedSSEIterators, teeSources } from '../../internal/stream-utils';
import type { ChatCompletionChunk } from '../../resources/chat/completions/completions';

/** Wire chunks can omit the finish reason, including the final audio expiry update. */
export type ChatCompletionWireChunk = Omit<ChatCompletionChunk, 'choices'> & {
  choices: (Omit<ChatCompletionChunk.Choice, 'finish_reason'> & {
    finish_reason?: ChatCompletionChunk.Choice['finish_reason'];
  })[];
};

export function normalizeChatCompletionChunk(chunk: ChatCompletionWireChunk): ChatCompletionChunk {
  if (!Array.isArray(chunk?.choices)) {
    // SAFETY: This is an opaque provider record, with no choices to normalize.
    // Preserve the existing SSE pass-through; the SDK does not validate these records.
    return chunk as ChatCompletionChunk;
  }
  return {
    ...chunk,
    choices: chunk.choices.map((choice) => ({ ...choice, finish_reason: choice.finish_reason ?? null })),
  };
}

export function normalizeChatCompletionStream(
  stream: Stream<ChatCompletionWireChunk>,
): Stream<ChatCompletionChunk> {
  const { [Symbol.asyncIterator]: start } = stream;
  const iterator = start.bind(stream);

  function fallback() {
    let active: AsyncIterator<ChatCompletionWireChunk> | undefined;
    const getSource = () => (active ??= iterator());

    async function* normalizedChunks() {
      const source = { [Symbol.asyncIterator]: getSource };
      for await (const chunk of source) {
        yield normalizeChatCompletionChunk(chunk);
      }
    }

    // Share the same custom iterator for normalized reads and direct tee cancellation.
    const chunks = normalizedChunks();
    teeSources.set(chunks, getSource);
    return chunks;
  }

  stream[Symbol.asyncIterator] = () => {
    const mapped = mappedSSEIterators.get(stream);
    if (!mapped) {
      return fallback();
    }
    return mapped(start, normalizeChatCompletionChunk, fallback);
  };

  // SAFETY: The installed iterator normalizes every wire chunk before exposing it.
  return stream as Stream<ChatCompletionChunk>;
}
