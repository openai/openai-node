import { expect, test, vi } from 'vitest';

import OpenAI from 'openai';

test('lists and retrieves populated, null, and omitted subagent token usage', async () => {
  const subagent = {
    object: 'agent.session.subagent',
    session_id: 'session_test',
    parent_agent_id: 'parent_test',
    status: 'active',
    opened_at: 42,
    name: null,
    instructions: null,
    closed_at: null,
  };
  const usage = {
    input_tokens: 97,
    input_tokens_details: { cached_tokens: 13 },
    output_tokens: 31,
    output_tokens_details: { reasoning_tokens: 7 },
    total_tokens: 128,
  };
  const data = [
    { ...subagent, id: 'sub_populated', usage },
    { ...subagent, id: 'sub_null', usage: null },
    { ...subagent, id: 'sub_omitted' },
  ];
  const path = '/agents/sessions/session_test/subagents';
  const responses = new Map<string, object>([
    ...data.map((body): [string, object] => [`${path}/${body.id}`, body]),
    [path, { object: 'list', data, first_id: 'sub_populated', last_id: 'sub_omitted', has_more: false }],
  ]);
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const request = new Request(input, init);
    const { pathname } = new URL(request.url);
    const response = responses.get(pathname);
    expect(response).toBeDefined();
    responses.delete(pathname);
    expect(request.method).toBe('GET');
    expect(request.headers.get('OpenAI-Beta')).toBe('agents=v1');
    return Response.json(response);
  });
  const client = new OpenAI({
    baseURL: 'https://example.invalid',
    apiKey: 'synthetic-key',
    fetch,
    maxRetries: 0,
  });
  const { subagents } = client.beta.agents.sessions;
  const retrieved = await Promise.all(
    data.map(({ id }) => subagents.retrieve(id, { session_id: 'session_test' })),
  );
  const { data: listed } = await subagents.list('session_test');
  for (const rows of [retrieved, listed]) {
    expect(rows[0]?.usage).toEqual(usage);
    expect(rows[1]?.usage).toBeNull();
    expect(rows[2]).not.toHaveProperty('usage');
  }
  expect(responses.size).toBe(0);
});
