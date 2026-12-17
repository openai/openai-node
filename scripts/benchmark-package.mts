import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'openai-benchmark-'));
const installed = path.join(directory, 'node_modules', 'openai');
const fixture = 'benchmark-package.mts';

function pack() {
  const tarball = execFileSync(
    'npm',
    ['pack', '--ignore-scripts', '--silent', '--pack-destination', directory],
    {
      cwd: path.join(root, 'dist'),
      encoding: 'utf-8',
    },
  ).trim();
  const archive = path.join(directory, tarball);
  fs.mkdirSync(installed, { recursive: true });
  execFileSync('tar', ['-xzf', archive, '--strip-components=1', '-C', installed]);

  let files = 0;
  let unpackedBytes = 0;
  let estimatedBytes4KiB = 0;
  let allocatedBytes = 0;
  for (const entry of fs.readdirSync(installed, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) {
      continue;
    }
    const stat = fs.statSync(path.join(entry.parentPath, entry.name));
    files += 1;
    unpackedBytes += stat.size;
    estimatedBytes4KiB += Math.ceil(stat.size / 4096) * 4096;
    allocatedBytes += stat.blocks * 512;
  }
  return {
    archiveBytes: fs.statSync(archive).size,
    files,
    unpackedBytes,
    estimatedBytes4KiB,
    allocatedBytes,
  };
}

type Sample = Record<string, number>;

function measure(format: 'cjs' | 'esm'): Sample {
  const output = execFileSync(process.execPath, ['--expose-gc', fixture, format], {
    cwd: directory,
    encoding: 'utf-8',
    // Isolate the consumer from credentials, preload hooks and Node's on-disk compile cache.
    env: {},
    timeout: 30_000,
  });
  const sample: Sample = JSON.parse(output);
  assert.ok(Number.isFinite(sample['totalMs']));
  return sample;
}

function summarize(samples: Sample[]) {
  const median: Sample = {};
  const [first] = samples;
  assert.ok(first);
  for (const name of Object.keys(first)) {
    const values = samples
      .map((sample) => {
        const value = sample[name];
        assert.ok(value !== undefined && Number.isFinite(value));
        return value;
      })
      .toSorted((a, b) => a - b);
    const middle = values[Math.floor(values.length / 2)];
    assert.ok(middle !== undefined);
    median[name] = middle;
  }
  return { median, samples };
}

try {
  const size = pack();
  fs.copyFileSync(path.join(import.meta.dirname, 'fixtures', fixture), path.join(directory, fixture));
  const samples: Record<'cjs' | 'esm', Sample[]> = { cjs: [], esm: [] };
  const formats = ['cjs', 'esm'] as const;
  // Warm filesystem caches, then alternate which format runs first.
  measure('cjs');
  measure('esm');
  for (let i = 0; i < 11; i += 1) {
    for (const format of i % 2 === 0 ? formats : formats.toReversed()) {
      samples[format].push(measure(format));
    }
  }
  const report = {
    revision: process.env['GITHUB_SHA'],
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpu: os.cpus()[0]?.model,
    size,
    cjs: summarize(samples.cjs),
    esm: summarize(samples.esm),
  };
  console.table(size);
  console.table({ cjs: report.cjs.median, esm: report.esm.median });
  fs.writeFileSync(path.join(root, 'benchmark-package.json'), `${JSON.stringify(report, null, 2)}\n`);
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}
