# Streaming responses

The Responses API streams server-sent events (SSE) as the model produces output. Use `responses.create({ stream: true })`
to read raw events. Use `responses.stream()` for typed event listeners and a snapshot of the response so far.

## Iterate over raw events

If you set `onCallFinished`, the SDK reports success once when it hands you the stream. Wait for
`response.completed` to know the response finished. If the stream ends without a terminal event, the outcome
is unknown.

These examples disable retries on create requests. If you lose the connection before you receive headers,
the API may already have received your request. Check the outcome before starting another response.

Run each example separately. Reuse the `OpenAI` import and `client` below in the other Node.js examples.

```ts
import OpenAI from 'openai';

const client = new OpenAI();

const stream = await client.responses.create(
  { model: 'gpt-6.2-sol', input: 'Explain how HTTP streaming works.', stream: true },
  { maxRetries: 0 },
);

let responseId: string | undefined;
for await (const event of stream) {
  if (event.type === 'response.output_text.delta') {
    process.stdout.write(event.delta);
  }

  if (
    event.type === 'response.completed' &&
    (event.response.status === undefined || event.response.status === 'completed') &&
    !event.response.error &&
    !event.response.incomplete_details
  ) {
    responseId = event.response.id;
  }
}
if (!responseId) {
  throw new Error('The stream ended without a successful response.');
}
console.log('\nResponse ID:', responseId);
```

Raw streams can only be consumed once. Use `stream.tee()` when two independent consumers must receive the same events.

## Use the accumulated streaming helper

`responses.stream()` returns immediately and begins the request asynchronously. Register listeners or iterate over its
events, then call `finalResponse()` to read the latest snapshot.

```ts
let completed = false;
const stream = client.responses
  .stream({ model: 'gpt-6.2-sol', input: 'List three reasons to use TypeScript.' }, { maxRetries: 0 })
  .on('response.output_text.delta', (event) => {
    process.stdout.write(event.delta);
  })
  .on('response.completed', () => {
    completed = true;
  });

const response = await stream.finalResponse();
const { status, error, incomplete_details: incomplete } = response;
if (!completed || (status !== undefined && status !== 'completed') || error || incomplete) {
  throw new Error('The stream ended without a successful response.');
}
console.log(response.output_text);
```

Register these listeners before you call `finalResponse()`. Each `event.snapshot` contains the text or tool
arguments received so far for that part of the response.

```ts
stream.on('response.output_text.delta', (event) => {
  console.log('Latest delta:', event.delta);
  console.log('Text so far:', event.snapshot);
});

stream.on('response.function_call_arguments.delta', (event) => {
  console.log('Arguments so far:', event.snapshot);
});
```

Use `.on('event', listener)` to observe every server event. To process events in order, use
`for await (const event of stream)`. The `finalResponse()` promise rejects on request, network, and abort errors.
A clean end of stream can return a partial snapshot. A completion event can omit `status`. If present,
`status` must be `completed`. Check for an error or incomplete details before using the output.

See the [Responses streaming example](../examples/responses/stream.ts) and the
[streamed tools example](../examples/responses/streaming-tools.ts).

## Handle errors and cancellation

Press Ctrl+C to stop the stream. The 30-second deadline covers opening the stream and reading events.
The first call to `abort()` records `user_stop` or `timeout`. Let other errors reach the caller.

```ts
const controller = new AbortController();
const stop = () => controller.abort('user_stop');
process.once('SIGINT', stop);
const timer = setTimeout(() => controller.abort('timeout'), 30_000);

try {
  const stream = client.responses.stream(
    { model: 'gpt-6.2-sol', input: 'Describe cooperative cancellation.' },
    { signal: controller.signal, maxRetries: 0 },
  );

  let completed = false;
  for await (const event of stream) {
    if (event.type === 'response.output_text.delta') {
      process.stdout.write(event.delta);
    }
    if (event.type === 'response.completed') {
      completed = true;
    }
  }

  const { status, error, incomplete_details: incomplete } = await stream.finalResponse();
  if (!completed || (status !== undefined && status !== 'completed') || error || incomplete) {
    throw new Error('The stream ended without a successful response.');
  }
} catch (error) {
  if (!(error instanceof OpenAI.APIUserAbortError && controller.signal.aborted)) {
    throw error;
  }
  console.error(controller.signal.reason);
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
  process.off('SIGINT', stop);
}
```

You can also call `stream.abort()` on the helper or `stream.controller.abort()` on a raw stream. Breaking out
of a `for await` loop aborts an active request. A raw iterator can end normally after an abort. Keep the caller's
reason and check for a terminal event before you use the output.

