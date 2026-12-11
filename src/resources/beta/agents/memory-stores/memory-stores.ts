// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import * as NotesAPI from './notes';
import {
  MemoryNote,
  MemoryNoteDeleted,
  MemoryNoteMetadata,
  MemoryNoteMetadataPage,
  NoteCreateParams,
  NoteDeleteParams,
  NoteListParams,
  NoteRetrieveParams,
  NoteUpdateParams,
  Notes,
} from './notes';
import { APIPromise } from '../../../../core/api-promise';
import { PagePromise, TokenPage, type TokenPageParams } from '../../../../core/pagination';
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

export class MemoryStores extends APIResource {
  notes: NotesAPI.Notes = new NotesAPI.Notes(this._client);

  /**
   * Create a memory store.
   *
   * @example
   * ```ts
   * const memoryStore =
   *   await client.beta.agents.memoryStores.create({
   *     name: 'Customer support',
   *   });
   * ```
   */
  create(body: MemoryStoreCreateParams, options?: RequestOptions): APIPromise<MemoryStore> {
    return this._client.post(
      '/agents/memory_stores',
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Retrieve a memory store.
   *
   * @example
   * ```ts
   * const memoryStore =
   *   await client.beta.agents.memoryStores.retrieve(
   *     'store_id',
   *   );
   * ```
   */
  retrieve(storeID: string, options?: RequestOptions): APIPromise<MemoryStore> {
    return this._client.get(
      path`/agents/memory_stores/${storeID}`,
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Update a memory store.
   *
   * @example
   * ```ts
   * const memoryStore =
   *   await client.beta.agents.memoryStores.update('store_id', {
   *     name: 'Customer support',
   *   });
   * ```
   */
  update(storeID: string, body: MemoryStoreUpdateParams, options?: RequestOptions): APIPromise<MemoryStore> {
    return this._client.post(
      path`/agents/memory_stores/${storeID}`,
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * List memory stores.
   *
   * @example
   * ```ts
   * // Automatically fetches more pages as needed.
   * for await (const memoryStore of client.beta.agents.memoryStores.list()) {
   *   // ...
   * }
   * ```
   */
  list(
    query?:
      | (MemoryStoreListParams &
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
  ): PagePromise<MemoryStoresPage, MemoryStore>;
  list(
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
  ): PagePromise<MemoryStoresPage, MemoryStore>;
  list(
    query:
      | MemoryStoreListParams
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
  ): PagePromise<MemoryStoresPage, MemoryStore> {
    const normalizeRequestOptionsForQueryOptions = normalizeRequestOptionsForQuery(
      query,
      ['limit', 'page'],
      options,
    );
    if (normalizeRequestOptionsForQueryOptions !== undefined) {
      options = normalizeRequestOptionsForQueryOptions;
      query = {};
    }
    query = query as MemoryStoreListParams | null | undefined;
    return this._client.getAPIList(
      '/agents/memory_stores',
      TokenPage<MemoryStore>,
      resolveResourceRequestOptions(options, (options) => ({
        query,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }
}

export type MemoryStoresPage = TokenPage<MemoryStore>;

export interface MemoryStore {
  id: string;

  created_at: number;

  metadata: { [key: string]: string } | null;

  name: string | null;
}

export interface MemoryStoreCreateParams {
  metadata?: { [key: string]: string };

  name?: string;
}

export interface MemoryStoreUpdateParams {
  metadata?: { [key: string]: string };

  name?: string;
}

export interface MemoryStoreListParams extends Omit<TokenPageParams, 'limit' | 'page'> {
  limit?: number | null;

  /**
   * Pass the next cursor from the previous page, even if that page was empty.
   */
  page?: string | null;
}

MemoryStores.Notes = Notes;

export declare namespace MemoryStores {
  export {
    type MemoryStore as MemoryStore,
    type MemoryStoresPage as MemoryStoresPage,
    type MemoryStoreCreateParams as MemoryStoreCreateParams,
    type MemoryStoreUpdateParams as MemoryStoreUpdateParams,
    type MemoryStoreListParams as MemoryStoreListParams,
  };

  export {
    Notes as Notes,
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
