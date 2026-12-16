import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runExample, requireEnvironment } from '../../scripts/example-process.mts';

import metadata from './job_input_rules.json' with { type: 'json' };

const directory = new URL('.', import.meta.url);

interface Warning {
  code: string;
  path: string;
  allowed: string[];
  source: string;
  metadata_version: number;
}

function parseOutput(output: string) {
  assert.ok(!/secret|private\b|file:\/\/\/|example\.png/iu.test(output), 'Diagnostic exposed input');
  try {
    return JSON.parse(output);
  } catch {
    throw new Error('Expected JSON diagnostics');
  }
}

async function checkJobs(jobs: unknown[]): Promise<Warning[][]> {
  const output = await runExample(directory, 'check-job-inputs', [], ['--stdin'], {
    input: JSON.stringify(jobs),
  });
  const results: Warning[][] = parseOutput(output);
  assert.equal(results.length, jobs.length);
  return results;
}

test('check-job-inputs shows offline corrections', async () => {
  const warnings: Warning[] = parseOutput(await runExample(directory, 'check-job-inputs', []));
  assert.deepEqual(
    warnings.map((item) => item.code),
    ['requires_none_effort', 'image_url_syntax', 'schema_additional_properties', 'schema_required'],
  );
  assert.deepEqual(warnings[0]?.allowed, ['omit field', 'reasoning_effort=none']);
  assert.equal(warnings[1]?.path, '/content/1/image_url/url');
});

interface Expected {
  codes: string[];
  paths?: string[];
  allowed?: string[][];
}
interface SettingsCase extends Expected {
  settings: unknown;
}
interface ValueCase extends Expected {
  value: unknown;
}

const fixtures: {
  settings: (SettingsCase & { model: string })[];
  sampling: SettingsCase[];
  images: ValueCase[];
  content: ValueCase[];
  schemas: ValueCase[];
} = JSON.parse(readFileSync(new URL('../../tests/fixtures/job-inputs.json', directory), 'utf-8'));
const model = fixtures.settings[0]?.model;

test('check-job-inputs preserves the shared cases and their order', async () => {
  const cases = [
    ...fixtures.settings.map((row) => ({
      job: { check: 'settings', model: row.model, value: row.settings },
      row,
    })),
    ...fixtures.sampling.map((row) => ({ job: { check: 'settings', model, value: row.settings }, row })),
    ...fixtures.images.map((row) => ({ job: { check: 'image', value: row.value }, row })),
    ...fixtures.content.map((row) => ({ job: { check: 'content', value: row.value }, row })),
    ...fixtures.schemas.map((row) => ({ job: { check: 'schema', value: row.value }, row })),
  ];
  const results = await checkJobs(cases.map(({ job }) => job));
  for (const [i, { row }] of cases.entries()) {
    const warnings = results[i];
    assert.ok(Array.isArray(warnings));
    assert.deepEqual(
      warnings.map((item) => item.code),
      row.codes,
      `case ${i}`,
    );
    if (row.paths) {
      assert.deepEqual(
        warnings.map((item) => item.path),
        row.paths,
      );
    }
    if (row.allowed) {
      assert.deepEqual(
        warnings.map((item) => item.allowed),
        row.allowed,
      );
    }
    for (const item of warnings) {
      assert.equal(item.metadata_version, 4);
      assert.ok(item.source.startsWith('https://developers.openai.com/'));
    }
  }
});

test('check-job-inputs warns on retired prompts and accepts corrected inputs', async () => {
  const edited = { input: 'private', instructions: 'private' };
  const prompts = [{ id: 'secret' }, {}, '', false, 0].map((prompt) => ({
    check: 'responses',
    value: { ...edited, prompt },
  }));
  const reasoning = { effort: 'high' };
  const other = 'file_search_call.results';
  const item = 'message.output_text.logprobs';
  const value = { reasoning, include: [item, other, item], top_logprobs: 2 };
  const results = await checkJobs([
    ...prompts,
    { check: 'responses', value: edited },
    { check: 'responses', value: { prompt: null } },
    { check: 'responses', value: { input: { prompt: 'private' } } },
    { check: 'settings', model, value: { ...value, top_logprobs: '2' } },
    { check: 'settings', model, value },
    { check: 'settings', model, value: { ...value, reasoning: { effort: 'none' } } },
    { check: 'settings', model, value: { reasoning, include: [other], top_logprobs: 0 } },
  ]);
  for (const warnings of results.slice(0, prompts.length)) {
    assert.deepEqual(warnings, [
      {
        code: 'saved_prompts_deprecated',
        path: '/prompt',
        allowed: ['inline model, instructions, and input'],
        source: 'https://developers.openai.com/api/docs/guides/prompting/migrate-from-prompt-object',
        metadata_version: 4,
      },
    ]);
  }
  assert.deepEqual(
    results.slice(prompts.length).map((row) => row.map((w) => w.code)),
    [[], [], [], ['invalid_type'], ['requires_none_effort'], [], []],
  );
});

test('check-job-inputs distinguishes integer bounds from exponential notation', async () => {
  const chat = { messages: [], logprobs: true };
  const inputs = [
    { ...chat, top_logprobs: 2 ** 63 - 1024 },
    { ...chat, top_logprobs: 2 ** 63 },
    { input: 'secret', top_logprobs: 21 },
    { input: 'secret', top_logprobs: 1e21 },
  ];
  const results = await checkJobs(inputs.map((value) => ({ check: 'settings', model, value })));
  assert.deepEqual(
    results.map((row) => row.map((w) => w.code)),
    [[], ['out_of_range'], ['out_of_range'], ['invalid_type']],
  );
});

