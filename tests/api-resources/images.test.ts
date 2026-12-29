// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import OpenAI, { toFile } from 'openai';

const client = new OpenAI({
  apiKey: 'My API Key',
  adminAPIKey: 'My Admin API Key',
  baseURL: process.env['TEST_API_BASE_URL'] ?? 'http://127.0.0.1:4010',
});

describe('resource images', () => {
  test('createVariation: only required params', async () => {
    const responsePromise = client.images.createVariation({
      image: await toFile(Buffer.from('Example data'), 'README.md'),
    });
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('createVariation: required and optional params', async () => {
    await client.images.createVariation({
      image: await toFile(Buffer.from('Example data'), 'README.md'),
      model: 'gpt-image-1.5',
      n: 1,
      response_format: 'url',
      size: '1024x1024',
      user: 'user-1234',
    });
  });

  test('edit: only required params', async () => {
    const responsePromise = client.images.edit({
      prompt: 'Add a watercolor effect to this image',
      image: await toFile(Buffer.from('Example data'), 'otter.png', { type: 'image/png' }),
      model: 'gpt-image-2.6-flare',
      quality: 'high',
      size: '1024x1024',
    });
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('edit: required and optional params', async () => {
    await client.images.edit({
      prompt: 'Add a watercolor effect to this image',
      image: await toFile(Buffer.from('Example data'), 'otter.png', { type: 'image/png' }),
      model: 'gpt-image-2.6-flare',
      quality: 'high',
      size: '1024x1024',
      background: 'transparent',
      complexity: 'low',
      encrypted_edit_state: 'encrypted_edit_state',
      frame_count: 2,
      frame_duration_ms: 20,
      images: [{ file_id: 'file-abc123', image_url: 'https://example.com/source-image.png' }],
      input_fidelity: 'high',
      markup: await toFile(Buffer.from('Example data'), 'README.md'),
      mask: await toFile(Buffer.from('Example data'), 'README.md'),
      moderation: 'auto',
      n: 1,
      output_compression: 100,
      output_format: 'png',
      partial_images: 1,
      previous_request_id: 'x',
      response_format: 'url',
      safety_identifier: 'user-1234',
      store: true,
      stream: false,
      svg: {
        model: 'x',
        reasoning: { effort: 'none' },
      },
      user: 'user-1234',
    });
  });

  test('generate: only required params', async () => {
    const responsePromise = client.images.generate({
      prompt: 'A cute baby sea otter',
      model: 'gpt-image-2.6-flare',
    });
    const rawResponse = await responsePromise.asResponse();
    expect(rawResponse).toBeInstanceOf(Response);
    const response = await responsePromise;
    expect(response).not.toBeInstanceOf(Response);
    const dataAndResponse = await responsePromise.withResponse();
    expect(dataAndResponse.data).toBe(response);
    expect(dataAndResponse.response).toBe(rawResponse);
  });

  test('generate: required and optional params', async () => {
    await client.images.generate({
      prompt: 'A cute baby sea otter',
      model: 'gpt-image-2.6-flare',
      background: 'transparent',
      complexity: 'low',
      frame_count: 2,
      frame_duration_ms: 20,
      moderation: 'low',
      n: 1,
      output_compression: 100,
      output_format: 'png',
      partial_images: 1,
      quality: 'medium',
      response_format: 'url',
      safety_identifier: 'user-1234',
      size: '1024x1024',
      stream: false,
      style: 'vivid',
      svg: {
        model: 'x',
        reasoning: { effort: 'none' },
      },
      user: 'user-1234',
    });
  });
});
