# SDK examples

Each sample directory owns its README, package dependencies, runnable commands, and live end-to-end tests. The repository owns TypeScript checking, linting, and formatting. Programs and tests run directly with Node.js 24 native TypeScript support; no transpiler is required.

## Setup

Use the Node.js version in `.nvmrc` and the pnpm version in the root `package.json`. From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --dir examples/chat-completions run demo
```

Set credentials in your environment, never in source or command arguments. Most programs need `OPENAI_API_KEY`; provider, browser, audio, and desktop requirements are documented in their directories. Examples use billable APIs.

## Shared checks

```sh
pnpm examples:typecheck
pnpm lint
pnpm format
```

`examples/tsconfig.json` is the single TypeScript project for all examples. It inherits repository compiler settings. Do not add per-sample TypeScript, lint, or formatter configurations.

## Live tests

```sh
pnpm --dir examples/chat-completions test:live
pnpm examples:test
```

Tests launch the same package scripts documented for users, call real services, and assert expected output or resulting artifacts. They do not replace SDK clients, transports, model replies, or devices with mocks. Exact output checks suit deterministic prompts; other samples check structured fields, semantic invariants, or files rather than snapshotting model prose.

Every executable sample belongs in its package's live suite. Helpers, browser modules, and guest/container assets are exercised through their owning application. Missing credentials, model access, external runtimes, or devices fail the suite rather than skip it. The runner discovers every `live.test.ts` package, including nested ones, and invokes its own `test:live` command. `pnpm examples:test` runs all suites. Protected CI uses `pnpm examples:test --exclude-deferred-providers` to exclude Azure (including Realtime), Bedrock, and mTLS/X.509 until their CI configuration is ready. This is an explicit provider deferral, not automatic skipping based on missing credentials. Four packages run concurrently; a failing package does not prevent the others from running. Support-only guest directories are exercised by the desktop application. Static checks run separately without credentials.

A successful process exit alone is insufficient. Check the answer, tool result, image/audio artifact, or verified application state. Give each program a deadline and clean up processes and external resources. Do not print captured provider output in failure messages or upload it as an artifact.

## Adding an example

1. Create a directory with `README.md` and a private `package.json`. Document what it demonstrates, how it works, prerequisites, commands, expected output, and cleanup.
2. Declare its dependencies and runnable package scripts. Keep related helper files beside their owner. Nested support directories also need a README and package manifest explaining their role.
3. Add live tests that execute those commands and validate the result. Keep the suite in `live.test.ts`; the root runner discovers it, including nested packages.
4. Update the workspace lockfile, run the shared static checks, and run the live suite with the required environment. Never label an unrun live test as passing.

## Live CI environment

The `examples` job in `.github/workflows/ci.yml` runs on protected pushes to `main`, using the `ci` environment. It installs browser and virtual-audio prerequisites, builds the SDK, and runs every non-deferred package. Untrusted pull requests receive static checks without provider credentials.

Only OpenAI configuration is currently required for the protected live job. Azure, Bedrock, and mTLS/X.509 configuration is deferred and is not a merge prerequisite. Their requirements are retained below for running those suites explicitly and enabling them in CI later:

| Service      | Secrets                                                                          | Variables / prerequisites                                                                                                             |
| ------------ | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| OpenAI       | `OPENAI_API_KEY`                                                                 | Access to the sample models, image, Realtime, Live, multi-agent, and browser/computer features                                        |
| Azure        | `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_TENANT_ID`                      | `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_DEPLOYMENT`, `AZURE_OPENAI_REALTIME_DEPLOYMENT`                                                |
| Bedrock      | `AWS_BEARER_TOKEN_BEDROCK`                                                       | Access to the regions and models specified by the samples                                                                             |
| mTLS / X.509 | `OPENAI_X509_CLIENT_CERTIFICATE_CHAIN_PEM`, `OPENAI_X509_CLIENT_PRIVATE_KEY_PEM` | `OPENAI_X509_IDENTITY_PROVIDER_ID`, `OPENAI_X509_SERVICE_ACCOUNT_ID`; enroll the certificate for both HTTP mTLS and workload identity |

The runner needs local Docker for the desktop fixture, Deno and Bun for mTLS, Chromium, and FFmpeg/PulseAudio. The workflow synthesizes known spoken input for recording and WebRTC tests. Local audio tests need `OPENAI_AUDIO_DEVICE=pulse`, a virtual sink in `PULSE_SINK`, and its monitor in `PULSE_SOURCE`; Realtime translation uses `OPENAI_EXAMPLE_AUDIO_PCM` (24 kHz mono PCM16) with the dedicated apple-and-table phrase documented in [realtime/README.md](realtime/README.md). WebRTC uses `OPENAI_EXAMPLE_AUDIO_WAV` with the quick-brown-fox phrase.

When running mTLS/X.509 suites explicitly, provide certificate and key file paths as documented in `mtls/README.md`; protect private key files and remove temporary material afterward. The current CI job does not load provider credentials or materialize certificates for the deferred suites.

The desktop live suite currently exercises the Linux container backend. Mac VM provisioning and execution remain unverified until an Apple Silicon runner with VM support is available.

## Model choices

Reviewed against the [current OpenAI model catalog](https://developers.openai.com/api/docs/models) on December 1, 2026:

- Chat Completions uses `gpt-6.1-terra` with `reasoning_effort: 'none'`. This supports the examples' tools and log probabilities; `gpt-6.2-sol` rejects those Chat Completions features.
- The four legacy `function-call*` examples retain `gpt-4.1`, the newest compatible model verified for the deprecated `function` message role. Current models reject that role; the `tool-call*` examples demonstrate the modern replacement.
- Responses and browser reasoning use `gpt-6.2-sol`; desktop computer use uses `gpt-6.1-terra`. Decisions uses its [supported model](https://developers.openai.com/api/docs/guides/decisions), `gpt-6-luna`.
- Images use `gpt-image-2.6-flare`, Realtime uses `gpt-realtime-2.1`, Live uses `gpt-live-1.1`, and realtime translation uses `gpt-realtime-translate`.
- File transcription uses `gpt-transcribe`. Speech examples use `gpt-4o-mini-tts`, the newest model supported by `/audio/speech`; the older `/audio/translations` endpoint still requires `whisper-1`. These are endpoint demonstrations: [migrating speech to Realtime](https://developers.openai.com/api/docs/guides/text-to-speech) requires a different API workflow. Speech models retire January 6, 2027.
- Bedrock uses its [documented GPT-6 Sol model IDs and region](https://developers.openai.com/api/docs/guides/amazon-bedrock). Azure requires caller-owned deployment names rather than assuming a historical preview deployment.

The retiring fine-tuning example has been removed. The [fine-tuning platform](https://developers.openai.com/api/docs/guides/supervised-fine-tuning) is closed to new users and stops accepting training jobs on December 15, 2026.
