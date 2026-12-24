import { OpenAIError, APIError } from './error';
import type { ReadableStream } from '../internal/shim-types';
import { makeReadableStream, ReadableStreamToAsyncIterable } from '../internal/shims';
import { findDoubleNewlineIndex, LineDecoder } from '../internal/decoders/line';
import { isAbortError, redactedSyntaxError } from '../internal/errors';
import { jsonStreams, mappedSSEIterators, sseReaderAborts, teeSources } from '../internal/stream-utils';
import { encodeUTF8 } from '../internal/utils/bytes';
import { loggerFor } from '../internal/utils/log';
import type { OpenAI } from '../client';

type Bytes = string | ArrayBuffer | Uint8Array | null | undefined;

function isTransportAbortError(error: unknown): boolean {
  return !(error instanceof APIError) && isAbortError(error);
}

type StreamTeeQueue<Item> = {
  readonly canceled: boolean;
  enqueue: (value: Promise<IteratorResult<Item>>) => void;
  dequeue: () => Promise<IteratorResult<Item>> | undefined;
  cancel: () => void;
};

function createStreamTeeQueue<Item>(): StreamTeeQueue<Item> {
  let entries: (Promise<IteratorResult<Item>> | undefined)[] = [];
  let head = 0;
  let canceled = false;

  return {
    get canceled() {
      return canceled;
    },
    enqueue(value) {
      if (!canceled) {
        entries.push(value);
      }
    },
    dequeue() {
      if (head === entries.length) {
        return undefined;
      }

      const value = entries[head];
      entries[head] = undefined;
      head += 1;

      if (head === entries.length) {
        entries = [];
        head = 0;
      } else if (head >= 1024 && head * 2 >= entries.length) {
        entries = entries.slice(head);
        head = 0;
      }

      return value;
    },
    cancel() {
      canceled = true;
      entries.length = 0;
      head = 0;
    },
  };
}

/** A decoded server-sent event before its JSON payload has been parsed. */
export type ServerSentEvent = {
  /** Explicit SSE event name, or `null` when the event has no `event:` field. */
  event: string | null;
  /** Joined contents of the event's `data:` fields. */
  data: string;
  /** Original event lines retained for diagnostics when parsing fails. */
  raw: string[];
};

/**
 * A single-consumption asynchronous API response stream.
 *
 * Use {@link Stream.tee} when two consumers need the same events. Breaking out of
 * a response-backed stream early aborts its request; branches created by `tee()`
 * instead share {@link Stream.controller} for explicit cancellation.
 */
export class Stream<Item> implements AsyncIterable<Item> {
  /** Abort controller for the underlying request and all branches created with `tee()`. */
  controller: AbortController;
  #client: OpenAI | undefined;
  #isTeeBranch = false;
  private iterator: () => AsyncIterator<Item>;

  /** Wraps an asynchronous event iterator and the controller that owns its request. */
  constructor(iterator: () => AsyncIterator<Item>, controller: AbortController, client?: OpenAI) {
    this.iterator = iterator;
    this.controller = controller;
    this.#client = client;
  }

