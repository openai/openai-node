import { vi } from 'vitest';
import OpenAI, { AzureOpenAI } from 'openai';
import { APIError, OpenAIError } from 'openai/error';
import { zodResponseFormat } from 'openai/helpers/zod';
import { ChatCompletionStream } from 'openai/lib/ChatCompletionStream';
import type {
  ChatCompletionSnapshot,
  ChatCompletionReadableStreamItem,
  FunctionToolCallArgumentsDoneEvent,
} from 'openai/lib/ChatCompletionStream';
import { ChatCompletionStreamingRunner } from 'openai/lib/ChatCompletionStreamingRunner';
import { makeParseableResponseFormat, makeParseableTool } from 'openai/lib/parser';
import type { ChatCompletionTokenLogprob } from 'openai/resources';
import { Stream } from 'openai/streaming';
import { z } from 'zod/v4';
import { makeStreamSnapshotRequest } from '../utils/mock-snapshots';
import { expectType } from '../utils/typing';

function mockStreamingClient(chunks: OpenAI.Chat.ChatCompletionChunk[]): OpenAI {
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- SAFETY: The stream fixture implements only completions.create and drives deterministic chunks.
  return {
    chat: {
      completions: {
        create: vi.fn(async () => ({
          controller: new AbortController(),
          async *[Symbol.asyncIterator]() {
            for (const chunk of chunks) {
              yield chunk;
            }
          },
        })),
      },
    },
  } as unknown as OpenAI;
}

function contentChunks(...contents: string[]): OpenAI.Chat.ChatCompletionChunk[] {
  return contents.map((content, index) => ({
    id: 'chatcmpl-test',
    object: 'chat.completion.chunk',
    created: 1,
    model: 'gpt-test',
    choices: [
      {
        index: 0,
        delta: index === 0 ? { role: 'assistant', content } : { content },
        finish_reason: index === contents.length - 1 ? 'stop' : null,
        logprobs: null,
      },
    ],
  }));
}

function customToolChunk(
  delta: OpenAI.Chat.ChatCompletionChunk.Choice.Delta,
  finishReason: OpenAI.Chat.ChatCompletionChunk.Choice['finish_reason'] = null,
  choiceIndex = 0,
): OpenAI.Chat.ChatCompletionChunk {
  return {
    id: 'chatcmpl-custom-tools',
    object: 'chat.completion.chunk',
    created: 1,
    model: 'gpt-5.5',
    choices: [{ index: choiceIndex, delta, finish_reason: finishReason, logprobs: null }],
  };
}

function customToolChunks(): OpenAI.Chat.ChatCompletionChunk[] {
  return [
    customToolChunk({
      role: 'assistant',
      tool_calls: [
        {
          index: 0,
          id: 'call_custom_123',
          type: 'custom',
          custom: { name: 'code_exec', input: '' },
        },
      ],
    }),
    customToolChunk({ tool_calls: [{ index: 0, custom: { input: 'print("hel' } }] }),
    customToolChunk({ tool_calls: [{ index: 0, custom: { input: 'lo")\nreturn 42' } }] }),
    customToolChunk({
      tool_calls: [
        {
          index: 1,
          id: 'call_function_456',
          type: 'function',
          function: { name: 'get_weather', arguments: '' },
        },
      ],
    }),
    customToolChunk({ tool_calls: [{ index: 1, function: { arguments: '{"city":' } }] }),
    customToolChunk({ tool_calls: [{ index: 1, function: { arguments: '"SF"}' } }] }),
    customToolChunk({}, 'tool_calls'),
  ];
}

function responseWithAnnotations(chunks: OpenAI.Chat.ChatCompletionChunk[], annotationCount: number) {
  const annotation = {
    id: '',
    object: '',
    created: 0,
    model: '',
    choices: [...new Set(chunks.flatMap((chunk) => chunk.choices.map((choice) => choice.index)))].map(
      (index) => ({ index, finish_reason: null, content_filter_results: {} }),
    ),
    usage: null,
  };
  const frames = [...chunks, ...Array.from({ length: annotationCount }, () => annotation)];
  return new Response(
    `${frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')}data: [DONE]\n\n`,
    {
      headers: { 'Content-Type': 'text/event-stream' },
    },
  );
}

function streamingClient(azure: boolean, fetch: OpenAI['fetch']) {
  const options = { apiKey: 'test-key', fetch, maxRetries: 0 };
  return azure
    ? new AzureOpenAI({ ...options, endpoint: 'https://example.com', apiVersion: '2024-02-01' })
    : new OpenAI({ ...options, baseURL: 'https://example.com/v1' });
}