Aborting the stream closes the connection. It does not confirm that the server stopped generating output.
To stop a [background response](responses.md#background-responses), call
`await client.responses.cancel(responseId)`. Check the job's status separately with
`await client.responses.retrieve(responseId)`.

## Resume a background response

This example interrupts a background stream at sequence number 10 and resumes it once. If the response
finishes at or before that point, the example skips the second request.

```ts
const initial = client.responses.stream(
  {
    model: 'gpt-6.2-sol',
    input: 'Produce a comprehensive migration plan.',
    background: true,
  },
  { maxRetries: 0 },
);

let responseId: string | undefined;
let lastSequenceNumber = -1;
let completion: 'response.completed' | undefined;

function trackEvent(event: OpenAI.Responses.ResponseStreamEvent) {
  if (!Number.isSafeInteger(event.sequence_number) || event.sequence_number <= lastSequenceNumber) {
    throw new Error('Expected increasing sequence numbers.');
  }
  lastSequenceNumber = event.sequence_number;

  if (event.type === 'response.failed' || event.type === 'response.incomplete') {
    throw new Error(`Response ended with ${event.type}.`);
  }
  if (event.type === 'response.completed') {
    completion = event.type;
  }
}

for await (const event of initial) {
  trackEvent(event);
  if (event.type === 'response.created') {
    responseId = event.response.id;
  }

  // Simulate an interruption unless the response has already finished.
  if (lastSequenceNumber === 10 && !completion) {
    break;
  }
}

if (!responseId?.trim()) {
  throw new Error('The response ID was not received.');
}

let finalStream = initial;
if (!completion) {
  finalStream = client.responses.stream({
    response_id: responseId,
    starting_after: lastSequenceNumber,
  });
  for await (const event of finalStream) {
    trackEvent(event);
  }
}

const response = await finalStream.finalResponse();
if (
  !completion ||
  response.id !== responseId ||
  (response.status !== undefined && response.status !== 'completed') ||
  response.error ||
  response.incomplete_details
) {
  throw new Error('The requested background response did not complete successfully.');
}
console.log(response.output_text);
```

Stop on `response.failed` or `response.incomplete`. If the stream ends without a terminal event, resume from
the last sequence number you processed, including zero. The SDK can retry the GET because it reads the same
response. Check the ID and completion event before you display the result.

`starting_after` suppresses events that the application has already handled. The helper still replays earlier events
internally so snapshots and `finalResponse()` include the entire response. When resuming a response that used parsed
tools or structured output, provide the same `tools` or `text` configuration to the resumed helper.

To resume with raw events, pass the saved ID and sequence number to `retrieve()`:

```ts
const stream = await client.responses.retrieve(responseId, {
  stream: true,
  starting_after: lastSequenceNumber,
});
```

See the [background streaming example](../examples/responses/stream_background.ts).

## Forward events to a browser

Keep your API key on the server. Pass `request.signal` to the SDK so the stream closes when your framework
signals a disconnect. The proxy sends events to the browser as newline-separated JSON.

```ts
export async function POST(request: Request) {
  const { input } = await request.json();

  const stream = await client.responses.create(
    { model: 'gpt-6.2-sol', input, stream: true },
    { signal: request.signal, maxRetries: 0 },
  );

  return new Response(stream.toReadableStream(), {
    headers: { 'Content-Type': 'application/x-ndjson' },
  });
}
```

Reconstruct an accumulated Responses stream from the HTTP response body:

```ts
import { ResponseStream } from 'openai/lib/responses/ResponseStream';

const response = await fetch('/api/responses', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ input: 'Explain streaming in one sentence.' }),
});

if (!response.ok || !response.body) {
  throw new Error(`Streaming request failed: ${response.status}`);
}

const stream = ResponseStream.fromReadableStream(response.body);
let completed = false;
stream.on('response.completed', () => {
  completed = true;
});

stream.on('response.output_text.delta', (event) => {
  console.log(event.delta);
});

const final = await stream.finalResponse();
const { status, error, incomplete_details: incomplete } = final;
if (!completed || (status !== undefined && status !== 'completed') || error || incomplete) {
  throw new Error('The stream ended without a successful response.');
}
console.log(final.output_text);
```

`ResponseStream.fromReadableStream()` expects newline-separated JSON, not the API's original SSE wire format. For an
Express server, write each text delta directly or forward the encoded readable stream; see the
[raw proxy example](../examples/chat-completions/stream-to-client-raw.ts) and
[Express proxy example](../examples/chat-completions/stream-to-client-express.ts).

## Related guides

- [Responses API](responses.md)
- [Structured outputs](structured-outputs.md)
- [Function calling and tools](tools.md)
- [Client configuration and error handling](configuration.md)
