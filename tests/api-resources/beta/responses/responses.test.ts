// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import OpenAI from 'openai';

const client = new OpenAI({
  apiKey: 'My API Key',
  adminAPIKey: 'My Admin API Key',
  baseURL: process.env['TEST_API_BASE_URL'] ?? 'http://127.0.0.1:4010',
});

describe('resource responses', () => {
  test('create: only required params', async () => {
    const responsePromise = client.beta.responses.create({
      model: 'gpt-6.2-sol',
      input: 'Write a one-sentence bedtime story about a unicorn.',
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
    await client.beta.responses.create({
      model: 'gpt-6.2-sol',
      input: 'Write a one-sentence bedtime story about a unicorn.',
      access_programs: { cyber: 'standard' },
      background: true,
      background_options: { completion_window: 'soonest', continuation_id: 'continuation_id' },
      context_management: [{ type: 'compaction', compact_threshold: 1000 }],
      conversation: 'string',
      image: { context_compression: 'auto' },
      include: ['file_search_call.results'],
      instructions: 'instructions',
      max_output_tokens: 16,
      max_tool_calls: 0,
      metadata: { foo: 'string' },
      moderation: {
        model: 'model',
        policy: {
          input: { mode: 'score' },
          output: { mode: 'score' },
        },
      },
      multi_agent: { enabled: true, max_concurrent_subagents: 1 },
      parallel_tool_calls: true,
      previous_response_id: 'previous_response_id',
      prompt: {
        id: 'id',
        variables: { foo: 'string' },
        version: 'version',
      },
      prompt_cache_key: 'prompt-cache-key-1234',
      prompt_cache_options: {
        comparison_response_id: 'resp_123',
        mode: 'implicit',
        prewarm: true,
        ttl: '30m',
      },
      prompt_cache_retention: 'in_memory',
      reasoning: {
        context: 'auto',
        effort: 'none',
        experimental: { persistent: { deadline: '24h' } },
        generate_summary: 'auto',
        mode: 'standard',
        summary: 'auto',
      },
      safety_identifier: 'safety-identifier-1234',
      service_tier: 'auto',
      storage_routing: { routing_key: 'x' },
      store: true,
      stream: false,
      stream_options: { include_obfuscation: true },
      temperature: 1,
      text: {
        format: { type: 'text' },
        verbosity: 'low',
      },
      tool_choice: 'none',
      tools: [
        {
          name: 'name',
          parameters: { foo: 'bar' },
          strict: true,
          type: 'function',
          allowed_callers: ['direct'],
          async: true,
          defer_loading: true,
          description: 'description',
          output_schema: { foo: 'bar' },
        },
      ],
      top_logprobs: 0,
      top_p: 1,
      truncation: 'auto',
      user: 'user-1234',
      betas: ['responses_multi_agent=v1'],
    });
  });

  test('retrieve', async () => {
    const responsePromise = client.beta.responses.retrieve('resp_677efb5139a88190b512bc3fef8e535d');
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('retrieve: request options and params are passed correctly', async () => {
    // ensure the request options are being passed correctly by passing an invalid HTTP method in order to cause an error
    await expect(
      client.beta.responses.retrieve(
        'resp_677efb5139a88190b512bc3fef8e535d',
        {
          include: ['file_search_call.results'],
          include_obfuscation: true,
          starting_after: 0,
          stream: false,
          betas: ['responses_multi_agent=v1'],
        },
        { path: '/_stainless_unknown_path' },
      ),
    ).rejects.toThrow(OpenAI.NotFoundError);
  });

  test('delete', async () => {
    const responsePromise = client.beta.responses.delete('resp_677efb5139a88190b512bc3fef8e535d');
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('delete: request options and params are passed correctly', async () => {
    // ensure the request options are being passed correctly by passing an invalid HTTP method in order to cause an error
    await expect(
      client.beta.responses.delete(
        'resp_677efb5139a88190b512bc3fef8e535d',
        { betas: ['responses_multi_agent=v1'] },
        { path: '/_stainless_unknown_path' },
      ),
    ).rejects.toThrow(OpenAI.NotFoundError);
  });

  test('cancel', async () => {
    const responsePromise = client.beta.responses.cancel('resp_677efb5139a88190b512bc3fef8e535d');
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('cancel: request options and params are passed correctly', async () => {
    // ensure the request options are being passed correctly by passing an invalid HTTP method in order to cause an error
    await expect(
      client.beta.responses.cancel(
        'resp_677efb5139a88190b512bc3fef8e535d',
        { betas: ['responses_multi_agent=v1'] },
        { path: '/_stainless_unknown_path' },
      ),
    ).rejects.toThrow(OpenAI.NotFoundError);
  });

  test('compact: only required params', async () => {
    const responsePromise = client.beta.responses.compact({ model: 'gpt-6.3-astra' });
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('compact: required and optional params', async () => {
    await client.beta.responses.compact({
      model: 'gpt-6.3-astra',
      image: { context_compression: 'auto' },
      input: 'string',
      instructions: 'instructions',
      previous_response_id: 'resp_123',
      prompt_cache_key: 'prompt_cache_key',
      prompt_cache_options: { mode: 'implicit', ttl: '30m' },
      prompt_cache_retention: 'in_memory',
      reasoning: {
        context: 'auto',
        effort: 'none',
        experimental: { persistent: { deadline: '24h' } },
        generate_summary: 'auto',
        mode: 'standard',
        summary: 'auto',
      },
      safety_identifier: 'safety_identifier',
      service_tier: 'auto',
      tools: [
        {
          name: 'name',
          parameters: { foo: 'bar' },
          strict: true,
          type: 'function',
          allowed_callers: ['direct'],
          async: true,
          defer_loading: true,
          description: 'description',
          output_schema: { foo: 'bar' },
        },
      ],
      betas: ['responses_multi_agent=v1'],
    });
  });
});
