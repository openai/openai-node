import { test } from 'node:test';
import { runExample, requireEnvironment } from '../../scripts/example-process.mts';

const directory = new URL('.', import.meta.url);
test('node produces its expected live result', async () => {
  requireEnvironment('OPENAI_API_KEY', 'OPENAI_MTLS_CERT_PATH', 'OPENAI_MTLS_KEY_PATH');
  await runExample(directory, 'node', [/succeeded; received [1-9]\d* models/u]);
});

test('bun produces its expected live result', async () => {
  requireEnvironment('OPENAI_API_KEY', 'OPENAI_MTLS_CERT_PATH', 'OPENAI_MTLS_KEY_PATH');
  await runExample(directory, 'bun', [/succeeded; received [1-9]\d* models/u]);
});

test('deno produces its expected live result', async () => {
  requireEnvironment('OPENAI_API_KEY', 'OPENAI_MTLS_CERT_PATH', 'OPENAI_MTLS_KEY_PATH');
  await runExample(directory, 'deno', [/succeeded; received [1-9]\d* models/u]);
});

test('x509-workload-identity produces its expected live result', async () => {
  await runExample(directory, 'x509-workload-identity', [/succeeded; received [1-9]\d* models/u]);
});