  /**
   * Decodes an SSE response into parsed JSON events.
   *
   * The resulting stream can be consumed only once, ignores events after `[DONE]`, and
   * surfaces API error payloads as `APIError` instances in the default `legacy` mode.
   * In `events` mode, every parsed JSON payload remains a stream item. When
   * `synthesizeEventData` is enabled, each item also includes its SSE event name.
   * Custom factories that wrap this method should forward the optional fifth
   * argument to preserve the selected delivery mode.
   */
  static fromSSEResponse<Item>(
    response: Response,
    controller: AbortController,
    client?: OpenAI,
    synthesizeEventData?: boolean,
    streamMode: 'legacy' | 'events' = 'legacy',
  ): Stream<Item> {
    let consumed = false;
    const logger = client ? loggerFor(client) : console;

    function claim(): undefined {
      if (consumed) {
        throw new OpenAIError('Cannot iterate over a consumed stream, use `.tee()` to split the stream.');
      }
      consumed = true;
      return undefined;
    }

    function parse(sse: ServerSentEvent) {
      let data;
      try {
        data = JSON.parse(sse.data);
      } catch {
        logger.error(`Could not parse message into JSON:`);
        logger.error(`From chunk:`);
        throw redactedSyntaxError('Error reading response: malformed server-sent event JSON.');
      }

      if (streamMode === 'legacy') {
        if (sse.event?.startsWith('thread.')) {
          // SAFETY: Named SSE events use the public stream's event/data envelope; Item is the caller-selected API event contract.
          return { event: sse.event, data } as any;
        }

        if (sse.event === 'error') {
          throw new APIError(undefined, data?.error ?? data, undefined, response.headers);
        }

        if (data && data.error) {
          throw new APIError(undefined, data.error, undefined, response.headers);
        }
      }
      return synthesizeEventData ? { event: sse.event, data } : data;
    }

    const stream = new Stream<Item>(() => iterateSSE(response, controller, parse, claim), controller, client);
    jsonStreams.add(stream);
    mappedSSEIterators.set(stream, (start, transform, fallback) => {
      if (start !== defaultStreamIterator) {
        return fallback();
      }
      // A beta helper can install an iterator even after a caller obtains
      // one. Honor the decoration at the first next(), before claiming the body.
      function startMapped() {
        if (!mappedSSEIterators.has(stream)) {
          return fallback();
        }
        return claim();
      }
      return iterateSSE(response, controller, (event) => transform(parse(event)), startMapped, 'mapped');
    });
    return stream;
  }

  /**
   * Generates a Stream from a newline-separated ReadableStream
   * where each item is a JSON value.
   */
  static fromReadableStream<Item>(
    readableStream: ReadableStream,
    controller: AbortController,
    client?: OpenAI,
  ): Stream<Item> {
    let consumed = false;

    async function* iterLines(): AsyncGenerator<string, void, unknown> {
      const lineDecoder = new LineDecoder();
      const reader = readableStream.getReader();
      let closed = false;
      let cancelPromise: Promise<void> | undefined;
      const cancel = () => {
        cancelPromise ??= reader.cancel();
        cancelPromise.catch(() => undefined);
      };

      controller.signal.addEventListener('abort', cancel, { once: true });
      try {
        if (controller.signal.aborted) {
          cancel();
          return;
        }

        while (true) {
          const { value: chunk, done } = await reader.read();
          if (done) {
            closed = true;
            break;
          }
          if (controller.signal.aborted) {
            return;
          }

          for (const line of lineDecoder.decode(chunk)) {
            if (controller.signal.aborted) {
              return;
            }
            yield line;
          }
        }

        if (controller.signal.aborted) {
          return;
        }
        for (const line of lineDecoder.flush()) {
          if (controller.signal.aborted) {
            return;
          }
          yield line;
        }
      } finally {
        controller.signal.removeEventListener('abort', cancel);
        if (!closed) {
          cancel();
        }
        reader.releaseLock();
      }
    }

    async function* iterator(): AsyncIterator<Item, any, undefined> {
      if (consumed) {
        throw new OpenAIError('Cannot iterate over a consumed stream, use `.tee()` to split the stream.');
      }
      consumed = true;
      let done = false;
      try {
        for await (const line of iterLines()) {
          if (line) {
            let data: Item;
            try {
              // SAFETY: Item is the caller's NDJSON response contract; JSON syntax is parsed here without a per-resource runtime schema.
              data = JSON.parse(line) as Item;
            } catch (error) {
              if (error instanceof SyntaxError) {
                throw redactedSyntaxError('Error reading response: malformed newline-delimited JSON.');
              }

              throw error;
            }

            yield data;
          }
        }
        done = true;
      } catch (e) {
        // If the user calls `stream.controller.abort()`, we should exit without throwing.
        if (controller.signal.aborted || isAbortError(e)) {
          return;
        }
        throw e;
      } finally {
        // If the user `break`s, abort the ongoing request.
        if (!done) {
          controller.abort();
        }
      }
    }

    const stream = new Stream(iterator, controller, client);
    jsonStreams.add(stream);
    return stream;
  }

