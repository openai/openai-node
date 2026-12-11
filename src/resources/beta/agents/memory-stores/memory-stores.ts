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
import {
  normalizeRequestOptionsForQuery,
  type QueryParams,
  type QueryRequestOptions,
} from '../../../../internal/query-request-options';

function resolveResourceRequestOptions(
  options: RequestOptions | undefined,
  buildOptions: (options: RequestOptions | undefined) => RequestOptions | Promise<RequestOptions>,
): Promise<RequestOptions> {
  return Promise.resolve(options).then(buildOptions);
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
    query?: QueryParams<MemoryStoreListParams> | null | undefined,
    options?: RequestOptions,
  ): PagePromise<MemoryStoresPage, MemoryStore>;
  list(options?: QueryRequestOptions<MemoryStoreListParams>): PagePromise<MemoryStoresPage, MemoryStore>;
  list(
    query: MemoryStoreListParams | QueryRequestOptions | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<MemoryStoresPage, MemoryStore> {
    const normalizedOptions = normalizeRequestOptionsForQuery(query, ['limit', 'page'], options);
    if (normalizedOptions !== undefined) {
      options = normalizedOptions;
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
