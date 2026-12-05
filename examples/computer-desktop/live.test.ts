import assert from 'node:assert/strict';
import { channel } from 'node:diagnostics_channel';
import { renameSync } from 'node:fs';
import { test } from 'node:test';
import { mkdtemp, rm, readdir, stat, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runExample, startExample, requireEnvironment } from '../../scripts/example-process.mts';
import { installNode, nodeVersion } from './guest/node-runtime.ts';
import { digest } from './guest/runtime.ts';

test('offline Node installation extracts the verified copy after the source moves', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'desktop-node-'));
  const media = path.join(root, 'media');
  const archive = path.join(media, `node-v${nodeVersion}-linux-arm64.tar.xz`);
  const reference = path.join(root, 'reference');
  const installed = path.join(root, 'installed');
  const childProcess = channel('child_process');
  // Move the source when the installer creates the tar process, after hashing and before extraction.
  const moveSource = () => renameSync(archive, `${archive}.moved`);
  try {
    await installNode(media, reference, 'arm64');
    childProcess.subscribe(moveSource);
    await installNode(path.join(root, 'private'), installed, 'arm64', archive);
    const moved = await stat(`${archive}.moved`);
    assert.ok(moved.isFile());
    assert.equal(await digest(installed), await digest(reference));
  } finally {
    childProcess.unsubscribe(moveSource);
    await rm(root, { recursive: true, force: true });
  }
});

test('live computer use completes and verifies the disposable desktop task', async () => {
  requireEnvironment('OPENAI_API_KEY');
  const parent = await mkdtemp(path.join(tmpdir(), 'openai-example-desktop-'));
  const runtime = path.join(parent, 'runtime');
  const directory = new URL('.', import.meta.url);
  let running: ReturnType<typeof startExample> | undefined;
  try {
    await runExample(directory, 'setup', [/Ready:/u], ['--backend', 'container', '--runtime-dir', runtime], {
      timeout: 900_000,
    });
    const alias = path.join(parent, 'runtime-link');
    await symlink(runtime, alias, 'dir');
    await runExample(
      directory,
      'setup',
      [/existing local container recipe validated/u],
      ['--backend', 'container', '--runtime-dir', alias],
    );
    running = startExample(directory, 'start', ['--runtime-dir', runtime], {
      timeout: 600_000,
      shutdownTimeout: 120_000,
    });
    const input = running.child.stdin;
    let prompts = '';
    running.child.stdout.on('data', (chunk) => {
      prompts += chunk;
      if (prompts.includes('Type yes')) {
        prompts = '';
        input.write('yes\n');
      }
    });
    const output = await running.wait();
    assert.ok(
      output.includes('"verified":true'),
      'Desktop must independently verify the receipt and browser state',
    );
    assert.ok(output.includes('"uncertainEffects":false'), 'Desktop must finish with known effects');
  } finally {
    await running?.close();
    const runs = await readdir(path.join(runtime, 'runs')).catch(() => []);
    assert.equal(runs.length, 0, `Desktop cleanup incomplete; retained runtime at ${runtime}`);
    await rm(parent, { recursive: true, force: true });
  }
});
