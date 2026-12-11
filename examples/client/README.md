# Client and errors

Inspect raw HTTP responses alongside parsed SDK objects and handle a deliberately invalid model with a typed API error.

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

Set OPENAI_API_KEY. raw-response performs two chat completions and prints response metadata and data. errors requests unknown-model and should report Caught NotFoundError!.

The [retries example](./retries.ts) lists models without printing the response. It prints a summary even on first-attempt success. If the SDK retries, each scheduled wait and the final summary share a local call ID. The example sets a 30 second deadline.

For a repeatable 429 → 503 → 200 sequence without credentials, run `./scripts/test tests/lib/retry-observers.test.ts` from the repository root. The SDK test uses a local HTTP server and checks the events against the requests it receives.

## Package commands

Run from this directory after installing and building at the repository root.

| Command                 | Program               |
| ----------------------- | --------------------- |
| `pnpm run errors`       | `errors.ts`           |
| `pnpm run raw-response` | `raw-response.ts`     |
| `pnpm run retries`      | `retries.ts`          |
| `pnpm run test:live`    | Live end-to-end suite |

Type checking, linting, and formatting use the shared repository configuration.
