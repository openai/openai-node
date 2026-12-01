import { test } from 'node:test';
import { runExample, requireEnvironment } from '../../../scripts/example-process.mts';

test('reader answers from the actual local pages through Responses', async () => {
  requireEnvironment('OPENAI_API_KEY');
  await runExample(
    new URL('.', import.meta.url),
    'start',
    [/Monday/iu, /closed/iu, /reservation/iu, /East Courtyard/iu],
    ['Can a group of 14 visit on Monday? Which entrance is accessible?'],
  );
});
