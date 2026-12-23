# Ask a question about local pages

On Linux, `OPENAI_EXAMPLE_BROWSER_CHANNEL=chrome` selects an installed Chrome.
Leave it unset to use the Playwright Chromium installed below.

This small example reads a three-page visitor guide and answers your question.
Responses chooses which pages to read. The driver exposes only page text, tabs
and navigation to those three pages. It cannot submit a form or change a record.
Playwright serves the pages from memory and blocks every other browser request.

Use Node.js 24 and the pnpm version in the root `package.json`. From
the Node SDK checkout or source archive root, build and install this source:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --dir examples/responses/browser exec playwright install chromium
```

Set `OPENAI_API_KEY` in your shell, then ask a question:

```sh
pnpm --dir examples/responses/browser start "Can a group of 14 visit on Monday? Which entrance is accessible?"
```

The answer should explain that the museum is closed on Monday, a group of 14
needs a reservation, and the accessible entrance is in the East Courtyard. It
should cite the local guide pages. The example cannot make a reservation.

Try a different question, such as "When is quiet hour?" To change the source
material, edit `reader-site.json`. The next run reads the current file. The model
does not receive a hidden answer table.

## Adapt the driver

Open `read-only.ts`. `openReader` owns the browser, supplies three local pages
and defines the small driver. `answerQuestion` gives that driver to
`ResponsesToolRunner`. Keep the browser alive until the run finishes, then close
it in `finally`.

For your application, replace the documents and the exact allowed URLs. Keep the
operation list explicit. Add an editing method only when you also have a current
target check, an approval policy and an independent check of the saved result.

## Live test

Run `pnpm --dir examples/responses/browser test:live` with OPENAI_API_KEY and
the default model. The test executes the documented reader, calls the real Responses
API, and checks its answer against the museum guide.

The reader scans at most 2,000 DOM nodes and returns at most 16 KiB of UTF-8
text. This is the reader's own document budget, not an SDK limit. If content
exceeds either budget, the result
ends with `[Some document content was omitted.]`. Links that do not fit are
omitted completely so a partial URL cannot be used for navigation. Split large
documents into linked pages to make the rest accessible.

Custom document paths must produce a full `http://reader.invalid/` URL of at
most 16 KiB. The reader refuses longer URLs before opening Chromium; it never
shortens a destination. Tab titles use up to 1 KiB of UTF-8 text. Keep paths
short so the URL and surrounding guide text can fit together in a read.
