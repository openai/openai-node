import { expect, test } from 'vitest';
import OpenAI from '../src';
import type { UsageCostsResponse } from '../src/resources/admin/organization/usage';

test('Costs exposes the new dimensions and preserves null and omission', async () => {
  const client = new OpenAI({
    adminAPIKey: 'test-admin-key',
    baseURL: 'http://local.invalid',
    fetch: async (input) => {
      const url = new URL(String(input));
      expect(url.pathname).toBe('/organization/costs');
      expect(url.searchParams.get('start_time')).toBe('1795651200');
      return Response.json({
        object: 'page',
        data: [
          {
            object: 'bucket',
            start_time: 1_795_651_200,
            end_time: 1_795_737_600,
            results: [
              {
                object: 'organization.costs.result',
                model: 'distinct-billed-model',
                model_family: 'example-family',
                token_type: 'input_cache_write_30m',
              },
              { object: 'organization.costs.result', model: null, model_family: null, token_type: null },
              { object: 'organization.costs.result' },
            ],
          },
        ],
        has_more: false,
        next_page: null,
      });
    },
  });
  const page: UsageCostsResponse = await client.admin.organization.usage.costs({ start_time: 1_795_651_200 });
  const results = page.data[0]?.results ?? [];
  const costs = results.filter((row) => row.object === 'organization.costs.result');
  const [populated, explicitNull, omitted] = costs;
  expect(populated?.model_family).toBe('example-family');
  expect(explicitNull?.model_family).toBeNull();
  expect(omitted).not.toHaveProperty('model_family');
  expect(populated?.model).toBe('distinct-billed-model');
  expect(populated?.token_type).toBe('input_cache_write_30m');
  expect(explicitNull?.model).toBeNull();
  expect(explicitNull?.token_type).toBeNull();
  expect(omitted).not.toHaveProperty('model');
  expect(omitted).not.toHaveProperty('token_type');
});

test('Costs rejects empty family filters before dispatch and preserves scalar and array encoding', async () => {
  const queries: URLSearchParams[] = [];
  const client = new OpenAI({
    adminAPIKey: 'test-admin-key',
    baseURL: 'https://example.test',
    fetch: async (input) => {
      queries.push(new URL(String(input)).searchParams);
      return Response.json({ object: 'page', data: [], has_more: false });
    },
  });
  const { usage } = client.admin.organization;
  expect(() => usage.costs({ start_time: 0, model_families: [] })).toThrow(/model_families/u);
  expect(queries).toHaveLength(0);
  await usage.costs({ start_time: 0 });
  await usage.costs({ start_time: 0, model_families: 'a' });
  await usage.costs({ start_time: 0, model_families: ['a', 'b'] });
  expect(queries).toHaveLength(3);
  expect(queries[0]?.has('model_families')).toBe(false);
  expect(queries[0]?.has('model_families[]')).toBe(false);
  expect(queries[1]?.getAll('model_families')).toEqual(['a']);
  expect(queries[2]?.getAll('model_families[]')).toEqual(['a', 'b']);
});
