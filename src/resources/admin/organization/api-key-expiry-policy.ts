// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../core/resource';
import { APIPromise } from '../../../core/api-promise';
import { RequestOptions } from '../../../internal/request-options';

export class APIKeyExpiryPolicy extends APIResource {
  /**
   * Retrieve the organization's API key expiry policy. A null maximum means the
   * organization does not require expiration. Individual projects can set a stricter
   * limit.
   *
   * @example
   * ```ts
   * const organizationAPIKeyExpiryPolicy =
   *   await client.admin.organization.apiKeyExpiryPolicy.retrieve(
   *
   *   );
   * ```
   */
  retrieve(options?: RequestOptions): APIPromise<OrganizationAPIKeyExpiryPolicy> {
    return this._client.get(
      '/organization/api_key_expiry_policy',
      Promise.resolve(options).then<RequestOptions>((options) => ({
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }
}

export interface OrganizationAPIKeyExpiryPolicy {
  /**
   * When you create a key or update its expiration, the key must expire within this
   * many seconds. If null, this policy does not require expiration. Changing the
   * limit does not change existing expiration dates.
   */
  max_expiry_seconds: number | null;

  object: 'organization.api_key_expiry_policy';
}

export declare namespace APIKeyExpiryPolicy {
  export { type OrganizationAPIKeyExpiryPolicy as OrganizationAPIKeyExpiryPolicy };
}
