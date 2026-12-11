// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../../core/resource';
import * as AlertRulesAPI from '../../health/alert-rules';
import { HealthAlertRulesPage } from '../../health/alert-rules';
import { APIPromise } from '../../../../../core/api-promise';
import { PagePromise, TokenPage, type TokenPageParams } from '../../../../../core/pagination';
import { RequestOptions } from '../../../../../internal/request-options';
import { path } from '../../../../../internal/utils/path';
import {
  normalizeRequestOptionsForQuery,
  type QueryParams,
  type QueryRequestOptions,
} from '../../../../../internal/query-request-options';

function resolveResourceRequestOptions(
  options: RequestOptions | undefined,
  buildOptions: (options: RequestOptions | undefined) => RequestOptions | Promise<RequestOptions>,
): Promise<RequestOptions> {
  return Promise.resolve(options).then(buildOptions);
}

export class AlertRules extends APIResource {
  /**
   * Create a project-owned health alert rule. Project filters are bound to the URL
   * project.
   *
   * @example
   * ```ts
   * const healthAlertRule =
   *   await client.admin.organization.projects.health.alertRules.create(
   *     'x',
   *     {
   *       condition: {
   *         threshold: 0,
   *         window_seconds: 300,
   *         type: 'error_rate',
   *       },
   *       name: 'x',
   *     },
   *   );
   * ```
   */
  create(
    projectID: string,
    body: AlertRuleCreateParams,
    options?: RequestOptions,
  ): APIPromise<AlertRulesAPI.HealthAlertRule> {
    return this._client.post(
      path`/organization/projects/${projectID}/health/alert_rules`,
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Retrieve the current configuration of a health alert rule owned by this project.
   *
   * @example
   * ```ts
   * const healthAlertRule =
   *   await client.admin.organization.projects.health.alertRules.retrieve(
   *     'alertrule_ecc2efdd09bd231a9ad9bd2aada37aa7',
   *     { project_id: 'x' },
   *   );
   * ```
   */
  retrieve(
    alertRuleID: string,
    params: AlertRuleRetrieveParams,
    options?: RequestOptions,
  ): APIPromise<AlertRulesAPI.HealthAlertRule> {
    const { project_id } = params;
    return this._client.get(
      path`/organization/projects/${project_id}/health/alert_rules/${alertRuleID}`,
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Update a project-owned health alert rule using its current version. Omitted
   * fields are preserved.
   *
   * @example
   * ```ts
   * const healthAlertRule =
   *   await client.admin.organization.projects.health.alertRules.update(
   *     'alertrule_ecc2efdd09bd231a9ad9bd2aada37aa7',
   *     { project_id: 'x', expected_version: 1 },
   *   );
   * ```
   */
  update(
    alertRuleID: string,
    params: AlertRuleUpdateParams,
    options?: RequestOptions,
  ): APIPromise<AlertRulesAPI.HealthAlertRule> {
    const { project_id, ...body } = params;
    return this._client.post(
      path`/organization/projects/${project_id}/health/alert_rules/${alertRuleID}`,
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * List health alert rules owned by this project. Follow next even when a page has
   * no data.
   *
   * @example
   * ```ts
   * // Automatically fetches more pages as needed.
   * for await (const healthAlertRule of client.admin.organization.projects.health.alertRules.list(
   *   'x',
   * )) {
   *   // ...
   * }
   * ```
   */
  list(
    projectID: string,
    query?: QueryParams<AlertRuleListParams> | null | undefined,
    options?: RequestOptions,
  ): PagePromise<HealthAlertRulesPage, AlertRulesAPI.HealthAlertRule>;
  list(
    projectID: string,
    options?: QueryRequestOptions<AlertRuleListParams>,
  ): PagePromise<HealthAlertRulesPage, AlertRulesAPI.HealthAlertRule>;
  list(
    projectID: string,
    query: AlertRuleListParams | QueryRequestOptions | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<HealthAlertRulesPage, AlertRulesAPI.HealthAlertRule> {
    const normalizedOptions = normalizeRequestOptionsForQuery(
      query,
      ['enabled', 'limit', 'page', 'type'],
      options,
    );
    if (normalizedOptions !== undefined) {
      options = normalizedOptions;
      query = {};
    }
    query = query as AlertRuleListParams | null | undefined;
    return this._client.getAPIList(
      path`/organization/projects/${projectID}/health/alert_rules`,
      TokenPage<AlertRulesAPI.HealthAlertRule>,
      resolveResourceRequestOptions(options, (options) => ({
        query,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Delete a project-owned health alert rule using its current version.
   *
   * @example
   * ```ts
   * const deletedHealthAlertRule =
   *   await client.admin.organization.projects.health.alertRules.delete(
   *     'alertrule_ecc2efdd09bd231a9ad9bd2aada37aa7',
   *     { project_id: 'x', expected_version: 1 },
   *   );
   * ```
   */
  delete(
    alertRuleID: string,
    params: AlertRuleDeleteParams,
    options?: RequestOptions,
  ): APIPromise<AlertRulesAPI.DeletedHealthAlertRule> {
    const { project_id, expected_version } = params;
    return this._client.delete(
      path`/organization/projects/${project_id}/health/alert_rules/${alertRuleID}`,
      resolveResourceRequestOptions(options, (options) => ({
        query: { expected_version },
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }
}

export interface AlertRuleCreateParams {
  condition:
    | AlertRuleCreateParams.ErrorRate
    | AlertRuleCreateParams.PromptCacheHitRate
    | AlertRuleCreateParams.RateLimitUtilization
    | AlertRuleCreateParams.ServiceTierFallbackRate;

  name: string;

  enabled?: boolean | null;

  filters?: AlertRuleCreateParams.Filters | null;

  notifications?: AlertRuleCreateParams.Notifications | null;
}

export namespace AlertRuleCreateParams {
  export interface ErrorRate {
    threshold: number;

    type: 'error_rate';

    /**
     * Evaluation window in seconds. Must be 300, 900, or 1800 (5, 15, or 30 minutes).
     */
    window_seconds: number;

    status_class?: 'all' | '4xx' | '5xx';

    status_codes?: Array<number> | null;
  }

  export interface PromptCacheHitRate {
    threshold: number;

    type: 'prompt_cache_hit_rate';
  }

  export interface RateLimitUtilization {
    metric: 'rpm' | 'tpm';

    type: 'rate_limit_utilization';

    consecutive_minutes?: number | null;

    threshold?: number | null;
  }

  export interface ServiceTierFallbackRate {
    threshold: number;

    type: 'service_tier_fallback_rate';

    source_tier?: 'fast' | null;
  }

  export interface Filters {
    models?: Array<string> | null;

    observability_tags?: Array<string>;

    project_ids?: Array<string> | null;

    service_tiers?: Array<'default' | 'priority' | 'flex' | 'scale'> | null;
  }

  export interface Notifications {
    email?: Notifications.Email;

    webhook?: Notifications.Webhook;
  }

  export namespace Notifications {
    export interface Email {
      addresses?: Array<string>;

      enabled?: boolean;

      org_owners?: boolean;

      project_owners?: boolean;
    }

    export interface Webhook {
      enabled?: boolean;
    }
  }
}

export interface AlertRuleRetrieveParams {
  project_id: string;
}

export interface AlertRuleUpdateParams {
  /**
   * Path param
   */
  project_id: string;

  /**
   * Body param
   */
  expected_version: number;

  /**
   * Body param: Update settings for the current condition type. To change the type,
   * create a new alert rule.
   */
  condition?:
    | AlertRuleUpdateParams.ErrorRate
    | AlertRuleUpdateParams.PromptCacheHitRate
    | AlertRuleUpdateParams.RateLimitUtilization
    | AlertRuleUpdateParams.ServiceTierFallbackRate;

  /**
   * Body param
   */
  enabled?: boolean;

  /**
   * Body param
   */
  filters?: AlertRuleUpdateParams.Filters;

  /**
   * Body param
   */
  name?: string;

  /**
   * Body param: Partially update notification settings. Omitted channels and fields
   * retain their current values. An empty object resets both channels to disabled.
   */
  notifications?: AlertRuleUpdateParams.Notifications;
}

export namespace AlertRuleUpdateParams {
  export interface ErrorRate {
    threshold: number;

    type: 'error_rate';

    /**
     * Evaluation window in seconds. Must be 300, 900, or 1800 (5, 15, or 30 minutes).
     */
    window_seconds: number;

    status_class?: 'all' | '4xx' | '5xx';

    status_codes?: Array<number> | null;
  }

  export interface PromptCacheHitRate {
    threshold: number;

    type: 'prompt_cache_hit_rate';
  }

  export interface RateLimitUtilization {
    metric: 'rpm' | 'tpm';

    type: 'rate_limit_utilization';

    consecutive_minutes?: number | null;

    threshold?: number | null;
  }

  export interface ServiceTierFallbackRate {
    threshold: number;

    type: 'service_tier_fallback_rate';

    source_tier?: 'fast' | null;
  }

  export interface Filters {
    models?: Array<string> | null;

    observability_tags?: Array<string>;

    project_ids?: Array<string> | null;

    service_tiers?: Array<'default' | 'priority' | 'flex' | 'scale'> | null;
  }

  /**
   * Partially update notification settings. Omitted channels and fields retain their
   * current values. An empty object resets both channels to disabled.
   */
  export interface Notifications {
    email?: Notifications.Email;

    webhook?: Notifications.Webhook;
  }

  export namespace Notifications {
    export interface Email {
      addresses?: Array<string>;

      enabled?: boolean;

      org_owners?: boolean;

      project_owners?: boolean;
    }

    export interface Webhook {
      enabled?: boolean;
    }
  }
}

export interface AlertRuleListParams extends TokenPageParams {
  enabled?: boolean;

  type?: 'error_rate' | 'prompt_cache_hit_rate' | 'rate_limit_utilization' | 'service_tier_fallback_rate';
}

export interface AlertRuleDeleteParams {
  /**
   * Path param
   */
  project_id: string;

  /**
   * Query param
   */
  expected_version: number;
}

export declare namespace AlertRules {
  export {
    type AlertRuleCreateParams as AlertRuleCreateParams,
    type AlertRuleRetrieveParams as AlertRuleRetrieveParams,
    type AlertRuleUpdateParams as AlertRuleUpdateParams,
    type AlertRuleListParams as AlertRuleListParams,
    type AlertRuleDeleteParams as AlertRuleDeleteParams,
  };
}

export { type HealthAlertRulesPage };
