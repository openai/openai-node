import type { OpenAI } from '../client';
import { APIUserAbortError } from '../core/error';
import type { RequestOptions } from '../internal/request-options';
import { hasOwn } from '../internal/utils/values';
import type { FileBatches, VectorStoreFileBatch } from '../resources/vector-stores/file-batches';
import type { Uploadable } from '../uploads';
import { allSettledWithThrow } from './Util';

type UploadOptions = RequestOptions & { pollIntervalMs?: number; maxConcurrency?: number };

// Keep the submitted file references, but leave lazy inputs to the upload workers.
// Reading a getter here could open a stream after cancellation or expose its error.
function batchFiles(files: Uploadable[], signal: UploadOptions['signal']): Uploadable[] {
  try {
    if (signal?.aborted || !Array.isArray(files) || hasOwn(files, 'values')) {
      return files;
    }
    // Each realm has its own Array.prototype. It is itself an array, with
    // values and Symbol.iterator pointing to the same built-in function.
    const prototype: unknown = Object.getPrototypeOf(files);
    if (!Array.isArray(prototype)) {
      return files;
    }
    const values = Object.getOwnPropertyDescriptor(prototype, 'values');
    if (
      !values ||
      !hasOwn(values, 'value') ||
      values.value !== Object.getOwnPropertyDescriptor(prototype, Symbol.iterator)?.value
    ) {
      return files;
    }
    for (let index = 0; index < files.length; index += 1) {
      const entry = Object.getOwnPropertyDescriptor(files, index);
      if (signal?.aborted || !entry || !hasOwn(entry, 'value')) {
        return files;
      }
    }
  } catch {
    // A proxy can reject property inspection. Preserve its normal iteration behavior.
    return files;
  }
  // Once copying starts, a failed read must stop the batch without retrying.
  const snapshot: Uploadable[] = [];
  for (const file of files.values()) {
    if (signal?.aborted) {
      throw new APIUserAbortError();
    }
    snapshot.push(file);
  }
  return snapshot;
}

/**
 * Uploads files with a shared iterator, then creates and polls the batch. Every
 * worker settles before upload failures are propagated. Zero concurrency is
 * rejected before any upload or batch-creation request.
 *
 * @internal
 */
export async function uploadAndPollVectorStoreFileBatch(
  resource: Pick<FileBatches, 'createAndPoll'>,
  client: Pick<OpenAI, 'files'>,
  vectorStoreId: string,
  files: Uploadable[],
  fileIds: string[],
  options?: UploadOptions,
): Promise<VectorStoreFileBatch> {
  if (files === null || files === undefined || files.length === 0) {
    throw new Error(
      "No `files` provided to process. If you've already uploaded files you should use `.createAndPoll()` instead",
    );
  }

  const configuredConcurrency = options?.maxConcurrency ?? 5;
  const concurrencyLimit = Math.min(configuredConcurrency, files.length);
  if (concurrencyLimit === 0) {
    throw new RangeError('maxConcurrency must be greater than 0');
  }
  const allFileIds = [...fileIds];

  // This code is based on this design. The libraries don't accommodate our environment limits.
  // https://stackoverflow.com/questions/40639432/what-is-the-best-way-to-limit-concurrency-when-using-es6s-promise-all
  async function processFiles(iterator: IterableIterator<Uploadable>) {
    for (const item of iterator) {
      // oxlint-disable-next-line no-await-in-loop -- Each worker uploads one file at a time.
      const fileObj = await client.files.create({ file: item, purpose: 'assistants' }, options);
      allFileIds.push(fileObj.id);
    }
  }

  // Assigning length preserves native validation of invalid concurrency values.
  let workers: Promise<void>[] = [];
  workers.length = concurrencyLimit;
  try {
    const fileIterator = batchFiles(files, options?.signal).values();
    for (let index = 0; index < workers.length; index += 1) {
      workers[index] = processFiles(fileIterator);
    }
  } catch (error) {
    // Keep file read failures private just like failures in the upload workers.
    workers = [Promise.reject(error)];
  }
  await allSettledWithThrow(workers);

  return await resource.createAndPoll(vectorStoreId, { file_ids: allFileIds }, options);
}
