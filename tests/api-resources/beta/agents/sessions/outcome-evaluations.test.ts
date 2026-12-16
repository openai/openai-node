// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import OpenAI from 'openai';

const client = new OpenAI({
  apiKey: 'My API Key',
  adminAPIKey: 'My Admin API Key',
  baseURL: process.env['TEST_API_BASE_URL'] ?? 'http://127.0.0.1:4010',
});

describe('resource outcomeEvaluations', () => {
  test('retrieve: only required params', async () => {
    const responsePromise = client.beta.agents.sessions.outcomeEvaluations.retrieve('evaluation_id', {
      session_id: 'session_id',
      outcome_id: 'outcome_id',
    });
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('retrieve: required and optional params', async () => {
    await client.beta.agents.sessions.outcomeEvaluations.retrieve('evaluation_id', {
      session_id: 'session_id',
      outcome_id: 'outcome_id',
    });
  });

  test('list: only required params', async () => {
    const responsePromise = client.beta.agents.sessions.outcomeEvaluations.list('outcome_id', {
      session_id: 'session_id',
    });
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('list: required and optional params', async () => {
    await client.beta.agents.sessions.outcomeEvaluations.list('outcome_id', {
      session_id: 'session_id',
      after: 'after',
      limit: 1,
      order: 'asc',
    });
  });
});
