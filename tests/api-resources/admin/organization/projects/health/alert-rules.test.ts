// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import OpenAI from 'openai';

const client = new OpenAI({
  apiKey: 'My API Key',
  adminAPIKey: 'My Admin API Key',
  baseURL: process.env['TEST_API_BASE_URL'] ?? 'http://127.0.0.1:4010',
});

describe('resource alertRules', () => {
  test('create: only required params', async () => {
    const responsePromise = client.admin.organization.projects.health.alertRules.create('x', {
      condition: {
        threshold: 0,
        type: 'error_rate',
        window_seconds: 300,
      },
      name: 'x',
    });
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('create: required and optional params', async () => {
    await client.admin.organization.projects.health.alertRules.create('x', {
      condition: {
        threshold: 0,
        type: 'error_rate',
        window_seconds: 300,
        status_class: 'all',
        status_codes: [486],
      },
      name: 'x',
      enabled: true,
      filters: {
        models: ['string'],
        observability_tags: ['360'],
        project_ids: ['string'],
        service_tiers: ['default'],
      },
      notifications: {
        email: {
          addresses: ['xxx'],
          enabled: true,
          org_owners: true,
          project_owners: true,
        },
        webhook: { enabled: true },
      },
    });
  });

  test('retrieve: only required params', async () => {
    const responsePromise = client.admin.organization.projects.health.alertRules.retrieve(
      'alertrule_ecc2efdd09bd231a9ad9bd2aada37aa7',
      { project_id: 'x' },
    );
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('retrieve: required and optional params', async () => {
    await client.admin.organization.projects.health.alertRules.retrieve(
      'alertrule_ecc2efdd09bd231a9ad9bd2aada37aa7',
      { project_id: 'x' },
    );
  });

  test('update: only required params', async () => {
    const responsePromise = client.admin.organization.projects.health.alertRules.update(
      'alertrule_ecc2efdd09bd231a9ad9bd2aada37aa7',
      { project_id: 'x', expected_version: 1 },
    );
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('update: required and optional params', async () => {
    await client.admin.organization.projects.health.alertRules.update(
      'alertrule_ecc2efdd09bd231a9ad9bd2aada37aa7',
      {
        project_id: 'x',
        expected_version: 1,
        condition: {
          threshold: 0,
          type: 'error_rate',
          window_seconds: 300,
          status_class: 'all',
          status_codes: [486],
        },
        enabled: true,
        filters: {
          models: ['string'],
          observability_tags: ['360'],
          project_ids: ['string'],
          service_tiers: ['default'],
        },
        name: 'x',
        notifications: {
          email: {
            addresses: ['xxx'],
            enabled: true,
            org_owners: true,
            project_owners: true,
          },
          webhook: { enabled: true },
        },
      },
    );
  });

  test('list', async () => {
    const responsePromise = client.admin.organization.projects.health.alertRules.list('x');
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('list: request options and params are passed correctly', async () => {
    // ensure the request options are being passed correctly by passing an invalid HTTP method in order to cause an error
    await expect(
      client.admin.organization.projects.health.alertRules.list(
        'x',
        {
          enabled: true,
          limit: 1,
          page: 'page',
          type: 'error_rate',
        },
        { path: '/_stainless_unknown_path' },
      ),
    ).rejects.toThrow(OpenAI.NotFoundError);
  });

  test('delete: only required params', async () => {
    const responsePromise = client.admin.organization.projects.health.alertRules.delete(
      'alertrule_ecc2efdd09bd231a9ad9bd2aada37aa7',
      { project_id: 'x', expected_version: 1 },
    );
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('delete: required and optional params', async () => {
    await client.admin.organization.projects.health.alertRules.delete(
      'alertrule_ecc2efdd09bd231a9ad9bd2aada37aa7',
      { project_id: 'x', expected_version: 1 },
    );
  });
});
