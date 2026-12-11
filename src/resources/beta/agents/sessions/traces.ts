// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import { CursorPage, type CursorPageParams, PagePromise } from '../../../../core/pagination';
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

export class Traces extends APIResource {
  /**
   * Lists published root-turn traces as OTLP JSON, ordered by turn creation time and
   * ID. Unpublished traces are skipped. Each page returns data available when read;
   * it does not wait for late traces. Pages may contain fewer traces than requested
   * to fit the 16 MiB response limit. When `has_more` is true, pass `last_id` as
   * `after` to continue. If the first trace exceeds 16 MiB before conversion or
   * cannot fit on a page by itself, the API returns a `trace_too_large` error.
   *
   * @example
   * ```ts
   * // Automatically fetches more pages as needed.
   * for await (const sessionTrace of client.beta.agents.sessions.traces.list(
   *   'session_id',
   * )) {
   *   // ...
   * }
   * ```
   */
  list(
    sessionID: string,
    query?: QueryParams<TraceListParams> | null | undefined,
    options?: RequestOptions,
  ): PagePromise<SessionTracesPage, SessionTrace>;
  list(
    sessionID: string,
    options?: QueryRequestOptions<TraceListParams>,
  ): PagePromise<SessionTracesPage, SessionTrace>;
  list(
    sessionID: string,
    query: TraceListParams | QueryRequestOptions | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<SessionTracesPage, SessionTrace> {
    const normalizedOptions = normalizeRequestOptionsForQuery(query, ['after', 'limit', 'order'], options);
    if (normalizedOptions !== undefined) {
      options = normalizedOptions;
      query = {};
    }
    query = query as TraceListParams | null | undefined;
    return this._client.getAPIList(
      path`/agents/sessions/${sessionID}/traces`,
      CursorPage<SessionTrace>,
      resolveResourceRequestOptions(options, (options) => ({
        query,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }
}

export type SessionTracesPage = CursorPage<SessionTrace>;

export interface SessionTrace {
  /**
   * The root turn ID. Use this ID as the pagination anchor.
   */
  id: string;

  /**
   * The Unix timestamp in seconds when the root turn was created.
   */
  created_at: number;

  /**
   * The object type, which is always `agent.session.trace`.
   */
  object: 'agent.session.trace';

  /**
   * An OTLP JSON ExportTraceServiceRequest containing resourceSpans. Only currently
   * published data is returned; later trace updates are not awaited.
   */
  otlp: { [key: string]: unknown };

  /**
   * The session that owns this trace.
   */
  session_id: string;
}

export interface TraceListParams extends CursorPageParams {
  /**
   * The order in which resources are returned. Defaults to `desc`.
   *
   * - `asc` - Returns resources in ascending order.
   * - `desc` - Returns resources in descending order.
   */
  order?: 'asc' | 'desc';
}

export declare namespace Traces {
  export {
    type SessionTrace as SessionTrace,
    type SessionTracesPage as SessionTracesPage,
    type TraceListParams as TraceListParams,
  };
}
