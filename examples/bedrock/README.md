# Amazon Bedrock

Call Responses through the Bedrock provider or Chat Completions through the Bedrock Runtime provider.

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

Configure AWS credentials and model access. runtime-chat accepts AWS_REGION, BEDROCK_MODEL, BEDROCK_AUTH, and BEDROCK_STREAM. Bearer authentication requires AWS_BEARER_TOKEN_BEDROCK. responses uses `openai.gpt-6-sol` in us-east-1; runtime-chat defaults to `us.openai.gpt-6-sol`.

## Package commands

Run from this directory after installing and building at the repository root.

| Command                 | Program               |
| ----------------------- | --------------------- |
| `pnpm run responses`    | `responses.ts`        |
| `pnpm run runtime-chat` | `runtime-chat.ts`     |
| `pnpm run test:live`    | Live end-to-end suite |

Type checking, linting, and formatting use the shared repository configuration.
