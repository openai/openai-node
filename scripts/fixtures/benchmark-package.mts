// Copied beside the extracted package so bare imports exercise the published export map.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

import type * as SDK from 'openai';

const require = createRequire(import.meta.url);
const [format] = process.argv.slice(2);
assert.ok(format === 'cjs' || format === 'esm');

function retainedMemory() {
  assert.ok(globalThis.gc);
  globalThis.gc();
  return process.memoryUsage();
}

const before = retainedMemory();
const start = performance.now();
const sdk: typeof SDK = format === 'cjs' ? require('openai') : await import('openai');
const loaded = performance.now();

function createClient() {
  return new sdk.OpenAI({
    apiKey: 'benchmark-only',
    baseURL: 'https://benchmark.invalid/v1',
    maxRetries: 0,
    fetch: () => Promise.resolve(Response.json({ id: 'resp_benchmark', object: 'response', output: [] })),
  });
}

const client = createClient();
const constructed = performance.now();
const response = await client.responses.create({ model: 'fixture', input: 'hello' });
const finished = performance.now();
assert.equal(response.id, 'resp_benchmark');

const after = retainedMemory();
const clients = Array.from({ length: 1000 }, createClient);
const batch = retainedMemory();
// Keep the first client and the whole batch reachable across both collections.
assert.ok(client !== clients.at(-1));

console.log(
  JSON.stringify({
    loadMs: loaded - start,
    constructMs: constructed - loaded,
    firstRequestMs: finished - constructed,
    totalMs: finished - start,
    heapDeltaBytes: after.heapUsed - before.heapUsed,
    rssDeltaBytes: after.rss - before.rss,
    heapBytesPerClient: (batch.heapUsed - after.heapUsed) / clients.length,
    ...(format === 'cjs' && { cachedModules: Object.keys(require.cache).length }),
  }),
);
