// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../core/resource';
import * as ServiceTierSettingsAPI from './projects/service-tier-settings';
import { APIPromise } from '../../../core/api-promise';
import { RequestOptions } from '../../../internal/request-options';

function resolveResourceRequestOptions(
  options: RequestOptions | undefined,
  buildOptions: (options: RequestOptions | undefined) => RequestOptions | Promise<RequestOptions>,
): Promise<RequestOptions> {
  return Promise.resolve(options).then(buildOptions);
}

export class ServiceTierSettings extends APIResource {
  /**
   * Retrieve the enabled tiers for the organization bound to the Admin API key.
   *
   * @example
   * ```ts
   * const organizationServiceTierSettings =
   *   await client.admin.organization.serviceTierSettings.retrieve();
   * ```
   */
  retrieve(options?: RequestOptions): APIPromise<OrganizationServiceTierSettings> {
    return this._client.get(
      '/organization/service_tier_settings',
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Choose which service tiers requests in this organization can use. Requires
   * organization.read and organization.write. See
   * [`service_tier` in the Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create).
   *
   * @example
   * ```ts
   * const organizationServiceTierSettings =
   *   await client.admin.organization.serviceTierSettings.update(
   *     { enabled_tiers: 'all' },
   *   );
   * ```
   */
  update(
    body: ServiceTierSettingUpdateParams,
    options?: RequestOptions,
  ): APIPromise<OrganizationServiceTierSettings> {
    return this._client.post(
      '/organization/service_tier_settings',
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }
}

export interface OrganizationServiceTierSettings {
  /**
   * Additional service tiers that requests in this organization can use. Use `"all"`
   * to allow current and future tiers, or `[]` to allow only Standard. Project
   * settings and tier eligibility still apply.
   */
  enabled_tiers: 'all' | Array<ServiceTierSettingsAPI.ProjectOptionalServiceTier>;

  object: 'organization.service_tier_settings';
}

export interface ServiceTierSettingUpdateParams {
  /**
   * Additional service tiers that requests in this organization can use. Use `"all"`
   * to allow current and future tiers, or `[]` to allow only Standard. Project
   * settings and tier eligibility still apply.
   */
  enabled_tiers: 'all' | Array<ServiceTierSettingsAPI.ProjectOptionalServiceTier>;
}

export declare namespace ServiceTierSettings {
  export {
    type OrganizationServiceTierSettings as OrganizationServiceTierSettings,
    type ServiceTierSettingUpdateParams as ServiceTierSettingUpdateParams,
  };
}
