// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import * as AgentsAPI from '../agents';
import { AgentSessionsPage } from '../agents';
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
    query?:
      | (SessionListParams &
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
  ): PagePromise<AgentSessionsTokenPage, AgentsAPI.AgentSession>;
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
  ): PagePromise<AgentSessionsTokenPage, AgentsAPI.AgentSession>;
  list(
    storeID: string,
    query:
      | SessionListParams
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
  ): PagePromise<AgentSessionsTokenPage, AgentsAPI.AgentSession> {
    const normalizeRequestOptionsForQueryOptions = normalizeRequestOptionsForQuery(
      query,
      ['limit', 'page'],
      options,
    );
    if (normalizeRequestOptionsForQueryOptions !== undefined) {
      options = normalizeRequestOptionsForQueryOptions;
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
