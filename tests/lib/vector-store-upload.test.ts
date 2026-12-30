import { runInNewContext } from 'node:vm';
import { vi } from 'vitest';

import OpenAI, { APIUserAbortError } from 'openai';
import type { Fetch } from 'openai/internal/builtin-types';
import { hasOwn } from 'openai/internal/utils/values';
import type { Uploadable } from 'openai/uploads';
import type { VectorStoreFileBatch } from 'openai/resources/vector-stores/file-batches';

interface UploadedFile {
  id: string;
}
type UploadPromise = ReturnType<OpenAI['files']['create']>;

function deferred<T>() {
  let resolveValue!: (value: T) => void;
  let rejectValue!: (reason: unknown) => void;
  // oxlint-disable-next-line promise/avoid-new -- Tests control the order in which concurrent uploads settle.
  const promise = new Promise<T>((resolve, reject) => {
    resolveValue = resolve;
    rejectValue = reject;
  });
  return { promise, resolve: resolveValue, reject: rejectValue };
}

function createClient() {
  return new OpenAI({ apiKey: 'test-key', baseURL: 'https://example.com/v1/' });
}

function createFiles(count: number) {
  return Array.from({ length: count }, (_, index) => new File([String(index)], `${index}.txt`));
}

function createControlledUpload(name: string) {
  return { file: new File([name], `${name}.txt`), ...deferred<UploadedFile>() };
}

function mockControlledUploads(client: OpenAI, uploads: ReturnType<typeof createControlledUpload>[]) {
  const pending = new Map<Uploadable, (typeof uploads)[number]>(
    uploads.map((upload) => [upload.file, upload]),
  );
  return vi.spyOn(client.files, 'create').mockImplementation(({ file }) => {
    const upload = pending.get(file);
    if (!upload) {
      throw new Error('Unexpected upload');
    }
    // SAFETY: The upload orchestrator only awaits this controlled promise for its file id; the fake deliberately omits unrelated APIPromise methods.
    return upload.promise as UploadPromise;
  });
}

