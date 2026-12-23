# Chat Completions

Demonstrate text generation, streaming, function calls, tool runners, structured output parsing, and forwarding streams to a client.

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

Set OPENAI_API_KEY. Tool examples query an in-memory book catalog; structured-output examples parse math answers or database queries with Zod. The Express and raw forwarding servers bind to 127.0.0.1:3000. Run stream-to-client-browser against the Express server. stream-to-client-next exports a Next.js Edge route for a host application; it is not a standalone CLI.

## Function calling

The four examples share [book tools](book-tools.ts) and the same recommendation request. Compare how they handle the model's tool calls.

- [function-call](function-call.ts) uses `runTools()` to validate arguments, run the functions and return a recommendation.
- [function-call-diy](function-call-diy.ts) handles each `tool_call` explicitly and sends a `tool` message with its ID.
- [function-call-stream](function-call-stream.ts) uses `runTools()` with streaming enabled to print the answer as it arrives.
- [function-call-stream-raw](function-call-stream-raw.ts) inspects raw deltas and waits for `finalMessage()` before running the functions.

## Package commands

Run from this directory after installing and building at the repository root.

| Command                             | Program                        |
| ----------------------------------- | ------------------------------ |
| `pnpm run chat-params-types`        | `chat-params-types.ts`         |
| `pnpm run demo`                     | `demo.ts`                      |
| `pnpm run function-call-diy`        | `function-call-diy.ts`         |
| `pnpm run function-call-stream-raw` | `function-call-stream-raw.ts`  |
| `pnpm run function-call-stream`     | `function-call-stream.ts`      |
| `pnpm run function-call`            | `function-call.ts`             |
| `pnpm run logprobs`                 | `logprobs.ts`                  |
| `pnpm run parsing-run-tools`        | `parsing-run-tools.ts`         |
| `pnpm run parsing-stream`           | `parsing-stream.ts`            |
| `pnpm run parsing-tools-stream`     | `parsing-tools-stream.ts`      |
| `pnpm run parsing-tools`            | `parsing-tools.ts`             |
| `pnpm run parsing`                  | `parsing.ts`                   |
| `pnpm run stream-to-client-browser` | `stream-to-client-browser.ts`  |
| `pnpm run stream-to-client-express` | `stream-to-client-express.ts`  |
| `pnpm run stream-to-client-raw`     | `stream-to-client-raw.ts`      |
| `pnpm run stream`                   | `stream.ts`                    |
| `pnpm run tool-call-helpers-zod`    | `tool-call-helpers-zod.ts`     |
| `pnpm run tool-call-helpers`        | `tool-call-helpers.ts`         |
| `pnpm run tool-calls-stream`        | `tool-calls-stream.ts`         |
| `pnpm run types`                    | `types.ts`                     |
| `pnpm run ui-generation`            | `ui-generation.ts`             |
| `pnpm run test:live`                | Live end-to-end suite          |
| `pnpm run stream-to-client-next`    | `stream-to-client-next-cli.ts` |

Type checking, linting, and formatting use the shared repository configuration.

`pnpm run stream-to-client-next` runs a command-line host for the exported Next-compatible Web Request/Response handler. It sends a real upstream request and consumes the resulting stream. To host that handler in Next.js itself, place the export in a Pages Router API route and follow its server-only authorization configuration.
