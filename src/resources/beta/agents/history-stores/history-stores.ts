// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import * as SessionsAPI from './sessions';
import { SessionListParams, Sessions } from './sessions';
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

export class HistoryStores extends APIResource {
  sessions: SessionsAPI.Sessions = new SessionsAPI.Sessions(this._client);

  /**
   * Create a history store.
   *
   * @example
   * ```ts
   * const historyStore =
   *   await client.beta.agents.historyStores.create({
   *     name: 'Customer support',
   *   });
   * ```
   */
  create(body: HistoryStoreCreateParams, options?: RequestOptions): APIPromise<HistoryStore> {
    return this._client.post(
      '/agents/history_stores',
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Retrieve a history store.
   *
   * @example
   * ```ts
   * const historyStore =
   *   await client.beta.agents.historyStores.retrieve(
   *     'store_id',
   *   );
   * ```
   */
  retrieve(storeID: string, options?: RequestOptions): APIPromise<HistoryStore> {
    return this._client.get(
      path`/agents/history_stores/${storeID}`,
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Update a history store name or metadata.
   *
   * @example
   * ```ts
   * const historyStore =
   *   await client.beta.agents.historyStores.update(
   *     'store_id',
   *     { name: 'Customer support' },
   *   );
   * ```
   */
  update(
    storeID: string,
    body: HistoryStoreUpdateParams,
    options?: RequestOptions,
  ): APIPromise<HistoryStore> {
    return this._client.post(
      path`/agents/history_stores/${storeID}`,
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * List history stores.
   *
   * @example
   * ```ts
   * // Automatically fetches more pages as needed.
   * for await (const historyStore of client.beta.agents.historyStores.list()) {
   *   // ...
   * }
   * ```
   */
  list(
    query?: QueryParams<HistoryStoreListParams> | null | undefined,
    options?: RequestOptions,
  ): PagePromise<HistoryStoresPage, HistoryStore>;
  list(options?: QueryRequestOptions<HistoryStoreListParams>): PagePromise<HistoryStoresPage, HistoryStore>;
  list(
    query: HistoryStoreListParams | QueryRequestOptions | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<HistoryStoresPage, HistoryStore> {
    const normalizedOptions = normalizeRequestOptionsForQuery(query, ['limit', 'page'], options);
    if (normalizedOptions !== undefined) {
      options = normalizedOptions;
      query = {};
    }
    query = query as HistoryStoreListParams | null | undefined;
    return this._client.getAPIList(
      '/agents/history_stores',
      TokenPage<HistoryStore>,
      resolveResourceRequestOptions(options, (options) => ({
        query,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Delete a history store without deleting its source sessions.
   *
   * @example
   * ```ts
   * const historyStoreDeleted =
   *   await client.beta.agents.historyStores.delete('store_id');
   * ```
   */
  delete(storeID: string, options?: RequestOptions): APIPromise<HistoryStoreDeleted> {
    return this._client.delete(
      path`/agents/history_stores/${storeID}`,
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }
}

export type HistoryStoresPage = TokenPage<HistoryStore>;

export interface HistoryStore {
  id: string;

  created_at: number;

  metadata: { [key: string]: string } | null;

  name: string | null;
}

export interface HistoryStoreDeleted {
  id: string;

  deleted: boolean;
}

export interface HistoryStoreCreateParams {
  metadata?: { [key: string]: string };

  name?: string;
}

export interface HistoryStoreUpdateParams {
  metadata?: { [key: string]: string };

  name?: string;
}

export interface HistoryStoreListParams extends Omit<TokenPageParams, 'limit' | 'page'> {
  limit?: number | null;

  /**
   * Pass the next cursor from the previous page, even if that page was empty.
   */
  page?: string | null;
}

HistoryStores.Sessions = Sessions;

export declare namespace HistoryStores {
  export {
    type HistoryStore as HistoryStore,
    type HistoryStoreDeleted as HistoryStoreDeleted,
    type HistoryStoresPage as HistoryStoresPage,
    type HistoryStoreCreateParams as HistoryStoreCreateParams,
    type HistoryStoreUpdateParams as HistoryStoreUpdateParams,
    type HistoryStoreListParams as HistoryStoreListParams,
  };

  export { Sessions as Sessions, type SessionListParams as SessionListParams };
}