// SAFETY: The batch result is a synthetic identity/status sentinel returned by the mocked poller; no other batch fields are consumed.
const completed = { id: 'batch_123', status: 'completed' } as VectorStoreFileBatch;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('vector-store batch upload orchestration', () => {
  test.each([
    { name: 'default', maxConcurrency: undefined, expected: 5 },
    { name: 'null default', maxConcurrency: null, expected: 5 },
    { name: 'configured', maxConcurrency: 2, expected: 2 },
    { name: 'file-count cap', maxConcurrency: Infinity, expected: 6 },
  ])('preserves the $name worker limit', async ({ maxConcurrency, expected }) => {
    const client = createClient();
    const files = createFiles(6);
    const gate = deferred<boolean>();
    let active = 0;
    let peak = 0;
    let nextID = 0;
    const upload = vi.spyOn(client.files, 'create').mockImplementation(() => {
      active += 1;
      peak = Math.max(peak, active);
      nextID += 1;
      const id = `file_${nextID}`;
      // SAFETY: The upload orchestrator only awaits this controlled promise for its file id; the fake deliberately omits unrelated APIPromise methods.
      return gate.promise.then(() => {
        active -= 1;
        return { id };
      }) as UploadPromise;
    });
    const createAndPoll = vi
      .spyOn(client.vectorStores.fileBatches, 'createAndPoll')
      .mockResolvedValue(completed);
    // SAFETY: Deliberately pass JavaScript null alongside numeric concurrency limits to test the existing defaulting behavior.
    const options = maxConcurrency === undefined ? undefined : { maxConcurrency: maxConcurrency as number };

    const result = client.vectorStores.fileBatches.uploadAndPoll('vs_123', { files }, options);
    expect(upload).toHaveBeenCalledTimes(expected);
    expect(createAndPoll).not.toHaveBeenCalled();
    gate.resolve(true);

    await expect(result).resolves.toBe(completed);
    expect(upload).toHaveBeenCalledTimes(files.length);
    expect(peak).toBe(expected);
    expect(active).toBe(0);
  });

  test.each([
    { name: 'zero with existing IDs', limit: 0, fileIds: ['existing'] },
    { name: 'negative zero with existing IDs', limit: -0, fileIds: ['existing'] },
    { name: 'zero without existing IDs', limit: 0, fileIds: undefined },
  ])('rejects $name before any request', async ({ limit, fileIds }) => {
    const fetch = vi.fn<Fetch>(async () => Response.json(completed));
    const client = new OpenAI({ apiKey: 'test-key', baseURL: 'https://example.com/v1/', fetch });
    const originalFileIds = fileIds === undefined ? undefined : [...fileIds];
    const options = { maxConcurrency: limit };

    const result = client.vectorStores.fileBatches.uploadAndPoll(
      'vs_123',
      { files: createFiles(1), ...(fileIds === undefined ? {} : { fileIds }) },
      options,
    );

    await expect(result).rejects.toBeInstanceOf(RangeError);
    await expect(result).rejects.toThrow('maxConcurrency must be greater than 0');
    expect(fetch).not.toHaveBeenCalled();
    expect(fileIds).toEqual(originalFileIds);
  });

  test.each([-1, Number.NaN, 1.5, Number.NEGATIVE_INFINITY])(
    'preserves the invalid array-length error for concurrency %s',
    async (limit) => {
      const client = createClient();
      const upload = vi.spyOn(client.files, 'create');
      const createAndPoll = vi.spyOn(client.vectorStores.fileBatches, 'createAndPoll');

      const result = client.vectorStores.fileBatches.uploadAndPoll(
        'vs_123',
        { files: createFiles(3) },
        { maxConcurrency: limit },
      );
      await expect(result).rejects.toBeInstanceOf(RangeError);
      await expect(result).rejects.toThrow('Invalid array length');
      expect(upload).not.toHaveBeenCalled();
      expect(createAndPoll).not.toHaveBeenCalled();
    },
  );

  test.each([undefined, null, []])('rejects missing uploads even with existing IDs: %s', async (files) => {
    const client = createClient();
    const upload = vi.spyOn(client.files, 'create');
    const createAndPoll = vi.spyOn(client.vectorStores.fileBatches, 'createAndPoll');

    await expect(
      client.vectorStores.fileBatches.uploadAndPoll('vs_123', {
        // SAFETY: Deliberately supply invalid upload inputs to verify validation rejects them before any network request.
        files: files as Uploadable[],
        fileIds: ['existing'],
      }),
    ).rejects.toThrow(
      "No `files` provided to process. If you've already uploaded files you should use `.createAndPoll()` instead",
    );
    expect(upload).not.toHaveBeenCalled();
    expect(createAndPoll).not.toHaveBeenCalled();
  });

  test('keeps completion-order IDs and forwards the original files and options', async () => {
    const client = createClient();
    const first = createControlledUpload('first');
    const second = createControlledUpload('second');
    const third = createControlledUpload('third');
    const uploads = [first, second, third];
    const files = uploads.map(({ file }) => file);
    const upload = mockControlledUploads(client, uploads);
    const createAndPoll = vi
      .spyOn(client.vectorStores.fileBatches, 'createAndPoll')
      .mockResolvedValue(completed);
    const fileIds = ['existing'];
    const options = { maxConcurrency: 2, pollIntervalMs: 7, headers: { 'X-Test': 'yes' } };

    const result = client.vectorStores.fileBatches.uploadAndPoll('vs_123', { files, fileIds }, options);
    fileIds.push('added-later');
    expect(upload).toHaveBeenCalledTimes(2);
    second.resolve({ id: 'second' });
    await Promise.resolve();
    expect(upload).toHaveBeenCalledTimes(3);
    third.resolve({ id: 'third' });
    await Promise.resolve();
    first.resolve({ id: 'first' });

    await expect(result).resolves.toBe(completed);
    expect(createAndPoll).toHaveBeenCalledWith(
      'vs_123',
      { file_ids: ['existing', 'second', 'third', 'first'] },
      options,
    );
    expect(fileIds).toEqual(['existing', 'added-later']);
    for (const [index, [body, uploadOptions]] of upload.mock.calls.entries()) {
      expect(body.file).toBe(files[index]);
      expect(body.purpose).toBe('assistants');
      expect(uploadOptions).toBe(options);
    }
    expect(createAndPoll.mock.calls[0]?.[2]).toBe(options);
  });

  test.each(['local', 'other'])('snapshots file lists from the %s realm', async (realm) => {
    const sent: string[] = [];
    let batch: unknown;
    const client = new OpenAI({
      apiKey: 'test-key',
      baseURL: 'https://example.com/v1/',
      maxRetries: 0,
      fetch: async (url, init) => {
        const request = new Request(url, init);
        if (new URL(request.url).pathname === '/v1/files') {
          const form = await request.formData();
          const file = form.get('file');
          if (!(file instanceof File)) {
            throw new Error('Missing upload');
          }
          sent.push(file.name);
          return Response.json({ id: file.name });
        }
        if (request.method === 'POST') {
          batch = await request.json();
        }
        return Response.json(completed);
      },
    });
    const source = createFiles(2);
    const files: unknown = realm === 'local' ? source : runInNewContext('[...source]', { source });
    if (!Array.isArray(files)) {
      throw new Error('Expected an array');
    }
    const result = client.vectorStores.fileBatches.uploadAndPoll('vs_123', { files }, { maxConcurrency: 1 });
    files.splice(1, 1, new File(['later'], 'later.txt'));

    await expect(result).resolves.toEqual(completed);
    expect(sent).toEqual(['0.txt', '1.txt']);
    expect(batch).toEqual({ file_ids: ['0.txt', '1.txt'] });
  });

  test('leaves an overridden values method in another realm lazy', async () => {
    const client = createClient();
    const first = createControlledUpload('first');
    const second = createControlledUpload('second');
    const readSecond = vi.fn(() => second.file);
    const files: unknown = runInNewContext(
      'Array.prototype.values = function* () { yield this[0]; yield readSecond(); }; [file]',
      { file: first.file, readSecond },
    );
    if (!Array.isArray(files)) {
      throw new Error('Expected an array');
    }
    mockControlledUploads(client, [first, second]);
    vi.spyOn(client.vectorStores.fileBatches, 'createAndPoll').mockResolvedValue(completed);

    const result = client.vectorStores.fileBatches.uploadAndPoll('vs_123', { files }, { maxConcurrency: 1 });
    expect(readSecond).not.toHaveBeenCalled();
    first.resolve({ id: 'first' });
    second.resolve({ id: 'second' });
    await expect(result).resolves.toBe(completed);
    expect(readSecond).toHaveBeenCalledOnce();
  });

  test.each([
    { key: '1', aborted: false },
    { key: 'values', aborted: false },
    { key: '5', aborted: true },
  ])('avoids retrying failed reads and copying after cancellation ($key)', async ({ key, aborted }) => {
    const failure = new Error('private file error');
    let reads = 0;
    const files = new Proxy(createFiles(6), {
      get(target, property) {
        if (property === key) {
          reads += 1;
          if (reads === 1) {
            throw failure;
          }
        }
        return property === 'values' || hasOwn(target, property) ? target[property] : undefined;
      },
    });
    const fetch = vi.fn<Fetch>(async () => Response.json(completed));
    const client = new OpenAI({ apiKey: 'test-key', baseURL: 'https://example.com/v1/', fetch });
    const signal = aborted ? AbortSignal.abort() : undefined;
    const result = client.vectorStores.fileBatches.uploadAndPoll('vs_123', { files }, { signal });
    const error = await result.catch((error_: unknown) => error_);
    expect(reads).toBe(aborted ? 0 : 1);
    // A cancelled worker can still run the local multipart support probe.
    expect(fetch.mock.calls.filter(([url]) => !aborted || url !== 'data:,')).toHaveLength(0);
    const rejections = aborted ? Array.from({ length: 5 }, () => expect.any(APIUserAbortError)) : [failure];
    expect(error).toMatchObject({ message: `${rejections.length} promise(s) failed`, rejections });
    expect(Object.getOwnPropertyDescriptor(error, 'rejections')?.enumerable).toBe(false);
  });

  test.each([true, false])('keeps lazy upload errors private (pre-aborted: %s)', async (aborted) => {
    const controller = new AbortController();
    if (aborted) {
      controller.abort();
    }
    const files = createFiles(2);
    const privateError = new Error('private file error');
    const read = vi.fn(() => {
      throw privateError;
    });
    Object.defineProperty(files, 1, { get: read });
    const fetch = vi.fn<Fetch>(async () => Response.json({ id: 'first' }));
    const client = new OpenAI({ apiKey: 'test-key', baseURL: 'https://example.com/v1/', fetch });

    const result = client.vectorStores.fileBatches.uploadAndPoll(
      'vs_123',
      { files },
      { maxConcurrency: 1, signal: controller.signal },
    );
    const failure = await result.catch((error: unknown) => error);
    expect(failure).toMatchObject({
      message: '1 promise(s) failed',
      rejections: [aborted ? expect.any(APIUserAbortError) : privateError],
    });
    expect(Object.getOwnPropertyDescriptor(failure, 'rejections')?.enumerable).toBe(false);
    expect(read).toHaveBeenCalledTimes(aborted ? 0 : 1);
    expect(fetch.mock.calls.filter(([url]) => String(url).startsWith('https:'))).toHaveLength(
      aborted ? 0 : 1,
    );
  });

  test('waits for every worker and retains private errors in worker order', async () => {
    const client = createClient();
    const first = createControlledUpload('first');
    const second = createControlledUpload('second');
    const third = createControlledUpload('third');
    const fourth = createControlledUpload('fourth');
    const uploads = [first, second, third, fourth];
    const files = uploads.map(({ file }) => file);
    const upload = mockControlledUploads(client, uploads);
    const createAndPoll = vi.spyOn(client.vectorStores.fileBatches, 'createAndPoll');
    const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const firstWorkerError = new Error('first worker');
    const secondWorkerError = new Error('second worker');
    let settled = false;
    const result = client.vectorStores.fileBatches.uploadAndPoll('vs_123', { files }, { maxConcurrency: 2 });
    async function getOutcome() {
      try {
        return await result;
      } catch (error) {
        settled = true;
        return error;
      }
    }
    const outcome = getOutcome();

    second.reject(secondWorkerError);
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(upload).toHaveBeenCalledTimes(2);
    first.resolve({ id: 'first' });
    await Promise.resolve();
    expect(upload).toHaveBeenCalledTimes(3);
    third.reject(firstWorkerError);

    const error = await outcome;
    expect(error).toMatchObject({
      message: '2 promise(s) failed',
      rejections: [firstWorkerError, secondWorkerError],
    });
    expect(Object.getOwnPropertyDescriptor(error, 'rejections')?.enumerable).toBe(false);
    expect(upload).toHaveBeenCalledTimes(3);
    expect(createAndPoll).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
  });

  test('propagates the batch creation error unchanged', async () => {
    const client = createClient();
    // SAFETY: The upload orchestrator only awaits this controlled promise for its file id; the fake deliberately omits unrelated APIPromise methods.
    vi.spyOn(client.files, 'create').mockReturnValue(Promise.resolve({ id: 'file_123' }) as UploadPromise);
    const error = new Error('batch creation failed');
    vi.spyOn(client.vectorStores.fileBatches, 'createAndPoll').mockRejectedValue(error);

    await expect(
      client.vectorStores.fileBatches.uploadAndPoll('vs_123', { files: createFiles(1) }),
    ).rejects.toBe(error);
  });
});
