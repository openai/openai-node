// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import OpenAI from 'openai';

const client = new OpenAI({
  apiKey: 'My API Key',
  adminAPIKey: 'My Admin API Key',
  baseURL: process.env['TEST_API_BASE_URL'] ?? 'http://127.0.0.1:4010',
});

describe('resource sessions', () => {
  test('create: only required params', async () => {
    const responsePromise = client.beta.agents.sessions.create({ environment: { type: 'none' } });
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('create: required and optional params', async () => {
    await client.beta.agents.sessions.create({
      environment: { type: 'none' },
      access_programs: { cyber: 'standard' },
      agent: {
        compaction: { async: true },
        experimental: { time_awareness: true },
        instructions: 'instructions',
        model: 'model',
        multi_agent: { enabled: true, max_concurrent_subagents: 1 },
        reasoning: { effort: 'none', summary: 'concise' },
        service_tier: 'auto',
        text: {
          format: { type: 'text' },
          verbosity: 'low',
        },
        tools: [
          {
            description: 'description',
            name: 'name',
            parameters: { foo: 'bar' },
            type: 'function',
            async: true,
            defer_loading: true,
          },
        ],
      },
      agent_id: 'agent_id',
      events: [
        {
          outcome: {
            input: 'string',
            max_iterations: 0,
            model: 'model',
          },
          type: 'agent.session.input.set_outcome',
        },
      ],
      expires_after: { anchor: 'last_active_at', minutes: 1 },
      input: 'x',
      metadata: { foo: 'string' },
      prompt_cache_options: { ttl: '30m' },
      review: 'none',
      spend_control: { limit: 1 },
      stream: false,
      stream_options: { include_obfuscation: true },
      vault_ids: ['string'],
    });
  });

  test('retrieve', async () => {
    const responsePromise = client.beta.agents.sessions.retrieve('session_id');
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('update', async () => {
    const responsePromise = client.beta.agents.sessions.update('session_id');
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('update: request options and params are passed correctly', async () => {
    // ensure the request options are being passed correctly by passing an invalid HTTP method in order to cause an error
    await expect(
      client.beta.agents.sessions.update(
        'session_id',
        {
          access_programs: { cyber: 'standard' },
          agent: {
            model: 'model',
            reasoning: { effort: 'none' },
            service_tier: 'auto',
            tools: [
              {
                description: 'description',
                name: 'name',
                parameters: { foo: 'bar' },
                type: 'function',
                async: true,
                defer_loading: true,
              },
            ],
          },
          expires_after: { anchor: 'last_active_at', minutes: 1 },
          metadata: { foo: 'string' },
          prompt_cache_options: { ttl: '30m' },
          review: 'none',
          spend_control: { limit: 1 },
          vault_ids: ['string'],
        },
        { path: '/_stainless_unknown_path' },
      ),
    ).rejects.toThrow(OpenAI.NotFoundError);
  });

  test('list', async () => {
    const responsePromise = client.beta.agents.sessions.list();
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
      client.beta.agents.sessions.list(
        {
          after: 'after',
          agent_id: 'agent_id',
          fleet_id: 'fleet_id',
          limit: 1,
          metadata: { foo: 'string' },
          order: 'asc',
        },
        { path: '/_stainless_unknown_path' },
      ),
    ).rejects.toThrow(OpenAI.NotFoundError);
  });

  test('delete', async () => {
    const responsePromise = client.beta.agents.sessions.delete('session_id');
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });
});
