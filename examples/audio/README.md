# Audio

The `audio` example streams AI-generated speech to `speech.wav`, transcribes the recording with `gpt-transcribe`, and prints a French translation. It replaces an existing file only after speech generation succeeds. Remove it when you finish.

The [speech helper](../realtime/speech.ts) receives mono 24 kHz PCM16 from `gpt-realtime-2.1-mini`. The example adds a WAV header for file transcription and skips that header when sending raw audio to [Realtime translation](../realtime/translation.ts).

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

Set `OPENAI_API_KEY` with access to the Realtime, translation, and transcription models. The workspace install includes the optional `ws` package used by the Realtime helpers.

For `text-to-speech`, install `ffplay` and select an audio output device. For `speech-to-text`, install `ffmpeg` and provide a microphone. On Linux, recording defaults to ALSA device `hw:0`. Set `OPENAI_AUDIO_DEVICE` to select another device, such as `pulse`. CI uses a virtual audio device with known spoken input.

## Package commands

Run from this directory after installing and building at the repository root.

| Command                   | Program               |
| ------------------------- | --------------------- |
| `pnpm run audio`          | `audio.ts`            |
| `pnpm run speech-to-text` | `speech-to-text.ts`   |
| `pnpm run text-to-speech` | `text-to-speech.ts`   |
| `pnpm run test:live`      | Live end-to-end suite |

Type checking, linting, and formatting use the shared repository configuration.
