# Realtime

Use native WebSocket and ws transports for text responses, or stream raw mono 24 kHz PCM16 to the translation API.

The [speech helper](speech.ts) streams audio from `gpt-realtime-2.1-mini` for the [audio](../audio/README.md) and [Live](../live/README.md) examples.

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

Set OPENAI_API_KEY. translation uses `gpt-realtime-translate` (override with `OPENAI_TRANSLATION_MODEL`) and requires an audio file argument encoded in the session input format; it prints the French transcript. The WebSocket examples print connection status and the response before closing.

## Package commands

Run from this directory after installing and building at the repository root.

| Command                | Program               |
| ---------------------- | --------------------- |
| `pnpm run translation` | `translation.ts`      |
| `pnpm run websocket`   | `websocket.ts`        |
| `pnpm run ws`          | `ws.ts`               |
| `pnpm run test:live`   | Live end-to-end suite |

Type checking, linting, and formatting use the shared repository configuration.

## Live translation fixture

The live suite expects 24 kHz mono PCM16 speech saying: "The red apple is on the table. Please leave the red apple on the table." It checks for the French concepts `pomme`, `rouge`, and `table`. A slower utterance with repeated context makes this clearer than the short fox pangram used by the separate WebRTC sample.

With `espeak` and `ffmpeg` installed, prepare the same fixture as CI and run the suite from this directory:

```sh
espeak -v en-us -s 140 -w /tmp/example-translation.wav 'The red apple is on the table. Please leave the red apple on the table.'
ffmpeg -y -i /tmp/example-translation.wav -ar 24000 -ac 1 -f s16le /tmp/example-translation.pcm
OPENAI_EXAMPLE_AUDIO_PCM=/tmp/example-translation.pcm pnpm test:live
```

The translation program itself accepts any audio file in that format, for example `pnpm translation /tmp/example-translation.pcm`.
