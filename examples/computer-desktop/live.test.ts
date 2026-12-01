import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm, readdir, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runExample, startExample, requireEnvironment } from '../../scripts/example-process.mts';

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
