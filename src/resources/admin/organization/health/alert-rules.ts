// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import { APIPromise } from '../../../../core/api-promise';
import { PagePromise, TokenPage, type TokenPageParams } from '../../../../core/pagination';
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

export class AlertRules extends APIResource {
  /**
   * Create an organization-owned health alert rule.
   *
   * @example
   * ```ts
   * const healthAlertRule =
   *   await client.admin.organization.health.alertRules.create({
   *     condition: {
   *       threshold: 0,
   *       window_seconds: 300,
   *       type: 'error_rate',
   *     },
   *     name: 'x',
   *   });
   * ```
   */
  create(body: AlertRuleCreateParams, options?: RequestOptions): APIPromise<HealthAlertRule> {
    return this._client.post(
      '/organization/health/alert_rules',
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Retrieve the current configuration of an organization-owned health alert rule.
   *
   * @example
   * ```ts
   * const healthAlertRule =
   *   await client.admin.organization.health.alertRules.retrieve(
   *     'alertrule_ecc2efdd09bd231a9ad9bd2aada37aa7',
   *   );
   * ```
   */
  retrieve(alertRuleID: string, options?: RequestOptions): APIPromise<HealthAlertRule> {
    return this._client.get(
      path`/organization/health/alert_rules/${alertRuleID}`,
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Update an organization-owned health alert rule using its current version.
   * Omitted fields are preserved.
   *
   * @example
   * ```ts
   * const healthAlertRule =
   *   await client.admin.organization.health.alertRules.update(
   *     'alertrule_ecc2efdd09bd231a9ad9bd2aada37aa7',
   *     { expected_version: 1 },
   *   );
   * ```
   */
  update(
    alertRuleID: string,
    body: AlertRuleUpdateParams,
    options?: RequestOptions,
  ): APIPromise<HealthAlertRule> {
    return this._client.post(
      path`/organization/health/alert_rules/${alertRuleID}`,
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * List organization-owned health alert rules. Follow next even when a page has no
   * data.
   *
   * @example
   * ```ts
   * // Automatically fetches more pages as needed.
   * for await (const healthAlertRule of client.admin.organization.health.alertRules.list()) {
   *   // ...
   * }
   * ```
   */
  list(
    query?: QueryParams<AlertRuleListParams> | null | undefined,
    options?: RequestOptions,
  ): PagePromise<HealthAlertRulesPage, HealthAlertRule>;
  list(
    options?: QueryRequestOptions<AlertRuleListParams>,
  ): PagePromise<HealthAlertRulesPage, HealthAlertRule>;
  list(
    query: AlertRuleListParams | QueryRequestOptions | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<HealthAlertRulesPage, HealthAlertRule> {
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
      '/organization/health/alert_rules',
      TokenPage<HealthAlertRule>,
      resolveResourceRequestOptions(options, (options) => ({
        query,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Delete an organization-owned health alert rule using its current version.
   *
   * @example
   * ```ts
   * const deletedHealthAlertRule =
   *   await client.admin.organization.health.alertRules.delete(
   *     'alertrule_ecc2efdd09bd231a9ad9bd2aada37aa7',
   *     { expected_version: 1 },
   *   );
   * ```
   */
  delete(
    alertRuleID: string,
    query: AlertRuleDeleteParams,
    options?: RequestOptions,
  ): APIPromise<DeletedHealthAlertRule> {
    return this._client.delete(
      path`/organization/health/alert_rules/${alertRuleID}`,
      resolveResourceRequestOptions(options, (options) => ({
        query,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }
}

export type HealthAlertRulesPage = TokenPage<HealthAlertRule>;

export interface DeletedHealthAlertRule {
  id: string;

  deleted: boolean;

  object: 'health.alert_rule.deleted';
}

export interface HealthAlertRule {
  id: string;

  condition:
    | HealthAlertRule.ErrorRate
    | HealthAlertRule.PromptCacheHitRate
    | HealthAlertRule.RateLimitUtilization
    | HealthAlertRule.ServiceTierFallbackRate;

  created_at: number;

  enabled: boolean;

  filters: HealthAlertRule.Filters;

  name: string;

  notifications: HealthAlertRule.Notifications;

  object: 'health.alert_rule';

  organization_id: string;

  updated_at: number;

  version: number;
}

export namespace HealthAlertRule {
  export interface ErrorRate {
    status_class: 'all' | '4xx' | '5xx';

    status_codes: Array<number> | null;

    threshold: number;

    type: 'error_rate';

    window_seconds: number;
  }

  export interface PromptCacheHitRate {
    threshold: number;

    type: 'prompt_cache_hit_rate';
  }

  export interface RateLimitUtilization {
    consecutive_minutes: number;

    metric: 'rpm' | 'tpm';

    threshold: number;

    type: 'rate_limit_utilization';
  }

  export interface ServiceTierFallbackRate {
    source_tier: 'fast';

    threshold: number;

    type: 'service_tier_fallback_rate';
  }

  export interface Filters {
    models: Array<string>;

    observability_tags: Array<string>;

    project_ids: Array<string>;

    service_tiers: Array<'default' | 'priority' | 'flex' | 'scale'>;
  }

  export interface Notifications {
    email: Notifications.Email;

    webhook: Notifications.Webhook;
  }

  export namespace Notifications {
    export interface Email {
      addresses: Array<string>;

      enabled: boolean;

      org_owners: boolean;

      project_owners: boolean;
    }

    export interface Webhook {
      enabled: boolean;
    }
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

export interface AlertRuleUpdateParams {
  expected_version: number;

  /**
   * Update settings for the current condition type. To change the type, create a new
   * alert rule.
   */
  condition?:
    | AlertRuleUpdateParams.ErrorRate
    | AlertRuleUpdateParams.PromptCacheHitRate
    | AlertRuleUpdateParams.RateLimitUtilization
    | AlertRuleUpdateParams.ServiceTierFallbackRate;

  enabled?: boolean;

  filters?: AlertRuleUpdateParams.Filters;

  name?: string;

  /**
   * Partially update notification settings. Omitted channels and fields retain their
   * current values. An empty object resets both channels to disabled.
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
  expected_version: number;
}

export declare namespace AlertRules {
  export {
    type DeletedHealthAlertRule as DeletedHealthAlertRule,
    type HealthAlertRule as HealthAlertRule,
    type HealthAlertRulesPage as HealthAlertRulesPage,
    type AlertRuleCreateParams as AlertRuleCreateParams,
    type AlertRuleUpdateParams as AlertRuleUpdateParams,
    type AlertRuleListParams as AlertRuleListParams,
    type AlertRuleDeleteParams as AlertRuleDeleteParams,
  };
}
