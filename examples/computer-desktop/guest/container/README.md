# Disposable desktop container

This container supplies Chromium, an editor, a window manager, and the private action bridge for the parent computer-use sample. It is support infrastructure, not a separate API example.

Use `pnpm --dir .. run setup --backend container --runtime-dir /tmp/openai-example-desktop` to build and prepare it. The setup program assembles the Docker build context from the guest scripts and this directory. `pnpm run preflight` checks host container prerequisites. See [guest setup](../README.md) and [the desktop sample](../../README.md).

## Package commands

Run from this directory after installing and building at the repository root.

| Command              | Program                      |
| -------------------- | ---------------------------- |
| `pnpm run preflight` | `../../container-runtime.ts` |
| `pnpm run test:live` | Live end-to-end suite        |

Type checking, linting, and formatting use the shared repository configuration.