test('check-job-inputs does not recommend an unavailable effort for Chat', async () => {
  const name = Object.entries(metadata.settings).find(
    ([, rule]) => 'chat_effort' in rule && rule.chat_effort && !rule.efforts.includes('none'),
  )?.[0];
  assert.ok(name);
  const settings = [
    { top_p: 0 },
    { top_p: 0.5 },
    { top_p: 2 },
    { logprobs: true },
    { top_logprobs: 0 },
    { top_logprobs: 2, logprobs: false },
    { top_logprobs: -1 },
    { logprobs: 'true' },
    { logprobs: false },
    { top_p: 1 },
    {},
  ];
  const results = await checkJobs(
    settings.map((flags) => ({ check: 'settings', model: name, value: { messages: [], ...flags } })),
  );
  const omit = ['omit field'];
  const omitBoth = ['omit logprobs and top_logprobs'];
  assert.deepEqual(
    results.map((row) => row.map((w) => [w.code, w.path, w.allowed])),
    [
      [['unsupported_parameter', '/top_p', omit]],
      [['unsupported_parameter', '/top_p', omit]],
      [['out_of_range', '/top_p', omit]],
      [['unsupported_parameter', '/logprobs', omit]],
      [['unsupported_parameter', '/top_logprobs', omitBoth]],
      [['unsupported_parameter', '/top_logprobs', omitBoth]],
      [['out_of_range', '/top_logprobs', omitBoth]],
      [['invalid_type', '/logprobs', omit]],
      [],
      [],
      [],
    ],
  );
});

test('check-job-inputs reports nested and malformed schemas by position', async () => {
  const object = {
    type: 'object',
    properties: { secret: { type: ['string', 'null'] } },
    required: ['secret'],
    additionalProperties: false,
  };
  const nested = { ...object, type: ['object', 'null'] };
  const outer = { ...object, properties: { secret: nested } };
  const schemas = [
    outer,
    { ...outer, properties: { secret: { ...nested, required: ['secret', 'extra'] } } },
    ...[null, 'secret', ['secret', 7], ['secret', 'secret']].map((required) => ({ ...object, required })),
    ...[null, 'secret', []].map((properties) => ({ ...object, properties, required: [] })),
  ];
  const results = await checkJobs(schemas.map((value) => ({ check: 'schema', value })));
  assert.deepEqual(results[0], []);
  assert.equal(results[1]?.[0]?.path, '/schema/properties/@0/required');
  for (const warnings of results.slice(1, 6)) {
    assert.deepEqual(
      warnings.map((item) => item.code),
      ['schema_required'],
    );
  }
  for (const warnings of results.slice(6)) {
    assert.deepEqual(
      warnings.map((item) => [item.code, item.path]),
      [['schema_properties', '/schema/properties']],
    );
  }
});

test('check-job-inputs reports incomplete checks instead of claiming success', async () => {
  const definitions = Object.fromEntries(Array.from({ length: 998 }, (_, i) => [i, { type: 'string' }]));
  const schema = {
    type: 'object',
    properties: { item: { $ref: '#/$defs/secret' } },
    required: ['item'],
    additionalProperties: false,
  };
  const content = Array.from({ length: 2999 }, () => ({ type: 'input_text', text: 'private' }));
  const bad = { type: 'input_image', image_url: 'file:///private' };
  const include = Array.from({ length: 16_384 }, () => null);
  const reasoning = { effort: 'high' };
  const jobs = [
    { check: 'settings', model, value: { reasoning, include } },
    { check: 'settings', model, value: { reasoning, include: [...include, null], top_logprobs: 21 } },
    { check: 'content', value: [...content, bad] },
    { check: 'content', value: [...content, bad, bad] },
    { check: 'schema', value: { ...schema, $defs: definitions } },
    { check: 'schema', value: { ...schema, $defs: { ...definitions, secret: { type: 'string' } } } },
  ];
  const results = await checkJobs(jobs);
  assert.deepEqual(
    results.map((row) => row.map((w) => w.code)),
    [
      [],
      ['include_budget', 'out_of_range'],
      ['image_url_syntax'],
      ['image_url_syntax', 'image_content_budget'],
      ['schema_missing_definition'],
      ['schema_lint_budget'],
    ],
  );
  assert.equal(results[2]?.[0]?.path, '/content/2999/image_url');
  assert.equal(results[3]?.[1]?.path, '/content');
});

test('check-job-inputs keeps malformed batches out of the results', async () => {
  const valid = { check: 'responses', value: { prompt: 'private' } };
  await assert.rejects(checkJobs([valid, { check: 'secret', value: null }]), /check-job-inputs exited/u);
});

test('errors produces its expected live result', async () => {
  requireEnvironment('OPENAI_API_KEY');
  await runExample(directory, 'errors', [/Caught NotFoundError!/u]);
});

test('raw-response produces its expected live result', async () => {
  requireEnvironment('OPENAI_API_KEY');
  await runExample(directory, 'raw-response', [/response json:/u, /completion:/u, /choices/u]);
});

test('retries reports the completed models request', async () => {
  requireEnvironment('OPENAI_API_KEY');
  await runExample(directory, 'retries', [
    /Call success after [1-3] attempt\(s\)/u,
    /retriesSent/u,
    /totalWaitMs/u,
  ]);
});
