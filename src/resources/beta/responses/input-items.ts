// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../core/resource';
import * as ResponsesAPI from './responses';
import { BetaResponseItemsPage } from './responses';
import { CursorPage, type CursorPageParams, PagePromise } from '../../../core/pagination';
import { buildHeaders } from '../../../internal/headers';
import { RequestOptions } from '../../../internal/request-options';
import { path } from '../../../internal/utils/path';
import {
  normalizeRequestOptionsForQuery,
  type QueryParams,
  type QueryRequestOptions,
} from '../../../internal/query-request-options';

function resolveResourceRequestOptions(
  options: RequestOptions | undefined,
  buildOptions: (options: RequestOptions | undefined) => RequestOptions | Promise<RequestOptions>,
): Promise<RequestOptions> {
  return Promise.resolve(options).then(buildOptions);
}

/**
 * Create and manage model responses.
 */
export class InputItems extends APIResource {
  /**
   * Returns a list of input items for a given response.
   *
   * @example
   * ```ts
   * // Automatically fetches more pages as needed.
   * for await (const betaResponseItem of client.beta.responses.inputItems.list(
   *   'response_id',
   * )) {
   *   // ...
   * }
   * ```
   */
  list(
    responseID: string,
    params?: QueryParams<InputItemListParams> | null | undefined,
    options?: RequestOptions,
  ): PagePromise<BetaResponseItemsPage, ResponsesAPI.BetaResponseItem>;
  list(
    responseID: string,
    options?: QueryRequestOptions<InputItemListParams>,
  ): PagePromise<BetaResponseItemsPage, ResponsesAPI.BetaResponseItem>;
  list(
    responseID: string,
    params: InputItemListParams | QueryRequestOptions | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<BetaResponseItemsPage, ResponsesAPI.BetaResponseItem> {
    const normalizedOptions = normalizeRequestOptionsForQuery(
      params,
      ['after', 'betas', 'include', 'limit', 'order'],
      options,
    );
    if (normalizedOptions !== undefined) {
      options = normalizedOptions;
      params = {};
    }
    params = params as InputItemListParams | null | undefined;
    const { betas, ...query } = params ?? {};
    return this._client.getAPIList(
      path`/responses/${responseID}/input_items?beta=true`,
      CursorPage<ResponsesAPI.BetaResponseItem>,
      resolveResourceRequestOptions(options, (options) => ({
        query,
        ...options,
        headers: buildHeaders([
          { ...(betas?.toString() != null ? { 'openai-beta': betas?.toString() } : undefined) },
          options?.headers,
        ]),
        __security: { bearerAuth: true },
      })),
    );
  }
}

/**
 * A list of Response items.
 */
export interface BetaResponseItemList {
  /**
   * A list of items used to generate this response.
   */
  data: Array<ResponsesAPI.BetaResponseItem>;

  /**
   * The ID of the first item in the list.
   */
  first_id: string;

  /**
   * Whether there are more items available.
   */
  has_more: boolean;

  /**
   * The ID of the last item in the list.
   */
  last_id: string;

  /**
   * The type of object returned, must be `list`.
   */
  object: 'list';
}

export interface InputItemListParams extends CursorPageParams {
  /**
   * Query param: Additional fields to include in the response. See the `include`
   * parameter for Response creation above for more information.
   */
  include?: Array<ResponsesAPI.BetaResponseIncludable>;

  /**
   * Query param: The order to return the input items in. Default is `desc`.
   *
   * - `asc`: Return the input items in ascending order.
   * - `desc`: Return the input items in descending order.
   */
  order?: 'asc' | 'desc';

  /**
   * Header param: Optional beta features to enable for this request.
   */
  betas?: Array<'responses_multi_agent=v1'>;
}

export declare namespace InputItems {
  export {
    type BetaResponseItemList as BetaResponseItemList,
    type InputItemListParams as InputItemListParams,
  };
}

export { type BetaResponseItemsPage };
