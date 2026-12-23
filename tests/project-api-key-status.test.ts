import { expect, test, vi } from 'vitest';

import OpenAI from 'openai';

test('project API key queries and status metadata use their public SDK fields', async () => {
  const key = { id: 'key_test', object: 'organization.project.api_key' };
  const populated = { ...key, status: 'inactive', deleted_at: 1_711_888_017 };
  const explicitNull = { ...key, status: 'active', deleted_at: null };
  const retrievePath = '/organization/projects/proj_test/api_keys/key_test';
  const listPath = '/organization/projects/proj_test/api_keys';
  const responses = [
    { path: retrievePath, query: '?include_disabled=true', body: populated },
    { path: retrievePath, query: '?include_disabled=false', body: explicitNull },
    { path: retrievePath, query: '', body: key },
    {
      path: listPath,
      query: '?status=inactive',
      body: { object: 'list', data: [populated], has_more: false },
    },
  ];
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const request = new Request(input, init);
    const response = responses.shift();
    expect(response).toBeDefined();
    expect(request.method).toBe('GET');
    expect(new URL(request.url).pathname).toBe(response?.path);
    expect(new URL(request.url).search).toBe(response?.query);
    expect(request.headers.get('authorization')).toBe('Bearer synthetic-admin-key');
    return Response.json(response?.body);
  });
  const client = new OpenAI({
    apiKey: 'synthetic-key',
    adminAPIKey: 'synthetic-admin-key',
    baseURL: 'https://example.invalid',
    fetch,
    maxRetries: 0,
  });
  const keys = client.admin.organization.projects.apiKeys;
  expect(await keys.retrieve('key_test', { project_id: 'proj_test', include_disabled: true })).toMatchObject(
    populated,
  );
  const explicit = await keys.retrieve('key_test', { project_id: 'proj_test', include_disabled: false });
  expect(explicit.status).toBe('active');
  expect(explicit.deleted_at).toBeNull();
  const omitted = await keys.retrieve('key_test', { project_id: 'proj_test' });
  expect(omitted).not.toHaveProperty('status');
  expect(omitted).not.toHaveProperty('deleted_at');
  const page = await keys.list('proj_test', { status: 'inactive' });
  expect(page.data[0]).toMatchObject(populated);
  expect(responses).toHaveLength(0);
});
