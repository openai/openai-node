// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import * as AgentsAPI from '../agents';
import { APIPromise } from '../../../../core/api-promise';
import { CursorPage, type CursorPageParams, PagePromise } from '../../../../core/pagination';
import { buildHeaders } from '../../../../internal/headers';
import { RequestOptions } from '../../../../internal/request-options';
import { path } from '../../../../internal/utils/path';

export class OutcomeEvaluations extends APIResource {
  /**
   * Returns one evaluation and its latest status.
   *
   * @example
   * ```ts
   * const outcomeEvaluation =
   *   await client.beta.agents.sessions.outcomeEvaluations.retrieve(
   *     'evaluation_id',
   *     { session_id: 'session_id', outcome_id: 'outcome_id' },
   *   );
   * ```
   */
  retrieve(
    evaluationID: string,
    params: OutcomeEvaluationRetrieveParams,
    options?: RequestOptions,
  ): APIPromise<OutcomeEvaluation> {
    const { session_id, outcome_id } = params;
    return this._client.get(
      path`/agents/sessions/${session_id}/outcomes/${outcome_id}/evaluations/${evaluationID}`,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Lists evaluations in turn order, including pending evaluations.
   *
   * @example
   * ```ts
   * // Automatically fetches more pages as needed.
   * for await (const outcomeEvaluation of client.beta.agents.sessions.outcomeEvaluations.list(
   *   'outcome_id',
   *   { session_id: 'session_id' },
   * )) {
   *   // ...
   * }
   * ```
   */
  list(
    outcomeID: string,
    params: OutcomeEvaluationListParams,
    options?: RequestOptions,
  ): PagePromise<OutcomeEvaluationsPage, OutcomeEvaluation> {
    const { session_id, ...query } = params;
    return this._client.getAPIList(
      path`/agents/sessions/${session_id}/outcomes/${outcomeID}/evaluations`,
      CursorPage<OutcomeEvaluation>,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        query,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }
}

export type OutcomeEvaluationsPage = CursorPage<OutcomeEvaluation>;

export interface OutcomeEvaluation {
  id: string;

  error: OutcomeEvaluation.Error | null;

  feedback: string | null;

  iteration: number;

  outcome_id: string;

  session_id: string;

  status: 'queued' | 'in_progress' | 'completed' | 'interrupted' | 'failed';

  turn_id: string;

  /**
   * Tokens used by this evaluation alone, or null when unavailable.
   */
  usage: AgentsAPI.TokenUsage | null;

  verdict: 'pass' | 'needs_revision' | null;
}

export namespace OutcomeEvaluation {
  export interface Error {
    code: string;

    message: string;
  }
}

export interface OutcomeEvaluationRetrieveParams {
  session_id: string;

  outcome_id: string;
}

export interface OutcomeEvaluationListParams extends CursorPageParams {
  /**
   * Path param
   */
  session_id: string;

  /**
   * Query param: The order in which resources are returned. Defaults to `desc`.
   *
   * - `asc` - Returns resources in ascending order.
   * - `desc` - Returns resources in descending order.
   */
  order?: 'asc' | 'desc';
}

export declare namespace OutcomeEvaluations {
  export {
    type OutcomeEvaluation as OutcomeEvaluation,
    type OutcomeEvaluationsPage as OutcomeEvaluationsPage,
    type OutcomeEvaluationRetrieveParams as OutcomeEvaluationRetrieveParams,
    type OutcomeEvaluationListParams as OutcomeEvaluationListParams,
  };
}
