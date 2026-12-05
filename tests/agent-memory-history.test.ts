import { expect, test } from 'vitest';
import OpenAI from '../src';

function agentsWithResponses(responses: Record<string, unknown>) {
  const pending = new Map(Object.entries(responses));
  return new OpenAI({
    apiKey: 'test-key',
    baseURL: 'https://example.test',
    maxRetries: 0,
    fetch: async (input) => {
      const { pathname, search } = new URL(String(input));
      const path = pathname + search;
      const body = pending.get(path);
      if (!pending.delete(path)) {
        throw new Error(`Unexpected request: ${path}`);
      }
      return Response.json(body);
    },
  }).beta.agents;
}

function storePages(path: string, data: unknown[]) {
  return {
    [path]: { object: 'page', data: [], next: 'resume', has_more: true },
    [`${path}?page=resume`]: { object: 'page', data, next: null, has_more: false },
  };
}

test.each(['memory', 'history'])(
  '%s stores continue past empty pages and preserve nullable fields',
  async (kind) => {
    const stores = [
      { id: 'named', created_at: 1, name: 'Research', metadata: { team: 'science' } },
      { id: 'unnamed', created_at: 2, name: null, metadata: null },
    ];
    const agents = agentsWithResponses(storePages(`/agents/${kind}_stores`, stores));
    const page = kind === 'memory' ? agents.memoryStores.list() : agents.historyStores.list();
    const fields = [];
    for await (const store of page) {
      fields.push([store.name, store.metadata]);
    }
    expect(fields).toEqual([
      ['Research', { team: 'science' }],
      [null, null],
    ]);
  },
);

test.each(['value', 'null', 'omitted alias'])('agent and history session tools preserve %s', async (mode) => {
  const memoryID = mode === 'value' ? 'mem_test' : null;
  const historyID = mode === 'value' ? 'hist_test' : null;
  const instructions = mode === 'value' ? 'Remember preferences' : null;
  const alias = mode === 'omitted alias' ? {} : { memory_store_id: memoryID };
  const agent = {
    tools: [
      { type: 'memory', store_id: memoryID, instructions, ...alias },
      { type: 'history', store_id: historyID },
    ],
  };
  const agents = agentsWithResponses({
    '/agents/agent_test': agent,
    ...storePages('/agents/history_stores/hist_test/sessions', [{ agent }]),
  });
  const saved = await agents.retrieve('agent_test');
  const sessions = await agents.historyStores.sessions.list('hist_test');
  expect(sessions.hasNextPage()).toBe(true);
  const next = await sessions.getNextPage();
  const [session] = next.data;
  for (const tools of [saved.tools, session?.agent.tools]) {
    const [memory, history] = tools ?? [];
    if (memory?.type !== 'memory' || history?.type !== 'history') {
      throw new Error('Expected memory and history tools');
    }
    expect(memory.store_id).toBe(memoryID);
    expect(memory.memory_store_id).toBe(mode === 'omitted alias' ? undefined : memoryID);
    expect(memory.instructions).toBe(instructions);
    expect(history.store_id).toBe(historyID);
  }
});

test('notes continue after the last note ID', async () => {
  const path = '/agents/memory_stores/mem_test/notes';
  const notes = ['a', 'b'].map((id) => ({ id, path: id, revision: 1, created_at: 1, updated_at: 1 }));
  const agents = agentsWithResponses({
    [path]: { object: 'list', data: notes, first_id: 'a', last_id: 'b', has_more: true },
    [`${path}?after=b`]: { object: 'list', data: [], first_id: null, last_id: null, has_more: false },
  });
  const page = await agents.memoryStores.notes.list('mem_test');
  expect(page.hasNextPage()).toBe(true);
  const next = await page.getNextPage();
  expect(next.hasNextPage()).toBe(false);
});
