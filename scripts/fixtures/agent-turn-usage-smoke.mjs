// Copied into an installed-package consumer by test-packed-package.ts.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
// oxlint-disable-next-line no-restricted-imports -- Exercise the installed package's ESM client.
import OpenAI from 'openai';
// oxlint-disable-next-line no-restricted-imports -- Exercise the installed package's ESM helper.
import { waitForTurnUsage } from 'openai/lib/beta/agents/turn-usage';

const require = createRequire(import.meta.url);

async function checkHeaders(Client, wait) {
  const turn = { id: 'turn_test', session_id: 'session_test', usage: null };
  const headers = {
    authorization: 'Bearer synthetic-override',
    'OpenAI-Project': 'project_override',
    'openai-organization': null,
    'x-application': 'test',
  };
  const sent = [];
  const client = new Client({
    apiKey: 'synthetic-default',
    organization: 'org_default',
    project: 'project_default',
    maxRetries: 0,
    fetch: (url, init) => {
      sent.push(new Request(url, init).headers);
      headers['x-application'] = 'changed after the first request';
      return Promise.resolve(
        Response.json({ ...turn, usage: sent.length === 1 ? null : { total_tokens: 12 } }),
      );
    },
  });
  const usage = await wait(client, turn, { headers, pollIntervalMs: 1, maxAttempts: 2 });
  assert.equal(usage.total_tokens, 12);
  assert.equal(sent.length, 2);
  for (const actual of sent) {
    assert.equal(actual.get('authorization'), 'Bearer synthetic-override');
    assert.equal(actual.get('openai-project'), 'project_override');
    assert.equal(actual.get('openai-organization'), null);
    assert.equal(actual.get('x-application'), 'test');
    assert.equal(actual.has('values'), false);
    assert.equal(actual.has('nulls'), false);
  }
}

await checkHeaders(require('openai'), waitForTurnUsage);
await checkHeaders(OpenAI, require('openai/lib/beta/agents/turn-usage').waitForTurnUsage);
