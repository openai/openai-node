# Realtime

Use native WebSocket and ws transports for text responses, or stream an audio file to the translation API.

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
