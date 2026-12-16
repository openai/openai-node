import { test, before } from 'node:test';
import { runExample, requireEnvironment } from '../../scripts/example-process.mts';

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
  await runExample(directory, 'stream_background', [/Interrupted. Continuing.../u, /response.completed/u]);
});

test('manual-conversation-state produces its expected live result', async () => {
  await runExample(directory, 'manual-conversation-state', [
    /^Second turn returned Python code about primes\.\s*$/u,
  ]);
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
