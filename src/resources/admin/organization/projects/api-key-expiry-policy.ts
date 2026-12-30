// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import { APIPromise } from '../../../../core/api-promise';
import { RequestOptions } from '../../../../internal/request-options';
import { path } from '../../../../internal/utils/path';

export class APIKeyExpiryPolicy extends APIResource {
  /**
   * Retrieve the project's saved API key expiry limit and the effective limit. The
   * shorter limit applies. If only one limit is set, it applies. When the limits are
   * equal, `effective_max_expiry_seconds.source` is `project`. If
   * `effective_max_expiry_seconds` is null, expiration is optional.
   *
   * @example
   * ```ts
   * const projectAPIKeyExpiryPolicy =
   *   await client.admin.organization.projects.apiKeyExpiryPolicy.retrieve(
   *     'project_id',
   *   );
   * ```
   */
  retrieve(projectID: string, options?: RequestOptions): APIPromise<ProjectAPIKeyExpiryPolicy> {
    return this._client.get(
      path`/organization/projects/${projectID}/api_key_expiry_policy`,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }
}

export interface ProjectAPIKeyExpiryPolicy {
  /**
   * The shortest configured limit and its source. Null when expiration is optional.
   */
  effective_max_expiry_seconds: ProjectAPIKeyExpiryPolicy.EffectiveMaxExpirySeconds | null;

  /**
   * The project's saved limit in seconds, even if the organization sets a shorter
   * limit. This value is null if the project has no limit or expiry policies are
   * disabled.
   */
  max_expiry_seconds: number | null;

  object: 'project.api_key_expiry_policy';
}

export namespace ProjectAPIKeyExpiryPolicy {
  /**
   * The shortest configured limit and its source. Null when expiration is optional.
   */
  export interface EffectiveMaxExpirySeconds {
    /**
     * The scope that sets the effective limit. If the limits are equal, the source is
     * `project`.
     */
    source: 'organization' | 'project';

    /**
     * A key must expire within this many seconds of creation or its latest expiration
     * update. Changing the limit leaves existing expiration dates unchanged.
     */
    value: number;
  }
}

export declare namespace APIKeyExpiryPolicy {
  export { type ProjectAPIKeyExpiryPolicy as ProjectAPIKeyExpiryPolicy };
}
