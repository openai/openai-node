// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../core/resource';
import { APIPromise } from '../../../core/api-promise';
import { RequestOptions } from '../../../internal/request-options';

function resolveResourceRequestOptions(
  options: RequestOptions | undefined,
  buildOptions: (options: RequestOptions | undefined) => RequestOptions | Promise<RequestOptions>,
): Promise<RequestOptions> {
  return Promise.resolve(options).then(buildOptions);
}

export class APIKeySettings extends APIResource {
  /**
   * Retrieve the organization policy for creating new project-attached keys.
   *
   * @example
   * ```ts
   * const organizationAPIKeySettings =
   *   await client.admin.organization.apiKeySettings.retrieve();
   * ```
   */
  retrieve(options?: RequestOptions): APIPromise<OrganizationAPIKeySettings> {
    return this._client.get(
      '/organization/api_key_settings',
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Update which project-attached keys can be created. Requires organization.read
   * and organization.write. Omitted key types retain their current policy.
   *
   * @example
   * ```ts
   * const organizationAPIKeySettings =
   *   await client.admin.organization.apiKeySettings.update({
   *     creation: {
   *       user_owned_project_keys: { allowed: true },
   *     },
   *   });
   * ```
   */
  update(body: APIKeySettingUpdateParams, options?: RequestOptions): APIPromise<OrganizationAPIKeySettings> {
    return this._client.post(
      '/organization/api_key_settings',
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }
}

export type APIKeyCreationUpdate =
  | APIKeyCreationUpdate.UserOwnedProjectKeysUpdate
  | APIKeyCreationUpdate.ServiceAccountKeysUpdate;

export namespace APIKeyCreationUpdate {
  export interface UserOwnedProjectKeysUpdate {
    user_owned_project_keys: UserOwnedProjectKeysUpdate.UserOwnedProjectKeys;

    service_account_keys?: UserOwnedProjectKeysUpdate.ServiceAccountKeys;
  }

  export namespace UserOwnedProjectKeysUpdate {
    export interface UserOwnedProjectKeys {
      /**
       * Whether new keys of this type can be created.
       */
      allowed: boolean;
    }

    export interface ServiceAccountKeys {
      /**
       * Whether new keys of this type can be created.
       */
      allowed: boolean;
    }
  }

  export interface ServiceAccountKeysUpdate {
    service_account_keys: ServiceAccountKeysUpdate.ServiceAccountKeys;

    user_owned_project_keys?: ServiceAccountKeysUpdate.UserOwnedProjectKeys;
  }

  export namespace ServiceAccountKeysUpdate {
    export interface ServiceAccountKeys {
      /**
       * Whether new keys of this type can be created.
       */
      allowed: boolean;
    }

    export interface UserOwnedProjectKeys {
      /**
       * Whether new keys of this type can be created.
       */
      allowed: boolean;
    }
  }
}

export interface OrganizationAPIKeySettings {
  /**
   * Null when governance is unavailable.
   */
  creation: OrganizationAPIKeySettings.Creation | null;

  object: 'organization.api_key_settings';
}

export namespace OrganizationAPIKeySettings {
  /**
   * Null when governance is unavailable.
   */
  export interface Creation {
    service_account_keys: Creation.ServiceAccountKeys;

    user_owned_project_keys: Creation.UserOwnedProjectKeys;
  }

  export namespace Creation {
    export interface ServiceAccountKeys {
      /**
       * Whether new keys of this type can be created.
       */
      allowed: boolean;
    }

    export interface UserOwnedProjectKeys {
      /**
       * Whether new keys of this type can be created.
       */
      allowed: boolean;
    }
  }
}

export interface APIKeySettingUpdateParams {
  creation: APIKeyCreationUpdate;
}

export declare namespace APIKeySettings {
  export {
    type APIKeyCreationUpdate as APIKeyCreationUpdate,
    type OrganizationAPIKeySettings as OrganizationAPIKeySettings,
    type APIKeySettingUpdateParams as APIKeySettingUpdateParams,
  };
}
