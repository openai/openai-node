import assert from 'node:assert/strict';
import { text } from 'node:stream/consumers';
import { test, before } from 'node:test';
import { runExample, requireEnvironment, startExample } from '../../scripts/example-process.mts';

const directory = new URL('.', import.meta.url);
before(() => requireEnvironment('OPENAI_API_KEY'));

test('structured-outputs produces its expected live result', async () => {
  await runExample(directory, 'structured-outputs', [/answer:.*(?:-29\s*\/\s*8|-3\.625)/u]);
});

test('structured-outputs-tools produces its expected live result', async () => {
  await runExample(directory, 'structured-outputs-tools', [/orders/u, /query/u]);
});

test('streaming-tools produces its expected live result', async () => {
  await runExample(directory, 'streaming-tools', [/response.completed/u, /query/u]);
});

test('stream produces its expected live result', async () => {
  await runExample(directory, 'stream', [/response.completed/u]);
});

test('stream_background produces its expected live result', async () => {
  await runExample(directory, 'stream_background', [
    /^(?:Completed on the initial stream\.|Interrupted\. Continuing\.\.\.)\r?\nresponse\.completed$/mu,
  ]);
});

test('manual-conversation-state reports removal only when the API confirms it', async () => {
  // Observe the real response without changing the command, the client, or either request.
  const observer = new URL('observe-removal.ts', directory);
  const example = startExample(directory, 'manual-conversation-state', [], {
    env: { NODE_OPTIONS: `${process.env['NODE_OPTIONS'] ?? ''} --import=${observer.href}` },
  });
  example.child.stdin.end();
  const [output, warnings] = await Promise.all([example.wait(), text(example.child.stderr)]);
  assert.ok(/^Second turn returned Python code about primes\.\s*$/u.test(output), 'Expected a prime checker');
  assert.ok(
    warnings === 'no removal reported\n' ||
      warnings === 'The API removed at least one reasoning item from the second request.\nremoval reported\n',
    'Expected exactly one warning if the second response reported removed reasoning',
  );
});

test('websocket produces its expected live result', async () => {
  await runExample(
    directory,
    'websocket',
    [/Assistant:/u, /tool_output/u, /get_sku_inventory/u, /get_supplier_eta/u, /get_quality_alerts/u],
    ['--show-tool-io'],
  );
});

test('websocket-session produces its expected live result', async () => {
  await runExample(directory, 'websocket-session', [/Completed two Responses turns/u]);
});

test('multi-agent-streaming produces its expected live result', async () => {
  await runExample(directory, 'multi-agent-streaming', [/Coordinator:/u, /Agent:/u, /Alpha/u, /Beta/u]);
});

test('multi-agent-websocket produces its expected live result', async () => {
  await runExample(directory, 'multi-agent-websocket', [/Coordinator:/u, /Agent:/u, /Alpha/u, /Beta/u]);
});
