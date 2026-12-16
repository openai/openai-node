// Copied into an installed-package consumer by test-packed-package.ts.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

import type { ResponsesRunnerCheckpoint } from 'openai/helpers/responses-tool-runner';

const require = createRequire(import.meta.url);
function unexpected() {
  throw new Error('Unexpected computer action');
}

async function main() {
  const [mode] = process.argv.slice(2);
  assert.ok(mode === 'cjs' || mode === 'esm');
  const commonJS = mode === 'cjs';
  const root: typeof import('openai') = commonJS ? require('openai') : await import('openai');
  const OpenAI = root.default || root;
  const { ComputerToolset }: typeof import('openai/helpers/computer') = commonJS
    ? require('openai/helpers/computer')
    : await import('openai/helpers/computer');
  const { BrowserToolset }: typeof import('openai/helpers/browser') = commonJS
    ? require('openai/helpers/browser')
    : await import('openai/helpers/browser');
  const {
    ResponsesToolRunner,
    ResponsesToolRunnerError,
  }: typeof import('openai/helpers/responses-tool-runner') = commonJS
    ? require('openai/helpers/responses-tool-runner')
    : await import('openai/helpers/responses-tool-runner');
  assert.equal(root.ComputerToolset, ComputerToolset);

  const effects: string[] = [];
  const image = { type: 'computer_screenshot' as const, image_url: 'data:image/png;base64,cG5n' };
  const computer = new ComputerToolset({
    click: unexpected,
    double_click: unexpected,
    drag: unexpected,
    keypress: unexpected,
    move: unexpected,
    scroll: unexpected,
    type: unexpected,
    wait() {
      effects.push('wait');
    },
    screenshot() {
      effects.push('screenshot');
      return image;
    },
  });
  const browser = new BrowserToolset(
    {
      state: () => ({
        tabs: [{ id: 'one', title: 'Receipt', url: 'https://fixture.invalid/', active: true }],
      }),
      read_page() {
        effects.push('read');
        return 'receipt ready';
      },
    },
    { members: ['read_page'] },
  );
  const runner = new ResponsesToolRunner({ browser, computer });
  const bodies: { input: ResponsesRunnerCheckpoint['history'] }[] = [];
  let checkpoint: ResponsesRunnerCheckpoint | undefined;
  let resume = false;
  const client = new OpenAI({
    apiKey: 'synthetic-unused',
    maxRetries: 0,
    baseURL: 'http://fixture.invalid/v1',
    fetch: (_url, init) => {
      assert.ok(init?.body);
      bodies.push(JSON.parse(String(init.body)));
      const output = resume
        ? [
            {
              type: 'message',
              id: 'msg_one',
              status: 'completed',
              role: 'assistant',
              phase: 'final_answer',
              content: [{ type: 'output_text', text: 'complete', annotations: [] }],
            },
          ]
        : [
            {
              type: 'function_call',
              id: 'fc_read',
              call_id: 'read',
              name: 'browser_read_page',
              status: 'completed',
              arguments: '{"tab_id":null,"filter":"all"}',
            },
            {
              type: 'computer_call',
              id: 'cu_one',
              call_id: 'native_one',
              status: 'completed',
              actions: [{ type: 'wait' }],
            },
          ];
      return Promise.resolve(
        Response.json({
          id: `resp_${bodies.length}`,
          object: 'response',
          created_at: 0,
          model: '',
          status: 'completed',
          output,
        }),
      );
    },
  });
  const save = (value: ResponsesRunnerCheckpoint) => {
    checkpoint = value;
    // The recorder has committed a resumable boundary before losing its acknowledgement.
    if (!resume && value.phase === 'boundary' && value.returned_call_ids.length) {
      throw new Error('Synthetic lost acknowledgement');
    }
  };
  const params = { model: '', input: 'Process the receipt', store: false };
  await assert.rejects(
    runner.run(client, params, { maxSteps: 3, ledger: { runId: 'package-smoke', save } }),
    ResponsesToolRunnerError,
  );
  assert.equal(bodies.length, 1);
  assert.ok(checkpoint);
  assert.equal(checkpoint.phase, 'boundary');
  assert.deepEqual(checkpoint.returned_call_ids, ['read', 'native_one']);
  assert.deepEqual(effects, ['read', 'wait', 'screenshot']);
  const previous = checkpoint;
  resume = true;
  const fresh = [{ role: 'user' as const, content: [{ type: 'input_text' as const, text: 'Continue' }] }];
  const final = await runner.run(
    client,
    { ...params, input: fresh },
    {
      ledger: { runId: 'package-smoke', save, resumeFrom: previous },
    },
  );
  assert.equal(final.output_text, 'complete');
  assert.equal(bodies.length, 2);
  assert.ok(bodies[1]);
  assert.deepEqual(bodies[1].input, [...previous.history, ...fresh]);
  const returned = bodies[1].input.filter((item) => item.type?.endsWith('_call_output'));
  assert.equal(returned.length, 2);
  const [read, screenshot] = returned;
  assert.ok(read?.type === 'function_call_output' && screenshot?.type === 'computer_call_output');
  assert.equal(read.call_id, 'read');
  assert.equal(screenshot.call_id, 'native_one');
  assert.ok(Array.isArray(read.output) && read.output[0]?.type === 'input_text');
  assert.equal(JSON.parse(read.output[0].text).result, 'receipt ready');
  assert.deepEqual(screenshot.output, image);
  assert.deepEqual(effects, ['read', 'wait', 'screenshot']);
  console.log(`Installed computer-use smoke ${mode}: PASS`);
}

await main();
