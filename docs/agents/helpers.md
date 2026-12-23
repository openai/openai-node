# Agents session helpers

`client.beta.agents.sessions.stream()` submits input to an idle session and returns a single-use async iterable. Iteration opens the event subscription before submitting input. The session must have a single input writer while the helper runs because the input endpoint does not return a turn ID.

```ts
import OpenAI from 'openai';
import { outputText } from 'openai/lib/agents/output-text';

const client = new OpenAI();
const session = await client.beta.agents.sessions.create({
  agent: { model: 'gpt-6.3-astra' },
  environment: { type: 'openai_hosted' },
});
const stream = client.beta.agents.sessions.stream(session.id, {
  input: 'What is 2 + 2?',
});

for await (const event of stream) {
  if (event.type === 'agent.session.turn.item.done' && event.item.type === 'message') {
    console.log(outputText(event.item));
  }
}
```

`outputText(message)` joins that message's `output_text` content blocks in order. It works on messages from streaming events and REST results, preserves both commentary and final-answer phases, and does not modify or fetch anything.

### Skip the idle check for a known idle session

By default, each follow-up retrieves the session to check that it is idle, subscribes to events, and submits input. If your application controls all writes and has already observed the session return to idle, pass `assumeIdle: true` alongside `input` to skip the first request. The helper still subscribes before sending input.

```ts
const next = client.beta.agents.sessions.stream(session.id, {
  input: 'Explain the previous answer.',
  assumeIdle: true,
});
await next.finalResult();
```

Keep the default if you are unsure of the session state. Sending input during an active turn can steer it and leave the helper waiting for a new turn. The idle check cannot prevent another writer from racing your submission.

## Handle stream errors

When you create a session with `stream: true` or subscribe with `client.beta.agents.sessions.events.stream()`, the default decoder yields server-sent error events instead of throwing `APIError`. Handle `type: 'error'` in your iteration loop to keep receiving later lifecycle events, such as `agent.session.idle`. HTTP errors, network failures, and malformed JSON still throw.

## Monitor budget percentage warnings

`agent.session.budget_consumed_percentage` is informational. It does not end the turn or pause the session, so continue consuming the stream and collect the final result normally.

```ts
const stream = client.beta.agents.sessions
  .stream(session.id, { input: 'Summarize the report.' })
  .withResultCollection();

for await (const event of stream) {
  if (event.type === 'agent.session.budget_consumed_percentage') {
    console.warn(
      `Crossed the ${event.threshold_percentage}% warning threshold for the $${(
        event.spend_control.limit / 100
      ).toFixed(2)} session limit.`,
    );
  }
}

console.log((await stream.finalResult()).output_text);
```

The server reports the highest newly crossed threshold from 1 through 100, which can change independently of SDK releases. The limit is in USD cents at the time of the crossing. Retries keep the same `event_id`. The stream helper filters recent duplicates. Use `event_id` to deduplicate notifications across reconnects. The separate `agent.session.budget_reached` event signals exhaustion.

If you handle every event type in a switch, add a case for the warning and keep reading the stream.

When you subscribe to raw events, the server can replay a warning. Track the IDs you have already reported for this session. Reuse the set if you reconnect.

```ts
const stream = await client.beta.agents.sessions.events.stream(session.id);
const seenWarningIDs = new Set<string>();

for await (const event of stream) {
  if (event.type === 'agent.session.budget_consumed_percentage' && !seenWarningIDs.has(event.event_id)) {
    seenWarningIDs.add(event.event_id);
    console.warn(
      `Crossed ${event.threshold_percentage}% of the $${(event.spend_control.limit / 100).toFixed(2)} limit`,
    );
  }
}
```

## Collect a final answer (beta)

Call `finalResult()` on streamed creation with initial input or a follow-up to collect the completed turn's final answer. It rejects if the stream ends without a completed turn.

```ts
const stream = await client.beta.agents.sessions.create({
  agent: { model: 'gpt-6.3-astra', instructions: 'Explain the policy clearly.' },
  environment: { type: 'none' },
  input: 'Summarize the policy.',
  stream: true,
});
const result = await stream.finalResult();
console.log(result.output_text);
console.log(result.session_id, result.turn_id);

const followup = client.beta.agents.sessions
  .stream(result.session_id, {
    input: 'Give an example.',
  })
  .withResultCollection();
for await (const event of followup) console.log(event.type);
console.log((await followup.finalResult()).output_text);
```

Call `stream.withResultCollection()` before iterating progress if you also want a final result; calling `finalResult()` directly enables collection automatically. Raw iteration retains no result messages. Repeated getters reuse the result. As with other streams, breaking out of iteration closes observation. `result.messages` preserves the final messages and annotations, and `result.turn` is a snapshot. Its `usage` can still be null when the answer arrives.

## Collect usage before deleting a session

If you need token counts, call `waitForTurnUsage` with the turn from the result or a terminal event. Save the counts before deleting the session. After deletion you can't retrieve the turn.

