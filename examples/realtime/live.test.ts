import assert from 'node:assert/strict';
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
  await runExample(directory, 'translation', [/renard/iu, /chien/iu], [audio]);
});
