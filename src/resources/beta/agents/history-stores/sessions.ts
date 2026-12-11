// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import * as AgentsAPI from '../agents';
import { AgentSessionsPage } from '../agents';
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

export class Sessions extends APIResource {
  /**
   * List sessions enrolled in a history store.
   *
   * @example
   * ```ts
   * // Automatically fetches more pages as needed.
   * for await (const agentSession of client.beta.agents.historyStores.sessions.list(
   *   'store_id',
   * )) {
   *   // ...
   * }
   * ```
   */
  list(
    storeID: string,
    query?: QueryParams<SessionListParams> | null | undefined,
    options?: RequestOptions,
  ): PagePromise<AgentSessionsTokenPage, AgentsAPI.AgentSession>;
  list(
    storeID: string,
    options?: QueryRequestOptions<SessionListParams>,
  ): PagePromise<AgentSessionsTokenPage, AgentsAPI.AgentSession>;
  list(
    storeID: string,
    query: SessionListParams | QueryRequestOptions | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<AgentSessionsTokenPage, AgentsAPI.AgentSession> {
    const normalizedOptions = normalizeRequestOptionsForQuery(query, ['limit', 'page'], options);
    if (normalizedOptions !== undefined) {
      options = normalizedOptions;
      query = {};
    }
    query = query as SessionListParams | null | undefined;
    return this._client.getAPIList(
      path`/agents/history_stores/${storeID}/sessions`,
      TokenPage<AgentsAPI.AgentSession>,
      resolveResourceRequestOptions(options, (options) => ({
        query,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }
}

export type AgentSessionsTokenPage = TokenPage<AgentsAPI.AgentSession>;

export interface SessionListParams extends Omit<TokenPageParams, 'limit' | 'page'> {
  limit?: number | null;

  /**
   * Pass the next cursor from the previous page, even if that page was empty.
   */
  page?: string | null;
}

export declare namespace Sessions {
  export { type SessionListParams as SessionListParams };
}

export { type AgentSessionsPage };
