import { expect, test, vi } from 'vitest';
import OpenAI from 'openai';
import { APIConnectionError } from 'openai/error';

for (const fields of [
  { updated_at: 1_744_200_712, signing_secret_hint: '…3841' },
  { updated_at: null, signing_secret_hint: null },
]) {
  test(`organization webhook preserves nullable response fields (${fields.updated_at})`, async () => {
    const input = {
      event_types: ['safety.warning_issued'],
      name: 'example',
      url: 'https://receiver.example/hook',
    };
    const endpoint = {
      ...input,
      ...fields,
      id: 'whe_test',
      object: 'webhook_endpoint',
      created_at: 1_744_100_000,
    };
    const path = 'https://example.test/v1/organization/webhook_endpoints';
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const request = new Request(url, init);
      if (request.method === 'POST') {
        expect(request.url).toBe(path);
        return Response.json({ ...endpoint, signing_secret: 'synthetic-only' });
      }
      expect(request.method).toBe('GET');
      expect(request.url).toBe(`${path}/whe_test`);
      return Response.json(endpoint);
    });
    const client = new OpenAI({
      apiKey: 'synthetic-project',
      adminAPIKey: 'synthetic-admin',
      baseURL: 'https://example.test/v1',
      maxRetries: 0,
      fetch,
    });
    const { webhooks } = client.admin.organization;
    const retrieved = await webhooks.retrieve('whe_test');
    const created = await webhooks.create(input);
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const result of [retrieved, created]) {
      expect(result.updated_at).toBe(fields.updated_at);
      expect(result.signing_secret_hint).toBe(fields.signing_secret_hint);
    }
  });
}

for (const operation of ['create', 'rotateSecret', 'test'] as const) {
  test.each([
    ['omitted', 1],
    ['undefined', 1],
    ['explicit', 2],
  ] as const)(`organization webhook ${operation} retries with %s count`, async (mode, attempts) => {
    const fetch = vi.fn(async () => {
      throw new TypeError('Response lost');
    });
    const client = new OpenAI({
      apiKey: 'synthetic-project',
      adminAPIKey: 'synthetic-admin',
      maxRetries: 2,
      fetch,
    });
    const options = mode === 'explicit' ? { maxRetries: 1 } : {};
    if (mode === 'undefined') {
      // JavaScript wrappers may forward the key even when a value was never supplied.
      Reflect.set(options, 'maxRetries', undefined);
    }
    const { webhooks } = client.admin.organization;
    const event = 'safety.warning_issued';
    const call = {
      create: () =>
        webhooks.create(
          { name: 'example', url: 'https://receiver.example/hook', event_types: [event] },
          options,
        ),
      rotateSecret: () => webhooks.rotateSecret('whe_test', {}, options),
      test: () => webhooks.test('whe_test', { event_type: event }, options),
    };
    await expect(call[operation]()).rejects.toBeInstanceOf(APIConnectionError);
    expect(fetch).toHaveBeenCalledTimes(attempts);
  });
}
