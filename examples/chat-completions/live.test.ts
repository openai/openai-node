import assert from 'node:assert/strict';
import { test, before } from 'node:test';
import {
  runExample,
  requireEnvironment,
  startExample,
  waitForOutput,
} from '../../scripts/example-process.mts';

const directory = new URL('.', import.meta.url);
before(() => requireEnvironment('OPENAI_API_KEY'));

test('demo produces its expected live result', async () => {
  await runExample(directory, 'demo', [/This is a test\s+This is a test/u]);
});

test('stream produces its expected live result', async () => {
  await runExample(directory, 'stream', [/chat.completion/u, /finish_reason/u]);
});

test('types produces its expected live result', async () => {
  await runExample(directory, 'types', [/test/u]);
});

test('chat-params-types produces its expected live result', async () => {
  await runExample(directory, 'chat-params-types', [/test/u]);
});

test('logprobs produces its expected live result', async () => {
  await runExample(directory, 'logprobs', [/logprob:/u, /token:/u]);
});

test('parsing produces its expected live result', async () => {
  await runExample(directory, 'parsing', [/answer:.*(?:-29\s*\/\s*8|-3\.625)/u]);
});

test('parsing-stream produces its expected live result', async () => {
  await runExample(directory, 'parsing-stream', [/answer:.*(?:-29\s*\/\s*8|-3\.625)/u]);
});

test('parsing-tools produces its expected live result', async () => {
  await runExample(directory, 'parsing-tools', [/orders/u]);
});

test('parsing-tools-stream produces its expected live result', async () => {
  await runExample(directory, 'parsing-tools-stream', [/get_weather/u, /final completion:/u]);
});

test('parsing-run-tools produces its expected live result', async () => {
  await runExample(directory, 'parsing-run-tools', [/parsed function arguments:/u]);
});

test('ui-generation produces a single form with two fields and a button', async () => {
  const example = startExample(directory, 'ui-generation');
  example.child.stdin.end();
  const output = await example.wait();
  assert.equal(output.match(/type: 'form'/gu)?.length, 1);
  assert.equal(output.match(/type: 'field'/gu)?.length, 2);
  assert.equal(output.match(/type: 'button'/gu)?.length, 1);
  assert.equal(output.match(/children:/gu)?.length, 1, 'Only the form should have children');
  assert.ok(output.includes('attributes:'));
});

for (const script of [
  'function-call',
  'function-call-diy',
  'function-call-stream',
  'function-call-stream-raw',
]) {
  test(`${script} calls a catalog tool and recommends a different book`, async () => {
    await runExample(directory, script, [
      /Calling (?:search|list|get)\b/u,
      /(?:All the Light We Cannot See|Where the Crawdads Sing)/iu,
    ]);
  });
}

test('tool-calls-stream produces its expected live result', async () => {
  await runExample(directory, 'tool-calls-stream', [/(?:Mockingbird|Light We Cannot See|Crawdads)/u]);
});

test('tool-call-helpers produces its expected live result', async () => {
  await runExample(directory, 'tool-call-helpers', [/(?:Mockingbird|Light We Cannot See|Crawdads)/u]);
});

test('tool-call-helpers-zod produces its expected live result', async () => {
  await runExample(directory, 'tool-call-helpers-zod', [/(?:Mockingbird|Light We Cannot See|Crawdads)/u]);
});

// These servers and the consumer are real processes; upstream traffic goes to OpenAI.
test('Express proxy forwards a live stream to the documented browser-style consumer', async () => {
  const server = startExample(directory, 'stream-to-client-express');
  try {
    await waitForOutput(server, /Started HTTP/u);
    const startupOutput = server.output();
    await runExample(directory, 'stream-to-client-browser', [/dog/iu, /chat.completion/u]);
    assert.ok(server.output() === startupOutput, 'Express proxy must keep requests out of stdout');
  } finally {
    await server.close();
  }
});

test('raw proxy forwards live text', async () => {
  const server = startExample(directory, 'stream-to-client-raw');
  try {
    await waitForOutput(server, /Started HTTP/u);
    const startupOutput = server.output();
    const response = await fetch('http://127.0.0.1:3000', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'Reply with exactly: LIVE_STREAM_OK',
      signal: AbortSignal.timeout(120_000),
    });
    assert.equal(response.status, 200);
    const text = await response.text();
    assert.ok(text.includes('LIVE_STREAM_OK'), 'Raw proxy must forward model output');
    assert.ok(server.output() === startupOutput, 'Raw proxy must keep requests out of stdout');
  } finally {
    await server.close();
  }
});

test('Next-compatible Web API route streams a live response', async () => {
  await runExample(directory, 'stream-to-client-next', [/LIVE_NEXT_OK/u]);
});
