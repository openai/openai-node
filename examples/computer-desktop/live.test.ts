import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { copyFile, lstat, mkdir, mkdtemp, rm, readdir, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { runExample, startExample, requireEnvironment } from '../../scripts/example-process.mts';
import { nodeMedia, nodeVersion } from './guest/node-runtime.ts';
import { digest } from './guest/runtime.ts';

test(
  'offline VM setup verifies private Node media before extraction',
  { skip: process.platform !== 'darwin' || process.arch !== 'arm64' },
  async () => {
    const media = process.env['DESKTOP_MEDIA_DIR'];
    assert.ok(
      media && path.isAbsolute(media),
      'Set DESKTOP_MEDIA_DIR to the absolute offline media directory',
    );
    const name = `node-v${nodeVersion}-linux-arm64`;
    const archive = `${name}.tar.xz`;
    const exec = promisify(execFile);
    const root = await mkdtemp('/private/tmp/desktop-media-');
    const source = path.join(root, 'media');
    const sourceArchive = path.join(source, archive);
    const setup = (runtime: string) =>
      exec(process.execPath, ['guest/setup.ts', '--runtime-dir', runtime, '--media-dir', source], {
        cwd: new URL('.', import.meta.url),
        env: { ...process.env, PATH: `${root}:${process.env['PATH']}`, TEST_NODE_ARCHIVE: sourceArchive },
        timeout: 300_000,
      });
    try {
      await mkdir(source);
      const inputs = await readdir(media);
      await Promise.all(
        inputs
          .filter((file) => file !== archive)
          .map((file) => symlink(path.join(media, file), path.join(source, file))),
      );
      await writeFile(sourceArchive, Buffer.alloc(nodeMedia.arm64.size));
      const failed = path.join(root, 'failed');
      await assert.rejects(setup(failed), /Wrong Node runtime bytes/u);
      await assert.rejects(lstat(path.join(failed, 'build/bp22/fixed/node')), { code: 'ENOENT' });
      await rm(failed, { recursive: true });

      await copyFile(path.join(media, archive), sourceArchive);
      // Retire only the test-owned source just before the system tar opens its input.
      await writeFile(
        path.join(root, 'tar'),
        '#!/bin/sh\nset -eu\n/bin/rm "$TEST_NODE_ARCHIVE"\nexec /usr/bin/tar "$@"\n',
        { mode: 0o700 },
      );
      const runtime = path.join(root, 'runtime');
      const staging = setup(runtime);
      const output = staging.child.stdout;
      assert.ok(output);
      // The archive and executable are complete at this checkpoint. Stop before guest provisioning.
      let verified = false;
      createInterface({ input: output }).on('line', (line) => {
        if (line.startsWith('Verified media.')) {
          verified = staging.child.kill('SIGTERM');
        }
      });
      await assert.rejects(staging, /Command cancelled|operation was aborted/iu);
      assert.ok(verified, 'Setup must finish verifying the media before cancellation');
      await assert.rejects(lstat(sourceArchive), { code: 'ENOENT' });
      const staged = path.join(runtime, 'build/downloads', archive);
      const info = await lstat(staged);
      assert.ok(info.isFile());
      assert.equal(info.nlink, 1);
      assert.equal(await digest(staged), nodeMedia.arm64.digest);
      const member = `${name}/bin/node`;
      await exec('/usr/bin/tar', ['-xJf', staged, '-C', root, member]);
      assert.equal(
        await digest(path.join(runtime, 'build/bp22/fixed/node')),
        await digest(path.join(root, member)),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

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
