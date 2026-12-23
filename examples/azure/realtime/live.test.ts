import { test, before } from 'node:test';
import { runExample, requireEnvironment } from '../../../scripts/example-process.mts';

const directory = new URL('.', import.meta.url);
before(() => requireEnvironment('AZURE_OPENAI_ENDPOINT', 'AZURE_OPENAI_REALTIME_DEPLOYMENT'));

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
