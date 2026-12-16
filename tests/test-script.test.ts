import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import glob from 'fast-glob';

import generatedTestPatterns from '../scripts/generated-test-patterns.json';

const testScriptPath = path.join(process.cwd(), 'scripts/test');
const generatedTestPatternsPath = path.join(process.cwd(), 'scripts/generated-test-patterns.json');
const generatedTopLevelTests = generatedTestPatterns
  .filter((pattern) => pattern.endsWith('.test.ts'))
  .map((pattern) => path.basename(pattern));

function toBashPath(path: string): string {
  if (process.platform !== 'win32') {
    return path;
  }
  return path
    .replace(/^[A-Za-z]:[\\/]/u, (prefix) => `/${prefix.charAt(0).toLowerCase()}/`)
    .split('\\')
    .join('/');
}

function toBashArgument(arg: string): string {
  if (process.platform !== 'win32' || !/^[A-Za-z]:[\\/]/u.test(arg)) {
    return arg;
  }
  return arg.split('\\').join('/');
}

test('Vitest discovers each SDK test file in exactly one suite', () => {
  function discover(suite: string) {
    const output = execFileSync(
      process.execPath,
      ['node_modules/vitest/vitest.mjs', 'list', '--filesOnly', '--json'],
      {
        encoding: 'utf-8',
        env: { ...process.env, OPENAI_TEST_SUITE: suite },
      },
    );
    const files: { file: string }[] = JSON.parse(output);
    return files.map(({ file }) => path.relative(process.cwd(), file).split(path.sep).join('/'));
  }

  const all = glob.sync('tests/**/*.test.{ts,mts}');
  const unit = discover('unit');
  const generated = discover('generated');
  const live = discover('live');

  const discovered = [...unit, ...generated, ...live];
  expect(discovered).toHaveLength(all.length);
  expect(new Set(discovered)).toEqual(new Set(all));
  expect(new Set(live)).toEqual(new Set(all.filter((file) => file.startsWith('tests/live/'))));
  const expectedGenerated = all.filter((file) =>
    generatedTestPatterns.some((pattern) => file === pattern || file.startsWith(`${pattern}/`)),
  );
  expect(new Set(generated)).toEqual(new Set(expectedGenerated));
});

