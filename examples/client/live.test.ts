import { test, before } from 'node:test';
import { runExample, requireEnvironment } from '../../scripts/example-process.mts';

const directory = new URL('.', import.meta.url);
before(() => requireEnvironment('OPENAI_API_KEY'));

test('errors produces its expected live result', async () => {
  await runExample(directory, 'errors', [/Caught NotFoundError!/u]);
});

test('raw-response produces its expected live result', async () => {
  await runExample(directory, 'raw-response', [/response json:/u, /completion:/u, /choices/u]);
});
