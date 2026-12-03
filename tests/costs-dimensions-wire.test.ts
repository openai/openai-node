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
                token_type: 'input_cache_write_30m',
              },
              { object: 'organization.costs.result', model: null, token_type: null },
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
  expect(populated?.model).toBe('distinct-billed-model');
  expect(populated?.token_type).toBe('input_cache_write_30m');
  expect(explicitNull?.model).toBeNull();
  expect(explicitNull?.token_type).toBeNull();
  expect(omitted).not.toHaveProperty('model');
  expect(omitted).not.toHaveProperty('token_type');
});
