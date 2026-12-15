import assert from 'node:assert/strict';
import { mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, before } from 'node:test';
import { runExample, requireEnvironment } from '../../scripts/example-process.mts';

const directory = new URL('.', import.meta.url);
before(() => requireEnvironment('OPENAI_API_KEY'));

test('ws produces its expected live result', async () => {
  await runExample(directory, 'ws', [/Connection opened!/u, /Connection closed!/u, /REALTIME_EXAMPLE_OK/u]);
});

test('websocket produces its expected live result', async () => {
  await runExample(directory, 'websocket', [
    /Connection opened!/u,
    /Connection closed!/u,
    /REALTIME_EXAMPLE_OK/u,
  ]);
});

test('translation streams real speech and returns a French transcript', async () => {
  requireEnvironment('OPENAI_EXAMPLE_AUDIO_PCM');
  const audio = process.env['OPENAI_EXAMPLE_AUDIO_PCM'];
  assert.ok(audio);
  // The dedicated fixture describes a red apple on a table; see README.md.
  await runExample(directory, 'translation', [/pomme/iu, /rouge/iu, /table/iu], [audio]);
});

test('translation fails for an empty PCM file', async () => {
  await using temp = await mkdtempDisposable(path.join(tmpdir(), 'translation-'));
  const audio = path.join(temp.path, 'empty.pcm');
  await writeFile(audio, '');
  await assert.rejects(
    runExample(directory, 'translation', [], [audio]),
    /translation exited unsuccessfully/u,
  );
});
