# Client and errors

Inspect raw HTTP responses alongside parsed SDK objects and handle a deliberately invalid model with a typed API error.

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

[Check job inputs](./job-inputs.md) runs offline without credentials. It shows warnings for incompatible settings, image URL syntax and strict schemas. Use `pnpm --silent run check-job-inputs --stdin` from this directory to check your own JSON. The [batch example](./job-inputs.md#check-your-own-inputs) shows the input format and expected results.

Set `OPENAI_API_KEY` for the remaining programs and the full live suite. raw-response performs two chat completions and prints response metadata and data. errors requests unknown-model and should report Caught NotFoundError!.

The [retries example](./retries.ts) lists models without printing the response. It prints a summary even on first-attempt success. If the SDK retries, each scheduled wait and the final summary share a local call ID. The example sets a 30 second deadline.

For a repeatable 429 → 503 → 200 sequence without credentials, run `./scripts/test tests/lib/retry-observers.test.ts` from the repository root. The SDK test uses a local HTTP server and checks the events against the requests it receives.

## Avoid replaying an audio request

The server may receive your upload even if the connection drops. The SDK retries some failures twice by default. If a repeat could duplicate work, record the attempt in your application before sending and set `maxRetries: 0`.

```ts
import OpenAI from 'openai';

const client = new OpenAI({ logLevel: 'off' });

function transcribe(file: File) {
  return client.audio.transcriptions.create({ model: 'gpt-transcribe', file }, { maxRetries: 0 });
}
```

For speech generation, see the [Realtime speech example](../audio/text-to-speech.ts).
Wait for the complete response before saving audio. Discard partial audio if the stream fails.

Check the recorded attempt before retrying. Pause if the outcome is unknown. If you receive `x-should-retry: false`, stop. Otherwise, honor `Retry-After` when a retry is safe.

Redirects, token refreshes, gateways, and workers can still repeat requests. The SDK's call ID only links callbacks. Keep audio, transcripts, and error bodies out of logs.

Run `./scripts/test tests/lib/audio-retries.test.ts` from the repository root to count requests without credentials.

## Package commands

Run from this directory after installing and building at the repository root.

| Command                     | Program               |
| --------------------------- | --------------------- |
| `pnpm run check-job-inputs` | `job-input-demo.ts`   |
| `pnpm run errors`           | `errors.ts`           |
| `pnpm run raw-response`     | `raw-response.ts`     |
| `pnpm run retries`          | `retries.ts`          |
| `pnpm run test:live`        | Live end-to-end suite |

Type checking, linting, and formatting use the shared repository configuration.
