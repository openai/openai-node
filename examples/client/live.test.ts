import assert from 'node:assert/strict';
import { test, before } from 'node:test';
import OpenAI from 'openai';
import settings from './job-input-settings.json' with { type: 'json' };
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

test('check-job-inputs suggests a correction that Chat Completions accepts', async () => {
  const output = await runExample(directory, 'check-job-inputs', [], ['--stdin'], {
    input: JSON.stringify(settings),
  });
  const [warnings, correctedWarnings] = JSON.parse(output);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].code, 'requires_none_effort');
  assert.equal(warnings[0].path, '/temperature');
  assert.ok(warnings[0].allowed.includes('reasoning_effort=none'));
  assert.deepEqual(correctedWarnings, []);

  // Only the corrected settings go to the API.
  const [original, corrected] = settings;
  assert.ok(corrected);
  assert.equal(corrected.value.reasoning_effort, 'none');
  assert.deepEqual(original, { ...corrected, value: { ...corrected.value, reasoning_effort: 'high' } });
  const client = new OpenAI({ maxRetries: 0, timeout: 30_000, logLevel: 'off' });
  const reply = await client.chat.completions
    .create({
      model: corrected.model,
      messages: [{ role: 'user', content: 'Reply only with OK.' }],
      temperature: corrected.value.temperature,
      reasoning_effort: corrected.value.reasoning_effort,
      max_completion_tokens: 32,
      store: false,
    })
    .catch(() => {
      throw new Error('Chat Completions failed for the corrected settings');
    });
  assert.equal(reply.choices[0]?.finish_reason, 'stop');
});
