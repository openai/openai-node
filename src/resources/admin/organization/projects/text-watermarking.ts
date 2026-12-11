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

export class TextWatermarking extends APIResource {
  /**
   * Get a project's effective text watermarking model selection. Available only to
   * organizations enabled for text watermarking. Otherwise, returns HTTP 403 with
   * code text_watermarking_unavailable, even with a valid Admin API key.
   *
   * @example
   * ```ts
   * const projectTextWatermarking =
   *   await client.admin.organization.projects.textWatermarking.retrieve(
   *     'proj_123',
   *   );
   * ```
   */
  retrieve(projectID: string, options?: RequestOptions): APIPromise<ProjectTextWatermarking> {
    return this._client.get(
      path`/organization/projects/${projectID}/text_watermarking`,
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Replace a project's text watermarking selection or restore the organization
   * default. Available only to organizations enabled for text watermarking.
   * Otherwise, returns HTTP 403 with code text_watermarking_unavailable, even with a
   * valid Admin API key.
   *
   * @example
   * ```ts
   * const projectTextWatermarking =
   *   await client.admin.organization.projects.textWatermarking.update(
   *     'proj_123',
   *     {
   *       enabled_model_ids: ['model-id'],
   *       source: 'project_override',
   *     },
   *   );
   * ```
   */
  update(
    projectID: string,
    body: TextWatermarkingUpdateParams,
    options?: RequestOptions,
  ): APIPromise<ProjectTextWatermarking> {
    return this._client.post(
      path`/organization/projects/${projectID}/text_watermarking`,
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }
}

export interface ProjectTextWatermarking {
  enabled_model_ids: Array<string>;

  object: 'project.text_watermarking';

  source: 'organization_default' | 'project_override';
}

export interface TextWatermarkingUpdateParams {
  /**
   * Replace the selected model IDs. An empty list disables watermarking. Accepts at
   * most 100 distinct model IDs; duplicates are ignored.
   */
  enabled_model_ids?: Array<string>;

  /**
   * Use organization_default to restore inheritance without enabled_model_ids. Use
   * project_override with enabled_model_ids to create an override. A model list
   * without source also creates an override.
   */
  source?: 'organization_default' | 'project_override';
}

export declare namespace TextWatermarking {
  export {
    type ProjectTextWatermarking as ProjectTextWatermarking,
    type TextWatermarkingUpdateParams as TextWatermarkingUpdateParams,
  };
}