  /** Starts consuming this stream; attempting to consume it again throws. */
  [Symbol.asyncIterator](): AsyncIterator<Item> {
    return this.iterator();
  }

  /** Beta-only iterator decoration for Agents helpers, preserving custom stream identity.
   * @internal
   */
  __betaTransformIterator(
    transform: (iterator: () => AsyncIterator<Item>) => () => AsyncIterator<Item>,
  ): void {
    this.iterator = transform(this.iterator.bind(this));
    jsonStreams.delete(this);
    mappedSSEIterators.delete(this);
  }

  /**
   * Splits the stream into two streams which can be
   * independently read from at different speeds.
   * Closing a branch discards its buffered events without stopping its sibling.
   * Future reads on that branch finish immediately; previously issued `next()`
   * promises remain shared with its sibling and may still resolve with events.
   * Closing both branches invokes the source iterator's `return()` when available.
   * For {@link Stream.fromReadableStream}, closing both branches before iteration
   * starts does not cancel the supplied readable; cancel that readable directly.
   */
  tee(): [Stream<Item>, Stream<Item>] {
    const { controller } = this;
    const left = createStreamTeeQueue<Item>();
    const right = createStreamTeeQueue<Item>();
    const iterator = this[Symbol.asyncIterator]();
    const source = teeSources.get(iterator)?.() ?? iterator;

    const teeIterator = (queue: StreamTeeQueue<Item>): AsyncIterator<Item> => ({
      next: () => {
        if (queue.canceled) {
          return Promise.resolve({ value: undefined, done: true });
        }
        const buffered = queue.dequeue();
        if (buffered) {
          return buffered;
        }

        // A synchronous pull can call the sibling's next(). Reserve its place
        // before starting the read, while still starting the read synchronously.
        let result: Promise<IteratorResult<Item>>;
        const shared = Promise.resolve().then(() => result);
        (queue === left ? right : left).enqueue(shared);
        try {
          result = iterator.next();
        } catch (error) {
          result = Promise.reject(error);
        }
        return shared;
      },
      return: async () => {
        if (!queue.canceled) {
          queue.cancel();
          if (left.canceled && right.canceled) {
            await this.#cancelIterator(source, controller);
          }
        }
        return { value: undefined, done: true };
      },
    });

    const branch = (queue: StreamTeeQueue<Item>) => {
      const stream = new Stream(() => teeIterator(queue), controller, this.#client);
      stream.#isTeeBranch = true;
      return stream;
    };
    return [branch(left), branch(right)];
  }

  /**
   * Converts this stream to a newline-separated ReadableStream of
   * JSON stringified values in the stream
   * which can be turned back into a Stream with `Stream.fromReadableStream()`.
   * Canceling a response-backed readable aborts its request. Canceling a tee
   * branch discards its buffered events and leaves sibling consumers running.
   * Read or serialization failures also release the iterator without replacing the original error.
   */
  toReadableStream(): ReadableStream {
    const { controller } = this;
    let iter: AsyncIterator<Item>;
    let cancellation: Promise<void> | undefined;
    const cancel = () => (cancellation ??= this.#cancelIterator(iter, controller));

    return makeReadableStream({
      start: async () => {
        iter = this[Symbol.asyncIterator]();
      },
      async pull(ctrl: any) {
        try {
          const { value, done } = await iter.next();
          if (done) {
            return ctrl.close();
          }

          const bytes = encodeUTF8(JSON.stringify(value) + '\n');

          ctrl.enqueue(bytes);
        } catch (err) {
          ctrl.error(err);
          // An errored readable never invokes its cancel hook. Release the source ourselves,
          // without letting failed or stalled cleanup replace the read/serialization error.
          void cancel().catch(() => undefined);
        }
      },
      cancel,
    });
  }

  async #cancelIterator(iterator: AsyncIterator<unknown>, controller: AbortController): Promise<void> {
    const returnMethod = iterator.return;
    if (returnMethod) {
      if (!this.#isTeeBranch) {
        controller.abort();
      }
      // oxlint-disable-next-line anti-slop/no-reflect-apply -- Invoke the captured iterator method with its receiver even if a caller-supplied function shadows call.
      await Reflect.apply(returnMethod, iterator, []);
    }
  }
}

const { [Symbol.asyncIterator]: defaultStreamIterator } = Stream.prototype;

// A wrapped read or cancellation can stay pending after abort. Keep its
// handlers outside the request scope so it cannot retain the stream.
const ignoreCancellationError = () => undefined;

async function forwardResult<T>(
  pending: Promise<T>,
  resolve: (value: T) => void,
  reject: (error: unknown) => void,
) {
  try {
    resolve(await pending);
  } catch (error) {
    reject(error);
  }
}

// A suspended for-await loop keeps its last iterator result alive. Reuse a
// private slot so the decoder can drop the transport bytes before yielding.
type SSERead = { bytes: Bytes };

function createAbortableSSESource(
  body: NonNullable<Response['body']>,
  signal: AbortSignal,
  beforeReturn: () => void,
) {
  const reader = typeof body.getReader === 'function' ? body.getReader() : undefined;
  const source = reader
    ? {
        next: () => reader.read(),
        return: () => reader.cancel(),
      }
    : ReadableStreamToAsyncIterable<Bytes>(body)[Symbol.asyncIterator]();
  type ReadResult = Awaited<ReturnType<typeof source.next>>;
  const ended: IteratorReturnResult<undefined> = { value: undefined, done: true };
  const ready: IteratorYieldResult<SSERead> = { value: { bytes: undefined }, done: false };
  let closed = false;
  let canceled = false;
  let cancellation: Promise<unknown> | undefined;
  let interrupt: (() => void) | undefined;

  // Settle one promise from either the transport or abort. A separate abort
  // promise and Promise.race would allocate several promises per fragment.
  const interruptible = <T>(pending: Promise<T>, onAbort: T) =>
    // oxlint-disable-next-line promise/avoid-new -- AbortSignal callbacks need a portable Promise bridge.
    new Promise<T>((resolve, reject) => {
      interrupt = () => resolve(onAbort);
      void forwardResult(pending, resolve, reject);
    });

  const cancel = () => {
    if (canceled || closed) {
      return cancellation;
    }
    canceled = true;
    try {
      cancellation = Promise.resolve(source.return?.());
    } catch (error) {
      cancellation = Promise.reject(error);
    }
    cancellation.catch(ignoreCancellationError);
    return cancellation;
  };
  const abort = () => {
    queueMicrotask(() => {
      const resume = interrupt;
      if (resume) {
        // Preserve the ordering of competing transport failures. Cancellation
        // had one promise reaction before abort won the race. A read had two
        // because it also mapped abort to the end-of-stream result.
        queueMicrotask(canceled ? resume : () => queueMicrotask(resume));
      }
      cancel();
    });
  };
  const iterator = {
    async next(): Promise<IteratorResult<SSERead>> {
      if (signal.aborted) {
        return ended;
      }
      // Even a native reader can have an instrumented read or cancel method.
      // Interrupt the read independently, before inspecting a custom result.
      try {
        const result = await interruptible<ReadResult>(source.next(), ended);
        if (signal.aborted || result.done) {
          return ended;
        }
        ready.value.bytes = result.value;
        return ready;
      } finally {
        interrupt = undefined;
      }
    },
    async return() {
      beforeReturn();
      const pending = cancel();
      if (pending && !signal.aborted) {
        try {
          await interruptible(pending, undefined);
        } finally {
          interrupt = undefined;
        }
      }
      return ended;
    },
    [Symbol.asyncIterator]() {
      return this;
    },
  };

  return {
    iterator,
    finish() {
      closed = true;
    },
    start() {
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) {
        abort();
      }
    },
    async cleanup(failed: boolean) {
      let cleanupError: unknown;
      try {
        signal.removeEventListener('abort', abort);
      } catch (error) {
        cleanupError = error;
      }
      if (!closed) {
        const pending = cancel();
        if (pending && !failed && !signal.aborted) {
          try {
            await pending;
          } catch (error) {
            cleanupError ??= error;
          }
        }
      }
      if (reader) {
        try {
          reader.releaseLock();
        } catch (error) {
          cleanupError ??= error;
        }
      }
      if (cleanupError !== undefined && !failed && !signal.aborted) {
        throw cleanupError;
      }
    },
  };
}

