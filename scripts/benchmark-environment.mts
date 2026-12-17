import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import vitest from 'vitest/package.json' with { type: 'json' };

const fixtures = [
  'scripts/benchmark-package.mts',
  'scripts/fixtures/benchmark-package.mts',
  'tests/benchmarks/request-preparation.bench.ts',
  'tests/benchmarks/streaming.bench.ts',
  'tests/benchmarks/structured-output-and-embeddings.bench.ts',
  'tests/api-resources/embeddings-base64-response.json',
  'tests/api-resources/embeddings-float-response.json',
  'vitest.bench.config.mts',
];
const environment = {
  revision: process.env['GITHUB_SHA'],
  node: process.version,
  v8: process.versions.v8,
  platform: process.platform,
  architecture: process.arch,
  cpu: {
    model: os.cpus()[0]?.model ?? 'unknown',
    logicalCount: os.cpus().length,
  },
  pnpm: execFileSync('pnpm', ['--version'], { encoding: 'utf-8' }).trim(),
  vitest: vitest.version,
  fixtures: Object.fromEntries(
    fixtures.map((path) => {
      const contents = fs.readFileSync(path);
      return [
        path,
        {
          bytes: contents.byteLength,
          sha256: createHash('sha256').update(contents).digest('hex'),
        },
      ];
    }),
  ),
};
fs.writeFileSync('benchmark-environment.json', `${JSON.stringify(environment, null, 2)}\n`);
