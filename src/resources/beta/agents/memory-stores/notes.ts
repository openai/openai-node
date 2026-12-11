// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import { APIPromise } from '../../../../core/api-promise';
import { CursorPage, type CursorPageParams, PagePromise } from '../../../../core/pagination';
import { buildHeaders } from '../../../../internal/headers';
import { RequestOptions } from '../../../../internal/request-options';
import { path } from '../../../../internal/utils/path';

function resolveResourceRequestOptions(
  options: RequestOptions | undefined,
  buildOptions: (options: RequestOptions | undefined) => RequestOptions | Promise<RequestOptions>,
): Promise<RequestOptions> {
  return Promise.resolve(options).then(buildOptions);
}

// Recognizable options across SDK runtime versions. Keep this independent of
// private RequestOptions fields so older handwritten runtimes still compile.
const normalizeRequestOptionsForQueryKeys = new Set([
  'method',
  'path',
  'query',
  'body',
  'headers',
  'maxRetries',
  'onRetry',
  'onCallFinished',
  'stream',
  'timeout',
  'httpAgent',
  'fetchOptions',
  'signal',
  'idempotencyKey',
  'defaultBaseURL',
  '__metadata',
  '__binaryRequest',
  '__binaryResponse',
  '__streamClass',
  '__streamMode',
  '__security',
  '__synthesizeEventData',
]);

function normalizeRequestOptionsForQuery(
  value: unknown,
  queryKeys: ReadonlyArray<string>,
  options: RequestOptions | undefined,
):
  | ({
      [
        K in (
          | 'headers'
          | 'maxRetries'
          | 'onRetry'
          | 'onCallFinished'
          | 'timeout'
          | 'signal'
          | 'idempotencyKey'
          | 'query'
        ) &
          keyof RequestOptions
      ]?: RequestOptions[K];
    } & {
      [
        K in
          | 'method'
          | 'path'
          | 'body'
          | 'stream'
          | 'httpAgent'
          | 'fetchOptions'
          | 'defaultBaseURL'
          | '__metadata'
          | '__binaryRequest'
          | '__binaryResponse'
          | '__streamClass'
          | '__streamMode'
          | '__security'
          | '__synthesizeEventData'
      ]?: never;
    })
  | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  // Optional never fields can still be explicitly undefined unless consumers
  // enable exactOptionalPropertyTypes. Snapshot data without invoking getters.
  const entries = Object.entries(Object.getOwnPropertyDescriptors(value)).filter(
    ([, descriptor]) => descriptor.enumerable && (!('value' in descriptor) || descriptor.value !== undefined),
  );
  const keys = entries.map(([key]) => key);
  const requestOnly = keys.some(
    (key) => normalizeRequestOptionsForQueryKeys.has(key) && !queryKeys.includes(key),
  );
  if (!requestOnly) return undefined;
  // Declared query fields, including stream, must use the query argument.
  // Mixing them with request-only options is ambiguous and could change the return type.
  if (
    options !== undefined ||
    keys.some((key) => !normalizeRequestOptionsForQueryKeys.has(key) || queryKeys.includes(key))
  ) {
    throw new TypeError('Query parameters and request options must be passed as separate arguments.');
  }
  // The query position must not gain authority to change the request destination
  // or transport. Those overrides require the explicit request options argument.
  if (
    keys.some(
      (key) =>
        ![
          'headers',
          'maxRetries',
          'onRetry',
          'onCallFinished',
          'timeout',
          'signal',
          'idempotencyKey',
          'query',
        ].includes(key),
    )
  ) {
    throw new TypeError('Pass transport overrides in the explicit request options argument.');
  }
  // Copy only the validated fields. Spreading value would reintroduce undefined
  // transport overrides, and deleting them would mutate the caller's object.
  return Object.fromEntries(
    entries.map(([key, descriptor]) => {
      if ('value' in descriptor) return [key, descriptor.value];
      return [key, descriptor.get ? Reflect.apply(descriptor.get, value, []) : undefined];
    }),
  ) as {
    [
      K in (
        | 'headers'
        | 'maxRetries'
        | 'onRetry'
        | 'onCallFinished'
        | 'timeout'
        | 'signal'
        | 'idempotencyKey'
        | 'query'
      ) &
        keyof RequestOptions
    ]?: RequestOptions[K];
  } & {
    [
      K in
        | 'method'
        | 'path'
        | 'body'
        | 'stream'
        | 'httpAgent'
        | 'fetchOptions'
        | 'defaultBaseURL'
        | '__metadata'
        | '__binaryRequest'
        | '__binaryResponse'
        | '__streamClass'
        | '__streamMode'
        | '__security'
        | '__synthesizeEventData'
    ]?: never;
  };
}

