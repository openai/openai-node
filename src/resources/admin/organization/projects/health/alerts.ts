// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../../core/resource';
import * as AlertsAPI from '../../health/alerts';
import { APIPromise } from '../../../../../core/api-promise';
import { RequestOptions } from '../../../../../internal/request-options';
import { path } from '../../../../../internal/utils/path';

function resolveResourceRequestOptions(
  options: RequestOptions | undefined,
  buildOptions: (options: RequestOptions | undefined) => RequestOptions | Promise<RequestOptions>,
): Promise<RequestOptions> {
  return Promise.resolve(options).then(buildOptions);
}

export class Alerts extends APIResource {
  /**
   * Retrieve a retained notification owned by this project using an organization
   * Admin API key.
   *
   * @example
   * ```ts
   * const healthAlert =
   *   await client.admin.organization.projects.health.alerts.retrieve(
   *     'alert_id',
   *     { project_id: 'x' },
   *   );
   * ```
   */
  retrieve(
    alertID: string,
    params: AlertRetrieveParams,
    options?: RequestOptions,
  ): APIPromise<AlertsAPI.HealthAlert> {
    const { project_id } = params;
    return this._client.get(
      path`/organization/projects/${project_id}/health/alerts/${alertID}`,
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }
}

export interface AlertRetrieveParams {
  project_id: string;
}

export declare namespace Alerts {
  export { type AlertRetrieveParams as AlertRetrieveParams };
}
