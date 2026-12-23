# Contributing

## Contribution policy

We welcome bug reports, feature requests, minimal reproductions, and root-cause
analysis through [GitHub issues](https://github.com/openai/openai-node/issues).

**Pull requests are limited to repository collaborators. We do not accept pull
requests from non-collaborators**, including documentation or example changes.
If you are not a collaborator, please open an issue instead of preparing a pull
request. Include the affected version, expected and actual behavior, and a small,
sanitized reproduction when applicable.

Report suspected security vulnerabilities privately as described in
[SECURITY.md](SECURITY.md), rather than in issues or pull requests.

The development and pull request instructions below are for maintainers and
repository collaborators.

## Setting up the environment

This repository uses the [`pnpm`](https://pnpm.io/installation) version pinned by `package.json`.
Other package managers may work but are not officially supported for development.
Use the Node.js version in `.nvmrc` for repository tooling. Install that version
with the official [Node.js installer](https://nodejs.org/en/download), or use
[`nvm`](https://github.com/nvm-sh/nvm):

```sh
$ nvm install
$ nvm use
```

The published package supports the Node.js LTS lines documented in
[`NODE_VERSION_POLICY.md`](../NODE_VERSION_POLICY.md); the repository toolchain may
be newer than the consumer runtime floor.
Do not rely on Corepack being available; install pnpm explicitly if needed:

```sh
$ PNPM_VERSION=$(node -p "require('./package.json').packageManager.replace(/^pnpm@/, '')")
$ npm install --global "pnpm@$PNPM_VERSION"
```

### Windows shell requirements

The repository's pnpm scripts use Bash. On Windows, install [Git for Windows](https://git-scm.com/download/win)
and run the development commands from Git Bash, where `bash` is available on `PATH`. If you run pnpm from
PowerShell instead, add the Git for Windows `bin` directory that contains `bash.exe` to `PATH` first.

The `build (Windows)` CI job runs `./scripts/bootstrap` and `pnpm build` on a Windows runner with
Git Bash, using the repository's pinned Node.js and pnpm versions. The build also checks that the
compiled CommonJS and ESM entrypoints can be loaded.

The repository keeps formatter inputs on LF through `.gitattributes`. Git does not rewrite unchanged files
when an existing `core.autocrlf=true` checkout first pulls that rule. If `git ls-files --eol AGENTS.md`
still reports `w/crlf` and `pnpm lint` reports widespread formatting failures, first make sure
`git status --short` is empty, then run:

```sh
$ pnpm format
$ git add -u
$ git status --short
```

The format command rewrites the existing checkout to LF. Because the checkout was clean, `git add -u`
only refreshes equivalent tracked content after line-ending normalization. The final status command should
remain empty; inspect any reported changes instead of discarding them.

To set up the repository, run:

```sh
$ ./scripts/bootstrap
$ pnpm build
```

This will install all the required dependencies and build output files to `dist/`.

Run `pnpm exec tsc` and `pnpm --dir scripts/typescript-7 typecheck` to check the
same project with TypeScript 6 and 7. The build and test tools use the TypeScript
6 compiler API. A separate workspace keeps TypeScript 7 from replacing the root
`tsc` executable.

Run one-off TypeScript tools directly with the Node.js version in `.nvmrc`. Use
`.mts` for ES modules, `.cts` for CommonJS, and explicit extensions for local imports.
Node strips types without checking them. After building, run
`pnpm exec tsc -p tsconfig.scripts.json` to check the tools and packed SDK fixtures.
Run `pnpm exec tsc -p tsconfig.git-install.json` to check the build path for Git installs on older Node 22 releases.

## Modifying/Adding code

Look up the repository-relative path in the [Castiron generated-file inventory](../scripts/castiron/generated-files.json). To [report a bug](#contribution-policy), include the SDK version, affected call, and a small, sanitized reproduction.

- **Incorrect API field.** If the API schema gives a field the wrong type or marks it required incorrectly, fix the schema and regenerate the SDK.
- **Incorrect generated code.** If the schema is correct but the SDK exposes the wrong type or sends the wrong value, fix the generation configuration or compiler and regenerate. Verify the fix with a regression test that calls the public SDK.
- **Handwritten helper or example.** Keep SDK-specific extensions in handwritten files and test them directly. For instance, [polling.ts](../src/lib/polling.ts) is handwritten. The [examples directory](../examples/) contains handwritten examples, which use live end-to-end tests.

Regeneration replaces owned files, including generated tests, docs, and workflows, and removes retired paths. Review the output and inventory together. Resolve ownership collisions before regenerating. Never hand-edit generated output or its inventory. Maintainers enforce this policy in code review.

## Security requirements

### Credentials, examples, and diagnostics

- Never commit API keys, npm tokens, private keys, `.env` files, customer content, or other live credentials.
  Read `OPENAI_API_KEY` from the environment and use synthetic values in examples, fixtures, mocks,
  recordings, and snapshots.
- Never include secret API keys in browser bundles. Enabling `dangerouslyAllowBrowser` requires explicit
  security review; examples must not suggest exposing server-side credentials to browsers.
- Always redact authentication headers, cookies, and webhook secrets. Keep real customer-sensitive request or
  response data out of default or uncontrolled logs, test output, snapshots, and CI artifacts. Preserve
  documented opt-in `OPENAI_LOG=debug` or `logLevel: 'debug'` logging, `APIError.error` diagnostics,
  and clearly fake or sanitized fixtures; warn that diagnostics may contain sensitive data and redact them
  before forwarding to untrusted sinks.

### Dependencies and release automation

- Review direct and transitive dependency updates, `pnpm-lock.yaml`, package provenance, and install or
  build lifecycle scripts, including dependencies used by examples and ecosystem fixtures.
- Use `pnpm install --frozen-lockfile` in CI and when verifying an unchanged lockfile. For intentional
  dependency updates, regenerate and review `pnpm-lock.yaml` with the corresponding dependency changes.
  Do not weaken `pnpm-workspace.yaml`
  safeguards such as `minimumReleaseAge`, `minimumReleaseAgeStrict`, `trustPolicy`, `blockExoticSubdeps`,
  `strictDepBuilds`, `trustLockfile`, or the `allowBuilds` allowlist without explicit security review.
- Pin third-party GitHub Actions to full, immutable commit SHAs and review action updates. Keep workflow
  permissions minimal; grant `id-token: write`, GitHub App access, and npm publishing privileges only to
  trusted jobs that require them.
- Publish npm packages only through protected GitHub Actions OIDC trusted publishing. Never expose GitHub
  App private keys, OIDC credentials, long-lived registry tokens, or other release secrets to untrusted code,
  unreviewed lifecycle scripts, logs, artifacts, or public package contents.

### Security-sensitive changes

Require focused review and relevant regression or security tests for changes affecting authentication,
API-key forwarding, custom `fetch`, `baseURL`, redirects, headers, browser credential handling, uploads or
filesystem paths, webhook signature verification, parsing or serialization, and release or publishing flows.
Exercise malformed or hostile input where relevant, including prototype-pollution and credential-leak cases.

Report suspected vulnerabilities privately through [`SECURITY.md`](SECURITY.md). Do not disclose
vulnerability details in public GitHub issues or pull requests.

## Adding and running examples

Examples are handwritten. Each directory owns a README, package manifest, and execution commands. Follow the [example policy](../examples/README.md) for shared static checks and live end-to-end tests.

```sh
pnpm --dir examples/chat-completions run demo
pnpm --dir examples/chat-completions test:live
pnpm examples:typecheck
```

## Using the repository from source

If you’d like to use the repository from source, you can either install from git or link to a cloned repository:

To install via git:

```sh
$ npm install git+ssh://git@github.com:openai/openai-node.git
```

Alternatively, to link a local copy of the repo:

```sh
# Clone
$ git clone https://www.github.com/openai/openai-node
$ cd openai-node

# With pnpm
$ pnpm link --global
$ cd ../my-package
$ pnpm link --global openai
```

## Running tests

The mock server uses [the OpenAI Steady fork](https://github.com/openai-oss-forks/steady).
`scripts/steady/manifest.json` is the single source of dependency pins: the
Steady Git commit and source digest, plus the Deno version and runtime checksums. `./scripts/steady/install` fetches that source, verifies the runtime,
and caches dependencies using the fork's frozen Deno lockfile. It requires
Git, Node.js, curl 7.71.0 or newer, and sha256sum or shasum. On macOS and Linux
(x64/ARM64), install `unzip`. On Windows x64, use Git Bash. Steady uses the system
`tar.exe` when `unzip` is unavailable.

The runtime download retries failures up to three times, with a 60-second retry
window, a 15-second connection timeout, and a 15-second stall timeout. Progressing
downloads have no fixed duration limit; the retry window does not terminate an
active transfer.

`./scripts/run-steady` verifies the local source and runtime, then runs without
downloading dependencies. Pass a local OpenAPI specification path. To update
Steady, review the fork commit and run
`node scripts/steady/update.mts <full-commit-sha>`. This updates the manifest
with the commit and its source digest; no launcher or test edits are needed.
Then run `./scripts/steady/install`. Review the release checksums when changing Deno.
Run `node scripts/steady/test.mts` to check the download retries,
installation, integrity checks, and mock-server lifecycle. These tests require
OpenSSL to create temporary certificates for their local HTTPS download fixtures.
Run just the download regressions with `node scripts/steady/download.test.mts`.

This checkout owns `scripts/steady/.cache`. Source and dependency entries are
keyed by the Steady revision; the runtime and dependencies also include the Deno
version, and runtimes include the platform. Install and launch commands remove
unselected entries after 30 idle days. A process lease protects entries until
the command exits, including running Windows executables. The current pins are
retained; changing the manifest makes the previous entries eligible for expiry.
Cleanup runs on the next install or launch, without background work.

Vitest runs the handwritten, generated, and live SDK tests in separate suites.
The regular test command runs the handwritten tests first, then the generated
tests listed by path in `scripts/generated-test-patterns.json`. Only the
generated suite uses the Steady mock server. Live Bedrock tests require
explicit opt-in and run separately with `pnpm test:live:bedrock`.
The Node consumer fixtures under `ecosystem-tests/` still use Jest to check
compatibility with applications that use Jest.

```sh
$ ./scripts/test       # Complete regular test suite; canonical repository entrypoint
$ pnpm test            # Package-manager alias for the complete regular suite
$ pnpm test:unit       # Handwritten, isolated SDK behavior; no mock server
$ pnpm test:generated  # Generated API-resource and client tests
```

Pass one or more test paths to select files from either suite. For example,
`./scripts/test tests/lib/parser.test.ts tests/api-resources/models.test.ts`
runs one handwritten file and one generated file. Both suites accept Vitest
options such as `-t` and `--maxWorkers`.

The generated portion of the full and generated suites automatically
starts a [Steady mock server](https://github.com/openai-oss-forks/steady) against the
OpenAPI spec when one is not already running. To manage that server yourself,
run `./scripts/mock` in a separate terminal.

## Running performance benchmarks

The Vitest benchmark suite measures SDK work locally using deterministic fixtures,
in-memory fetch responses, and synthetic streams. It does not require an OpenAI
API key or the mock server used by the regular test suite.

Use the Node.js version from `.nvmrc`, install repository dependencies, and run:

```sh
$ pnpm bench
```

To save the machine-readable Vitest benchmark report:

```sh
$ pnpm bench:json
```

This writes `benchmark-results.json` in the repository root using the Vitest JSON
reporter. Benchmark measurements are in each test case's `benchmarks` field; reports
from Vitest 4 use a different schema. The report is ignored by Git and uploaded as
an artifact by the performance-benchmark job in normal CI.
The separate, manually triggered or scheduled benchmark workflow also uploads a
runtime, runner, revision, and fixture-hash metadata file. Pass a benchmark name
or file filter directly to run only part of the suite, for example:

```sh
$ pnpm bench streaming
```

Benchmarks cover request preparation, header merging, query serialization, SSE
chunk decoding and JSON parsing, incremental structured output parsing, schema
generation and validation, and base64-versus-float embedding responses. Each case
prepares its fixtures before timing and uses explicit warmup and repeated
measurements. Compare medians and tail latency only between runs with the same
Node.js version, CPU or runner class, SDK revision, fixture sizes, and background
load. Shared CI runners are useful for collecting trends but are too variable for
blocking performance thresholds.

### Packed SDK measurements

Build first so the benchmark sees your latest changes. On Linux or macOS with
`tar` installed, run the following from the repository root.

```sh
pnpm build
node scripts/benchmark-package.mts
```

The script packs `dist` with npm and extracts it into a temporary consumer
without optional peers. It records the archive size, unpacked file bytes, file
count and filesystem blocks allocated to files. For comparisons across filesystems,
it also estimates disk usage by rounding each file up to a 4 KiB block.

After one warmup per format, each of 11 rounds launches fresh CommonJS and ESM
consumers in alternating order. Timings exclude process startup and cover module
loading, client construction and the first Responses request with in-memory
fetch. Heap and RSS deltas compare post-GC measurements before loading and after
the request. The per-client estimate uses 1,000 additional live clients.

`benchmark-package.json` contains the measurements, medians and machine details.
CI uploads it for each supported Node.js line. The scheduled and manual workflow
includes it with the Vitest results. Use the same runtime and runner for comparisons.
The measurements have no pass/fail thresholds.

## Linting and formatting

This repository uses [Ultracite](https://www.ultracite.ai/) with
[Oxfmt](https://oxc.rs/docs/guide/usage/formatter.html) and
[Oxlint](https://oxc.rs/docs/guide/usage/linter.html) to format and lint its code.
The Ultracite presets live in `oxfmt.config.ts` and `oxlint.config.ts`, with
repository-specific formatting options, import rules, fixture exceptions, and
generated-file lint exclusions layered on top. Files with a Castiron-generated
header and explicitly listed legacy SDK files are formatted and checked only for
unused imports and restricted SDK package imports; other handwritten files in the
same directories remain checked. Existing handwritten patterns are explicitly
exempted from incompatible Ultracite rules, while the remaining preset rules stay
enabled.

Handwritten SDK exports, their public class members, configuration fields, and
event payload properties must have accurate JSDoc so that their behavior is
available through editor hover. Describe meaningful defaults, prerequisites,
failure modes, and lifecycle semantics rather than repeating TypeScript types.
Generated SDK files and vendored dependencies are excluded.

To check formatting and lint rules:

```sh
$ pnpm lint
```

To format and fix all lint issues automatically:

```sh
$ pnpm format
```

Install the recommended Oxc VS Code extension to enable the checked-in
format-on-save and lint-autofix editor settings.

## Publishing and releases

Changes made to this repository via the automated release PR pipeline publish to npm automatically. Publishing
requires GitHub Actions OIDC trusted publishing; local token-based publishing is not supported.

### CI coverage and release policy

The table describes workflow execution and npm publication dependencies for changes targeting `main`
in `openai/openai-node`.
Required merge checks are configured in repository rules. The `test matrix` check requires the Node.js
tests, benchmarks, credential-free ecosystem job, and Windows build to succeed.

| Checks                                                             | PR             | Merge queue   | Push to `main`    | Release PR     | npm publication                             |
| ------------------------------------------------------------------ | -------------- | ------------- | ----------------- | -------------- | ------------------------------------------- |
| Lint and type checks with TypeScript 6 and 7                       | Runs¹          | Runs          | Runs              | Runs¹          | CI gate                                     |
| Build, Node.js tests, packed-package tests, benchmarks             | Runs¹          | Runs          | Runs              | Runs¹          | CI gate                                     |
| Windows contributor bootstrap and SDK build                        | Runs¹          | Runs          | Runs              | Runs¹          | CI gate                                     |
| Credential-free ecosystem startup/import and compatibility checks  | Runs           | Runs          | Runs              | Runs           | CI gate                                     |
| Live examples and live ecosystem tests                             | Skipped        | Skipped       | Runs²             | Skipped        | CI gate²                                    |
| CodeQL merge protection, breaking-change detection                 | Runs           | Runs          | Not triggered     | Runs           | Merge protection; no separate release gate  |
| Standalone Node.js support policy workflow                         | Not triggered  | Not triggered | Runs              | Not triggered  | No separate gate; assertions also run in CI |
| Release PR title/version validation                                | Not applicable | Not triggered | Not applicable    | Runs           | Checked before release creation             |
| Release state, native-browser compatibility, release-package build | Not applicable | Not triggered | Release workflow³ | Not applicable | Required                                    |

¹ Same-repository PRs run these checks through branch pushes; duplicate PR-event jobs may be skipped.
Fork PRs and `ready_for_review` events run them directly. Release PRs receive the same CI coverage.
² Live checks require credentials and skip main pushes triggered by `dependabot[bot]`.
³ Release state is checked on main pushes; browser compatibility and package build run when publication is due.

The **CI gate** in [`create-releases.yml`](workflows/create-releases.yml) requires a successful
[`ci.yml`](workflows/ci.yml) push run on `main` for the immutable release SHA, including live checks when
they run. Missing CI, a mismatched SHA, failure, cancellation, or timeout prevents publication; a green
run for another commit cannot satisfy the gate. The gate checks the overall workflow conclusion, so it
does not independently reject skipped jobs. Experimental Node.js results remain advisory as defined by
[the Node.js support policy](../NODE_VERSION_POLICY.md).

When adding or changing checks, especially main-only checks, explicitly choose whether they block
publication or are advisory. Update this table and the focused workflow regressions in
[`tests/release-publish-workflow.test.ts`](../tests/release-publish-workflow.test.ts) to preserve the
release SHA, failure handling, and publication dependencies. Keep merge-only workflows distinct from
the publication gate.

### Override an automated release version

Do not edit an automated release PR title to change its version. The title must match the version generated in
`package.json`, and CI rejects mismatches so that the package, changelog, tag, and release stay consistent.

To select a different version, merge a conventional commit with a `Release-As: <version>` footer into `main`.
For example:

```text
chore: set the next release version

Release-As: 7.4.0
```

Release Please will then regenerate the release PR files and title with that version.

### Publish with a GitHub workflow

The [`Create releases` GitHub Actions workflow](https://github.com/openai/openai-node/actions/workflows/create-releases.yml)
publishes releases after changes land on `main`. If publication fails, rerun the failed workflow to retain the
protected `publish` environment, immutable release checkout, and npm OIDC trusted publishing.
