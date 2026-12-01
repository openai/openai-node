# Responses

Generate and stream responses, parse structured results and tool arguments, maintain conversation state, resume background streams, and use WebSocket sessions or multiple agents.

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

Set OPENAI_API_KEY with access to the models and beta features used by each program. Structured-output examples solve a math problem or generate an orders query. Multi-agent programs compare two proposals. websocket accepts CLI arguments documented in its source.

## Package commands

Run from this directory after installing and building at the repository root.

| Command                              | Program                        |
| ------------------------------------ | ------------------------------ |
| `pnpm run manual-conversation-state` | `manual-conversation-state.ts` |
| `pnpm run multi-agent-streaming`     | `multi-agent-streaming.ts`     |
| `pnpm run multi-agent-websocket`     | `multi-agent-websocket.ts`     |
| `pnpm run stream`                    | `stream.ts`                    |
| `pnpm run stream_background`         | `stream_background.ts`         |
| `pnpm run streaming-tools`           | `streaming-tools.ts`           |
| `pnpm run structured-outputs-tools`  | `structured-outputs-tools.ts`  |
| `pnpm run structured-outputs`        | `structured-outputs.ts`        |
| `pnpm run websocket-session`         | `websocket-session.ts`         |
| `pnpm run websocket`                 | `websocket.ts`                 |
| `pnpm run test:live`                 | Live end-to-end suite          |

Type checking, linting, and formatting use the shared repository configuration.
