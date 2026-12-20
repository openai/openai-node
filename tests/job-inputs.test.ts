import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import settingsPair from '../examples/client/job-input-settings.json';
import metadata from '../examples/client/job_input_rules.json';

interface Warning {
  code: string;
  path: string;
  allowed: unknown[];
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

function runDemo(jobs?: unknown[]) {
  return spawnSync(process.execPath, ['examples/client/job-input-demo.ts', ...(jobs ? ['--stdin'] : [])], {
    input: JSON.stringify(jobs),
    encoding: 'utf-8',
    timeout: 15_000,
  });
}

function checkJobs(jobs: unknown[]): Warning[][] {
  const { status, stdout } = runDemo(jobs);
  assert.equal(status, 0);
  const results: Warning[][] = parseOutput(stdout);
  assert.equal(results.length, jobs.length);
  return results;
}

test('check-job-inputs shows offline corrections', () => {
  const { status, stdout } = runDemo();
  assert.equal(status, 0);
  const warnings: Warning[] = parseOutput(stdout);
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
  allowed?: unknown[][];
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
} = JSON.parse(readFileSync('tests/fixtures/job-inputs.json', 'utf-8'));
const model = fixtures.settings[0]?.model;

test('check-job-inputs preserves the shared cases and their order', () => {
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
  const jobs = cases.map(({ job }) => job);
  const results: Warning[][] = [];
  for (let i = 0; i < jobs.length; i += 256) {
    results.push(...checkJobs(jobs.slice(i, i + 256)));
  }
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
      assert.equal(item.metadata_version, 6);
      assert.ok(item.source.startsWith('https://developers.openai.com/'));
    }
  }
});

test('check-job-inputs limits model advice to the exact examples', () => {
  const [original, corrected] = settingsPair;
  assert.ok(original && corrected);
  const similar = { ...original, model: `${original.model}-future` };
  const [warning, fixed, unknown] = checkJobs([original, corrected, similar]);
  expect(warning).toMatchObject([
    {
      code: 'requires_none_effort',
      path: '/temperature',
      allowed: ['omit field', 'reasoning_effort=none'],
      metadata_version: metadata.version,
    },
  ]);
  expect(fixed).toEqual([]);
  expect(unknown).toMatchObject([{ code: 'unknown_model_settings', path: '/model', allowed: [] }]);
});

test('check-job-inputs warns on retired prompts and accepts corrected inputs', () => {
  const edited = { input: 'private', instructions: 'private' };
  const prompts = [{ id: 'secret' }, {}, '', false, 0].map((prompt) => ({
    check: 'responses',
    value: { ...edited, prompt },
  }));
  const reasoning = { effort: 'high' };
  const other = 'file_search_call.results';
  const item = 'message.output_text.logprobs';
  const value = { reasoning, include: [item, other, item], top_logprobs: 2 };
  const results = checkJobs([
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
        metadata_version: metadata.version,
      },
    ]);
  }
  assert.deepEqual(
    results.slice(prompts.length).map((row) => row.map((w) => w.code)),
    [[], [], [], ['invalid_type'], ['requires_none_effort'], [], []],
  );
});

test('check-job-inputs distinguishes integer bounds from exponential notation', () => {
  const chat = { messages: [], logprobs: true };
  const inputs = [
    { ...chat, top_logprobs: 2 ** 63 - 1024 },
    { ...chat, top_logprobs: 2 ** 63 },
    { input: 'secret', top_logprobs: 21 },
    { input: 'secret', top_logprobs: 1e21 },
  ];
  const results = checkJobs(inputs.map((value) => ({ check: 'settings', model, value })));
  assert.deepEqual(
    results.map((row) => row.map((w) => w.code)),
    [[], ['out_of_range'], ['out_of_range'], ['invalid_type']],
  );
});

