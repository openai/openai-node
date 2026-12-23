// Copied into an installed-package consumer by test-packed-package.ts.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import OpenAI from 'openai';
import { waitForTurnUsage } from 'openai/lib/beta/agents/turn-usage';

const require = createRequire(import.meta.url);

async function checkHeaders(Client: typeof OpenAI, wait: typeof waitForTurnUsage) {
  const turn: Parameters<typeof wait>[1] = {
    id: 'turn_test',
    session_id: 'session_test',
    usage: null,
    agent_id: 'agent_test',
    object: 'agent.session.turn',
    started_at: 0,
    created_at: 0,
    completed_at: 1,
    status: 'completed',
    subagent_id: null,
    error: null,
  };
  const headers = {
    authorization: 'Bearer synthetic-override',
    'OpenAI-Project': 'project_override',
    'openai-organization': null,
    'x-application': 'test',
  };
  const sent: Headers[] = [];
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
  assert.ok(usage);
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

const CommonJSClient: typeof OpenAI = require('openai');
const commonJSUsage: {
  waitForTurnUsage: typeof waitForTurnUsage;
} = require('openai/lib/beta/agents/turn-usage');
await checkHeaders(CommonJSClient, waitForTurnUsage);
await checkHeaders(OpenAI, commonJSUsage.waitForTurnUsage);
