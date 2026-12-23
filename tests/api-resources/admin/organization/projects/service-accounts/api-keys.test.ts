// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import OpenAI from 'openai';

const client = new OpenAI({
  apiKey: 'My API Key',
  adminAPIKey: 'My Admin API Key',
  baseURL: process.env['TEST_API_BASE_URL'] ?? 'http://127.0.0.1:4010',
});

describe('resource apiKeys', () => {
  test('create: only required params', async () => {
    const responsePromise = client.admin.organization.projects.serviceAccounts.apiKeys.create(
      'service_account_id',
      { project_id: 'project_id' },
    );
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('create: required and optional params', async () => {
    await client.admin.organization.projects.serviceAccounts.apiKeys.create('service_account_id', {
      project_id: 'project_id',
      expires_in_seconds: 1,
      name: 'name',
      scopes: ['string'],
      spend_limit: {
        currency: 'USD',
        interval: 'month',
        threshold_amount: 1,
      },
    });
  });
});
