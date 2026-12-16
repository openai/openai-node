import type { ChildProcess } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '../..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'steady fork test '));
const fixture = path.join(temporary, 'checkout');
let child: ChildProcess | undefined;

function run(args = ['--version']) {
  return spawnSync('bash', [path.join(fixture, 'scripts/run-steady'), ...args], {
    cwd: temporary,
    encoding: 'utf-8',
    timeout: 30_000,
  });
}

function rejects(pattern: RegExp) {
  const result = run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, pattern);
}

async function health(port: number) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/_x-steady/health`, {
      signal: AbortSignal.timeout(1000),
    });
    await response.body?.cancel();
    return response.status === 200;
  } catch {
    return false;
  }
}

async function main() {
  const download = spawnSync(process.execPath, [path.join(import.meta.dirname, 'download.test.mts')], {
    stdio: 'inherit',
  });
  assert.equal(download.status, 0, 'Download retries must succeed');
  const lifetime = spawnSync(process.execPath, [path.join(import.meta.dirname, 'cache.test.mts')], {
    stdio: 'inherit',
  });
  assert.equal(lifetime.status, 0, 'Cache lifetime checks must succeed');
  const publication = spawnSync(process.execPath, [path.join(import.meta.dirname, 'publication.test.mts')], {
    stdio: 'inherit',
  });
  assert.equal(publication.status, 0, 'Concurrent publication must succeed');
  fs.mkdirSync(path.join(fixture, 'scripts/steady'), { recursive: true });
  for (const file of [
    'scripts/run-steady',
    'scripts/steady/settings',
    'scripts/steady/cache.mts',
    'scripts/steady/source-sha256.mts',
    'scripts/steady/manifest.json',
  ]) {
    fs.copyFileSync(path.join(root, file), path.join(fixture, file));
  }
  rejects(/Missing/u);

  const installed = spawnSync('bash', [path.join(root, 'scripts/steady/install')], { stdio: 'inherit' });
  assert.equal(installed.status, 0, 'Pinned source installation must succeed');
  const copied = spawnSync('cp', [
    '-R',
    `${path.join(root, 'scripts/steady/.cache')}/.`,
    path.join(fixture, 'scripts/steady/.cache'),
  ]);
  assert.equal(copied.status, 0);
  const version = run();
  assert.equal(version.status, 0, version.stderr);
  assert.match(version.stdout, /^steady \d+\.\d+\.\d+\s*$/u);

  const configured = spawnSync(
    'bash',
    [
      '-c',
      'STEADY_ROOT="$1"; source "$STEADY_ROOT/scripts/steady/settings"; printf "%s\\n%s\\n" "$STEADY_SOURCE" "$DENO_DIRECTORY"',
      'steady-settings',
      fixture,
    ],
    { encoding: 'utf-8' },
  );
  assert.equal(configured.status, 0, configured.stderr);
  const [source, runtime] = configured.stdout.trim().split(/\r?\n/u);
  assert.ok(source && runtime);
  const gitConfig = path.join(source, '.git/config');
  const originalConfig = fs.readFileSync(gitConfig);
  const marker = path.join(temporary, 'hook-ran');
  const hook = path.join(source, '.git/test-fsmonitor');
  fs.writeFileSync(hook, `#!/bin/sh\nprintf called > "${marker}"\n`, { mode: 0o755 });
  fs.appendFileSync(gitConfig, `\n[core]\n\tfsmonitor = ${JSON.stringify(hook)}\n`);
  assert.equal(run().status, 0, 'Cached Git metadata must not affect verification');
  assert.equal(fs.existsSync(marker), false, 'Verification must not execute cached Git hooks');
  fs.writeFileSync(gitConfig, originalConfig);
  fs.unlinkSync(hook);

  const entry = path.join(source, 'cmd/steady.ts');
  const original = fs.readFileSync(entry);
  fs.appendFileSync(entry, '\nthrow new Error("unexpected source execution");\n');
  rejects(/Steady source has local changes/u);
  fs.writeFileSync(entry, original);

  const binary = path.join(runtime, process.platform === 'win32' ? 'deno.exe' : 'deno');
  fs.renameSync(binary, `${binary}.saved`);
  fs.writeFileSync(binary, '#!/bin/sh\necho unexpected-runtime-execution\n', { mode: 0o755 });
  rejects(/Deno executable checksum mismatch/u);
  fs.unlinkSync(binary);
  fs.renameSync(`${binary}.saved`, binary);

  const archive = path.join(runtime, 'deno.zip');
  fs.renameSync(archive, `${archive}.saved`);
  fs.writeFileSync(archive, 'invalid archive');
  rejects(/Deno archive checksum mismatch/u);
  fs.unlinkSync(archive);
  fs.renameSync(`${archive}.saved`, archive);

  assert.notEqual(run(['missing spec.yaml']).status, 0);
  const spec = 'spec with spaces.json';
  fs.writeFileSync(
    path.join(temporary, spec),
    JSON.stringify({
      openapi: '3.0.3',
      info: { title: 'Synthetic test', version: '1' },
      paths: {
        '/hello': {
          get: {
            responses: {
              200: {
                description: 'OK',
                content: { 'application/json': { example: { hello: 'world' } } },
              },
            },
          },
        },
      },
    }),
  );
  const listener = net.createServer();
  const listening = once(listener, 'listening');
  listener.listen(0, '127.0.0.1');
  await listening;
  const address = listener.address();
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- TCP listeners return an address object, while pipe listeners return a string.
  assert.ok(address && typeof address !== 'string');
  const { port } = address;
  const closed = once(listener, 'close');
  listener.close();
  await closed;
  child = spawn(
    'bash',
    [path.join(fixture, 'scripts/run-steady'), spec, '--host', '127.0.0.1', '-p', String(port)],
    {
      cwd: temporary,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  assert.ok(child.stdout && child.stderr);
  let output = '';
  child.stdout.on('data', (data) => {
    output += data;
  });
  child.stderr.on('data', (data) => {
    output += data;
  });
  let ready = false;
  for (let attempt = 0; attempt < 150; attempt += 1) {
    // oxlint-disable-next-line no-await-in-loop -- Poll readiness in order.
    if (await health(port)) {
      ready = true;
      break;
    }
    if (child.exitCode !== null) {
      break;
    }
    // oxlint-disable-next-line no-await-in-loop -- Bound the readiness polling rate.
    await delay(100);
  }
  assert.ok(ready, output);
  const exited = once(child, 'exit', { signal: AbortSignal.timeout(5000) });
  child.kill('SIGTERM');
  await exited;
  assert.equal(await health(port), false, 'SIGTERM must stop the server');
  console.log(
    'Pinned Steady: install, offline launch, integrity, relative paths, health, and cleanup passed.',
  );
}

async function runMain() {
  try {
    await main();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    if (child && child.exitCode === null) {
      child.kill('SIGKILL');
    }
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}
void runMain();
