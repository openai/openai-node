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

export class TextWatermarking extends APIResource {
  /**
   * Get the organization's default text watermarking model selection. Available only
   * to organizations enabled for text watermarking. Otherwise, returns HTTP 403 with
   * code text_watermarking_unavailable, even with a valid Admin API key.
   *
   * @example
   * ```ts
   * const organizationTextWatermarking =
   *   await client.admin.organization.textWatermarking.retrieve();
   * ```
   */
  retrieve(options?: RequestOptions): APIPromise<OrganizationTextWatermarking> {
    return this._client.get(
      '/organization/text_watermarking',
      resolveResourceRequestOptions(options, (options) => ({
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }

  /**
   * Replace the organization's default text watermarking model selection. The bare
   * model ID covers every `service_tier` except `ultrafast`, including `default`,
   * `flex`, `fast`, and `priority`. For `auto`, the resolved tier determines the
   * selection. To enable both regular and ultrafast requests where supported, send
   * `{"enabled_model_ids": ["gpt-5.6-sol", "gpt-5.6-sol (ultrafast)"]}`. Use the
   * suffix only in watermarking settings. Keep the bare model ID in generation
   * requests. Available only to organizations enabled for text watermarking.
   * Otherwise, returns HTTP 403 with code text_watermarking_unavailable, even with a
   * valid Admin API key.
   *
   * @example
   * ```ts
   * const organizationTextWatermarking =
   *   await client.admin.organization.textWatermarking.update();
   * ```
   */
  update(
    body: TextWatermarkingUpdateParams,
    options?: RequestOptions,
  ): APIPromise<OrganizationTextWatermarking> {
    return this._client.post(
      '/organization/text_watermarking',
      resolveResourceRequestOptions(options, (options) => ({
        body,
        ...options,
        __security: { adminAPIKeyAuth: true },
      })),
    );
  }
}

export interface OrganizationTextWatermarking {
  enabled_model_ids: Array<string>;

  object: 'organization.text_watermarking';
}

export interface TextWatermarkingUpdateParams {
  /**
   * Replace the selected model IDs. An empty list disables watermarking. Accepts at
   * most 100 distinct model IDs; duplicates are ignored.
   */
  enabled_model_ids?: Array<string>;
}

export declare namespace TextWatermarking {
  export {
    type OrganizationTextWatermarking as OrganizationTextWatermarking,
    type TextWatermarkingUpdateParams as TextWatermarkingUpdateParams,
  };
}
