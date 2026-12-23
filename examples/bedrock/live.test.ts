import { test } from 'node:test';
import { runExample } from '../../scripts/example-process.mts';

const directory = new URL('.', import.meta.url);

test('responses produces its expected live result', async () => {
  await runExample(directory, 'responses', [/[Hh]ello/u]);
});

test('runtime-chat produces its expected live result', async () => {
  await runExample(directory, 'runtime-chat', [/Non-streaming:/u, /[Hh]ello/u]);
});
