# Azure Realtime

Open a Realtime connection using either the native WebSocket or ws adapter, send a text request, and close after the response.

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

Set `AZURE_OPENAI_ENDPOINT` and `AZURE_OPENAI_REALTIME_DEPLOYMENT`, and configure `DefaultAzureCredential`. Provision a Realtime deployment compatible with the API version declared in the source. The live tests require the model to return `REALTIME_EXAMPLE_OK` and then close the connection.

## Package commands

Run from this directory after installing and building at the repository root.

| Command              | Program               |
| -------------------- | --------------------- |
| `pnpm run websocket` | `websocket.ts`        |
| `pnpm run ws`        | `ws.ts`               |
| `pnpm run test:live` | Live end-to-end suite |

Type checking, linting, and formatting use the shared repository configuration.

`AZURE_OPENAI_REALTIME_DEPLOYMENT` is your Azure deployment name, not a fixed OpenAI model ID. Deploy a current Realtime model available in your Azure region; the retired preview deployment is no longer a default.
