import { describe, expect, test, vi } from 'vitest';
import OpenAI from 'openai';
import type {
  UsageCompletionsParams,
  UsageCompletionsResponse,
  UsageCostsParams,
  UsageCostsResponse,
} from 'openai/resources/admin/organization/usage';

const windows = ['2h', '8h', 'unlabeled', null, undefined] as const;
const lineItems: [string, string] = ['batch model, input_tokens', 'batch model, output_tokens'];
const completionsGroups: NonNullable<UsageCompletionsParams['group_by']> = ['model', 'completion_window'];
const costsGroups: NonNullable<UsageCostsParams['group_by']> = ['line_item', 'completion_window'];

const completions: UsageCompletionsResponse = {
  object: 'page',
  has_more: true,
  next_page: 'cursor+with/slash=',
  data: [
    {
      object: 'bucket',
      start_time: 0,
      end_time: 86_400,
      results: windows.map((window, index) => ({
        object: 'organization.usage.completions.result',
        input_tokens: (index + 1) * 100,
        output_tokens: (index + 1) * 10,
        num_model_requests: index + 1,
        model: 'batch-model',
        batch: true,
        ...(window === undefined ? {} : { completion_window: window }),
      })),
    },
  ],
};
const costs: UsageCostsResponse = {
  object: 'page',
  has_more: true,
  next_page: 'cursor+with/slash=',
  data: [
    {
      object: 'bucket',
      start_time: 0,
      end_time: 86_400,
      results: windows.map((window, index) => ({
        object: 'organization.costs.result',
        amount: { value: index + 1, currency: 'usd' },
        line_item: lineItems[0],
        model: 'billed-batch-model',
        token_type: 'input_cache_write_30m',
        ...(window === undefined ? {} : { completion_window: window }),
      })),
    },
  ],
};

describe('completion window reporting', () => {
  test.each(['completions', 'costs'] as const)('%s preserves grouping, rows and cursor', async (endpoint) => {
    const groups = endpoint === 'completions' ? completionsGroups : costsGroups;
    const fixture = endpoint === 'completions' ? completions : costs;
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init): Promise<Response> => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      expect(request.method).toBe('GET');
      expect(url.pathname).toBe(
        endpoint === 'completions' ? '/organization/usage/completions' : '/organization/costs',
      );
      expect(url.searchParams.get('start_time')).toBe('0');
      expect(url.searchParams.getAll('group_by[]')).toEqual(groups);
      expect(url.searchParams.getAll('project_ids[]')).toEqual(['proj_synthetic']);
      expect(url.searchParams.getAll('api_key_ids[]')).toEqual(['key_synthetic']);
      if (endpoint === 'costs') {
        expect(url.searchParams.getAll('line_items[]')).toEqual(lineItems);
      } else {
        expect(url.searchParams.get('batch')).toBe('true');
        expect(url.searchParams.getAll('models[]')).toEqual(['batch-model']);
      }
      expect(url.searchParams.get('page')).toBe(fetch.mock.calls.length === 1 ? null : fixture.next_page);
      return Response.json(
        fetch.mock.calls.length === 1
          ? fixture
          : { object: 'page', has_more: false, next_page: null, data: [] },
      );
    });
    const client = new OpenAI({
      apiKey: 'synthetic-project-key',
      adminAPIKey: 'synthetic-admin-key',
      baseURL: 'https://example.invalid',
      maxRetries: 0,
      fetch,
    });
    const shared = { start_time: 0, project_ids: ['proj_synthetic'], api_key_ids: ['key_synthetic'] };
    const completionParams: UsageCompletionsParams = {
      ...shared,
      group_by: completionsGroups,
      batch: true,
      models: ['batch-model'],
    };
    const costsParams: UsageCostsParams = { ...shared, group_by: costsGroups, line_items: lineItems };
    const page =
      endpoint === 'completions'
        ? await client.admin.organization.usage.completions(completionParams)
        : await client.admin.organization.usage.costs(costsParams);
    expect(page.has_more).toBe(true);
    expect(page.next_page).toBe('cursor+with/slash=');
    const rows = page.data.flatMap((bucket) => bucket.results);
    expect(rows).toHaveLength(5);
    let total = 0;
    for (const [index, row] of rows.entries()) {
      if (row.object === 'organization.usage.completions.result') {
        const typed: UsageCompletionsResponse.Data.OrganizationUsageCompletionsResult = row;
        const window: string | null | undefined = typed.completion_window;
        expect(window).toBe(windows[index]);
        expect(typed.model).toBe('batch-model');
        expect(typed.batch).toBe(true);
        total += typed.input_tokens;
      } else if (row.object === 'organization.costs.result') {
        const typed: UsageCostsResponse.Data.OrganizationCostsResult = row;
        const window: string | null | undefined = typed.completion_window;
        expect(window).toBe(windows[index]);
        expect(typed.model).toBe('billed-batch-model');
        expect(typed.token_type).toBe('input_cache_write_30m');
        expect(typed.line_item).toBe(lineItems[0]);
        total += typed.amount?.value ?? 0;
      } else {
        throw new Error('Unexpected public result discriminator');
      }
      if (windows[index] === undefined) {
        expect(row).not.toHaveProperty('completion_window');
      } else {
        expect(row).toHaveProperty('completion_window', windows[index]);
      }
    }
    expect(total).toBe(endpoint === 'completions' ? 1500 : 15);
    if (page.next_page === null) {
      throw new Error('Missing public next_page cursor');
    }
    const next =
      endpoint === 'completions'
        ? await client.admin.organization.usage.completions({ ...completionParams, page: page.next_page })
        : await client.admin.organization.usage.costs({ ...costsParams, page: page.next_page });
    expect(next.data).toEqual([]);
    expect(next.has_more).toBe(false);
    expect(next.next_page).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
