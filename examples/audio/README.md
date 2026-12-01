# Audio

Generate speech, stream it to a file, transcribe and translate it, or record and play audio using the SDK audio helpers.

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

Set `OPENAI_API_KEY`. The audio program writes `speech.mp3`. Install FFmpeg (`ffmpeg` for recording and `ffplay` for playback), and provide a working microphone and audio output device. On Linux, `speech-to-text` defaults to ALSA device `hw:0`; set `OPENAI_AUDIO_DEVICE` to select another device, such as `pulse`. CI uses a virtual audio device with known spoken input.

## Package commands

Run from this directory after installing and building at the repository root.

| Command                   | Program               |
| ------------------------- | --------------------- |
| `pnpm run audio`          | `audio.ts`            |
| `pnpm run speech-to-text` | `speech-to-text.ts`   |
| `pnpm run text-to-speech` | `text-to-speech.ts`   |
| `pnpm run test:live`      | Live end-to-end suite |

Type checking, linting, and formatting use the shared repository configuration.
