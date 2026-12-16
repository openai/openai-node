import OpenAI from 'openai/index';
import type { RequestInfo } from 'openai/internal/builtin-types';
import { mockFetch } from './mock-fetch';
import { Readable } from 'node:stream';

const defaultFetch = fetch;
const responseSnapshot = 'API response';

function readResponseSnapshot(): string {
  const { currentTestName, snapshotState } = expect.getState();
  if (!currentTestName) {
    throw new Error('Response snapshots require an active test');
  }

  // A named snapshot stays independent of inline assertions. Both Zod versions
  // replay the same response, so leave the snapshot counter unchanged.
  const testName = `${currentTestName} > ${responseSnapshot}`;
  const { key, data } = snapshotState.probeExpectedSnapshot({
    testId: currentTestName,
    testName,
    isInline: false,
  });
  if (!data) {
    throw new Error(`Could not find response snapshot ${key}`);
  }
  snapshotState.markSnapshotsAsCheckedForTest(testName);
  // Vitest quotes strings and adds surrounding newlines only for multiline values.
  return data.trim().slice(1, -1);
}

export async function makeSnapshotRequest<T>(requestFn: (client: OpenAI) => Promise<T>): Promise<T> {
  if (process.env['UPDATE_API_SNAPSHOTS'] === '1') {
    let capturedResponseContent: string | null = null;

    const snapshotFetch = async (url: RequestInfo, init?: RequestInit) => {
      const response = await defaultFetch(url, init);
      capturedResponseContent = await response.text();
      return new Response(capturedResponseContent, response);
    };

    const openai = new OpenAI({ fetch: snapshotFetch });

    const result = await requestFn(openai);
    if (!capturedResponseContent) {
      throw new Error('did not capture a response');
    }

    const text = capturedResponseContent;
    expect(text).toMatchSnapshot(responseSnapshot);
    return result;
  }

  const data = readResponseSnapshot();
  const { fetch, handleRequest } = mockFetch();

  const openai = new OpenAI({ fetch, apiKey: 'My API Key' });
  const requestPromise = requestFn(openai);

  await handleRequest(() =>
    Promise.resolve(
      new Response(data, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );

  return await requestPromise;
}

export async function makeStreamSnapshotRequest<T extends AsyncIterable<any>>(
  requestFn: (client: OpenAI) => T,
): Promise<T> {
  if (process.env['UPDATE_API_SNAPSHOTS'] === '1') {
    let capturedResponseContent: string | null = null;

    const snapshotFetch = async (url: RequestInfo, init?: RequestInit) => {
      const response = await defaultFetch(url, init);
      capturedResponseContent = await response.text();
      return new Response(Readable.from(capturedResponseContent), response);
    };

    const openai = new OpenAI({ fetch: snapshotFetch });

    const iterator = requestFn(openai);
    for await (const _ of iterator) {
      // consume iterator
    }

    if (!capturedResponseContent) {
      throw new Error('did not capture a response');
    }

    const text = capturedResponseContent;
    expect(text).toMatchSnapshot(responseSnapshot);
    return iterator;
  }

  const data = readResponseSnapshot();
  const { fetch, handleRequest } = mockFetch();

  const openai = new OpenAI({ fetch, apiKey: 'My API Key' });
  const requestPromise = requestFn(openai);

  await handleRequest(() =>
    Promise.resolve(
      new Response(Readable.from(data), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );

  return requestPromise;
}
