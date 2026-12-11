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

test('retries reports the completed models request', async () => {
  await runExample(directory, 'retries', [
    /Call success after [1-3] attempt\(s\)/u,
    /retriesSent/u,
    /totalWaitMs/u,
  ]);
});
