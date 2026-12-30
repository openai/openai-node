// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../core/resource';
import * as ResponsesAPI from './responses';
import { APIPromise } from '../../../core/api-promise';
import { buildHeaders } from '../../../internal/headers';
import { RequestOptions } from '../../../internal/request-options';

/**
 * Create and manage model responses.
 */
export class InputTokens extends APIResource {
  /**
   * Returns input token counts of the request.
   *
   * Returns an object with `object` set to `response.input_tokens` and an
   * `input_tokens` count.
   *
   * @example
   * ```ts
   * const response =
   *   await client.beta.responses.inputTokens.count();
   * ```
   */
  count(
    params: InputTokenCountParams | null | undefined = {},
    options?: RequestOptions,
  ): APIPromise<InputTokenCountResponse> {
    const { betas, ...body } = params ?? {};
    return this._client.post(
      '/responses/input_tokens?beta=true',
      Promise.resolve(options).then<RequestOptions>((options) => ({
        body,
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

export interface InputTokenCountResponse {
  input_tokens: number;

  object: 'response.input_tokens';
}

export interface InputTokenCountParams {
  /**
   * Body param: Access-program settings to use when counting input tokens.
   */
  access_programs?: InputTokenCountParams.AccessPrograms;

  /**
   * Body param: The conversation that this response belongs to. Items from this
   * conversation are prepended to `input_items` for this response request. Input
   * items and output items from this response are automatically added to this
   * conversation after this response completes.
   */
  conversation?: string | ResponsesAPI.BetaResponseConversationParam | null;

  /**
   * Body param: The input items to count.
   */
  input?: string | Array<ResponsesAPI.BetaResponseContextInputItem> | null;

  /**
   * Body param: A system (or developer) message inserted into the model's context.
   * When used along with `previous_response_id`, the instructions from a previous
   * response will not be carried over to the next response. This makes it simple to
   * swap out system (or developer) messages in new responses.
   */
  instructions?: string | null;

  /**
   * Body param: Use the same model ID as in your Responses request. OpenAI offers a
   * wide range of models with different capabilities, performance characteristics,
   * and price points. Refer to the
   * [model guide](https://developers.openai.com/api/docs/models) to browse and
   * compare available models.
   */
  model?: string | null;

  /**
   * Body param: Whether to allow the model to run tool calls in parallel.
   */
  parallel_tool_calls?: boolean | null;

  /**
   * Body param: A model-owned style preset to apply to this request. Omit this
   * parameter to use the model's default style. Supported values may expand over
   * time. Values must be at most 64 characters.
   */
  personality?: (string & {}) | 'friendly' | 'pragmatic';

  /**
   * Body param: The unique ID of the previous response to the model. Use this to
   * create multi-turn conversations. Learn more about
   * [conversation state](https://developers.openai.com/api/docs/guides/conversation-state).
   * Cannot be used in conjunction with `conversation`.
   */
  previous_response_id?: string | null;

  /**
   * Body param: Configuration options for
   * [reasoning models](https://developers.openai.com/api/docs/guides/reasoning).
   */
  reasoning?: InputTokenCountParams.Reasoning | null;

  /**
   * Body param: Configuration options for a text response from the model. Can be
   * plain text or structured JSON data. Learn more:
   *
   * - [Text inputs and outputs](https://developers.openai.com/api/docs/guides/text)
   * - [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
   */
  text?: InputTokenCountParams.Text | null;

  /**
   * Body param: Controls which tool the model should use, if any.
   */
  tool_choice?:
    | ResponsesAPI.BetaToolChoiceOptions
    | ResponsesAPI.BetaToolChoiceAllowed
    | ResponsesAPI.BetaToolChoiceTypes
    | ResponsesAPI.BetaToolChoiceFunction
    | ResponsesAPI.BetaToolChoiceMcp
    | ResponsesAPI.BetaToolChoiceCustom
    | InputTokenCountParams.BetaSpecificProgrammaticToolCallingParam
    | ResponsesAPI.BetaToolChoiceApplyPatch
    | ResponsesAPI.BetaToolChoiceShell
    | null;

  /**
   * Body param: An array of tools the model may call while generating a response.
   * You can specify which tool to use by setting the `tool_choice` parameter.
   */
  tools?: Array<ResponsesAPI.BetaResponseContextTool> | null;

  /**
   * @deprecated Body param: The truncation strategy to use for the model response.
   *
   * - `auto`: If the input to this Response exceeds the model's context window size,
   *   the model will truncate the response to fit the context window by dropping
   *   items from the beginning of the conversation. On some models, trimming can
   *   begin earlier because the API subtracts the model's maximum output allowance
   *   from its input limit before counting tokens.
   * - `disabled` (default): If the input size will exceed the context window size
   *   for a model, the request will fail with a 400 error.
   */
  truncation?: 'auto' | 'disabled';

  /**
   * Header param: Optional beta features to enable for this request.
   */
  betas?: Array<'responses_multi_agent=v1'>;
}

export namespace InputTokenCountParams {
  /**
   * Access-program settings to use when counting input tokens.
   */
  export interface AccessPrograms {
    /**
     * The Cyber mode to use when counting input tokens. Use the same mode as your
     * generation request. Supported values are `standard`, `daybreak_blue`, and
     * `daybreak_red`. If omitted, counting uses Standard and does not automatically
     * select a Daybreak mode from the model or workspace access. Selecting a mode for
     * counting does not authorize generation or grant access to that mode. A
     * generation request independently applies its model and access requirements.
     */
    cyber?: 'standard' | 'daybreak_blue' | 'daybreak_red';
  }

  /**
   * Configuration options for
   * [reasoning models](https://developers.openai.com/api/docs/guides/reasoning).
   */
  export interface Reasoning {
    /**
     * Controls which reasoning items are rendered back to the model on later turns. If
     * omitted or set to `auto`, the model determines the context mode. The `gpt-5.6`
     * model family defaults to `all_turns`; earlier models default to `current_turn`.
     *
     * When returned on a response, this is the effective reasoning context mode used
     * for the response.
     */
    context?: 'auto' | 'current_turn' | 'all_turns' | null;

    /**
     * Controls how much the model reasons. Lower effort can reduce latency and
     * reasoning token use. Supported values and defaults depend on the model and API.
     * Values can include `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, and
     * `max`.
     *
     * The schema lists `medium` as the default. If you omit this field, the model's
     * default can be `none`. If you need `medium`, set it explicitly when supported. A
     * client that inserts `medium` can enable reasoning and cause the API to reject a
     * custom `temperature` or `top_p`.
     *
     * When creating a response, use `reasoning.effort`. In Chat Completions, use
     * `reasoning_effort`. The same model can accept `max` on Responses and reject it
     * on Chat Completions. Chat Completions can reject an explicit `null`. See the
     * [reasoning effort examples](https://developers.openai.com/api/docs/guides/reasoning#reasoning-effort).
     */
    effort?: 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' | null;

    /**
     * Experimental reasoning capabilities.
     */
    experimental?: Reasoning.Experimental;

    /**
     * @deprecated **Deprecated:** use `summary` instead.
     *
     * A summary of the reasoning performed by the model. This can be useful for
     * debugging and understanding the model's reasoning process. One of `auto`,
     * `concise`, or `detailed`.
     */
    generate_summary?: 'auto' | 'concise' | 'detailed' | null;

    /**
     * Controls the reasoning execution mode for the request. Some models support only
     * `standard`. With those models, omit `reasoning.mode` to use the default. See
     * [reasoning modes](https://developers.openai.com/api/docs/guides/reasoning#reasoning-mode).
     *
     * When returned on a response, this is the effective execution mode.
     */
    mode?: (string & {}) | 'standard' | 'pro';

    /**
     * A summary of the reasoning performed by the model. This can be useful for
     * debugging and understanding the model's reasoning process. One of `auto`,
     * `concise`, or `detailed`.
     *
     * Summary formats vary by model. Use `auto` to select the most detailed supported
     * summary.
     */
    summary?: 'auto' | 'concise' | 'detailed' | null;
  }

  export namespace Reasoning {
    /**
     * Experimental reasoning capabilities.
     */
    export interface Experimental {
      /**
       * To enable persistent reasoning, set `deadline` to `"24h"`, enable the `clock`
       * tool, and omit `reasoning.effort` or set it to null. Tool results and mid-turn
       * instructions keep the existing deadline. A new user turn after a final answer
       * starts another 24 hours.
       */
      persistent?: Experimental.Persistent;
    }

    export namespace Experimental {
      /**
       * To enable persistent reasoning, set `deadline` to `"24h"`, enable the `clock`
       * tool, and omit `reasoning.effort` or set it to null. Tool results and mid-turn
       * instructions keep the existing deadline. A new user turn after a final answer
       * starts another 24 hours.
       */
      export interface Persistent {
        /**
         * Allow up to 24 hours for the turn, including time spent waiting for tools. The
         * `reasoning_deadline` item records the exact UTC cutoff.
         */
        deadline: '24h';
      }
    }
  }

  /**
   * Configuration options for a text response from the model. Can be plain text or
   * structured JSON data. Learn more:
   *
   * - [Text inputs and outputs](https://developers.openai.com/api/docs/guides/text)
   * - [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
   */
  export interface Text {
    /**
     * An object specifying the format that the model must output.
     *
     * Configuring `{ "type": "json_schema" }` enables Structured Outputs, which
     * ensures the model will match your supplied JSON schema. Learn more in the
     * [Structured Outputs guide](https://developers.openai.com/api/docs/guides/structured-outputs).
     *
     * The default format is `{ "type": "text" }` with no additional options.
     *
     * Setting to `{ "type": "json_object" }` enables the older JSON mode, which
     * ensures the message the model generates is valid JSON. Using `json_schema` is
     * preferred for models that support it.
     */
    format?: ResponsesAPI.BetaResponseFormatTextConfig;

    /**
     * Constrains the verbosity of the model's response. Lower values will result in
     * more concise responses, while higher values will result in more verbose
     * responses. Currently supported values are `low`, `medium`, and `high`. The
     * default is `medium`.
     */
    verbosity?: 'low' | 'medium' | 'high' | null;
  }

  export interface BetaSpecificProgrammaticToolCallingParam {
    /**
     * The tool to call. Always `programmatic_tool_calling`.
     */
    type: 'programmatic_tool_calling';
  }
}

export declare namespace InputTokens {
  export {
    type InputTokenCountResponse as InputTokenCountResponse,
    type InputTokenCountParams as InputTokenCountParams,
  };
}
