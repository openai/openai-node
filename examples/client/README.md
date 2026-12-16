# Client and errors

Inspect raw HTTP responses alongside parsed SDK objects and handle a deliberately invalid model with a typed API error.

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

Set OPENAI_API_KEY. raw-response performs two chat completions and prints response metadata and data. errors requests unknown-model and should report Caught NotFoundError!.

The [retries example](./retries.ts) lists models without printing the response. It prints a summary even on first-attempt success. If the SDK retries, each scheduled wait and the final summary share a local call ID. The example sets a 30 second deadline.

For a repeatable 429 → 503 → 200 sequence without credentials, run `./scripts/test tests/lib/retry-observers.test.ts` from the repository root. The SDK test uses a local HTTP server and checks the events against the requests it receives.

## Avoid replaying an audio request

The server can receive a whole upload before the connection drops. By default, the SDK retry loop can send the same POST up to three times. If repeating the work is unsafe, set `maxRetries: 0` on each call to disable that loop. Check redirects, token refreshes, and any retries in your transport, gateway, or worker separately.

For short clips from an existing HTTP speech integration, request WAV and read the whole response. These examples set `logLevel: 'off'` on the audio client because debug logs can include the full text of an error response.

```ts
import OpenAI from 'openai';

const client = new OpenAI({ logLevel: 'off' });

async function downloadSpeech(params: OpenAI.Audio.SpeechCreateParams) {
  const response = await client.audio.speech.create(
    { ...params, response_format: 'wav', stream_format: 'audio' },
    { maxRetries: 0 },
  );
  return response.arrayBuffer();
}

function transcribe(file: File, model: OpenAI.Audio.TranscriptionCreateParams['model']) {
  return client.audio.transcriptions.create({ model, file }, { maxRetries: 0 });
}
```

For speech, `onCallFinished` can report success before the audio finishes downloading. Discard partial audio if the read fails. The local call ID links callbacks and cannot prevent duplicate work.

Save your own job ID before sending. If no headers arrive, check your records for a saved result. Pause the job if the outcome is still unknown. Respect an explicit stop. If another attempt is safe, honor any `Retry-After` delay. Keep audio, transcripts and raw errors out of logs.

Run `./scripts/test tests/lib/audio-retries.test.ts` from the repository root to count complete requests without credentials.

## Package commands

Run from this directory after installing and building at the repository root.

| Command                 | Program               |
| ----------------------- | --------------------- |
| `pnpm run errors`       | `errors.ts`           |
| `pnpm run raw-response` | `raw-response.ts`     |
| `pnpm run retries`      | `retries.ts`          |
| `pnpm run test:live`    | Live end-to-end suite |

Type checking, linting, and formatting use the shared repository configuration.