export class Notes extends APIResource {
  /**
   * Create a memory note.
   *
   * @example
   * ```ts
   * const memoryNote =
   *   await client.beta.agents.memoryStores.notes.create(
   *     'store_id',
   *     { content: 'content', path: 'path' },
   *   );
   * ```
   */
  create(storeID: string, body: NoteCreateParams, options?: RequestOptions): APIPromise<MemoryNote> {
    return this._client.post(
      path`/agents/memory_stores/${storeID}/notes`,
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Retrieve a memory note.
   *
   * @example
   * ```ts
   * const memoryNote =
   *   await client.beta.agents.memoryStores.notes.retrieve(
   *     'note_id',
   *     { store_id: 'store_id' },
   *   );
   * ```
   */
  retrieve(noteID: string, params: NoteRetrieveParams, options?: RequestOptions): APIPromise<MemoryNote> {
    const { store_id } = params;
    return this._client.get(
      path`/agents/memory_stores/${store_id}/notes/${noteID}`,
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Update a memory note.
   *
   * @example
   * ```ts
   * const memoryNote =
   *   await client.beta.agents.memoryStores.notes.update(
   *     'note_id',
   *     {
   *       store_id: 'store_id',
   *       content: 'content',
   *       expected_revision: 0,
   *     },
   *   );
   * ```
   */
  update(noteID: string, params: NoteUpdateParams, options?: RequestOptions): APIPromise<MemoryNote> {
    const { store_id, ...body } = params;
    return this._client.post(
      path`/agents/memory_stores/${store_id}/notes/${noteID}`,
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * List memory notes.
   *
   * @example
   * ```ts
   * // Automatically fetches more pages as needed.
   * for await (const memoryNoteMetadata of client.beta.agents.memoryStores.notes.list(
   *   'store_id',
   * )) {
   *   // ...
   * }
   * ```
   */
  list(
    storeID: string,
    query?:
      | (NoteListParams &
          (
            | {
                [
                  K in
                    | 'method'
                    | 'path'
                    | 'query'
                    | 'body'
                    | 'headers'
                    | 'maxRetries'
                    | 'onRetry'
                    | 'onCallFinished'
                    | 'stream'
                    | 'timeout'
                    | 'httpAgent'
                    | 'fetchOptions'
                    | 'signal'
                    | 'idempotencyKey'
                    | 'defaultBaseURL'
                    | '__metadata'
                    | '__binaryRequest'
                    | '__binaryResponse'
                    | '__streamClass'
                    | '__streamMode'
                    | '__security'
                    | '__synthesizeEventData'
                ]?: never;
              }
            | null
            | undefined
          ))
      | null
      | undefined,
    options?: RequestOptions,
  ): PagePromise<MemoryNoteMetadataPage, MemoryNoteMetadata>;
  list(
    storeID: string,
    options?: {
      [
        K in (
          | 'headers'
          | 'maxRetries'
          | 'onRetry'
          | 'onCallFinished'
          | 'timeout'
          | 'signal'
          | 'idempotencyKey'
          | 'query'
        ) &
          keyof RequestOptions
      ]?: RequestOptions[K];
    } & {
      [
        K in
          | 'method'
          | 'path'
          | 'body'
          | 'stream'
          | 'httpAgent'
          | 'fetchOptions'
          | 'defaultBaseURL'
          | '__metadata'
          | '__binaryRequest'
          | '__binaryResponse'
          | '__streamClass'
          | '__streamMode'
          | '__security'
          | '__synthesizeEventData'
      ]?: never;
    },
  ): PagePromise<MemoryNoteMetadataPage, MemoryNoteMetadata>;
  list(
    storeID: string,
    query:
      | NoteListParams
      | ({
          [
            K in (
              | 'headers'
              | 'maxRetries'
              | 'onRetry'
              | 'onCallFinished'
              | 'timeout'
              | 'signal'
              | 'idempotencyKey'
              | 'query'
            ) &
              keyof RequestOptions
          ]?: RequestOptions[K];
        } & {
          [
            K in
              | 'method'
              | 'path'
              | 'body'
              | 'stream'
              | 'httpAgent'
              | 'fetchOptions'
              | 'defaultBaseURL'
              | '__metadata'
              | '__binaryRequest'
              | '__binaryResponse'
              | '__streamClass'
              | '__streamMode'
              | '__security'
              | '__synthesizeEventData'
          ]?: never;
        })
      | null
      | undefined = {},
    options?: RequestOptions,
  ): PagePromise<MemoryNoteMetadataPage, MemoryNoteMetadata> {
    const normalizeRequestOptionsForQueryOptions = normalizeRequestOptionsForQuery(
      query,
      ['after', 'limit'],
      options,
    );
    if (normalizeRequestOptionsForQueryOptions !== undefined) {
      options = normalizeRequestOptionsForQueryOptions;
      query = {};
    }
    query = query as NoteListParams | null | undefined;
    return this._client.getAPIList(
      path`/agents/memory_stores/${storeID}/notes`,
      CursorPage<MemoryNoteMetadata>,
      resolveResourceRequestOptions(options, (options) => ({
        query,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Delete a memory note.
   *
   * @example
   * ```ts
   * const memoryNoteDeleted =
   *   await client.beta.agents.memoryStores.notes.delete(
   *     'note_id',
   *     { store_id: 'store_id', expected_revision: 0 },
   *   );
   * ```
   */
  delete(noteID: string, params: NoteDeleteParams, options?: RequestOptions): APIPromise<MemoryNoteDeleted> {
    const { store_id, expected_revision } = params;
    return this._client.delete(
      path`/agents/memory_stores/${store_id}/notes/${noteID}`,
      resolveResourceRequestOptions(options, (options) => ({
        query: { expected_revision },
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }
}

export type MemoryNoteMetadataPage = CursorPage<MemoryNoteMetadata>;

export interface MemoryNote {
  id: string;

  content: string;

  created_at: number;

  path: string;

  revision: number;

  updated_at: number;
}

export interface MemoryNoteDeleted {
  id: string;

  deleted: boolean;
}

export interface MemoryNoteMetadata {
  id: string;

  created_at: number;

  path: string;

  revision: number;

  updated_at: number;
}

export interface NoteCreateParams {
  content: string;

  path: string;
}

export interface NoteRetrieveParams {
  store_id: string;
}

export interface NoteUpdateParams {
  /**
   * Path param
   */
  store_id: string;

  /**
   * Body param
   */
  content: string;

  /**
   * Body param
   */
  expected_revision: number;
}

export interface NoteListParams extends Omit<CursorPageParams, 'after' | 'limit'> {
  after?: string | null;

  limit?: number | null;
}

export interface NoteDeleteParams {
  /**
   * Path param
   */
  store_id: string;

  /**
   * Query param
   */
  expected_revision: number;
}

export declare namespace Notes {
  export {
    type MemoryNote as MemoryNote,
    type MemoryNoteDeleted as MemoryNoteDeleted,
    type MemoryNoteMetadata as MemoryNoteMetadata,
    type MemoryNoteMetadataPage as MemoryNoteMetadataPage,
    type NoteCreateParams as NoteCreateParams,
    type NoteRetrieveParams as NoteRetrieveParams,
    type NoteUpdateParams as NoteUpdateParams,
    type NoteListParams as NoteListParams,
    type NoteDeleteParams as NoteDeleteParams,
  };
}