describe('scripts/test', () => {
  let fixtureDir: string;

  beforeEach(() => {
    fixtureDir = mkdtempSync(path.join(tmpdir(), 'openai-node-test-script-'));

    mkdirSync(path.join(fixtureDir, 'scripts'), { recursive: true });
    mkdirSync(path.join(fixtureDir, 'node_modules/.bin'), { recursive: true });
    mkdirSync(path.join(fixtureDir, 'bin'), { recursive: true });

    copyFileSync(testScriptPath, path.join(fixtureDir, 'scripts/test'));
    copyFileSync(generatedTestPatternsPath, path.join(fixtureDir, 'scripts/generated-test-patterns.json'));
    chmodSync(path.join(fixtureDir, 'scripts/test'), 0o755);

    writeExecutable(
      path.join(fixtureDir, 'bin/curl'),
      `#!/usr/bin/env bash
exit 0
`,
    );
    writeExecutable(
      path.join(fixtureDir, 'node_modules/.bin/vitest'),
      `#!/usr/bin/env bash
printf '%s\\0' "$OPENAI_TEST_SUITE" "$@" >> "$CALLS_FILE"
printf '\\0' >> "$CALLS_FILE"
`,
    );
  });

  afterEach(() => {
    rmSync(fixtureDir, { recursive: true, force: true });
  });

  function writeExecutable(path: string, contents: string) {
    writeFileSync(path, contents);
    chmodSync(path, 0o755);
  }

  function runTestScript(args: string[], suite = 'all') {
    const callsFile = path.join(fixtureDir, 'calls');
    const result = spawnSync(
      'bash',
      [
        '-c',
        'PATH="$1:$PATH"; shift; exec "$@"',
        'bash',
        toBashPath(path.join(fixtureDir, 'bin')),
        toBashPath(path.join(fixtureDir, 'scripts/test')),
        ...args.map(toBashArgument),
      ],
      {
        encoding: 'utf-8',
        env: {
          ...process.env,
          CALLS_FILE: toBashPath(callsFile),
          OPENAI_TEST_SUITE: suite,
        },
      },
    );

    if (result.status !== 0) {
      throw new Error(
        `scripts/test exited with ${result.status}\nerror:\n${result.error?.message}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
      );
    }

    return readFileSync(callsFile, 'utf-8')
      .split('\0\0')
      .slice(0, -1)
      .map((call) => call.split('\0'));
  }

  const vitest = ['run', '--config', 'vitest.config.mts'];
  const unit = ['unit', ...vitest];
  const generated = ['generated', ...vitest];
  const unitPath = 'tests/lib/parser.test.ts';
  const generatedPath = 'tests/api-resources/models.test.ts';

  test('runs unit tests before generated tests and excludes live tests by default', () => {
    expect(runTestScript([])).toEqual([unit, generated]);
  });

  test.each(['unit', 'generated', 'live'])('runs only the explicitly selected %s suite', (suite) => {
    expect(runTestScript([], suite)).toEqual([[suite, ...vitest]]);
  });

  test('keeps live test paths in the live suite', () => {
    const livePath = 'tests/live/bedrock.live.test.ts';
    expect(runTestScript([livePath], 'live')).toEqual([['live', ...vitest, livePath]]);
  });

  test('routes a handwritten filter without starting the generated suite', () => {
    expect(runTestScript([unitPath])).toEqual([[...unit, unitPath]]);
  });

  test('accepts the package-manager argument separator', () => {
    expect(runTestScript(['--', generatedPath])).toEqual([[...generated, generatedPath]]);
  });

  test.each(generatedTopLevelTests)(
    'routes manifest-listed top-level test %s to the generated suite',
    (file) => {
      const testPath = `tests/${file}`;
      expect(runTestScript([testPath])).toEqual([[...generated, testPath]]);
    },
  );

  test.each([generatedPath, './tests/index.test.ts', path.resolve('tests/index.test.ts')])(
    'routes generated path %s without running unit tests',
    (testPath) => {
      expect(runTestScript([testPath])).toEqual([[...generated, toBashArgument(testPath)]]);
    },
  );

  test('splits mixed filters and forwards shared options to both Vitest runs', () => {
    expect(runTestScript([unitPath, generatedPath, '-t', 'some test'])).toEqual([
      [...unit, unitPath, '-t', 'some test'],
      [...generated, generatedPath, '-t', 'some test'],
    ]);
  });

  test('forwards explicit worker limits to a filtered suite', () => {
    expect(runTestScript([unitPath, '--maxWorkers', '1'])).toEqual([
      [...unit, unitPath, '--maxWorkers', '1'],
    ]);
  });

  test('forwards explicit worker limits to the generated suite', () => {
    expect(runTestScript(['--maxWorkers=2'], 'generated')).toEqual([[...generated, '--maxWorkers=2']]);
  });

  test.each([
    { label: '--maxWorkers value', args: ['--maxWorkers', '2'], vitestArgs: ['--maxWorkers', '2'] },
    { label: '--maxWorkers=value', args: ['--maxWorkers=2'], vitestArgs: ['--maxWorkers=2'] },
    { label: '--max-workers value', args: ['--max-workers', '2'], vitestArgs: ['--maxWorkers', '2'] },
    { label: '--max-workers=value', args: ['--max-workers=2'], vitestArgs: ['--maxWorkers=2'] },
    { label: '-w value', args: ['-w', '2'], vitestArgs: ['--maxWorkers', '2'] },
    { label: '-w=value', args: ['-w=2'], vitestArgs: ['--maxWorkers=2'] },
    { label: '-wvalue', args: ['-w2'], vitestArgs: ['--maxWorkers=2'] },
    { label: '--runInBand', args: ['--runInBand'], vitestArgs: ['--no-file-parallelism'] },
    { label: '--run-in-band', args: ['--run-in-band'], vitestArgs: ['--no-file-parallelism'] },
    { label: '-i', args: ['-i'], vitestArgs: ['--no-file-parallelism'] },
  ])('normalizes worker flags for both suites: $label', ({ args, vitestArgs }) => {
    expect(runTestScript(args)).toEqual([
      [...unit, ...vitestArgs],
      [...generated, ...vitestArgs],
    ]);
  });
});
