/* oxlint-disable anti-slop/no-runtime-typeof, anti-slop/no-unknown-parameters -- This is the raw WebSocket I/O boundary. JSON.parse accepts any JSON; validate only the buffer discriminants and preserve all other valid raw frames. */
import { OpenAIError } from '../core/error';
import { flattenRawData } from './ws';
import type { RawWebSocketData } from './ws';
import { decodeUTF8 } from './utils/bytes';

/** Responses audio buffers cannot survive a WebSocket replacement. */
export function validateQueuedAudioBuffer(data: RawWebSocketData): void {
  const flat = flattenRawData(data);
  const text =
    typeof flat === 'string'
      ? flat
      : decodeUTF8(
          ArrayBuffer.isView(flat)
            ? new Uint8Array(flat.buffer, flat.byteOffset, flat.byteLength)
            : new Uint8Array(flat),
        );
  let event: unknown;
  try {
    event = JSON.parse(text);
  } catch {
    // Raw non-JSON frames retain their existing transport behavior.
    return;
  }
  if (typeof event !== 'object' || event === null || !('type' in event)) {
    return;
  }
  const usesBuffer =
    event.type === 'content_part_buffer.create' ||
    event.type === 'content_part_buffer.append' ||
    event.type === 'content_part_buffer.delete' ||
    (event.type === 'response.create' &&
      'input' in event &&
      Array.isArray(event.input) &&
      event.input.some(
        (item: unknown) =>
          typeof item === 'object' &&
          item !== null &&
          'content' in item &&
          Array.isArray(item.content) &&
          item.content.some(
            (part: unknown) =>
              typeof part === 'object' &&
              part !== null &&
              'type' in part &&
              part.type === 'content_part_buffer_reference',
          ),
      ));
  if (usesBuffer) {
    throw new OpenAIError('Cannot queue WebSocket audio buffer traffic with automatic reconnect enabled.');
  }
}