/**
 * Decodes complete SSE records from a response and aborts when its body is absent.
 * Complete events are decoded on demand without imposing a line or event size limit.
 *
 * @yields {ServerSentEvent} Each decoded server-sent event in wire order.
 */
export function _iterSSEMessages(
  response: Response,
  controller: AbortController,
): AsyncGenerator<ServerSentEvent, void, unknown> {
  return iterateSSE(response, controller, (event) => event);
}

function requireSSEBody(response: Response, controller: AbortController) {
  if (!response.body) {
    controller.abort();
    // SAFETY: navigator is optional across SDK runtimes; this compatibility branch checks its presence before identifying React Native.
    if (
      (globalThis as any).navigator !== undefined &&
      (globalThis as any).navigator.product === 'ReactNative'
    ) {
      throw new OpenAIError(
        `The default react-native fetch implementation does not support streaming. Please use expo/fetch: https://docs.expo.dev/versions/latest/sdk/expo/#expofetch-api`,
      );
    }
    throw new OpenAIError(`Attempted to iterate over a response with no body`);
  }
  return response.body;
}

// Parse a record in the same turn that decodes it. Only parsed streams own the
// request and treat [DONE] as a sentinel. Raw consumers receive every record.
async function* iterateSSE<Item>(
  response: Response,
  controller: AbortController,
  project: (event: ServerSentEvent) => Item,
  claim?: () => undefined | AsyncGenerator<Item>,
  delivery?: 'mapped',
): AsyncGenerator<Item, void, unknown> {
  const override = claim?.();
  if (override) {
    // Delegation can turn a rejected return value into another pull.
    for await (const item of override) {
      yield item;
    }
    return;
  }
  const sseDecoder = new SSEDecoder(claim === undefined);
  const { signal } = controller;
  const chunks = createSSEChunkDecoder(signal);
  let sentinel = false;
  let completed = false;
  let yielding = false;

  function abortIfIncomplete() {
    if (claim && !sentinel && !completed && !signal.aborted) {
      controller.abort();
    }
  }

  function atEnd(sse: ServerSentEvent) {
    sentinel = claim !== undefined && sse.data === '[DONE]';
    return sentinel;
  }

  function deliver(event: ServerSentEvent) {
    const item = project(event);
    yielding = true;
    return item;
  }

  function handleError(error: unknown) {
    // Throwing into the outer mapper must reject even for AbortError. Only
    // cancellation from the transport should end a mapped stream silently.
    if (delivery === 'mapped' && yielding) {
      throw error;
    }
    if (sentinel) {
      // Cancellation failed after [DONE]. Preserve the final event and abort the request.
      if (!signal.aborted) {
        sseReaderAborts.set(signal, 'done');
      }
      controller.abort();
      return;
    }
    if (signal.aborted && error === signal.reason) {
      return;
    }
    const aborted = claim ? isTransportAbortError(error) : signal.aborted && isAbortError(error);
    if (!aborted) {
      throw error;
    }
    if (claim && !signal.aborted) {
      sseReaderAborts.set(signal, 'interrupted');
    }
  }

  try {
    const body = requireSSEBody(response, controller);
    const source = createAbortableSSESource(body, signal, abortIfIncomplete);
    let failed = false;
    try {
      source.start();
      for await (const read of source.iterator) {
        for (let lines = chunks.decode(read); lines; lines = chunks.next()) {
          if (signal.aborted) {
            return;
          }
          const single = sseDecoder.singleDataEvent(lines);
          if (single) {
            if (atEnd(single)) {
              return;
            }
            yield deliver(single);
            yielding = false;
            continue;
          }
          for (const line of lines) {
            if (signal.aborted) {
              return;
            }
            const sse = sseDecoder.decode(line);
            if (sse) {
              if (atEnd(sse)) {
                return;
              }
              yield deliver(sse);
              yielding = false;
            }
          }
        }
      }
      if (signal.aborted) {
        return;
      }
      source.finish();
      // A final blank line delivers a pending event when the server omitted it.
      for (const line of [...chunks.flush(), '']) {
        if (signal.aborted) {
          return;
        }
        const sse = sseDecoder.decode(line);
        if (sse) {
          if (atEnd(sse)) {
            return;
          }
          yield deliver(sse);
          yielding = false;
        }
      }
    } catch (error) {
      failed = true;
      throw error;
    } finally {
      await source.cleanup(failed);
    }
    completed = true;
  } catch (error) {
    handleError(error);
  } finally {
    abortIfIncomplete();
  }
}

