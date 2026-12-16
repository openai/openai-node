# Responses

Generate and stream responses, parse structured results and tool arguments, maintain conversation state, resume background streams, and use WebSocket sessions or multiple agents.

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

Set OPENAI_API_KEY with access to the models and beta features used by each program. Structured-output examples solve a math problem or generate an orders query. Multi-agent programs compare two proposals. websocket accepts CLI arguments documented in its source.

## Carry state into a second request

[Manual conversation state](./manual-conversation-state.ts) sets `store: false` and requests `reasoning.encrypted_content` on both turns. The SDK's `toResponseInputItems` helper prepares the full ordered output for the next turn. Sending only the assistant's text can lose reasoning that the next turn needs.

This example requests text without tools. Each turn must finish without errors or incomplete details and include an assistant reply. A refusal counts. Reasoning and intermediate commentary alone do not. The example accepts two item types:

- Each `message` must have a string ID, the `assistant` role, a `completed` status, and at least one part. Every part must be `output_text` with a text string and an annotations array, or `refusal` with a refusal string. A reply can have `phase: 'final_answer'` or a missing or null phase.
- Each `reasoning` item must have a string ID and a summary array. It can omit `status` and `content`. If present, the example requires `status` to be `completed` and `content` to be an array. It stops on `null` in either field. Every reasoning item from the first turn needs its original, nonempty `encrypted_content` for replay.

The example preserves annotations, reasoning content, and summaries without interpreting their entries. The API can reject malformed entries on the next request.

Keep every assistant message in order, including `commentary`, with its original phase. Never add a phase to a user message. The example stops before replaying an unknown phase. To check the answer, it reads only final messages, or messages without a phase if none has `final_answer`. The combined `output_text` can also contain commentary.

The example stops on function calls or any other item type. It skips the follow-up if the first check fails or the helper omits an item. Do not drop items to force a second turn.

The example disables SDK retries with `maxRetries: 0`. If the connection closes, check whether the request completed before sending it again.

Keep the history private. The example sets `logLevel: 'off'` on its client because debug logs can include error bodies. It checks the follow-up in memory and reports the outcome without printing either answer or API error details. See the [reasoning guide](https://developers.openai.com/api/docs/guides/reasoning) for stateless requests.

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
