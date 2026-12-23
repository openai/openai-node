// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import { APIPromise } from '../../../../core/api-promise';
import {
  ConversationCursorPage,
  type ConversationCursorPageParams,
  PagePromise,
} from '../../../../core/pagination';
import { RequestOptions } from '../../../../internal/request-options';
import { path } from '../../../../internal/utils/path';
import {
  normalizeRequestOptionsForQuery,
  type QueryParams,
  type QueryRequestOptions,
} from '../../../../internal/query-request-options';

export class RateLimits extends APIResource {
  /**
   * Returns the rate limits per model for a project.
   *
   * @example
   * ```ts
   * // Automatically fetches more pages as needed.
   * for await (const projectRateLimit of client.admin.organization.projects.rateLimits.listRateLimits(
   *   'project_id',
   * )) {
   *   // ...
   * }
   * ```
   */
  listRateLimits(
    projectID: string,
    query?: QueryParams<RateLimitListRateLimitsParams> | null | undefined,
    options?: RequestOptions,
  ): PagePromise<ProjectRateLimitsPage, ProjectRateLimit>;
  listRateLimits(
    projectID: string,
    options?: QueryRequestOptions<RateLimitListRateLimitsParams>,
  ): PagePromise<ProjectRateLimitsPage, ProjectRateLimit>;
  listRateLimits(
    projectID: string,
    query: RateLimitListRateLimitsParams | QueryRequestOptions | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<ProjectRateLimitsPage, ProjectRateLimit> {
    const normalizedOptions = normalizeRequestOptionsForQuery(query, ['after', 'before', 'limit'], options);
    if (normalizedOptions !== undefined) {
      options = normalizedOptions;
      query = {};
    }
    query = query as RateLimitListRateLimitsParams | null | undefined;
    return this._client.getAPIList(
      path`/organization/projects/${projectID}/rate_limits`,
      ConversationCursorPage<ProjectRateLimit>,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        query,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Updates a project rate limit. Setting a limit to the current organization value
   * saves a project override. A later increase in the organization limit leaves the
   * override in place. Send `{"source": "organization_default"}` alone to check
   * whether the project inherits its limits. This check never removes overrides. If
   * the project has any stored rate-limit profile, even for another model, the API
   * returns HTTP 400 with error code `rate_limit_reset_conflict`.
   *
   * @example
   * ```ts
   * const projectRateLimit =
   *   await client.admin.organization.projects.rateLimits.updateRateLimit(
   *     'rate_limit_id',
   *     {
   *       project_id: 'project_id',
   *       max_requests_per_1_minute: 500,
   *       source: 'project_override',
   *     },
   *   );
   * ```
   */
  updateRateLimit(
    rateLimitID: string,
    params: RateLimitUpdateRateLimitParams,
    options?: RequestOptions,
  ): APIPromise<ProjectRateLimit> {
    const { project_id, ...body } = params;
    return this._client.post(
      path`/organization/projects/${project_id}/rate_limits/${rateLimitID}`,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        body,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }
}

export type ProjectRateLimitsPage = ConversationCursorPage<ProjectRateLimit>;

/**
 * Represents a project rate limit config.
 */
export interface ProjectRateLimit {
  /**
   * The identifier, which can be referenced in API endpoints.
   */
  id: string;

  /**
   * The maximum requests per minute.
   */
  max_requests_per_1_minute: number;

  /**
   * The maximum tokens per minute.
   */
  max_tokens_per_1_minute: number;

  /**
   * The model this rate limit applies to.
   */
  model: string;

  /**
   * The object type, which is always `project.rate_limit`
   */
  object: 'project.rate_limit';

  /**
   * The maximum batch input tokens per day. Only present for relevant models.
   */
  batch_1_day_max_input_tokens?: number;

  /**
   * The maximum audio megabytes per minute. Only present for relevant models.
   */
  max_audio_megabytes_per_1_minute?: number;

  /**
   * The maximum images per minute. Only present for relevant models.
   */
  max_images_per_1_minute?: number;

  /**
   * The maximum requests per day. Only present for relevant models.
   */
  max_requests_per_1_day?: number;

  /**
   * The source of each returned limit, keyed by the limit field name.
   */
  sources?: { [key: string]: ProjectRateLimitSource };
}

export type ProjectRateLimitSource = 'organization_default' | 'project_override';

export interface RateLimitListRateLimitsParams extends ConversationCursorPageParams {
  /**
   * A cursor for use in pagination. `before` is an object ID that defines your place
   * in the list. For instance, if you make a list request and receive 100 objects,
   * beginning with obj_foo, your subsequent call can include before=obj_foo in order
   * to fetch the previous page of the list.
   */
  before?: string;
}

export interface RateLimitUpdateRateLimitParams {
  /**
   * Path param: The ID of the project.
   */
  project_id: string;

  /**
   * Body param: The maximum batch input tokens per day. Only relevant for certain
   * models.
   */
  batch_1_day_max_input_tokens?: number;

  /**
   * Body param: The maximum audio megabytes per minute. Only relevant for certain
   * models.
   */
  max_audio_megabytes_per_1_minute?: number;

  /**
   * Body param: The maximum images per minute. Only relevant for certain models.
   */
  max_images_per_1_minute?: number;

  /**
   * Body param: The maximum requests per day. Only relevant for certain models.
   */
  max_requests_per_1_day?: number;

  /**
   * Body param: The maximum requests per minute.
   */
  max_requests_per_1_minute?: number;

  /**
   * Body param: The maximum tokens per minute.
   */
  max_tokens_per_1_minute?: number;

  /**
   * Body param: Send `organization_default` alone to confirm inheritance. To save an
   * override, send at least one supported limit and either omit `source` or set it
   * to `project_override`. Zero is a valid limit.
   */
  source?: ProjectRateLimitSource;
}

export declare namespace RateLimits {
  export {
    type ProjectRateLimit as ProjectRateLimit,
    type ProjectRateLimitSource as ProjectRateLimitSource,
    type ProjectRateLimitsPage as ProjectRateLimitsPage,
    type RateLimitListRateLimitsParams as RateLimitListRateLimitsParams,
    type RateLimitUpdateRateLimitParams as RateLimitUpdateRateLimitParams,
  };
}
