# Fieldwork: book a table

One local browser task, with a visible result and human control.
The agent fills a synthetic booking, then asks before submitting. The app verifies the four form values and the confirmation. It never books a real table.

## Setup

Use Node.js 24 and the pnpm version in the root `package.json`. From
the Node SDK checkout or source archive root, build and install this source:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --dir examples/browser-use-demo exec playwright install chromium
```

On Linux, if bundled Chromium cannot start with its sandbox enabled, use a
locally installed Chrome. Set this before starting the server or local checks:

```sh
export OPENAI_EXAMPLE_BROWSER_CHANNEL=chrome
```

Leave the variable unset to use Playwright's bundled Chromium. Both choices
keep the browser sandbox enabled.

Start the server in the same shell:

```sh
pnpm --dir examples/browser-use-demo start
```

Open the private link printed in your terminal. Select **Local rehearsal** to exercise the real browser without a key or API call. Rehearsal uses scripted Decisions choices and is not a model benchmark.

For a live run, set `OPENAI_API_KEY` on the server before launch. Responses is the default. Choose Decisions only when you want to present the complete list of allowed actions. You can set `OPENAI_RESPONSES_MODEL` or `OPENAI_DECISIONS_MODEL` separately. The local browser receives neither the key nor the server environment.

Use **Take control** to stop agent work and wait for it to drain. Click the actual browser image, type, or scroll. **Return to agent** reads fresh browser state before resuming. **Stop** closes the context and refuses new work until cleanup finishes. Refused approval ends the run.

The driver accepts only the exact disposable booking fixture URL. It does not implement a general web browser or a provider connection. To start with read-only content, use the [local reader](../responses/browser/README.md). For a native desktop, follow the [standalone setup](../computer-desktop/README.md).

## Live test

Run `pnpm --dir examples/browser-use-demo test:live` from the repository root.
Set OPENAI_API_KEY. The test
starts the server in a private terminal, operates its real browser UI, approves
only the synthetic reservation, and requires a verified result from both APIs.
Linux CI needs the `script` utility from util-linux. No model replies are mocked.

## Package commands

Run from this directory after installing and building at the repository root.

| Command              | Program               |
| -------------------- | --------------------- |
| `pnpm run start`     | `server.ts`           |
| `pnpm run test:live` | Live end-to-end suite |

Type checking, linting, and formatting use the shared repository configuration.
