# Responses

Generate and stream responses, parse structured results and tool arguments, maintain conversation state, resume background streams, and use WebSocket sessions or multiple agents.

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

Set OPENAI_API_KEY with access to the models and beta features used by each program. Structured-output examples solve a math problem or generate an orders query. Multi-agent programs compare two proposals. websocket accepts CLI arguments documented in its source.

## Carry state into a second request

Run `pnpm run manual-conversation-state` in this directory. The [example](./manual-conversation-state.ts) asks for a Python prime checker, then asks for type hints. It checks the final answer without logging either response.

With `store: false`, reasoning items include [encrypted content](https://developers.openai.com/api/docs/guides/reasoning) by default. The example keeps `include: ['reasoning.encrypted_content']` for compatibility.

1. Check that the first turn finished and you have its full output.
2. Append that output with `input.push(...toResponseInputItems(response.output))`. Keep all messages in order, including commentary. Preserve each assistant message's `phase`.
3. Append the next user message without a `phase`.

Run `pnpm run manual-conversation-state current_turn` to limit reasoning to the current turn. The example still sends the full history. It sets `reasoning.context` to `current_turn` on the second request. If the API [reports a removal](https://developers.openai.com/api/docs/guides/reasoning#reasoning-item-removal-across-requests) in `input_transformations`, either command prints one warning to stderr and still checks the answer.

The example accepts text or a refusal. It stops on tool calls, incomplete replies, or missing history. It disables SDK retries. If the connection drops, check the outcome before repeating a turn.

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
