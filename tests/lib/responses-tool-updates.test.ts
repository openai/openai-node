import OpenAI from 'openai';
import { toResponseInputItems } from 'openai/lib/responses/ResponseInputItems';
import { expect, test } from 'vitest';

test('tool updates preserve omitted, null and false fields through readback and compaction', async () => {
  const input = [
    {
      type: 'configuration_update',
      id: 'cnfu_add',
      tools: { add: [{ definition: { type: 'function', name: 'lookup' } }] },
    },
    {
      type: 'configuration_update',
      id: 'cnfu_replace',
      tools: {
        replace: [
          {
            definition: {
              type: 'function',
              name: 'lookup',
              strict: false,
              parameters: null,
              description: null,
              output_schema: null,
              allowed_callers: null,
            },
          },
          {
            definition: {
              type: 'mcp',
              server_label: 'books',
              server_url: 'https://example.invalid/mcp',
              allowed_callers: null,
              allowed_tools: null,
              headers: null,
              require_approval: null,
            },
          },
          {
            definition: {
              type: 'code_interpreter',
              allowed_callers: null,
              container: { type: 'auto', memory_limit: null },
            },
          },
          { definition: { type: 'image_generation', input_fidelity: null, svg: { reasoning: null } } },
        ],
      },
    },
    {
      type: 'configuration_update',
      id: 'cnfu_definitions',
      tools: {
        replace: [
          {
            definition: {
              type: 'function',
              name: 'lookup',
              description: 'Find a book',
              allowed_callers: ['direct'],
              parameters: { type: 'object', properties: {} },
              output_schema: { type: 'string' },
              strict: true,
            },
          },
          {
            definition: {
              type: 'mcp',
              server_label: 'books',
              server_url: 'https://example.invalid/mcp',
              allowed_callers: ['direct'],
              allowed_tools: ['search'],
              headers: { 'X-Catalog': 'public' },
              require_approval: 'always',
            },
          },
          {
            definition: {
              type: 'code_interpreter',
              allowed_callers: ['direct'],
              container: { type: 'auto', memory_limit: '4g' },
            },
          },
          {
            definition: {
              type: 'image_generation',
              input_fidelity: 'high',
              svg: { reasoning: { effort: 'low' } },
            },
          },
        ],
      },
    },
    { type: 'configuration_update', id: 'cnfu_clear', tools: { replace: [] } },
  ] satisfies OpenAI.Responses.ResponseInput;
  const expected = structuredClone(input);
  const sent: unknown[] = [];
  const client = new OpenAI({
    apiKey: 'synthetic-test-key',
    fetch: async (url, init) => {
      const request = new Request(url, init);
      const { pathname } = new URL(request.url);
      if (pathname.endsWith('/input_items')) {
        return Response.json({ object: 'list', data: input, has_more: false });
      }
      sent.push(await request.json());
      if (pathname.endsWith('/compact')) {
        return Response.json({ id: 'cmp_test', object: 'response.compaction', output: input });
      }
      return Response.json({ id: 'resp_test', object: 'response', status: 'completed', output: [] });
    },
  });
  const created = await client.responses.create({ model: 'test', input });
  const stored = await client.responses.inputItems.list(created.id);
  expect(stored.data).toStrictEqual(expected);
  const compacted = await client.responses.compact({ model: 'test', input });
  expect(compacted.output).toStrictEqual(expected);
  await client.responses.create({ model: 'test', input: toResponseInputItems(compacted.output) });
  const beta = await client.beta.responses.compact({ model: 'test', input });
  expect(beta.output).toStrictEqual(expected);
  const items = beta.output.map((item) => {
    if (
      item.type === 'agent_message' ||
      item.type === 'multi_agent_call' ||
      item.type === 'multi_agent_call_output'
    ) {
      throw new Error('Use the original agent inputs.');
    }
    return item;
  });
  await client.beta.responses.create({ model: 'test', input: toResponseInputItems(items) });
  expect(sent).toHaveLength(5);
  for (const body of sent) {
    expect(body).toStrictEqual({ model: 'test', input: expected });
  }
});
