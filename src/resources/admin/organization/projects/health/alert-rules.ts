// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../../core/resource';
import * as AlertRulesAPI from '../../health/alert-rules';
import { HealthAlertRulesPage } from '../../health/alert-rules';
import { APIPromise } from '../../../../../core/api-promise';
import { PagePromise, TokenPage, type TokenPageParams } from '../../../../../core/pagination';
import { RequestOptions } from '../../../../../internal/request-options';
import { path } from '../../../../../internal/utils/path';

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
    query?:
      | (AlertRuleListParams &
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
  ): PagePromise<HealthAlertRulesPage, AlertRulesAPI.HealthAlertRule>;
  list(
    projectID: string,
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
  ): PagePromise<HealthAlertRulesPage, AlertRulesAPI.HealthAlertRule>;
  list(
    projectID: string,
    query:
      | AlertRuleListParams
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
  ): PagePromise<HealthAlertRulesPage, AlertRulesAPI.HealthAlertRule> {
    const normalizeRequestOptionsForQueryOptions = normalizeRequestOptionsForQuery(
      query,
      ['enabled', 'limit', 'page', 'type'],
      options,
    );
    if (normalizeRequestOptionsForQueryOptions !== undefined) {
      options = normalizeRequestOptionsForQueryOptions;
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