test('check-job-inputs does not recommend an unavailable effort for Chat', () => {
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
  const results = checkJobs(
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

test('checkSettings uses the Chat fields and tool types sent in JSON', () => {
  const program = `
    import assert from 'node:assert/strict';
    import { checkSettings } from './examples/client/job-inputs.ts';
    import metadata from './examples/client/job_input_rules.json' with { type: 'json' };
    const [model] = Object.entries(metadata.settings).find(
      ([, rule]) => rule.chat_function_tools_require_none && !rule.efforts.includes('none'),
    );
    const tool = { type: 'function', function: { name: 'example' } };
    const chat = { messages: [], tools: Object.assign([tool], { some: null }) };
    Object.defineProperty(chat, 'functions', { value: [{}] });
    assert.deepEqual(checkSettings(model, chat), checkSettings(model, { messages: [], tools: [tool] }));
    const hidden = Object.defineProperty({}, 'type', { value: 'function' });
    assert.deepEqual(checkSettings(model, { messages: [], tools: [hidden, Object.create(tool)] }), []);
    const body = Object.defineProperty({ tools: [tool] }, 'messages', { value: [] });
    assert.deepEqual(checkSettings(model, body), []);
    assert.deepEqual(checkSettings(model, { ...chat, input: Symbol() }), checkSettings(model, chat));
  `;
  const { status, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', program], {
    encoding: 'utf-8',
    timeout: 15_000,
  });
  assert.equal(status, 0, stderr);
});

test('image and schema checks preserve the previous regular expression match', () => {
  const program = `
    import assert from 'node:assert/strict';
    import { checkImageUrl, lintSchema } from './examples/client/job-inputs.ts';
    const checks = [
      () => checkImageUrl('https://example.test/image.png'),
      () => checkImageUrl('https://example.test/a b'),
      () => checkImageUrl('HTTPS://example.test/image.png'),
      () => checkImageUrl('data:image/png;base64,YQ=='),
      () => lintSchema({ $ref: '#/$defs/item' }),
    ];
    for (const check of checks) {
      /(?<word>prior)/u.test('prior match');
      check();
      assert.deepEqual([RegExp.input, RegExp.$1], ['prior match', 'prior']);
    }
  `;
  const { status, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', program], {
    encoding: 'utf-8',
    timeout: 15_000,
  });
  assert.equal(status, 0, stderr);
});

test('image data URLs require one subtype token', () => {
  const subtypes = ['png/extra', 'png?query', 'png#fragment', 'png@host', 'x-example+png'];
  const results = checkJobs(
    subtypes.map((subtype) => ({ check: 'image', value: `data:image/${subtype};base64,YQ==` })),
  );
  assert.deepEqual(
    results.map((row) => row.map((w) => w.code)),
    [['image_url_syntax'], ['image_url_syntax'], ['image_url_syntax'], ['image_url_syntax'], []],
  );
});

test('image URLs distinguish ASCII casing from lookalikes and Unicode whitespace', () => {
  const urls = ['http\u017F://x.test/a', 'https://x.test/a\u0085b', 'https://x.test/a\uFEFFb'];
  const results = checkJobs(urls.map((value) => ({ check: 'image', value })));
  assert.deepEqual(
    results.map((row) => row.map((w) => w.code)),
    [['image_url_syntax'], ['image_url_syntax'], []],
  );
});

test('check-job-inputs points to the root schema and orders its warnings consistently', () => {
  const [root, composition] = checkJobs([
    { check: 'schema', value: null },
    { check: 'schema', value: { allOf: [], anyOf: [] } },
  ]);
  assert.deepEqual(
    root?.map((w) => [w.code, w.path]),
    [['schema_object', '/schema']],
  );
  assert.deepEqual(
    composition?.map((w) => w.code),
    ['schema_all_of', 'schema_root_type', 'schema_root_union'],
  );
});

test('check-job-inputs reports nested and malformed schemas by position', () => {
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
  const results = checkJobs(schemas.map((value) => ({ check: 'schema', value })));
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

test('check-job-inputs reports incomplete checks instead of claiming success', () => {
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
  const results = checkJobs(jobs);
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

test('check-job-inputs keeps malformed batches out of the results', () => {
  const valid = { check: 'responses', value: { prompt: 'private' } };
  const { status, stdout, stderr } = runDemo([valid, { check: 'secret', value: null }]);
  assert.equal(status, 1);
  assert.equal(stdout, '');
  assert.match(stderr, /Cannot check batch/u);
  assert.doesNotMatch(stderr, /private|secret/u);
});

test('strict objects allow only false for additionalProperties', () => {
  const object = { type: 'object', properties: {}, required: [] };
  const values = [false, true, null, 0, 'false', [], {}, { type: 'string' }];
  const results = checkJobs(
    values.map((additionalProperties) => ({ check: 'schema', value: { ...object, additionalProperties } })),
  );
  expect(results[0]).toEqual([]);
  for (const warnings of results.slice(1)) {
    expect(warnings).toContainEqual(
      expect.objectContaining({
        code: 'schema_additional_properties',
        path: '/schema/additionalProperties',
        allowed: [false],
      }),
    );
  }
});
