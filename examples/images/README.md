# Images

Generate or edit images and stream partial images to disk.

## Setup and execution

From the repository root, run `pnpm install --frozen-lockfile` and `pnpm build`.
Use the Node.js and pnpm versions pinned by the repository.

Set OPENAI_API_KEY with access to the image models in the source. Run picture without arguments to generate an image, or pass PNG, JPEG, or WebP paths to edit them. image-stream saves partial and final images in the working directory.

## Package commands

Run from this directory after installing and building at the repository root.

| Command                 | Program               |
| ----------------------- | --------------------- |
| `pnpm run image-stream` | `image-stream.ts`     |
| `pnpm run picture`      | `picture.ts`          |
| `pnpm run test:live`    | Live end-to-end suite |

Type checking, linting, and formatting use the shared repository configuration.