// A `\r\n\r\n` separator may retain up to three bytes from the previous chunk.
const DOUBLE_NEWLINE_DELIMITER_MAX_OVERLAP_BYTES = 3;

function isSingleSSERecord(chunk: Uint8Array): boolean {
  const { length } = chunk;
  const last = chunk[length - 1];
  if (last !== 0x0a && last !== 0x0d) {
    return false;
  }

  // Native searches pay off on long lines. Only scan a fresh read this way.
  // Repeatedly scanning the remaining bytes of a packed read can be quadratic.
  if (
    length >= 4096 &&
    last === 0x0a &&
    chunk[length - 2] === 0x0a &&
    chunk.indexOf(0x0a, 0) === length - 2 &&
    !chunk.includes(0x0d, 0)
  ) {
    return true;
  }
  return findDoubleNewlineIndex(chunk) === length;
}

const SSE_BUFFER_BYTES = 64 * 1024;

function resizeSSEBuffer(data: Uint8Array, start: number, end: number, capacity: number) {
  const next = new Uint8Array(capacity);
  next.set(data.subarray(start, end));
  return next;
}

// Split each read lazily so the consumer can stop before decoding the next record.
function createSSEChunkDecoder(signal: AbortSignal) {
  const decoder = new LineDecoder();
  let data = new Uint8Array();
  let dataStart = 0;
  let dataEnd = 0;
  let searchStartIndex = 0;

  function decode(read: SSERead): string[] | undefined {
    const chunk = read.bytes;
    read.bytes = undefined;
    if (signal.aborted || chunk == null) {
      return;
    }

    let binaryChunk: Uint8Array;
    if (typeof chunk === 'string') {
      binaryChunk = encodeUTF8(chunk);
    } else {
      binaryChunk = ArrayBuffer.isView(chunk) ? chunk : new Uint8Array(chunk);
    }

    // The caller decodes a complete record synchronously before yielding to the consumer.
    if (dataStart === dataEnd && isSingleSSERecord(binaryChunk)) {
      return decoder.decode(binaryChunk);
    }

    if (dataEnd + binaryChunk.length > data.length) {
      const bufferedLength = dataEnd - dataStart;

      // Compact only when it reclaims substantial space without moving a large live tail repeatedly.
      if (dataStart >= data.length / 2 && bufferedLength + binaryChunk.length <= data.length) {
        data.copyWithin(0, dataStart, dataEnd);
      } else {
        const capacity = Math.max(data.length * 2, bufferedLength + binaryChunk.length);
        data = resizeSSEBuffer(data, dataStart, dataEnd, capacity);
      }

      searchStartIndex -= dataStart;
      dataStart = 0;
      dataEnd = bufferedLength;
    }

    data.set(binaryChunk, dataEnd);
    dataEnd += binaryChunk.length;

    return next();
  }

  function next(): string[] | undefined {
    if (signal.aborted) {
      return;
    }
    // Most small fragments contain no line ending. Skip them without creating
    // a view, leaving a possible delimiter at the end for the next read.
    while (searchStartIndex < dataEnd) {
      const byte = data[searchStartIndex];
      if (byte === 0x0a || byte === 0x0d) {
        break;
      }
      searchStartIndex += 1;
    }
    if (searchStartIndex === dataEnd) {
      return;
    }

    const index = findDoubleNewlineIndex(data.subarray(searchStartIndex, dataEnd));
    if (index === -1) {
      searchStartIndex = Math.max(dataStart, dataEnd - DOUBLE_NEWLINE_DELIMITER_MAX_OVERLAP_BYTES);
      return;
    }
    const end = searchStartIndex + index;
    // Leave room to grow and avoid repeatedly moving a large packed tail.
    const remaining = dataEnd - end;
    const shrink = data.length > SSE_BUFFER_BYTES * 2 && remaining <= data.length / 4;
    // A view is safe only if we retire the buffer before any further writes.
    const lines = decoder.decode(shrink ? data.subarray(dataStart, end) : data.slice(dataStart, end));
    dataStart = end;
    if (shrink) {
      data = resizeSSEBuffer(data, dataStart, dataEnd, Math.max(SSE_BUFFER_BYTES, remaining * 2));
      dataStart = 0;
      dataEnd = remaining;
    }
    searchStartIndex = dataStart;
    return lines;
  }

  return {
    decode,
    next,
    flush() {
      const trailing = dataEnd > dataStart ? decoder.decode(data.subarray(dataStart, dataEnd)) : [];
      data = new Uint8Array();
      return [...trailing, ...decoder.flush()];
    },
  };
}

