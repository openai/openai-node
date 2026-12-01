# Azure OpenAI

Authenticate with DefaultAzureCredential and call Azure model deployments through the OpenAI-compatible v1 endpoint.

Start with `pnpm run responses` for text generation and conversation continuation using the Responses API.
`pnpm run chat` demonstrates the supported Chat Completions API, including streaming.

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

Set AZURE_OPENAI_ENDPOINT and AZURE_OPENAI_DEPLOYMENT and authenticate with Azure CLI or Azure service-principal environment variables. The deployment must support the API exercised.

## Package commands

Run from this directory after installing and building at the repository root.

| Command              | Program               |
| -------------------- | --------------------- |
| `pnpm run chat`      | `chat.ts`             |
| `pnpm run responses` | `responses.ts`        |
| `pnpm run test:live` | Live end-to-end suite |

Type checking, linting, and formatting use the shared repository configuration.
