// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import { APIPromise } from '../../../../core/api-promise';
import { RequestOptions } from '../../../../internal/request-options';
import { path } from '../../../../internal/utils/path';

function resolveResourceRequestOptions(
  options: RequestOptions | undefined,
  buildOptions: (options: RequestOptions | undefined) => RequestOptions | Promise<RequestOptions>,
): Promise<RequestOptions> {
  return Promise.resolve(options).then(buildOptions);
}

export class Alerts extends APIResource {
  /**
   * Retrieve an immutable trigger or recovery snapshot, retained for 30 days.
   *
   * @example
   * ```ts
   * const healthAlert =
   *   await client.admin.organization.health.alerts.retrieve(
   *     'alert_id',
   *   );
   * ```
   */
  retrieve(alertID: string, options?: RequestOptions): APIPromise<HealthAlert> {
    return this._client.get(
      path`/organization/health/alerts/${alertID}`,
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }
}

export interface HealthAlert {
  id: string;

  alert_rule_id: string;

  /**
   * Initial notification persistence, in Unix seconds.
   */
  created_at: number;

  dimensions: HealthAlert.Dimensions;

  measurement:
    | HealthAlert.ErrorRate
    | HealthAlert.PromptCacheHitRate
    | HealthAlert.RateLimitUtilization
    | HealthAlert.ServiceTierFallbackRate;

  object: 'health.alert' | 'service_health.alert';

  /**
   * Evaluated transition time, in Unix seconds.
   */
  occurred_at: number;

  type: 'triggered' | 'resolved';

  window: HealthAlert.Window;

  /**
   * Present only on legacy notifications.
   */
  group_by?: Array<string>;
}

export namespace HealthAlert {
  export interface Dimensions {
    model: string | null;

    project_id: string | null;

    service_tier: string | null;

    /**
     * Independently evaluated 4xx or 5xx code. Omitted for legacy aggregate snapshots
     * and other alert types.
     */
    http_status?: number;

    observability_tag?: string;
  }

  export interface ErrorRate {
    /**
     * Requests with dimensions.http_status for per-status rules; all 5xx errors for
     * legacy aggregate snapshots.
     */
    error_count: number;

    /**
     * All matching requests, including successes and other HTTP statuses.
     */
    request_count: number;

    threshold: number;

    type: 'error_rate';

    value: number;
  }

  export interface PromptCacheHitRate {
    cached_input_token_count: number;

    input_token_count: number;

    threshold: number;

    type: 'prompt_cache_hit_rate';

    value: number;
  }

  export interface RateLimitUtilization {
    /**
     * Configured consecutive breaching minutes required to trigger.
     */
    consecutive_minutes: number;

    metric: 'rpm' | 'tpm';

    /**
     * Enforced quota scope, which can be shared by multiple models.
     */
    rate_limit_scope: string;

    threshold: number;

    type: 'rate_limit_utilization';

    /**
     * Peak utilization of the enforced bucket in the evaluated minute.
     */
    value: number;
  }

  export interface ServiceTierFallbackRate {
    /**
     * Eligible routing attempts in the evaluated window.
     */
    eligible_attempt_count: number;

    /**
     * Eligible attempts downgraded to standard due to capacity.
     */
    fallback_count: number;

    /**
     * Effective requested service tier.
     */
    source_tier: 'fast';

    threshold: number;

    type: 'service_tier_fallback_rate';

    /**
     * Fallback count divided by eligible attempt count.
     */
    value: number;
  }

  export interface Window {
    /**
     * Exclusive window end, in Unix seconds.
     */
    ended_at: number;

    /**
     * Inclusive window start, in Unix seconds.
     */
    started_at: number;
  }
}

export declare namespace Alerts {
  export { type HealthAlert as HealthAlert };
}
