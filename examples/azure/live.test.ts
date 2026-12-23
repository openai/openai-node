import { test, before } from 'node:test';
import { runExample, requireEnvironment } from '../../scripts/example-process.mts';

const directory = new URL('.', import.meta.url);
before(() => requireEnvironment('AZURE_OPENAI_ENDPOINT', 'AZURE_OPENAI_DEPLOYMENT'));

test('chat produces its expected live result', async () => {
  await runExample(directory, 'chat', [/Non-streaming:/u, /Streaming:/u, /[Hh]ello/u]);
});

test('responses produces its expected live result', async () => {
  await runExample(directory, 'responses', [/x\s*=\s*1/u]);
});