class SSEDecoder {
  private data: string[];
  private event: string | null = null;
  private chunks: string[];

  private readonly keepRaw: boolean;

  constructor(keepRaw: boolean) {
    this.keepRaw = keepRaw;
    this.data = [];
    this.chunks = [];
  }

  // A complete data-only record needs no field accumulator. A prior comment or
  // unknown field still belongs to the next raw event, even across blank lines.
  singleDataEvent(lines: string[]): ServerSentEvent | undefined {
    const [line, end] = lines;
    if (
      this.chunks.length ||
      this.event !== null ||
      this.data.length ||
      lines.length !== 2 ||
      end !== '' ||
      !line?.startsWith('data:')
    ) {
      return;
    }
    return { event: null, data: line.slice(line[5] === ' ' ? 6 : 5), raw: [line] };
  }

  decode(line: string) {
    if (line.endsWith('\r')) {
      line = line.slice(0, -1);
    }

    if (!line) {
      // Only raw readers expose event-only blocks. An explicit empty data field
      // still counts as a field and must reach the JSON parser.
      if (!this.keepRaw && this.data.length === 0) {
        this.event = null;
        return null;
      }
      if (!this.event && !this.data.length) {
        return null;
      }

      const sse: ServerSentEvent = {
        event: this.event,
        data: this.data.join('\n'),
        raw: this.chunks,
      };

      this.event = null;
      this.data = [];
      this.chunks = [];

      return sse;
    }

    // Parsed consumers never expose raw lines. Do not accumulate keepalives
    // on a long-lived connection between data events.
    if (this.keepRaw) {
      this.chunks.push(line);
    }

    if (line.startsWith(':')) {
      return null;
    }

    const [fieldname, , initialValue] = partition(line, ':');
    let value = initialValue;

    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    if (fieldname === 'event') {
      this.event = value;
    } else if (fieldname === 'data') {
      this.data.push(value);
    }

    return null;
  }
}

function partition(str: string, delimiter: string): [string, string, string] {
  const index = str.indexOf(delimiter);
  if (index !== -1) {
    return [str.slice(0, index), delimiter, str.slice(index + delimiter.length)];
  }

  return [str, '', ''];
}
