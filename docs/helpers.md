# Structured Outputs Parsing Helpers

The OpenAI API supports extracting JSON from the model with the `response_format` request param, for more details on the API, see [this guide](https://platform.openai.com/docs/guides/structured-outputs).

The SDK provides a `client.chat.completions.parse()` method which is a wrapper over the `client.chat.completions.create()` that
provides richer integrations with TS specific types & returns a `ParsedChatCompletion` object, which is an extension of the standard `ChatCompletion` type.

## Auto-parsing response content with Zod schemas

You can pass zod schemas wrapped with `zodResponseFormat()` to the `.parse()` method and the SDK will automatically convert the model
into a JSON schema, send it to the API and parse the response content back using the given zod schema.

```ts
import { zodResponseFormat } from 'openai/helpers/zod';
import OpenAI from 'openai/index';
import { z } from 'zod/v3';

const Step = z.object({
  explanation: z.string(),
  output: z.string(),
});

const MathResponse = z.object({
  steps: z.array(Step),
  final_answer: z.string(),
});

const client = new OpenAI();

const completion = await client.chat.completions.parse({
  model: 'gpt-6.2-sol',
  messages: [
    { role: 'system', content: 'You are a helpful math tutor.' },
    { role: 'user', content: 'solve 8x + 31 = 2' },
  ],
  response_format: zodResponseFormat(MathResponse, 'math_response'),
});

console.dir(completion, { depth: 5 });

const message = completion.choices[0]?.message;
if (message?.parsed) {
  console.log(message.parsed.steps);
  console.log(`answer: ${message.parsed.final_answer}`);
}
```

### Supported Zod features

The Zod helpers convert your schema to JSON Schema and adapt it to the strict subset
supported by [Structured Outputs](https://platform.openai.com/docs/guides/structured-outputs#supported-schemas).
The root schema must be a `z.object()`. Common property schemas such as `z.string()`,
`z.number()`, `z.boolean()`, `z.array()`, `z.enum()`, JSON-native `z.literal()`, unambiguous
`z.union()`, and nullable fields are supported when they can be represented by that subset. A
`z.union()` can be nested inside an object, but a root `z.union()` or
`z.discriminatedUnion()` is not supported because it produces a root-level `anyOf`.

Some Zod behavior cannot be represented in the schema sent to the API:

- All object properties must be required and will be present in the model's answer.
  To emulate an optional value, make the field nullable instead of using plain
  `.optional()`; the model will return either a value or `null` for that field.
- Only constraints represented in the generated JSON Schema can guide the model.
  Strict Zod v3 helpers reject custom refinements, transforms, pipelines,
  intersections, ambiguous unions, and asynchronous or native-only values such as
  `Date`, `Map`, `Set`, `Promise`, and `BigInt`. Represent large integers as
  decimal strings and call `BigInt(value)` after parsing. Non-strict Realtime
  function helpers are unaffected.
- `zodFunction()` always creates a strict function tool. `.default()` emits
  `default`, but strict conversion still marks the property as required, so it does
  not make model-generated tool arguments optional. String `.min()` and `.max()`
  emit `minLength` and `maxLength`, which are not supported by fine-tuned models.
- TypeScript comments are not available at runtime and are not sent to the API. Use
  `.describe()` for field descriptions or the helper's `description` option for a
  top-level response format or function description.
- Zod v4 copies `.meta()` values into the generated JSON Schema. Only attach metadata
  that is accepted by Structured Outputs and that you intend to send to the API.

## Auto-parsing function tool calls

The `.parse()` method will also automatically parse `function` tool calls if:

- You use the `zodFunction()` helper method
- You mark your tool schema with `"strict": True`

For example:

```ts
import { zodFunction } from 'openai/helpers/zod';
import OpenAI from 'openai/index';
import { z } from 'zod/v3';

const Table = z.enum(['orders', 'customers', 'products']);

const Column = z.enum([
  'id',
  'status',
  'expected_delivery_date',
  'delivered_at',
  'shipped_at',
  'ordered_at',
  'canceled_at',
]);

const Operator = z.enum(['=', '>', '<', '<=', '>=', '!=']);

const OrderBy = z.enum(['asc', 'desc']);

const DynamicValue = z.object({
  column_name: z.string(),
});

const Condition = z.object({
  column: z.string(),
  operator: Operator,
  value: z.union([z.string(), z.number(), DynamicValue]),
});

const Query = z.object({
  table_name: Table,
  columns: z.array(Column),
  conditions: z.array(Condition),
  order_by: OrderBy,
});

const client = new OpenAI();
const completion = await client.chat.completions.parse({
  model: 'gpt-6-luna',
  reasoning_effort: 'none',
  messages: [
    {
      role: 'system',
      content:
        'You are a helpful assistant. The current date is August 6, 2024. You help users query for the data they are looking for by calling the query function.',
    },
    {
      role: 'user',
      content: 'look up all my orders in november of last year that were fulfilled but not delivered on time',
    },
  ],
  tools: [zodFunction({ name: 'query', parameters: Query })],
});
console.dir(completion, { depth: 10 });

const toolCall = completion.choices[0]?.message.tool_calls?.[0];
if (toolCall?.type === 'function') {
  const args = toolCall.function.parsed_arguments as z.infer<typeof Query>;
  console.log(args);
  console.log(args.table_name);
}
```

### Differences from `.create()`

The `chat.completions.parse()` method imposes some additional restrictions on it's usage that `chat.completions.create()` does not.

- If the completion completes with `finish_reason` set to `length` or `content_filter`, the `LengthFinishReasonError` / `ContentFilterFinishReasonError` errors will be raised.
- Function tools must be strict, e.g. `{type: 'function', function: {..., strict: true}}`. Custom tools are also
  accepted, but as they have no arguments schema their calls are returned as-is, without a `parsed_arguments`.

# Streaming Helpers

See [Streaming responses](streaming.md) for the Responses API or
[Chat streaming](#chat-streaming) for Chat Completions.

## Assistant Streaming API

The Assistants API shut down on August 26, 2026. To move from threads and runs
to Responses and Conversations, follow the
[Assistants migration guide](https://developers.openai.com/api/docs/assistants/migration).
When streaming, wait for `response.completed` before treating the answer as complete.

## Chat Streaming

### Streaming Responses

```ts
openai.chat.completions.stream({ stream?: true, … }, options?): ChatCompletionStream
```

`openai.chat.completions.stream()` returns a `ChatCompletionStream`, which emits events, has an async
iterator, and exposes helper methods to accumulate chunks into a convenient shape and make it easy to reason
about the conversation.

Alternatively, you can use `openai.chat.completions.create({ stream: true, … })` which returns an async
iterable of the chunks in the stream and uses less memory (most notably, it does not accumulate a final chat
completion object for you).

If you need to cancel a stream, you can `break` from a `for await` loop or call `stream.abort()`.

See an example of streaming helpers in action in [`examples/chat-completions/stream.ts`](../examples/chat-completions/stream.ts).

### Automated function calls

We provide the `openai.chat.completions.runTools({…})`
convenience helper for using function tool calls with the `/chat/completions` endpoint
which automatically call the JavaScript functions you provide
and sends their results back to the `/chat/completions` endpoint,
looping as long as the model requests tool calls.

If you pass a `parse` function, it will automatically parse the `arguments` for you
and returns any parsing errors to the model to attempt auto-recovery.
Otherwise, the args will be passed to the function you provide as a string.

When a completion requests multiple tool calls, `runTools` executes them concurrently by default and
sends their results back in the same order as the tool calls. Set `parallel_tool_calls: false` to request
one tool call at a time and execute any returned group sequentially.

If you pass `tool_choice: {function: {name: …}}` instead of `auto`,
it returns immediately after calling that function (and only loops to auto-recover parsing errors).

If a turn ends with `finish_reason` set to `length` or `content_filter`, `runTools` rejects with
`LengthFinishReasonError` / `ContentFilterFinishReasonError` instead of calling a tool with truncated
arguments, whether or not `stream: true` is set.

```ts
import OpenAI from 'openai';

const client = new OpenAI();

async function main() {
  const runner = client.chat.completions
    .runTools({
      model: 'gpt-6-luna',
      reasoning_effort: 'none',
      messages: [{ role: 'user', content: 'How is the weather this week?' }],
      tools: [
        {
          type: 'function',
          function: {
            function: getCurrentLocation,
            description: "Get the user's current city.",
            parameters: { type: 'object', properties: {} },
          },
        },
        {
          type: 'function',
          function: {
            function: getWeather,
            description: 'Get the weekly forecast for a city.',
            parse: JSON.parse, // or use a validation library like zod for typesafe parsing.
            parameters: {
              type: 'object',
              properties: {
                location: { type: 'string' },
              },
              required: ['location'],
            },
          },
        },
      ],
    })
    .on('message', (message) => console.log(message));

  const finalContent = await runner.finalContent();
  console.log();
  console.log('Final content:', finalContent);
}

async function getCurrentLocation() {
  return 'Boston'; // Simulate lookup
}

async function getWeather(args: { location: string }) {
  // Replace this sample forecast with a lookup for the requested location.
  return { location: args.location, temperature: '50degF', precipitation: 'high' };
}

main();

// {role: "user",      content: "How's the weather this week?"}
// {role: "assistant", tool_calls: [{type: "function", function: {name: "getCurrentLocation", arguments: "{}"}, id: "123"}
// {role: "tool",      name: "getCurrentLocation", content: "Boston", tool_call_id: "123"}
// {role: "assistant", tool_calls: [{type: "function", function: {name: "getWeather", arguments: '{"location": "Boston"}'}, id: "1234"}]}
// {role: "tool",      name: "getWeather", content: '{"location": "Boston", "temperature": "50degF", "precipitation": "high"}', tool_call_id: "1234"}
// {role: "assistant", content: "It's looking cold and rainy - you might want to wear a jacket!"}
//
// Final content: "It's looking cold and rainy - you might want to wear a jacket!"
```

Like with `.stream()`, we provide a variety of [helpers and events](helpers.md#chat-events).

Read more about various examples such as with integrating with [zod](#integrate-with-zod),
[next.js](#integrate-with-nextjs), and [proxying a stream to the browser](#proxy-streaming-to-a-browser).

By default, we run the loop up to 10 chat completions from the API. You can change this behavior by
adjusting `maxChatCompletions` in the request options object. Note that `max_tokens` is the limit per
chat completion request, not for the entire call run.

See an example of automated function calls in action in
[`examples/chat-completions/tool-call-helpers.ts`](../examples/chat-completions/tool-call-helpers.ts).

Note, `runFunctions` was also previously available, but has been deprecated in favor of `runTools`.

### Chat Events

#### `.on('connect', () => …)`

The first event that is fired when the connection with the OpenAI API is established.

#### `.on('chunk', (chunk: ChatCompletionChunk, snapshot: ChatCompletionSnapshot) => …)` (with `stream`)

The event fired when a chunk is received from the API. Not fired when it is not streaming. The snapshot
returns an accumulated `ChatCompletionSnapshot`, which has a similar shape to `ChatCompletion` with optional
fields and is built up from the chunks.

#### `.on('chatCompletion', (completion: ChatCompletion) => …)`

The event fired when a chat completion is returned or done being streamed by the API.

#### `.on('message', (message: ChatCompletionMessageParam) => …)`

The event fired when a new message is either sent or received from the API. Does not fire for the messages
sent as the parameter to either `.runTools()` or `.stream()`

#### `.on('content', (content: string) => …)` (without `stream`)

The event fired when a message from the `assistant` is received from the API.

#### `.on('content', (delta: string, snapshot: string) => …)` (with `stream`)

The event fired when a chunk from the `assistant` is received from the API. The `delta` argument contains the
content of the chunk, while the `snapshot` returns the accumulated content for the current message.

#### `.on('functionToolCall', (functionCall: ChatCompletionMessageFunctionToolCall.Function) => …)`

The event fired when a function call is made by the assistant.

#### `.on('functionToolCallResult', (content: string) => …)`

The event fired when the function runner responds to the function call with `role: "tool"`. The `content` of the
response is given as the first argument to the callback.

#### `.on('content.delta', (props: ContentDeltaEvent) => ...)`

The event fired for every chunk containing new content. The `props` object contains:

- `delta`: The new content string received in this chunk
- `snapshot`: The accumulated content so far
- `parsed`: The partially parsed content (if applicable)

#### `.on('content.done', (props: ContentDoneEvent<ParsedT>) => ...)`

The event fired when the content generation is complete. The `props` object contains:

- `content`: The full generated content
- `parsed`: The fully parsed content (if applicable)

#### `.on('refusal.delta', (props: RefusalDeltaEvent) => ...)`

The event fired when a chunk contains part of a content refusal. The `props` object contains:

- `delta`: The new refusal content string received in this chunk
- `snapshot`: The accumulated refusal content string so far

#### `.on('refusal.done', (props: RefusalDoneEvent) => ...)`

The event fired when the refusal content is complete. The `props` object contains:

- `refusal`: The full refusal content

#### `.on('tool_calls.function.arguments.delta', (props: FunctionToolCallArgumentsDeltaEvent) => ...)`

The stream emits this event when a chunk contains part of a function tool call's arguments.
When requesting multiple choices (`n > 1`), each choice can have a tool call at index `0`.
Within each completion, use the pair `(choice_index, index)` to match argument deltas
and done events for the same call.

The `props` object contains the following fields.

- `name`: The name of the function being called
- `choice_index`: The index of the completion choice, `0` for a single choice
- `index`: The index of the tool call within that choice
- `arguments`: The accumulated raw JSON string of arguments
- `parsed_arguments`: The partially parsed arguments object
- `arguments_delta`: The new JSON string fragment received in this chunk

#### `.on('tool_calls.function.arguments.done', (props: FunctionToolCallArgumentsDoneEvent) => ...)`

The stream emits this event after delivering the corresponding argument deltas.
Strict tools and tools with automatic parsers wait until the choice finishes.
For other tools, switching to another call can trigger an earlier event. If calls
are interleaved, that event can contain partial JSON. Further arguments for the
same `(choice_index, index)` pair can trigger another event. To get the complete set of calls, await
`stream.finalChatCompletion()` and read each choice's `message.tool_calls`.

The `props` object contains the following fields.

- `name`: The name of the function being called
- `choice_index`: The index of the completion choice, `0` for a single choice
- `index`: The index of the tool call within that choice
- `arguments`: The raw JSON string received for this call so far
- `parsed_arguments`: The parsed arguments for strict or automatically parsed tools, otherwise `null`

#### `.on('logprobs.content.delta', (props: LogProbsContentDeltaEvent) => ...)`

The event fired when a chunk contains new content log probabilities. The `props` object contains:

- `content`: A list of the new log probabilities received in this chunk
- `snapshot`: A list of the accumulated log probabilities so far

#### `.on('logprobs.content.done', (props: LogProbsContentDoneEvent) => ...)`

The event fired when all content log probabilities have been received. The `props` object contains:

- `content`: The full list of token log probabilities for the content

#### `.on('logprobs.refusal.delta', (props: LogProbsRefusalDeltaEvent) => ...)`

The event fired when a chunk contains new refusal log probabilities. The `props` object contains:

- `refusal`: A list of the new log probabilities received in this chunk
- `snapshot`: A list of the accumulated log probabilities so far

#### `.on('logprobs.refusal.done', (props: LogProbsRefusalDoneEvent) => ...)`

The event fired when all refusal log probabilities have been received. The `props` object contains:

- `refusal`: The full list of token log probabilities for the refusal

#### `.on('finalChatCompletion', (completion: ChatCompletion) => …)`

The event fired for the final chat completion. If the function call runner exceeds the number
`maxChatCompletions`, then the last chat completion is given.

#### `.on('finalContent', (contentSnapshot: string) => …)`

The event fired for the `content` of the last `role: "assistant"` message. Not fired if there is no `assistant`
message.

#### `.on('finalMessage', (message: ChatCompletionMessage) => …)`

The event fired for the last message.

#### `.on('finalFunctionToolCall', (functionCall: ChatCompletionMessageFunctionToolCall.Function) => …)`

The event fired for the last assistant message containing a function tool call.

#### `.on('finalFunctionToolCallResult', (content: string) => …)`

The event fired for the last message with a `role: "tool"`.

#### `.on('error', (error: OpenAIError) => …)`

The event fired when an error is encountered outside of a `parse` function or an abort. User-initiated aborts are
not emitted as `error` events; listen for `abort` instead.

#### `.on('abort', (error: APIUserAbortError) => …)`

The event fired when the stream receives a signal to abort. After this event, `done()` and the `final*` helpers
reject with the same `APIUserAbortError`.

#### `.on('totalUsage', (usage: CompletionUsage) => …)`

Fired at successful completion when at least one response includes usage. Reports token totals across all
chat completions in the run, including the prompt and completion token details received from the API.
For streaming requests, pass `stream_options: { include_usage: true }` to request usage. Missing usage or
detail fields cannot be recovered; the aggregate includes only the counts received.

#### `.on('end', () => …)`

The last event fired in the stream.

### Chat Methods

#### `.abort()`

Aborts the runner and the streaming request, equivalent to `.controller.abort()`. Calling `.abort()` on a
`ChatCompletionStreamingRunner` will also abort any in-flight network requests.

#### `await .done()`

An empty promise which resolves when the stream is done.

#### `await .finalChatCompletion()`

A promise which resolves with the final chat completion that was received from the API. Throws if the request
ends before a complete chat completion is returned.

#### `.allChatCompletions()`

Returns the array of chat completions received so far. Await `.done()` first when you need the complete
list.

#### `await .finalContent()`

A promise which resolves with the `content` of the last `role: "assistant"` message. Throws if no such message
can be found.

#### `await .finalMessage()`

A promise which resolves with the last message.

#### `await .finalFunctionToolCall()`

A promise which resolves with the last function tool call, or `undefined` if no function tool call is found.

#### `await .finalFunctionToolCallResult()`

A promise which resolves with the last function tool result, or `undefined` if no matching tool message is
found.

#### `await .totalUsage()`

Waits for successful completion and resolves with token totals across all chat completions in the run,
including the prompt and completion token details received from the API. For streaming requests, pass
`stream_options: { include_usage: true }` to request usage. Only received counts are aggregated; omitted
detail fields remain omitted, and explicit zeros are preserved. If no response includes usage, the three
top-level token totals are zero and the `totalUsage` event is not emitted.

### Chat Fields

#### `.messages`

A mutable array of all messages in the conversation.

#### `.controller`

The underlying `AbortController` for the runner.

### Chat Examples

#### Abort on a function call

If you have a function call flow which you intend to _end_ with a certain function call, capture that call from the
`functionToolCall` event and use the second argument `runner` given to the function to mutate `runner.messages` or call
`runner.abort()`.

Calling `abort()` signals the runner's `AbortController`. If the run observes that signal before it otherwise finishes,
`done()` and the `final*` helpers reject with `APIUserAbortError`. Other tool callbacks that are already running are not
cancelled, so capture the terminating call before awaiting the runner and only ignore the expected abort error.

```ts
import OpenAI from 'openai';

const client = new OpenAI();

async function main() {
  let terminatingCall: OpenAI.Chat.ChatCompletionMessageFunctionToolCall.Function | undefined;

  const runner = client.chat.completions
    .runTools({
      model: 'gpt-6-luna',
      reasoning_effort: 'none',
      messages: [{ role: 'user', content: "How's the weather this week in Los Angeles?" }],
      tools: [
        {
          type: 'function',
          function: {
            function: function updateDatabase(_props, runner) {
              runner.abort();
            },
            …
          }
        },
      ],
    })
    .on('message', (message) => console.log(message))
    .on('functionToolCall', (functionCall) => {
      if (functionCall.name === 'updateDatabase') terminatingCall = functionCall;
    })
    .on('abort', (error) => console.log('Run aborted:', error.message));

  try {
    await runner.done();
  } catch (error) {
    if (!(error instanceof OpenAI.APIUserAbortError)) throw error;
  }
  console.log('Function call that ended the run:', terminatingCall);
}

main();
```

#### Inspect or extend the conversation after each completion

The `afterCompletion` callback runs after a completion's tool calls have finished and is awaited before the
next request starts. It can inspect the completion and append context to the runner's mutable `messages` array.
The callback also runs for the final completion, when no further request will be made.
Once the callback resolves, any pending cancellation is reported through the `abort` event and rejects
`done()` and the `final*` helpers, including on the final completion.

```ts
const runner = client.chat.completions.runTools(
  {
    model: 'gpt-6-luna',
    reasoning_effort: 'none',
    messages,
    tools,
  },
  {
    afterCompletion: async (completion, runner) => {
      if (!completion.choices[0]?.message.tool_calls?.length) return;

      const webResearch = await optionallyPerformWebResearch(runner.messages.slice(-10));
      if (webResearch) {
        runner.messages.push({
          role: 'system',
          content: `Use this up-to-date research to guide your next steps:\n\n${webResearch}`,
        });
      }
    },
  },
);
```

#### Integrate with `zod`

Use `zodFunction()` to turn a [Zod](https://www.npmjs.com/package/zod) schema into the tool's JSON Schema.
The runner parses and validates the arguments before calling `getWeather`.

```ts
import OpenAI from 'openai';
import { zodFunction } from 'openai/helpers/zod';
import { z } from 'zod/v3';

const client = new OpenAI();

async function main() {
  const runner = client.chat.completions
    .runTools({
      model: 'gpt-6-luna',
      reasoning_effort: 'none',
      messages: [{ role: 'user', content: 'Use getWeather to check the weather in Los Angeles.' }],
      tools: [
        zodFunction({
          name: 'getWeather',
          description: 'Get the weekly forecast for a city.',
          parameters: GetWeatherParameters,
          function: getWeather,
        }),
      ],
    })
    .on('message', (message) => console.log(message));

  const finalContent = await runner.finalContent();
  console.log('Final content:', finalContent);
}

const GetWeatherParameters = z.object({
  location: z.enum(['Boston', 'New York City', 'Los Angeles', 'San Francisco']),
});

async function getWeather(args: z.infer<typeof GetWeatherParameters>) {
  // Replace this sample forecast with a lookup for the requested location.
  return { location: args.location, temperature: '50degF', precipitation: 'high' };
}

main();
```

See a more fully-fledged example in [`examples/chat-completions/tool-call-helpers-zod.ts`](../examples/chat-completions/tool-call-helpers-zod.ts).

#### Integrate with Next.JS

See an example of a Next.JS integration here [`examples/chat-completions/stream-to-client-next.ts`](../examples/chat-completions/stream-to-client-next.ts).

#### Proxy Streaming to a Browser

See an example of using express to stream to a browser here [`examples/chat-completions/stream-to-client-express.ts`](../examples/chat-completions/stream-to-client-express.ts).

# Polling Helpers

Adding files to a vector store is asynchronous. The SDK can poll until
processing reaches a terminal state. Check the result for failed files
before using the vector store.

For vector-store file and batch polling, supported options, terminal states,
and error handling, see [Vector-store uploads](uploads.md#vector-store-uploads).

# Bulk Upload Helpers

For concurrent vector-store uploads and batch polling, see
[Upload multiple files](uploads.md#upload-multiple-files).