```ts
import { waitForTurnUsage } from 'openai/lib/beta/agents/turn-usage';

const usage = await waitForTurnUsage(client, result.turn, {
  signal: AbortSignal.timeout(5_000),
});
if (usage === null) {
  console.log('Usage is still unknown. Keep the session to check later.');
} else {
  console.log(result.turn_id, usage.input_tokens, usage.output_tokens);
}
```

The helper returns existing counts without a request. Otherwise it retrieves the turn immediately and checks up to five times in total, waiting 500 ms between reads. Set `maxAttempts` and `pollIntervalMs` to adjust these defaults. Each read uses the usual SDK retries and request timeout. The signal in the example limits the whole operation. Cancellation and request errors reject the promise.

The first available counts can change later. If all reads lack usage, the helper returns `null`. It leaves the stream result and session unchanged.

## Handle tool calls

Optional `toolHandlers` map configured function names to callbacks. Each callback receives a detached argument object and may return text, a JSON object, an array of supported input content, `null`, or a promise for one of those values. Callbacks run sequentially during iteration, after their original call event is yielded. Unregistered functions are left for manual handling through the raw events API. Invalid arguments and callback failures submit a generic failure result without exception text.

```ts
const stream = client.beta.agents.sessions.stream(session.id, {
  input: 'Use the configured add function to add 2 and 2.',
  toolHandlers: {
    add: async (args) => ({ sum: Number(args.a) + Number(args.b) }),
  },
  onToolError: ({ tool_name, stage, call_id }) => {
    console.error('Local tool failed', { tool_name, stage, call_id });
  },
});
for await (const event of stream) {
  console.log(event.type);
}
```

Wrap a handler with `withToolContext()` to receive the call IDs separately from the model's arguments. This works in both streamed session creation and follow-up turns. Use the session, turn, and call IDs together to look up a saved result or key an idempotent operation. The SDK cannot guarantee that an external side effect runs only once.

```ts
import { toolFailure, withToolContext } from 'openai/lib/beta/agents/function-tool';

const stream = client.beta.agents.sessions.stream(session.id, {
  input: 'Reserve the requested item.',
  toolHandlers: {
    reserve: withToolContext((args, { session_id, turn_id, call_id }) => {
      if (!canReserve(args)) return toolFailure('Ask the user to choose an available item.');
      return reserveOnce(JSON.stringify([session_id, turn_id, call_id]), args);
    }),
  },
});
await stream.finalResult();
```

Here, your application checks availability in `canReserve` and persists the result in `reserveOnce`. The frozen context also includes `tool_name`. Register the wrapped handler directly in `toolHandlers` so the stream can supply its context.

A schema handler from `functionTool()` passes only validated arguments to its callback. Wrapping that handler directly in `withToolContext()` leaves it unchanged, including error reporting. If you need the IDs before validation, use `withToolContext((args, context) => ...)` and call `tool.handler(args)` inside your callback.

Return `toolFailure(message)` from any handler, including a schema-validated function, to send `success: false` with a reason. The model sees the exact message. Include only details you intend to share. Ordinary objects, even those containing `success` or `error`, remain successful JSON results. An intentional failure does not trigger `onToolError`.

`onToolError` optionally observes argument, execution, and output failures. It receives the original local `error` and call IDs; redact sensitive details before logging. The SDK does not log these errors or send their details to the model. Async observers are awaited; observer failures are ignored unless the stream was aborted.

Register the corresponding function on the agent before using a handler. Each input and tool-result submission uses a distinct idempotency key preserved across retries. `idempotencyKey` applies to input only; a case-insensitive `Idempotency-Key` request header takes precedence. Request options are passed as the third argument.

The first coordinator `turn.created` event selects the turn. Initial idle events and subagent completions do not terminate iteration. After that turn completes, fails, or is cancelled, the helper waits for `session.idle`; `session.failed` also terminates. These terminal events remain visible, while an unexpected connection end throws.

Break out of `for await`, call `stream.abort()`, or pass a request `signal` to close local requests. This does not cancel the backend turn. Cancellation interrupts waiting for an asynchronous handler but cannot undo work the callback already started. For observing an active session without submitting input, use `client.beta.agents.sessions.events.stream()`.

## Find Agents tool types

Import `AgentToolParam` from `openai/resources/beta/agents` for entries in `agent.tools` when creating a session. It is a union of the supported request shapes. Its namespace also exposes a named type for each tool.

```ts
import type { AgentToolParam } from 'openai/resources/beta/agents';

const webSearch = {
  type: 'web_search',
  mode: 'live',
  allowed_domains: ['nasa.gov'],
} satisfies AgentToolParam.AgentToolConfigParamWebSearch;

const tools: AgentToolParam[] = [webSearch];
```

If you know the tool's `type` value, you can also select the type with `Extract<AgentToolParam, { type: 'web_search' }>`. For a tool returned in a session, use `AgentTool` from the same module. For example, the returned web search configuration has type `AgentTool.AgentToolResourceWebSearch`.