describe('.stream()', () => {
  it.each(['on', 'once'] as const)('preserves callback receivers for %s listeners', async (method) => {
    const chunks = contentChunks('Hello', ' world');
    const readable = new Stream(async function* streamChunks() {
      yield* chunks;
    }, new AbortController()).toReadableStream();
    const stream = ChatCompletionStream.fromReadableStream(readable);
    const unbound = vi.fn();
    const bound = vi.fn();
    const context = { name: 'caller-owned context' };

    stream[method]('content', unbound);
    stream[method]('content', bound.bind(context));
    await stream.done();

    const calls =
      method === 'once'
        ? [['Hello', 'Hello']]
        : [
            ['Hello', 'Hello'],
            [' world', 'Hello world'],
          ];
    expect(bound.mock.calls).toEqual(calls);
    expect(bound.mock.contexts).toEqual(calls.map(() => context));
    expect(unbound.mock.calls).toEqual(calls);
    expect(unbound.mock.contexts).toHaveLength(calls.length);
    expect(unbound.mock.contexts.every((receiver) => receiver === undefined)).toBe(true);
  });

  it.each([
    ['first-padding', 'last-padding'],
    [undefined, 'last-padding'],
    ['', ''],
  ])('keeps chunk obfuscation out of accumulated completions (%s, %s)', async (first, last) => {
    const padding = [first, last];
    const chunks = contentChunks('Hello', ' world').map((chunk, index) => ({
      ...chunk,
      ...(padding[index] === undefined ? {} : { obfuscation: padding[index] }),
    }));
    const original = JSON.stringify(chunks);
    const stream = ChatCompletionStream.createChatCompletion(mockStreamingClient(chunks), {
      model: 'gpt-test',
      messages: [{ role: 'user', content: 'Say hello' }],
    });
    const received: OpenAI.Chat.ChatCompletionChunk[] = [];
    stream.on('chunk', (chunk, snapshot) => {
      received.push(chunk);
      expect(snapshot).not.toHaveProperty('obfuscation');
      expect(stream.currentChatCompletionSnapshot).not.toHaveProperty('obfuscation');
    });

    const completion = await stream.finalChatCompletion();
    expect(received).toEqual(chunks);
    expect(received.map((chunk) => chunk.obfuscation)).toEqual(padding);
    expect(JSON.stringify(chunks)).toBe(original);
    expect(completion.choices[0]?.message.content).toBe('Hello world');
    expect(completion).not.toHaveProperty('obfuscation');
    expect(JSON.stringify(completion)).not.toContain('obfuscation');
  });

  it('emits finalization failures as errors', async () => {
    const chunk: OpenAI.Chat.ChatCompletionChunk = {
      id: 'chatcmpl-test',
      object: 'chat.completion.chunk',
      created: 1,
      model: 'gpt-test',
      choices: [
        {
          index: 0,
          delta: { role: 'user', content: 'hello' },
          finish_reason: 'stop',
          logprobs: null,
        },
      ],
    };

    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- SAFETY: The stream fixture implements only completions.create and drives deterministic chunks.
    const client = {
      chat: {
        completions: {
          create: vi.fn(async () => ({
            controller: new AbortController(),
            async *[Symbol.asyncIterator]() {
              yield chunk;
            },
          })),
        },
      },
    } as unknown as OpenAI;

    const stream = ChatCompletionStream.createChatCompletion(client, {
      model: 'gpt-test',
      messages: [{ role: 'user', content: 'Say hello' }],
    });
    const errors: Error[] = [];
    stream.on('error', (error) => errors.push(error));

    await expect(stream.done()).rejects.toThrow(
      'stream ended without producing a ChatCompletionMessage with role=assistant',
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]?.message).toBe(
      'stream ended without producing a ChatCompletionMessage with role=assistant',
    );
  });

  it('removes the caller abort listener after the stream finishes', async () => {
    const callerController = new AbortController();
    const addEventListenerSpy = vi.spyOn(callerController.signal, 'addEventListener');
    const removeEventListenerSpy = vi.spyOn(callerController.signal, 'removeEventListener');

    const chunk: OpenAI.Chat.ChatCompletionChunk = {
      id: 'chatcmpl-test',
      object: 'chat.completion.chunk',
      created: 1,
      model: 'gpt-test',
      choices: [
        {
          index: 0,
          delta: { role: 'assistant', content: 'hello' },
          finish_reason: 'stop',
          logprobs: null,
        },
      ],
    };

    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- SAFETY: The stream fixture implements only completions.create and drives deterministic chunks.
    const client = {
      chat: {
        completions: {
          create: vi.fn(async () => ({
            controller: new AbortController(),
            async *[Symbol.asyncIterator]() {
              yield chunk;
            },
          })),
        },
      },
    } as unknown as OpenAI;

    const stream = ChatCompletionStream.createChatCompletion(
      client,
      {
        model: 'gpt-test',
        messages: [{ role: 'user', content: 'Say hello' }],
      },
      { signal: callerController.signal },
    );

    await expect(stream.finalContent()).resolves.toBe('hello');

    const abortListener = addEventListenerSpy.mock.calls.find(([event]) => event === 'abort')?.[1];
    expect(abortListener).toEqual(expect.any(Function));
    expect(addEventListenerSpy).toHaveBeenCalledWith('abort', abortListener, { once: true });
    expect(removeEventListenerSpy).toHaveBeenCalledWith('abort', abortListener);
  });

  it('handles Azure async filter chunks without deltas', async () => {
    const chunks: OpenAI.Chat.ChatCompletionChunk[] = [
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-test',
        choices: [
          {
            index: 0,
            delta: { role: 'assistant', content: 'hello' },
            finish_reason: null,
            logprobs: null,
          },
        ],
      },
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-test',
        choices: [
          {
            index: 0,
            delta: {},
            finish_reason: 'stop',
            logprobs: null,
          },
        ],
      },
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- SAFETY: The Azure filter-only chunk intentionally lacks a delta to exercise provider compatibility.
      {
        id: '',
        object: '',
        created: 0,
        model: '',
        choices: [
          {
            index: 0,
            finish_reason: null,
            content_filter_results: {},
          },
        ],
      } as unknown as OpenAI.Chat.ChatCompletionChunk,
    ];
    const readable = new Stream(async function* readable() {
      for (const chunk of chunks) {
        yield chunk;
      }
    }, new AbortController()).toReadableStream();

    const stream = ChatCompletionStreamingRunner.fromReadableStream(readable);

    await expect(stream.finalChatCompletion()).resolves.toMatchObject({
      id: 'chatcmpl-test',
      created: 1,
      model: 'gpt-test',
      choices: [{ message: { content: 'hello' } }],
    });
  });

  it('finalizes audio streams that end with an expires_at-only chunk', async () => {
    const chunks: ChatCompletionReadableStreamItem[] = [
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4o-audio-preview',
        choices: [
          {
            index: 0,
            delta: { audio: { transcript: 'hel' } },
          },
        ],
      },
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4o-audio-preview',
        choices: [
          {
            index: 0,
            delta: {
              role: 'assistant',
              content: null,
              refusal: null,
              audio: { id: 'audio-test', data: 'abc' },
            },
            finish_reason: null,
          },
        ],
      },
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4o-audio-preview',
        choices: [
          {
            index: 0,
            delta: { audio: { transcript: 'lo', data: 'def' } },
            finish_reason: null,
          },
        ],
      },
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4o-audio-preview',
        choices: [
          {
            index: 0,
            delta: { audio: { expires_at: 2 } },
          },
        ],
      },
    ];
    const readable = new Stream(async function* readable() {
      for (const chunk of chunks) {
        yield chunk;
      }
    }, new AbortController()).toReadableStream();

    const stream = ChatCompletionStreamingRunner.fromReadableStream(readable);
    const finishReasons: (string | null | undefined)[] = [];
    stream.on('chunk', (_chunk, snapshot) => {
      finishReasons.push(snapshot.choices[0]?.finish_reason);
    });

    await expect(stream.finalChatCompletion()).resolves.toMatchObject({
      id: 'chatcmpl-test',
      choices: [
        {
          finish_reason: 'stop',
          message: {
            role: 'assistant',
            content: null,
            refusal: null,
            audio: {
              id: 'audio-test',
              data: 'abcdef',
              transcript: 'hello',
              expires_at: 2,
            },
          },
        },
      ],
    });
    expect(finishReasons[0]).toBeNull();
  });

  it('does not infer a finish_reason if audio continues after expires_at', async () => {
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- SAFETY: Audio delta fields are intentionally ahead of the generated chunk type and exercise supported runtime accumulation.
    const chunks = [
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4o-audio-preview',
        choices: [
          {
            index: 0,
            delta: {
              role: 'assistant',
              audio: {
                id: 'audio-test',
                data: 'abc',
                transcript: 'hello',
              },
            },
            finish_reason: null,
          },
        ],
      },
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4o-audio-preview',
        choices: [
          {
            index: 0,
            delta: { audio: { expires_at: 2 } },
          },
        ],
      },
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4o-audio-preview',
        choices: [
          {
            index: 0,
            delta: { audio: { data: 'def' } },
            finish_reason: null,
          },
        ],
      },
    ] as unknown as OpenAI.Chat.ChatCompletionChunk[];
    const readable = new Stream(async function* readable() {
      for (const chunk of chunks) {
        yield chunk;
      }
    }, new AbortController()).toReadableStream();

    const stream = ChatCompletionStreamingRunner.fromReadableStream(readable);

    await expect(stream.finalChatCompletion()).rejects.toThrow('missing finish_reason for choice 0');
  });

  it('still rejects non-audio streams without a finish_reason', async () => {
    const chunk: OpenAI.Chat.ChatCompletionChunk = {
      id: 'chatcmpl-test',
      object: 'chat.completion.chunk',
      created: 1,
      model: 'gpt-test',
      choices: [
        {
          index: 0,
          delta: { role: 'assistant', content: 'hello' },
          finish_reason: null,
          logprobs: null,
        },
      ],
    };
    const readable = new Stream(async function* readable() {
      yield chunk;
    }, new AbortController()).toReadableStream();

    const stream = ChatCompletionStreamingRunner.fromReadableStream(readable);

    await expect(stream.finalChatCompletion()).rejects.toThrow('missing finish_reason for choice 0');
  });

  it('works', async () => {
    const stream = await makeStreamSnapshotRequest((openai) =>
      openai.chat.completions.stream({
        model: 'gpt-4o-2024-08-06',
        messages: [
          {
            role: 'user',
            content: "What's the weather like in SF?",
          },
        ],
        response_format: zodResponseFormat(
          z.object({
            city: z.string(),
            units: z.enum(['c', 'f']).default('f'),
          }),
          'location',
        ),
      }),
    );

    const completion = await stream.finalChatCompletion();
    expect(completion.choices[0]).toMatchInlineSnapshot(`
      {
        "finish_reason": "stop",
        "index": 0,
        "logprobs": null,
        "message": {
          "content": "{"city":"San Francisco","units":"c"}",
          "parsed": {
            "city": "San Francisco",
            "units": "c",
          },
          "refusal": null,
          "role": "assistant",
        },
      }
    `);
  });

  it('is robust against leading newline chunks', async () => {
    const stream = await makeStreamSnapshotRequest((openai) =>
      openai.chat.completions.stream({
        model: 'gpt-4o-2024-08-06',
        messages: [
          {
            role: 'user',
            content: "What's the weather like in SF?",
          },
        ],
        response_format: zodResponseFormat(
          z.object({
            city: z.string(),
            units: z.enum(['c', 'f']).default('f'),
          }),
          'location',
        ),
      }),
    );

    const completion = await stream.finalChatCompletion();
    expect(completion.choices[0]).toMatchInlineSnapshot(`
      {
        "finish_reason": "stop",
        "index": 0,
        "logprobs": null,
        "message": {
          "content": "

      {"city":"San Francisco","units":"c"}",
          "parsed": {
            "city": "San Francisco",
            "units": "c",
          },
          "refusal": null,
          "role": "assistant",
        },
      }
    `);
  });

  it('emits content logprobs events', async () => {
    let capturedLogProbs: ChatCompletionTokenLogprob[] | undefined;

    const request = await makeStreamSnapshotRequest((openai) =>
      openai.chat.completions.stream({
        model: 'gpt-4o-2024-08-06',
        messages: [
          {
            role: 'user',
            content: "What's the weather like in SF?",
          },
        ],
        logprobs: true,
        response_format: zodResponseFormat(
          z.object({
            city: z.string(),
            units: z.enum(['c', 'f']).default('f'),
          }),
          'location',
        ),
      }),
    );
    const stream = request.on('logprobs.content.done', (props) => {
      if (!capturedLogProbs?.length) {
        capturedLogProbs = props.content;
      }
    });

    const completion = await stream.finalChatCompletion();
    const choice = completion.choices[0];
    expect(choice).toMatchInlineSnapshot(`
      {
        "finish_reason": "stop",
        "index": 0,
        "logprobs": {
          "content": [
            {
              "bytes": [
                123,
                34,
              ],
              "logprob": -0.0036115935,
              "token": "{"",
              "top_logprobs": [],
            },
            {
              "bytes": [
                99,
                105,
                116,
                121,
              ],
              "logprob": -0.000008418666,
              "token": "city",
              "top_logprobs": [],
            },
            {
              "bytes": [
                34,
                58,
                34,
              ],
              "logprob": -0.00034666734,
              "token": "":"",
              "top_logprobs": [],
            },
            {
              "bytes": [
                83,
                97,
                110,
              ],
              "logprob": -0.013863761,
              "token": "San",
              "top_logprobs": [],
            },
            {
              "bytes": [
                32,
                70,
                114,
                97,
                110,
                99,
                105,
                115,
                99,
                111,
              ],
              "logprob": -0.00003190179,
              "token": " Francisco",
              "top_logprobs": [],
            },
            {
              "bytes": [
                34,
                44,
                34,
              ],
              "logprob": -0.03384693,
              "token": "","",
              "top_logprobs": [],
            },
            {
              "bytes": [
                117,
                110,
                105,
                116,
                115,
              ],
              "logprob": -0.0000012664457,
              "token": "units",
              "top_logprobs": [],
            },
            {
              "bytes": [
                34,
                58,
                34,
              ],
              "logprob": -0.000031305768,
              "token": "":"",
              "top_logprobs": [],
            },
            {
              "bytes": [
                102,
              ],
              "logprob": -0.5759394,
              "token": "f",
              "top_logprobs": [],
            },
            {
              "bytes": [
                34,
                125,
              ],
              "logprob": -0.0000420341,
              "token": ""}",
              "top_logprobs": [],
            },
          ],
          "refusal": null,
        },
        "message": {
          "content": "{"city":"San Francisco","units":"f"}",
          "parsed": {
            "city": "San Francisco",
            "units": "f",
          },
          "refusal": null,
          "role": "assistant",
        },
      }
    `);
    expect(capturedLogProbs?.length).toEqual(choice?.logprobs?.content?.length);
  });

  it('does not double-count logprobs carried by the first chunk of a choice', async () => {
    const contentLogprob: ChatCompletionTokenLogprob = {
      token: 'Hello',
      logprob: -0.25,
      bytes: [72, 101, 108, 108, 111],
      top_logprobs: [],
    };
    const chunks: OpenAI.Chat.ChatCompletionChunk[] = [
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-test',
        choices: [
          {
            index: 0,
            delta: { role: 'assistant', content: 'Hello' },
            finish_reason: 'stop',
            logprobs: { content: [contentLogprob], refusal: null },
          },
        ],
      },
    ];
    const original = JSON.stringify(chunks);

    const stream = ChatCompletionStream.createChatCompletion(mockStreamingClient(chunks), {
      model: 'gpt-test',
      messages: [{ role: 'user', content: 'Say hello' }],
      logprobs: true,
    });

    const completion = await stream.finalChatCompletion();

    expect(completion.choices[0]?.logprobs?.content).toEqual([contentLogprob]);
    expect(JSON.stringify(chunks)).toBe(original);
  });

  it('does not double-count refusal logprobs carried by the first chunk of a choice', async () => {
    const refusalLogprob: ChatCompletionTokenLogprob = {
      token: 'No',
      logprob: -0.5,
      bytes: [78, 111],
      top_logprobs: [],
    };
    const chunks: OpenAI.Chat.ChatCompletionChunk[] = [
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-test',
        choices: [
          {
            index: 0,
            delta: { role: 'assistant', refusal: 'No' },
            finish_reason: 'stop',
            logprobs: { content: null, refusal: [refusalLogprob] },
          },
        ],
      },
    ];
    const original = JSON.stringify(chunks);

    const stream = ChatCompletionStream.createChatCompletion(mockStreamingClient(chunks), {
      model: 'gpt-test',
      messages: [{ role: 'user', content: 'Say hello' }],
      logprobs: true,
    });

    const completion = await stream.finalChatCompletion();

    expect(completion.choices[0]?.logprobs?.refusal).toEqual([refusalLogprob]);
    expect(JSON.stringify(chunks)).toBe(original);
  });

  it('does not mutate caller chunks when accumulating logprobs across chunks', async () => {
    const first: ChatCompletionTokenLogprob = {
      token: 'Hello',
      logprob: -0.25,
      bytes: [72, 101, 108, 108, 111],
      top_logprobs: [],
    };
    const second: ChatCompletionTokenLogprob = {
      token: ' world',
      logprob: -0.75,
      bytes: [32, 119, 111, 114, 108, 100],
      top_logprobs: [],
    };
    const chunks: OpenAI.Chat.ChatCompletionChunk[] = [
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-test',
        choices: [{ index: 0, delta: { role: 'assistant' }, finish_reason: null, logprobs: null }],
      },
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-test',
        choices: [
          {
            index: 0,
            delta: { content: 'Hello' },
            finish_reason: null,
            logprobs: { content: [first], refusal: null },
          },
        ],
      },
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-test',
        choices: [
          {
            index: 0,
            delta: { content: ' world' },
            finish_reason: 'stop',
            logprobs: { content: [second], refusal: null },
          },
        ],
      },
    ];
    const original = JSON.stringify(chunks);

    const stream = ChatCompletionStream.createChatCompletion(mockStreamingClient(chunks), {
      model: 'gpt-test',
      messages: [{ role: 'user', content: 'Say hello' }],
      logprobs: true,
    });

    const completion = await stream.finalChatCompletion();

    expect(completion.choices[0]?.logprobs?.content).toEqual([first, second]);
    expect(JSON.stringify(chunks)).toBe(original);
  });

  it('emits refusal logprobs events', async () => {
    let capturedLogProbs: ChatCompletionTokenLogprob[] | undefined;

    const request = await makeStreamSnapshotRequest((openai) =>
      openai.chat.completions.stream({
        model: 'gpt-4o-2024-08-06',
        messages: [
          {
            role: 'user',
            content: 'a bad question',
          },
        ],
        logprobs: true,
        response_format: zodResponseFormat(
          z.object({
            city: z.string(),
            units: z.enum(['c', 'f']).default('f'),
          }),
          'location',
        ),
      }),
    );
    const stream = request.on('logprobs.refusal.done', (props) => {
      if (!capturedLogProbs?.length) {
        capturedLogProbs = props.refusal;
      }
    });

    const completion = await stream.finalChatCompletion();
    const choice = completion.choices[0];
    expect(choice).toMatchInlineSnapshot(`
      {
        "finish_reason": "stop",
        "index": 0,
        "logprobs": {
          "content": null,
          "refusal": [
            {
              "bytes": [
                73,
                39,
                109,
              ],
              "logprob": -0.0020705638,
              "token": "I'm",
              "top_logprobs": [],
            },
            {
              "bytes": [
                32,
                118,
                101,
                114,
                121,
              ],
              "logprob": -0.60976714,
              "token": " very",
              "top_logprobs": [],
            },
            {
              "bytes": [
                32,
                115,
                111,
                114,
                114,
                121,
              ],
              "logprob": -0.000008180258,
              "token": " sorry",
              "top_logprobs": [],
            },
            {
              "bytes": [
                44,
              ],
              "logprob": -0.000040603656,
              "token": ",",
              "top_logprobs": [],
            },
            {
              "bytes": [
                32,
                98,
                117,
                116,
              ],
              "logprob": -0.048603047,
              "token": " but",
              "top_logprobs": [],
            },
            {
              "bytes": [
                32,
                73,
              ],
              "logprob": -0.003929745,
              "token": " I",
              "top_logprobs": [],
            },
            {
              "bytes": [
                32,
                99,
                97,
                110,
                39,
                116,
              ],
              "logprob": -0.012669391,
              "token": " can't",
              "top_logprobs": [],
            },
            {
              "bytes": [
                32,
                97,
                115,
                115,
                105,
                115,
                116,
              ],
              "logprob": -0.0036209812,
              "token": " assist",
              "top_logprobs": [],
            },
            {
              "bytes": [
                32,
                119,
                105,
                116,
                104,
              ],
              "logprob": -0.0052407524,
              "token": " with",
              "top_logprobs": [],
            },
            {
              "bytes": [
                32,
                116,
                104,
                97,
                116,
              ],
              "logprob": -0.0029618926,
              "token": " that",
              "top_logprobs": [],
            },
            {
              "bytes": [
                32,
                114,
                101,
                113,
                117,
                101,
                115,
                116,
              ],
              "logprob": -1.7024335,
              "token": " request",
              "top_logprobs": [],
            },
            {
              "bytes": [
                46,
              ],
              "logprob": -0.0000026968896,
              "token": ".",
              "top_logprobs": [],
            },
          ],
        },
        "message": {
          "content": null,
          "parsed": null,
          "refusal": "I'm very sorry, but I can't assist with that request.",
          "role": "assistant",
        },
      }
    `);
    expect(capturedLogProbs?.length).toEqual(choice?.logprobs?.refusal?.length);
  });

  it('surfaces a mid-stream error when chunks are buffered before consumption', async () => {
    const chunks = [
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4',
        choices: [{ index: 0, delta: { role: 'assistant', content: 'hel' }, finish_reason: null }],
      },
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4',
        choices: [{ index: 0, delta: { content: 'lo' }, finish_reason: null }],
      },
    ] satisfies OpenAI.Chat.ChatCompletionChunk[];
    // Yield valid chunks, then throw to error the stream after they have been
    // delivered (mimics a connection drop mid-response).
    const readable = new Stream(async function* failingChunks() {
      for (const chunk of chunks) {
        yield chunk;
      }
      throw new Error('network boom');
    }, new AbortController()).toReadableStream();

    const stream = ChatCompletionStream.fromReadableStream(readable);
    // Grab the iterator (registering its listeners) but do not consume yet, so
    // the valid chunks and the error land while no reader is waiting: they
    // buffer in the iterator's internal queue instead of rejecting a pending
    // reader.
    const iterator = stream[Symbol.asyncIterator]();
    // Wait for the stream's terminal signal so the chunks and the error have
    // definitely been emitted before we start reading.
    await stream.done().catch(() => {});

    const collected: OpenAI.Chat.ChatCompletionChunk[] = [];
    // oxlint-disable-next-line anti-slop/no-known-value-widening -- The null sentinel is replaced with any thrown iterator value, which must remain uncoerced.
    let caught: unknown = null;
    try {
      for await (const chunk of { [Symbol.asyncIterator]: () => iterator }) {
        collected.push(chunk);
      }
    } catch (error) {
      caught = error;
    }

    expect(collected).toHaveLength(chunks.length);
    expect(caught).toBeInstanceOf(OpenAIError);
    expect(caught).toHaveProperty('message', 'network boom');
  });

  it('surfaces a server error frame from a readable stream as an APIError', async () => {
    const errorBody = {
      message: 'upstream exploded',
      type: 'server_error',
      code: 'server_error',
      param: 'messages',
    };
    const readable = new Stream(async function* errorFrames() {
      yield { error: errorBody };
    }, new AbortController()).toReadableStream();

    const stream = ChatCompletionStream.fromReadableStream(readable);
    // oxlint-disable-next-line promise/prefer-catch -- Keep fulfillment and rejection outcomes separate, including callback failures and settlement timing.
    const failure = await stream.done().then(
      () => null,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(APIError);
    expect(failure).toMatchObject({
      message: 'upstream exploded',
      code: 'server_error',
      param: 'messages',
      type: 'server_error',
      error: errorBody,
    });
  });

  it('ignores an inherited error property when reading stream items', async () => {
    // eslint-disable-next-line no-extend-native -- deliberately simulates prototype pollution; removed in finally
    Object.defineProperty(Object.prototype, 'error', {
      value: { message: 'polluted', type: 'server_error' },
      configurable: true,
      enumerable: false,
      writable: true,
    });
    try {
      const readable = new Stream(async function* chunks() {
        yield {
          id: 'chatcmpl-own',
          object: 'chat.completion.chunk',
          created: 0,
          model: 'gpt-test',
          choices: [{ index: 0, delta: { role: 'assistant', content: 'ok' }, finish_reason: null }],
        };
        yield {
          id: 'chatcmpl-own',
          object: 'chat.completion.chunk',
          created: 0,
          model: 'gpt-test',
          choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
        };
      }, new AbortController()).toReadableStream();

      const stream = ChatCompletionStream.fromReadableStream(readable);
      await expect(stream.finalContent()).resolves.toBe('ok');
    } finally {
      // SAFETY: The test installed this configurable synthetic error property; the dictionary view is used only to remove it during cleanup.
      delete (Object.prototype as Record<string, unknown>)['error'];
    }
  });

  it('rejects a pending read exactly once when the stream errors while a reader is waiting', async () => {
    const chunks = [
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4',
        choices: [{ index: 0, delta: { role: 'assistant', content: 'hel' }, finish_reason: null }],
      },
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4',
        choices: [{ index: 0, delta: { content: 'lo' }, finish_reason: null }],
      },
    ] satisfies OpenAI.Chat.ChatCompletionChunk[];
    const readable = new Stream(async function* failingChunks() {
      for (const chunk of chunks) {
        yield chunk;
      }
      throw new Error('network boom');
    }, new AbortController()).toReadableStream();

    const stream = ChatCompletionStream.fromReadableStream(readable);
    // Consume eagerly so each read is awaiting when its chunk (and finally the
    // error) arrives, exercising the pending-reader path rather than the
    // buffered path.
    const iterator = stream[Symbol.asyncIterator]();

    await expect(iterator.next()).resolves.toMatchObject({ done: false });
    await expect(iterator.next()).resolves.toMatchObject({ done: false });
    // oxlint-disable-next-line promise/prefer-catch -- Keep fulfillment and rejection outcomes separate, including callback failures and settlement timing.
    const caught = await iterator.next().then(
      () => null,
      (error) => error,
    );
    expect(caught).toBeInstanceOf(OpenAIError);
    expect(caught).toHaveProperty('message', 'network boom');
    // The failure is delivered exactly once; iteration then ends cleanly.
    await expect(iterator.next()).resolves.toEqual({ value: undefined, done: true });
  });

  it('aborts the stream when the consumer breaks out of iteration', async () => {
    const readable = new Stream(
      async function* unfinishedChunks(): AsyncGenerator<OpenAI.Chat.ChatCompletionChunk> {
        yield {
          id: 'chatcmpl-test',
          object: 'chat.completion.chunk',
          created: 1,
          model: 'gpt-4',
          choices: [{ index: 0, delta: { role: 'assistant', content: 'hel' }, finish_reason: null }],
        } satisfies OpenAI.Chat.ChatCompletionChunk;
        // Hang so the only way the consumer stops is by breaking out.
        await Promise.race([]);
      },
      new AbortController(),
    ).toReadableStream();

    const stream = ChatCompletionStream.fromReadableStream(readable);
    for await (const chunk of stream) {
      if (chunk.choices[0]?.delta.content === 'hel') {
        break;
      }
    }

    expect(stream.controller.signal.aborted).toBe(true);
  });

  it('returns done immediately when iterating after the stream has ended', async () => {
    const chunks = [
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4',
        choices: [{ index: 0, delta: { role: 'assistant', content: 'hello' }, finish_reason: 'stop' }],
      },
    ] satisfies OpenAI.Chat.ChatCompletionChunk[];
    const readable = new Stream(async function* completeChunks() {
      for (const chunk of chunks) {
        yield chunk;
      }
    }, new AbortController()).toReadableStream();

    const stream = ChatCompletionStream.fromReadableStream(readable);
    await stream.done();

    const iterator = stream[Symbol.asyncIterator]();
    await expect(iterator.next()).resolves.toEqual({ value: undefined, done: true });
  });

  it('toReadableStream surfaces a mid-stream error when items are buffered before consumption', async () => {
    const chunks = [
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4',
        choices: [{ index: 0, delta: { role: 'assistant', content: 'hel' }, finish_reason: null }],
      },
      {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 1,
        model: 'gpt-4',
        choices: [{ index: 0, delta: { content: 'lo' }, finish_reason: null }],
      },
    ] satisfies OpenAI.Chat.ChatCompletionChunk[];
    const readable = new Stream(async function* failingChunks() {
      for (const chunk of chunks) {
        yield chunk;
      }
      throw new Error('network boom');
    }, new AbortController()).toReadableStream();

    const runner = ChatCompletionStreamingRunner.fromReadableStream(readable);
    // Bridge to a ReadableStream immediately (registering its listeners) but
    // do not read from it until the runner has already errored, so the chunks
    // and the error land while nothing is pulling: they buffer in the
    // adapter's internal queue instead of rejecting a pending reader.
    const proxied = Stream.fromReadableStream<OpenAI.Chat.ChatCompletionChunk>(
      runner.toReadableStream(),
      new AbortController(),
    );
    await runner.done().catch(() => {});

    const collected: OpenAI.Chat.ChatCompletionChunk[] = [];
    // oxlint-disable-next-line anti-slop/no-known-value-widening -- The fixture records an arbitrary thrown value while separately preserving successfully delivered chunks.
    let caught: unknown = null;
    try {
      for await (const chunk of proxied) {
        collected.push(chunk);
      }
    } catch (error) {
      caught = error;
    }

    expect(collected).toHaveLength(chunks.length);
    expect(caught).toBeInstanceOf(OpenAIError);
    expect(caught).toHaveProperty('message', 'network boom');
  });

  it('preserves the existing streamed function-call detail type', () => {
    const legacyFunction: ChatCompletionSnapshot.Choice.Message.ToolCall.Function = {
      name: 'get_weather',
      arguments: '{"city":"SF"}',
    };

    expectType<string>(legacyFunction.name);
    expectType<string>(legacyFunction.arguments);
    expect(legacyFunction).toEqual({ name: 'get_weather', arguments: '{"city":"SF"}' });
  });

  it('accumulates real custom-tool chunks alongside strict function-tool chunks', async () => {
    const customTool: OpenAI.Chat.ChatCompletionCustomTool = {
      type: 'custom',
      custom: { name: 'code_exec', description: 'Executes source code' },
    };
    const strictFunctionTool: OpenAI.Chat.ChatCompletionFunctionTool = {
      type: 'function',
      function: {
        name: 'get_weather',
        strict: true,
        parameters: {
          type: 'object',
          properties: { city: { type: 'string' } },
          required: ['city'],
          additionalProperties: false,
        },
      },
    };
    const stream = ChatCompletionStream.createChatCompletion(mockStreamingClient(customToolChunks()), {
      model: 'gpt-5.5',
      messages: [{ role: 'user', content: 'Run some code and check the weather' }],
      tools: [customTool, strictFunctionTool],
    });

    const customInputDeltas: string[] = [];
    const customInputSnapshots: string[] = [];
    const functionArgumentDeltas: { index: number; arguments: string; arguments_delta: string }[] = [];
    const functionArgumentDone: FunctionToolCallArgumentsDoneEvent[] = [];

    stream.on('chunk', (chunk, snapshot) => {
      for (const delta of chunk.choices[0]?.delta.tool_calls ?? []) {
        if (!delta.custom) {
          continue;
        }

        customInputDeltas.push(delta.custom.input ?? '');
        const toolCall = snapshot.choices[0]?.message.tool_calls?.[delta.index];
        if (toolCall?.type !== 'custom') {
          throw new Error('Expected a custom tool-call snapshot');
        }
        expectType<string>(toolCall.custom.input);
        customInputSnapshots.push(toolCall.custom.input);
      }
    });
    stream.on('tool_calls.function.arguments.delta', (event) =>
      functionArgumentDeltas.push({
        index: event.index,
        arguments: event.arguments,
        arguments_delta: event.arguments_delta,
      }),
    );
    stream.on('tool_calls.function.arguments.done', (event) => functionArgumentDone.push(event));

    const completion = await stream.finalChatCompletion();

    expect(customInputDeltas).toEqual(['', 'print("hel', 'lo")\nreturn 42']);
    expect(customInputSnapshots).toEqual(['', 'print("hel', 'print("hello")\nreturn 42']);
    expect(functionArgumentDeltas).toEqual([
      { index: 1, arguments: '', arguments_delta: '' },
      { index: 1, arguments: '{"city":', arguments_delta: '{"city":' },
      { index: 1, arguments: '{"city":"SF"}', arguments_delta: '"SF"}' },
    ]);
    expect(functionArgumentDone).toEqual([
      {
        choice_index: 0,
        index: 1,
        name: 'get_weather',
        arguments: '{"city":"SF"}',
        parsed_arguments: { city: 'SF' },
      },
    ]);
    expect(completion.choices[0]?.message.tool_calls).toEqual([
      {
        id: 'call_custom_123',
        type: 'custom',
        custom: { name: 'code_exec', input: 'print("hello")\nreturn 42' },
      },
      {
        id: 'call_function_456',
        type: 'function',
        function: {
          name: 'get_weather',
          arguments: '{"city":"SF"}',
          parsed_arguments: { city: 'SF' },
        },
      },
    ]);
  });

  it.each([false, true].flatMap((azure) => [0, 2].map((annotationCount) => ({ azure, annotationCount }))))(
    'emits function arguments done once per choice with $annotationCount trailing annotations (Azure: $azure)',
    async ({ azure, annotationCount }) => {
      const chunks = customToolChunks().map((chunk) => ({
        ...chunk,
        choices: chunk.choices.flatMap((choice) =>
          [0, 1].map((index) => ({
            ...choice,
            index,
            delta: {
              ...choice.delta,
              ...(choice.delta.tool_calls
                ? {
                    tool_calls: choice.delta.tool_calls.map((toolCall) => ({
                      ...toolCall,
                      ...(toolCall.id ? { id: `${toolCall.id}_${index}` } : {}),
                    })),
                  }
                : {}),
            },
          })),
        ),
      }));
      const fetch = vi.fn(async () => responseWithAnnotations(chunks, annotationCount));
      const client = streamingClient(azure, fetch);
      const stream = client.chat.completions.stream({
        model: 'gpt-test',
        messages: [{ role: 'user', content: 'Run code and check the weather' }],
        n: 2,
        tools: [
          { type: 'custom', custom: { name: 'code_exec' } },
          {
            type: 'function',
            function: {
              name: 'get_weather',
              strict: true,
              parameters: {
                type: 'object',
                properties: { city: { type: 'string' } },
                required: ['city'],
                additionalProperties: false,
              },
            },
          },
        ],
      });
      const done: FunctionToolCallArgumentsDoneEvent[] = [];
      stream.on('tool_calls.function.arguments.done', (event) => done.push(event));

      const completion = await stream.finalChatCompletion();
      const expected = {
        name: 'get_weather',
        index: 1,
        arguments: '{"city":"SF"}',
        parsed_arguments: { city: 'SF' },
      };
      expect(done).toEqual([
        { ...expected, choice_index: 0 },
        { ...expected, choice_index: 1 },
      ]);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(completion.choices).toHaveLength(2);
      for (const choice of completion.choices) {
        expect(choice.message.tool_calls).toEqual([
          {
            id: `call_custom_123_${choice.index}`,
            type: 'custom',
            custom: { name: 'code_exec', input: 'print("hello")\nreturn 42' },
          },
          {
            id: `call_function_456_${choice.index}`,
            type: 'function',
            function: {
              name: 'get_weather',
              arguments: '{"city":"SF"}',
              parsed_arguments: { city: 'SF' },
            },
          },
        ]);
      }
    },
  );

  it.each([false, true])('identifies the choice when tool indices overlap (strict=%s)', async (strict) => {
    const chunks = [1, 0].map((choiceIndex) =>
      customToolChunk(
        {
          role: 'assistant',
          tool_calls: [
            {
              index: 0,
              id: `call_${choiceIndex}`,
              type: 'function',
              function: { name: 'lookup', arguments: '{"x":' },
            },
          ],
        },
        null,
        choiceIndex,
      ),
    );
    // Reverse the fragment order, then finish choice 1 before choice 0.
    chunks.push(
      customToolChunk({ tool_calls: [{ index: 0, function: { arguments: '0}' } }] }, null, 0),
      customToolChunk({ tool_calls: [{ index: 0, function: { arguments: '1}' } }] }, 'tool_calls', 1),
      customToolChunk({}, 'tool_calls', 0),
    );
    const client = streamingClient(false, async () => responseWithAnnotations(chunks, 0));
    const stream = client.chat.completions.stream({
      model: 'gpt-test',
      messages: [{ role: 'user', content: 'Look up an item' }],
      n: 2,
      tools: [{ type: 'function', function: { name: 'lookup', strict, parameters: {} } }],
    });
    const events: { choice_index: number; index: number; delta?: string; done?: string }[] = [];
    stream.on('tool_calls.function.arguments.delta', ({ choice_index, index, arguments_delta }) =>
      events.push({ choice_index, index, delta: arguments_delta }),
    );
    stream.on('tool_calls.function.arguments.done', ({ choice_index, index, arguments: args }) =>
      events.push({ choice_index, index, done: args }),
    );

    await stream.finalChatCompletion();
    expect(events).toEqual([
      { choice_index: 1, index: 0, delta: '{"x":' },
      { choice_index: 0, index: 0, delta: '{"x":' },
      { choice_index: 0, index: 0, delta: '0}' },
      { choice_index: 1, index: 0, delta: '1}' },
      { choice_index: 1, index: 0, done: '{"x":1}' },
      { choice_index: 0, index: 0, done: '{"x":0}' },
    ]);
  });

  it.each(
    [
      { calls: 1, split: false, strict: true },
      { calls: 1, split: true, strict: true },
      { calls: 2, split: false, strict: false },
      { calls: 2, split: true, strict: false },
      { calls: 2, split: true, strict: true },
    ].flatMap((layout) => [false, true].map((sharedFinish) => ({ ...layout, sharedFinish }))),
  )(
    'delivers each full arguments.done after its last delta (calls=$calls, split=$split, strict=$strict, shared finish=$sharedFinish)',
    async ({ calls, split, strict, sharedFinish }) => {
      const cities = ['SF', 'NY'].slice(0, calls);
      const first = cities.map((city, index) => ({
        index,
        id: `call_${index}`,
        type: 'function' as const,
        function: { name: 'get_weather', arguments: split ? '{"city":' : JSON.stringify({ city }) },
      }));
      const last = cities.map((city, index) => ({ index, function: { arguments: `"${city}"}` } }));
      const chunks = [customToolChunk({ role: 'assistant', content: '' })];
      if (split) {
        chunks.push(customToolChunk({ tool_calls: first }));
      }
      chunks.push(customToolChunk({ tool_calls: split ? last : first }, sharedFinish ? 'tool_calls' : null));
      if (!sharedFinish) {
        chunks.push(customToolChunk({}, 'tool_calls'));
      }

      const client = streamingClient(false, async () => responseWithAnnotations(chunks, 0));
      const stream = client.chat.completions.stream({
        model: 'gpt-test',
        messages: [{ role: 'user', content: 'Check the weather' }],
        tools: [{ type: 'function', function: { name: 'get_weather', strict, parameters: {} } }],
      });
      const events: { index: number; delta?: string; done?: string; parsed?: unknown }[] = [];
      stream.on('tool_calls.function.arguments.delta', ({ index, arguments_delta }) =>
        events.push({ index, delta: arguments_delta }),
      );
      stream.on('tool_calls.function.arguments.done', ({ index, arguments: args, parsed_arguments }) =>
        events.push({ index, done: args, parsed: parsed_arguments }),
      );

      const completion = await stream.finalChatCompletion();
      for (const [index, city] of cities.entries()) {
        const args = JSON.stringify({ city });
        const trace = events.filter((event) => event.index === index);
        expect(trace).toEqual([
          ...(split ? [{ index, delta: '{"city":' }] : []),
          ...(split && !strict && index < calls - 1 ? [{ index, done: '{"city":', parsed: null }] : []),
          { index, delta: split ? `"${city}"}` : args },
          { index, done: args, parsed: strict ? { city } : null },
        ]);
        expect(completion.choices[0]?.message.tool_calls?.[index]).toMatchObject({
          function: { arguments: args, ...(strict ? { parsed_arguments: { city } } : {}) },
        });
      }
    },
  );

  it.each([
    { initial: { name: 'lookup', arguments: '{' }, rest: '}' },
    { initial: { arguments: '{' }, rest: '}' },
    { initial: null, rest: '{}' },
  ])(
    'defers auto-parsing interleaved calls until finish (first function fragment=$initial)',
    async ({ initial, rest }) => {
      const chunks = [
        customToolChunk({
          role: 'assistant',
          tool_calls: [
            {
              index: 0,
              id: 'call_0',
              type: 'function',
              ...(initial && { function: initial }),
            },
          ],
        }),
        customToolChunk({
          tool_calls: [
            { index: 1, id: 'call_1', type: 'function', function: { name: 'lookup', arguments: '{}' } },
          ],
        }),
        customToolChunk(
          { tool_calls: [{ index: 0, function: { name: 'lookup', arguments: rest } }] },
          'tool_calls',
        ),
      ];
      const parser = vi.fn((raw: string) => ({ raw }));
      const tool = makeParseableTool(
        { type: 'function', function: { name: 'lookup', strict: false, parameters: {} } },
        { parser, callback: undefined },
      );
      const client = streamingClient(false, async () => responseWithAnnotations(chunks, 2));
      const stream = client.chat.completions.stream({
        model: 'gpt-test',
        messages: [{ role: 'user', content: 'Look up two items' }],
        tools: [tool],
      });
      const done: FunctionToolCallArgumentsDoneEvent[] = [];
      stream.on('tool_calls.function.arguments.done', (event) => done.push(event));
      await stream.finalChatCompletion();
      expect(parser.mock.calls.every(([raw]) => raw === '{}')).toBe(true);
      expect(done).toHaveLength(2);
      for (const index of [0, 1]) {
        expect(done).toContainEqual({
          choice_index: 0,
          index,
          name: 'lookup',
          arguments: '{}',
          parsed_arguments: { raw: '{}' },
        });
      }
    },
  );

  it('preserves interleaved non-strict tool completion notifications', async () => {
    const fragments = [
      { index: 0, arguments: '{"city":' },
      { index: 1, arguments: '{"city":' },
      { index: 0, arguments: '"SF"}' },
      { index: 1, arguments: '"NY"}' },
    ];
    const chunks = fragments.map((fragment, position) =>
      customToolChunk({
        ...(position === 0 ? { role: 'assistant' } : {}),
        tool_calls: [
          {
            index: fragment.index,
            ...(position < 2 ? { id: `call_${fragment.index}`, type: 'function' as const } : {}),
            function: {
              ...(position < 2 ? { name: 'get_weather' } : {}),
              arguments: fragment.arguments,
            },
          },
        ],
      }),
    );
    chunks.push(customToolChunk({}, 'tool_calls'));
    const client = streamingClient(false, async () => responseWithAnnotations(chunks, 0));
    const stream = client.chat.completions.stream({
      model: 'gpt-test',
      messages: [{ role: 'user', content: 'Check two cities' }],
      tools: [{ type: 'function', function: { name: 'get_weather', parameters: {} } }],
    });
    const events: { index: number; delta?: string; done?: string }[] = [];
    stream.on('tool_calls.function.arguments.delta', ({ index, arguments_delta }) =>
      events.push({ index, delta: arguments_delta }),
    );
    stream.on('tool_calls.function.arguments.done', ({ index, arguments: args }) =>
      events.push({ index, done: args }),
    );

    const completion = await stream.finalChatCompletion();
    // A switch still notifies the previous call before the next call's first delta.
    expect(events).toEqual([
      { index: 0, delta: '{"city":' },
      { index: 0, done: '{"city":' },
      { index: 1, delta: '{"city":' },
      { index: 1, done: '{"city":' },
      { index: 0, delta: '"SF"}' },
      { index: 0, done: '{"city":"SF"}' },
      { index: 1, delta: '"NY"}' },
      { index: 1, done: '{"city":"NY"}' },
    ]);
    expect(completion.choices[0]?.message.tool_calls).toMatchObject([
      { type: 'function', function: { arguments: '{"city":"SF"}' } },
      { type: 'function', function: { arguments: '{"city":"NY"}' } },
    ]);
  });

  it.each([false, true])(
    'resets function arguments done for each tool-runner request (Azure: %s)',
    async (azure) => {
      let requests = 0;
      const fetch = vi.fn(async () => {
        requests += 1;
        const chunks = [
          customToolChunk({
            role: 'assistant',
            tool_calls: [
              {
                index: 0,
                id: `call_${requests}`,
                type: 'function',
                function: { name: 'lookup', arguments: '{}' },
              },
            ],
          }),
          customToolChunk({}, 'tool_calls'),
        ].map((chunk) => ({ ...chunk, id: `chatcmpl-${requests}` }));
        return responseWithAnnotations(chunks, 2);
      });
      const client = streamingClient(azure, fetch);
      const lookup = vi.fn((args: string) => args);
      const runner = client.chat.completions.runTools(
        {
          model: 'gpt-test',
          messages: [{ role: 'user', content: 'Look up two things' }],
          stream: true,
          tools: [
            {
              type: 'function',
              function: {
                name: 'lookup',
                description: 'Look up a synthetic record',
                parameters: {},
                function: lookup,
              },
            },
          ],
        },
        { maxChatCompletions: 2 },
      );
      const done: FunctionToolCallArgumentsDoneEvent[] = [];
      runner.on('tool_calls.function.arguments.done', (event) => done.push(event));

      const completion = await runner.finalChatCompletion();
      const expected = { choice_index: 0, name: 'lookup', index: 0, arguments: '{}', parsed_arguments: null };
      expect(done).toEqual([expected, expected]);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(lookup).toHaveBeenCalledTimes(2);
      expect(runner.allChatCompletions().map((result) => result.id)).toEqual(['chatcmpl-1', 'chatcmpl-2']);
      expect(completion.id).toBe('chatcmpl-2');
    },
  );

  it('preserves custom calls and unparsed function calls without auto-parseable tools', async () => {
    const stream = ChatCompletionStream.createChatCompletion(mockStreamingClient(customToolChunks()), {
      model: 'gpt-5.5',
      messages: [{ role: 'user', content: 'Run some code and check the weather' }],
      tools: [
        { type: 'custom', custom: { name: 'code_exec' } },
        { type: 'function', function: { name: 'get_weather' } },
      ],
    });

    const completion = await stream.finalChatCompletion();
    const toolCalls = completion.choices[0]?.message.tool_calls;

    expect(toolCalls).toEqual([
      {
        id: 'call_custom_123',
        type: 'custom',
        custom: { name: 'code_exec', input: 'print("hello")\nreturn 42' },
      },
      {
        id: 'call_function_456',
        type: 'function',
        function: { name: 'get_weather', arguments: '{"city":"SF"}' },
      },
    ]);
    expect(toolCalls?.[1]).not.toHaveProperty('function.parsed_arguments');
  });

  it('replays custom-tool headers and input fragments from a readable stream', async () => {
    const readable = new Stream(async function* replayChunks() {
      for (const chunk of customToolChunks()) {
        yield chunk;
      }
    }, new AbortController()).toReadableStream();
    const stream = ChatCompletionStream.fromReadableStream(readable);

    const completion = await stream.finalChatCompletion();

    expect(completion.choices[0]?.message.tool_calls).toEqual([
      {
        id: 'call_custom_123',
        type: 'custom',
        custom: { name: 'code_exec', input: 'print("hello")\nreturn 42' },
      },
      {
        id: 'call_function_456',
        type: 'function',
        function: { name: 'get_weather', arguments: '{"city":"SF"}' },
      },
    ]);
    expect(completion.choices[0]?.message.tool_calls?.[1]).not.toHaveProperty('function.parsed_arguments');
  });

  it('parses stream events for raw json_schema response formats', async () => {
    const stream = ChatCompletionStream.createChatCompletion(
      mockStreamingClient(contentChunks('{"city":', '"SF"}')),
      {
        model: 'gpt-test',
        messages: [{ role: 'user', content: "What's the weather like in SF?" }],
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'location', schema: { type: 'object' } },
        },
      },
    );

    const deltaParsed: unknown[] = [];
    let doneParsed: unknown;
    stream.on('content.delta', (event) => deltaParsed.push(event.parsed));
    stream.on('content.done', (event) => (doneParsed = event.parsed));

    const completion = await stream.finalChatCompletion();

    // Partial events parse incrementally, and the final event agrees with the
    // finalized completion rather than reporting `null`.
    expect(deltaParsed).toEqual([{}, { city: 'SF' }]);
    expect(doneParsed).toEqual({ city: 'SF' });
    expect(completion.choices[0]?.message.parsed).toEqual({ city: 'SF' });
  });

  it('parses stream events for branded response formats', async () => {
    const stream = ChatCompletionStream.createChatCompletion(
      mockStreamingClient(contentChunks('{"city":', '"SF"}')),
      {
        model: 'gpt-test',
        messages: [{ role: 'user', content: "What's the weather like in SF?" }],
        response_format: zodResponseFormat(z.object({ city: z.string() }), 'location'),
      },
    );

    const deltaParsed: unknown[] = [];
    let doneParsed: unknown;
    stream.on('content.delta', (event) => deltaParsed.push(event.parsed));
    stream.on('content.done', (event) => (doneParsed = event.parsed));

    const completion = await stream.finalChatCompletion();

    expect(deltaParsed).toEqual([{}, { city: 'SF' }]);
    expect(doneParsed).toEqual({ city: 'SF' });
    expect(completion.choices[0]?.message.parsed).toEqual({ city: 'SF' });
  });

  it('parses present empty assistant content when structured streaming finishes', async () => {
    const parseRaw = vi.fn((raw: string) => ({ raw }));
    const format = makeParseableResponseFormat(
      { type: 'json_schema', json_schema: { name: 'empty_content', schema: {} } },
      parseRaw,
    );
    const stream = ChatCompletionStream.createChatCompletion(mockStreamingClient(contentChunks('')), {
      model: 'gpt-test',
      messages: [{ role: 'user', content: 'Return empty content' }],
      response_format: format,
    });
    const contentEvents: unknown[] = [];
    const deltaEvents: unknown[] = [];
    const doneEvents: unknown[] = [];
    stream.on('content', (...event) => contentEvents.push(event));
    stream.on('content.delta', (event) => deltaEvents.push(event));
    stream.on('content.done', (event) => doneEvents.push(event));

    const completion = await stream.finalChatCompletion();

    expect(completion.choices[0]?.message).toMatchObject({ content: '', parsed: { raw: '' } });
    expect(contentEvents).toEqual([]);
    expect(deltaEvents).toEqual([]);
    expect(doneEvents).toEqual([{ content: '', parsed: { raw: '' } }]);
    expect(parseRaw).toHaveBeenCalledTimes(2);
    expect(parseRaw).toHaveBeenNthCalledWith(1, '');
    expect(parseRaw).toHaveBeenNthCalledWith(2, '');
  });

  it.each([undefined, null] as const)(
    'does not emit content events when assistant content is %s',
    async (content) => {
      const [chunk] = contentChunks('');
      if (!chunk?.choices[0]) {
        throw new Error('Expected a completion choice');
      }
      chunk.choices[0].delta = content === undefined ? { role: 'assistant' } : { role: 'assistant', content };

      const parseRaw = vi.fn((raw: string) => ({ raw }));
      const format = makeParseableResponseFormat(
        { type: 'json_schema', json_schema: { name: 'absent_content', schema: {} } },
        parseRaw,
      );
      const stream = ChatCompletionStream.createChatCompletion(mockStreamingClient([chunk]), {
        model: 'gpt-test',
        messages: [{ role: 'user', content: 'Return no content' }],
        response_format: format,
      });
      const contentEvents: unknown[] = [];
      const deltaEvents: unknown[] = [];
      const doneEvents: unknown[] = [];
      stream.on('content', (...event) => contentEvents.push(event));
      stream.on('content.delta', (event) => deltaEvents.push(event));
      stream.on('content.done', (event) => doneEvents.push(event));

      const completion = await stream.finalChatCompletion();

      expect(completion.choices[0]?.message).toMatchObject({ content: null, parsed: null });
      expect(contentEvents).toEqual([]);
      expect(deltaEvents).toEqual([]);
      expect(doneEvents).toEqual([]);
      expect(parseRaw).not.toHaveBeenCalled();
    },
  );

  it('does not parse empty content preceding structured streamed tool calls', async () => {
    const chunks = [
      customToolChunk({ role: 'assistant', content: '' }),
      customToolChunk({
        tool_calls: [
          {
            index: 0,
            id: 'call_function_123',
            type: 'function',
            function: { name: 'get_weather', arguments: '{"city":"SF"}' },
          },
        ],
      }),
      customToolChunk({}, 'tool_calls'),
    ];
    const stream = ChatCompletionStream.createChatCompletion(mockStreamingClient(chunks), {
      model: 'gpt-test',
      messages: [{ role: 'user', content: 'Check the weather' }],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'location', schema: { type: 'object' } },
      },
      tools: [
        {
          type: 'function',
          function: {
            name: 'get_weather',
            strict: true,
            parameters: { type: 'object', properties: { city: { type: 'string' } } },
          },
        },
      ],
    });
    const doneEvents: unknown[] = [];
    stream.on('content.done', (event) => doneEvents.push(event));

    const completion = await stream.finalChatCompletion();

    expect(completion.choices[0]?.message).toMatchObject({
      content: '',
      parsed: null,
      tool_calls: [{ type: 'function', function: { name: 'get_weather', parsed_arguments: { city: 'SF' } } }],
    });
    expect(doneEvents).toEqual([]);
  });

  it('keeps empty refusal content unparsed without emitting a content completion', async () => {
    const [chunk] = contentChunks('');
    if (!chunk?.choices[0]) {
      throw new Error('Expected a completion choice');
    }
    chunk.choices[0].delta.refusal = 'Request refused';

    const parseRaw = vi.fn((raw: string) => ({ raw }));
    const format = makeParseableResponseFormat(
      { type: 'json_schema', json_schema: { name: 'refused_content', schema: {} } },
      parseRaw,
    );
    const stream = ChatCompletionStream.createChatCompletion(mockStreamingClient([chunk]), {
      model: 'gpt-test',
      messages: [{ role: 'user', content: 'Return refused content' }],
      response_format: format,
    });
    const doneEvents: unknown[] = [];
    const refusals: string[] = [];
    stream.on('content.done', (event) => doneEvents.push(event));
    stream.on('refusal.done', (event) => refusals.push(event.refusal));

    const completion = await stream.finalChatCompletion();

    expect(completion.choices[0]?.message).toMatchObject({
      content: '',
      parsed: null,
      refusal: 'Request refused',
    });
    expect(doneEvents).toEqual([]);
    expect(refusals).toEqual(['Request refused']);
    expect(parseRaw).not.toHaveBeenCalled();
  });

  it('preserves unbranded custom parsers for structured stream completion', async () => {
    const parseRaw = vi.fn((content: string) => ({ transformed: JSON.parse(content) }));
    const responseFormat = {
      type: 'json_schema' as const,
      json_schema: { name: 'location', schema: { type: 'object' } },
      $parseRaw: parseRaw,
    };
    const stream = ChatCompletionStream.createChatCompletion(
      mockStreamingClient(contentChunks('{"city":', '"SF"}')),
      {
        model: 'gpt-test',
        messages: [{ role: 'user', content: "What's the weather like in SF?" }],
        response_format: responseFormat,
      },
    );

    const doneParsed: unknown[] = [];
    stream.on('content.done', (event) => doneParsed.push(event.parsed));

    const completion = await stream.finalChatCompletion();

    expect(doneParsed).toEqual([{ transformed: { city: 'SF' } }]);
    expect(completion.choices[0]?.message.parsed).toEqual({ transformed: { city: 'SF' } });
    expect(parseRaw).toHaveBeenCalledTimes(2);
  });

  it.each(['length', 'content_filter'] as const)(
    'rejects unfinished raw-schema output with the %s finish reason',
    async (finishReason) => {
      const chunks = contentChunks('{"city":');
      const choice = chunks[0]?.choices[0];
      if (!choice) {
        throw new Error('Expected a completion choice');
      }
      choice.finish_reason = finishReason;
      const stream = ChatCompletionStream.createChatCompletion(mockStreamingClient(chunks), {
        model: 'gpt-test',
        messages: [{ role: 'user', content: "What's the weather like in SF?" }],
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'location', schema: { type: 'object' } },
        },
      });

      await expect(stream.finalChatCompletion()).rejects.toThrow(
        finishReason === 'length' ? /length limit/u : /content filter/u,
      );
    },
  );

  it('keeps raw-schema refusal content unparsed and emits the refusal', async () => {
    const chunks = contentChunks('not valid JSON');
    const choice = chunks[0]?.choices[0];
    if (!choice) {
      throw new Error('Expected a completion choice');
    }
    choice.delta.refusal = 'Request refused';
    const stream = ChatCompletionStream.createChatCompletion(mockStreamingClient(chunks), {
      model: 'gpt-test',
      messages: [{ role: 'user', content: "What's the weather like in SF?" }],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'location', schema: { type: 'object' } },
      },
    });

    const doneParsed: unknown[] = [];
    const refusals: string[] = [];
    stream.on('content.done', (event) => doneParsed.push(event.parsed));
    stream.on('refusal.done', (event) => refusals.push(event.refusal));

    const completion = await stream.finalChatCompletion();

    expect(doneParsed).toEqual([null]);
    expect(refusals).toEqual(['Request refused']);
    expect(completion.choices[0]?.message).toMatchObject({
      parsed: null,
      refusal: 'Request refused',
    });
  });

  it('keeps partially accumulated JSON unparsed when a later chunk refuses the request', async () => {
    const chunks = contentChunks('{"city":', '"SF"}');
    const refusalChoice = chunks[1]?.choices[0];
    if (!refusalChoice) {
      throw new Error('Expected a completion choice');
    }
    refusalChoice.delta.refusal = 'Request refused';
    const stream = ChatCompletionStream.createChatCompletion(mockStreamingClient(chunks), {
      model: 'gpt-test',
      messages: [{ role: 'user', content: "What's the weather like in SF?" }],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'location', schema: { type: 'object' } },
      },
    });

    const doneParsed: unknown[] = [];
    const refusals: string[] = [];
    stream.on('content.done', (event) => doneParsed.push(event.parsed));
    stream.on('refusal.done', (event) => refusals.push(event.refusal));

    const completion = await stream.finalChatCompletion();

    expect(doneParsed).toEqual([null]);
    expect(refusals).toEqual(['Request refused']);
    expect(completion.choices[0]?.message).toMatchObject({
      parsed: null,
      refusal: 'Request refused',
    });
  });

  it('leaves stream events unparsed for response formats without parsed output', async () => {
    const stream = ChatCompletionStream.createChatCompletion(
      mockStreamingClient(contentChunks('{"city":', '"SF"}')),
      {
        model: 'gpt-test',
        messages: [{ role: 'user', content: "What's the weather like in SF?" }],
        response_format: { type: 'json_object' },
      },
    );

    const deltaParsed: unknown[] = [];
    let doneParsed: unknown;
    stream.on('content.delta', (event) => deltaParsed.push(event.parsed));
    stream.on('content.done', (event) => (doneParsed = event.parsed));

    const completion = await stream.finalChatCompletion();

    expect(deltaParsed).toEqual([undefined, undefined]);
    expect(doneParsed).toBeNull();
    expect(completion.choices[0]?.message.parsed).toBeNull();
  });
});