## Typed application tools (beta)

Use `functionTool()` with `zodResponsesFunction()` or `standardResponsesFunction()` to share a schema and callback between the hosted definition and local execution. Arguments are validated before your callback runs. Bind application services through closures or bound methods.

```ts
import { z } from 'zod';
import { zodResponsesFunction } from 'openai/helpers/zod';
import { functionTool } from 'openai/lib/beta/agents/function-tool';

const lookup = functionTool(
  zodResponsesFunction({
    name: 'lookup_item',
    description: 'Look up a catalog item.',
    parameters: z.object({ item_id: z.string() }),
    function: ({ item_id }) => catalog.lookup(item_id),
  }),
);
const stream = await client.beta.agents.sessions.create({
  agent: { model: MODEL, tools: [lookup.definition] },
  environment: { type: 'none' },
  stream: true,
  input: 'Look up catalog item ITEM_A.',
  toolHandlers: { [lookup.name]: lookup.handler },
});
console.log((await stream.finalResult()).output_text);
```

Creation handlers require `stream: true` and run while consuming events or collecting a final result. Callbacks stay local; only tool definitions and results are sent to the API.

Reuse the handler with an existing idle session whose agent already has the matching definition. Raw handlers can share the same `toolHandlers` map.

For deferred discovery, pass `defer_loading: true` to the Responses factory before adapting it:

```ts
const lookup = functionTool(
  zodResponsesFunction({
    name: 'lookup_item',
    parameters: z.object({ item_id: z.string() }),
    function: ({ item_id }) => catalog.lookup(item_id),
    defer_loading: true,
  }),
);
const agent = { model: MODEL, tools: [{ type: 'tool_search' as const }, lookup.definition] };
const handlers = { [lookup.name]: lookup.handler };
```

The same option works with `standardResponsesFunction()`. Register the handler normally; discovery is hosted.

### Typed final output (beta)

Bind a Zod v3/v4/Mini object schema to creation and its final result:

```ts
import { z } from 'zod';
import { zodAgentTextFormat } from 'openai/helpers/beta/agents/zod';

const format = zodAgentTextFormat(z.object({ summary: z.string() }));
const stream = await client.beta.agents.sessions.create({
  agent: { model: 'gpt-6.3-astra', text: { format } },
  environment: { type: 'none' },
  input: 'Summarize the notes.',
  stream: true,
});
const result = await stream.finalResult();
console.log(result.output_parsed.summary);

const followup = client.beta.agents.sessions.stream(result.session_id, {
  input: 'Make it shorter.',
  outputFormat: format,
});
console.log((await followup.finalResult()).output_parsed.summary);
```

Follow-up `outputFormat` only chooses the local parser; the session must already use
that schema. `standardAgentTextFormat` from
`openai/helpers/beta/agents/standard-schema` supports synchronous Standard Schema
validators; `agentOutputFormat(schema, parse)` supports other validators.
`output_parsed` contains the first parsed final text part; every final text part is validated.
`AgentOutputParseError.raw_result` preserves completed raw output if parsing fails.

### Stage files and download a report (beta)

```ts
import { agentFileDestination, prepareAgentDirectory } from 'openai/helpers/beta/agents/filesystem';

const files = client.beta.agents.environments.files;
const prepared = await prepareAgentDirectory(files, './documents', {
  include: ['source.pdf', 'notes.txt'],
  to: '/workspace/documents',
});
const stream = await client.beta.agents.sessions.create({
  agent: { model: 'gpt-6.3-astra' },
  environment: { type: 'openai_hosted', files: prepared.files },
  input: 'Read the documents and write /workspace/outputs/report.md.',
  stream: true,
});
const result = await stream.finalResult();
await client.beta.agents.sessions.artifacts.forResult(result).download({
  path: '/workspace/outputs/report.md',
  to: agentFileDestination('./report.md'),
});
```

To read the report into memory, use the native response:

```ts
const report = client.beta.agents.sessions.artifacts.forResult(result);
const bytes = await (await report.content('/workspace/outputs/report.md')).arrayBuffer();
```

`agentFileDestination` assumes an application-owned safe path whose parent directory
stays stable during the download. To control file opening yourself, pass your own
`WritableStream` to `download` instead.

For a connected environment, stage another file directly:

```ts
import { agentFile } from 'openai/helpers/beta/agents/filesystem';

await files.upload(environmentId, {
  file: await agentFile('./extra.txt'),
  path: '/workspace/extra.txt',
});
```

For existing upload inputs, call `files.prepare({ '/workspace/source.pdf': file })`.
Downloads also accept ordinary web `WritableStream` destinations. Uploaded files
remain caller-owned: `prepared.uploadedFiles` and `AgentFileUploadError.uploadedFiles`
expose them for explicit Files API cleanup. Directory preparation stages only the
selected files once; it does not synchronize a directory.

Local path and directory uploads assume application-owned paths and stable source
directories. They are convenience helpers, not a filesystem sandbox; file contents
may be user-provided.
