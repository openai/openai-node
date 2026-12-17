// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../core/resource';
import * as Shared from '../shared';
import * as ItemsAPI from './items';
import {
  ConversationItem,
  ConversationItemList,
  ConversationItemsPage,
  ItemCreateParams,
  ItemDeleteParams,
  ItemListParams,
  ItemRetrieveParams,
  Items,
} from './items';
import * as ResponsesAPI from '../responses/responses';
import { APIPromise } from '../../core/api-promise';
import { RequestOptions } from '../../internal/request-options';
import { path } from '../../internal/utils/path';

/**
 * Manage conversations and conversation items.
 */
export class Conversations extends APIResource {
  items: ItemsAPI.Items = new ItemsAPI.Items(this._client);

  /**
   * Create a conversation.
   */
  create(
    body: ConversationCreateParams | null | undefined = {},
    options?: RequestOptions,
  ): APIPromise<Conversation> {
    return this._client.post(
      '/conversations',
      Promise.resolve(options).then<RequestOptions>((options) => ({
        body,
        ...options,
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Get a conversation
   */
  retrieve(conversationID: string, options?: RequestOptions): APIPromise<Conversation> {
    return this._client.get(
      path`/conversations/${conversationID}`,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        ...options,
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Update a conversation
   */
  update(
    conversationID: string,
    body: ConversationUpdateParams,
    options?: RequestOptions,
  ): APIPromise<Conversation> {
    return this._client.post(
      path`/conversations/${conversationID}`,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        body,
        ...options,
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Delete a conversation. Items in the conversation will not be deleted.
   */
  delete(conversationID: string, options?: RequestOptions): APIPromise<ConversationDeletedResource> {
    return this._client.delete(
      path`/conversations/${conversationID}`,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        ...options,
        __security: { bearerAuth: true },
      })),
    );
  }
}

/**
 * A screenshot of a computer.
 */
export interface ComputerScreenshotContent {
  /**
   * The detail level of the screenshot image to be sent to the model. One of `high`,
   * `low`, `auto`, or `original`. Defaults to `auto`.
   */
  detail: ResponsesAPI.ImageDetail;

  /**
   * The identifier of an uploaded file that contains the screenshot.
   */
  file_id: string | null;

  /**
   * The URL of the screenshot image.
   */
  image_url: string | null;

  /**
   * Specifies the event type. For a computer screenshot, this property is always set
   * to `computer_screenshot`.
   */
  type: 'computer_screenshot';

  /**
   * Marks the exact end of a reusable prompt prefix. When `ttl` is omitted, the
   * breakpoint inherits the request's `prompt_cache_options.ttl`; the boundary is
   * not rounded to a token block.
   */
  prompt_cache_breakpoint?: ComputerScreenshotContent.PromptCacheBreakpoint;
}

export namespace ComputerScreenshotContent {
  /**
   * Marks the exact end of a reusable prompt prefix. When `ttl` is omitted, the
   * breakpoint inherits the request's `prompt_cache_options.ttl`; the boundary is
   * not rounded to a token block.
   */
  export interface PromptCacheBreakpoint {
    /**
     * The breakpoint mode. Always `explicit`.
     */
    mode: 'explicit';

    /**
     * The minimum lifetime of this cache breakpoint. Defaults to the request TTL.
     */
    ttl?: '30m' | '12h';
  }
}

export interface Conversation {
  /**
   * The unique ID of the conversation.
   */
  id: string;

  /**
   * The time at which the conversation was created, measured in seconds since the
   * Unix epoch.
   */
  created_at: number;

  /**
   * Set of 16 key-value pairs that can be attached to an object. This can be useful
   * for storing additional information about the object in a structured format, and
   * querying for objects via API or the dashboard. Keys are strings with a maximum
   * length of 64 characters. Values are strings with a maximum length of 512
   * characters.
   */
  metadata: unknown;

  /**
   * The object type, which is always `conversation`.
   */
  object: 'conversation';
}

export interface ConversationDeleted {
  id: string;

  deleted: boolean;

  object: 'conversation.deleted';
}

export interface ConversationDeletedResource {
  id: string;

  deleted: boolean;

  object: 'conversation.deleted';
}

/**
 * A message input to the model with a role indicating instruction following
 * hierarchy. Instructions given with the `developer` or `system` role take
 * precedence over instructions given with the `user` role. Messages with the
 * `assistant` role are presumed to have been generated by the model in previous
 * interactions.
 */
export type ConversationInputItem =
  | ResponsesAPI.EasyInputMessage
  | ConversationInputItem.Message
  | ResponsesAPI.ResponseOutputMessage
  | ResponsesAPI.ResponseFileSearchToolCall
  | ResponsesAPI.ResponseComputerToolCall
  | ConversationInputItem.ComputerCallOutput
  | ResponsesAPI.ResponseFunctionWebSearch
  | ResponsesAPI.ResponseFunctionToolCall
  | ConversationInputItem.FunctionCallOutput
  | ConversationInputItem.ToolSearchCall
  | ResponsesAPI.ResponseToolSearchOutputItemParam
  | ConversationInputItem.AdditionalTools
  | ResponsesAPI.ResponseReasoningItem
  | ResponsesAPI.ResponseCompactionItemParam
  | ConversationInputItem.ImageGenerationCall
  | ResponsesAPI.ResponseCodeInterpreterToolCall
  | ConversationInputItem.LocalShellCall
  | ConversationInputItem.LocalShellCallOutput
  | ConversationInputItem.ShellCall
  | ConversationInputItem.ShellCallOutput
  | ConversationInputItem.ApplyPatchCall
  | ConversationInputItem.ApplyPatchCallOutput
  | ConversationInputItem.McpListTools
  | ConversationInputItem.McpApprovalRequest
  | ConversationInputItem.McpApprovalResponse
  | ConversationInputItem.McpCall
  | ResponsesAPI.ResponseCustomToolCallOutput
  | ResponsesAPI.ResponseCustomToolCall
  | ConversationInputItem.CompactionTrigger
  | ConversationInputItem.ItemReference
  | ConversationInputItem.Program
  | ConversationInputItem.ProgramOutput;

export namespace ConversationInputItem {
  /**
   * A message input to the model with a role indicating instruction following
   * hierarchy. Instructions given with the `developer` or `system` role take
   * precedence over instructions given with the `user` role.
   */
  export interface Message {
    /**
     * A list of one or many input items to the model, containing different content
     * types.
     */
    content: ResponsesAPI.ResponseInputMessageContentList;

    /**
     * The role of the message input. One of `user`, `system`, or `developer`.
     */
    role: 'user' | 'system' | 'developer';

    /**
     * The status of item. One of `in_progress`, `completed`, or `incomplete`.
     * Populated when items are returned via API.
     */
    status?: 'in_progress' | 'completed' | 'incomplete';

    /**
     * The type of the message input. Always set to `message`.
     */
    type?: 'message';
  }

  /**
   * The output of a computer tool call.
   */
  export interface ComputerCallOutput {
    /**
     * The ID of the computer tool call that produced the output.
     */
    call_id: string;

    /**
     * A computer screenshot image used with the computer use tool.
     */
    output: ResponsesAPI.ResponseComputerToolCallOutputScreenshot;

    /**
     * The type of the computer tool call output. Always `computer_call_output`.
     */
    type: 'computer_call_output';

    /**
     * The ID of the computer tool call output.
     */
    id?: string | null;

    /**
     * The safety checks reported by the API that have been acknowledged by the
     * developer.
     */
    acknowledged_safety_checks?: Array<ComputerCallOutput.AcknowledgedSafetyCheck> | null;

    /**
     * The status of the message input. One of `in_progress`, `completed`, or
     * `incomplete`. Populated when input items are returned via API.
     */
    status?: 'in_progress' | 'completed' | 'incomplete' | null;
  }

  export namespace ComputerCallOutput {
    /**
     * A pending safety check for the computer call.
     */
    export interface AcknowledgedSafetyCheck {
      /**
       * The ID of the pending safety check.
       */
      id: string;

      /**
       * The type of the pending safety check.
       */
      code?: string | null;

      /**
       * Details about the pending safety check.
       */
      message?: string | null;
    }
  }

  /**
   * The output of a function tool call.
   */
  export interface FunctionCallOutput {
    /**
     * Tool output can mix text, images, files, and audio. Each audio part requires
     * either an uploaded file ID in `file_id` or a base64 data URL in `audio_url`,
     * never both. Submit tool audio when creating a response over HTTP or WebSocket
     * (`response.create`), counting input tokens, or compacting. `response.steer` and
     * direct Conversations writes do not support tool audio.
     */
    output: string | ResponsesAPI.ResponseFunctionCallOutputItemList;

    /**
     * The type of the function tool call output. Always `function_call_output`.
     */
    type: 'function_call_output';

    /**
     * The unique ID of the function tool call output. Populated when this item is
     * returned via API.
     */
    id?: string | null;

    /**
     * The unique ID of the function tool call generated by the model.
     */
    call_id?: string | null;

    /**
     * The execution context that produced this tool call.
     */
    caller?: FunctionCallOutput.Direct | FunctionCallOutput.Program | null;

    /**
     * The name of the tool that produced the output.
     */
    name?: string | null;

    /**
     * The namespace of the tool that produced the output.
     */
    namespace?: string | null;

    /**
     * The status of the item. One of `in_progress`, `completed`, or `incomplete`.
     * Populated when items are returned via API.
     */
    status?: 'in_progress' | 'completed' | 'incomplete' | null;
  }

  export namespace FunctionCallOutput {
    export interface Direct {
      /**
       * The caller type. Always `direct`.
       */
      type: 'direct';
    }

    export interface Program {
      /**
       * The call ID of the program item that produced this tool call.
       */
      caller_id: string;

      /**
       * The caller type. Always `program`.
       */
      type: 'program';
    }
  }

  export interface ToolSearchCall {
    /**
     * The arguments supplied to the tool search call.
     */
    arguments: unknown;

    /**
     * The item type. Always `tool_search_call`.
     */
    type: 'tool_search_call';

    /**
     * The unique ID of this tool search call.
     */
    id?: string | null;

    /**
     * The unique ID of the tool search call generated by the model.
     */
    call_id?: string | null;

    /**
     * Whether tool search was executed by the server or by the client.
     */
    execution?: 'server' | 'client';

    /**
     * The status of the tool search call.
     */
    status?: 'in_progress' | 'completed' | 'incomplete' | null;
  }

  export interface AdditionalTools {
    /**
     * The role that provided the additional tools. Only `developer` is supported.
     */
    role: 'developer';

    /**
     * A list of additional tools made available at this item.
     */
    tools: Array<ResponsesAPI.ReplayTool>;

    /**
     * The item type. Always `additional_tools`.
     */
    type: 'additional_tools';

    /**
     * The unique ID of this additional tools item.
     */
    id?: string | null;
  }

  /**
   * An image generation request made by the model.
   */
  export interface ImageGenerationCall {
    /**
     * The unique ID of the image generation call.
     */
    id: string;

    /**
     * The generated image encoded in base64.
     */
    result: string | null;

    /**
     * The status of the image generation call.
     */
    status: 'in_progress' | 'completed' | 'generating' | 'failed';

    /**
     * The type of the image generation call. Always `image_generation_call`.
     */
    type: 'image_generation_call';

    /**
     * The action used for image generation.
     */
    action?: 'generate' | 'edit' | 'auto' | null;

    /**
     * The background setting used for generation.
     */
    background?: 'transparent' | 'opaque' | 'auto' | null;

    /**
     * Details of a moderation failure, when available.
     */
    error?: ImageGenerationCall.Error;

    /**
     * The output format used for generation.
     */
    output_format?: 'png' | 'webp' | 'jpeg' | 'gif' | 'svg' | null;

    /**
     * The quality of the image generated by the image generation tool call. One of
     * `low`, `medium`, `high`, `xhigh`, `max`, or `auto`.
     */
    quality?: 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'auto' | null;

    /**
     * The prompt that was used after any model prompt rewriting.
     */
    revised_prompt?: string | null;

    /**
     * The image dimensions as a `WIDTHxHEIGHT` string, for example `1536x864`.
     */
    size?: (string & {}) | '1024x1024' | '1024x1536' | '1536x1024' | null;

    svg_usage?: ImageGenerationCall.SvgUsage;
  }

  export namespace ImageGenerationCall {
    /**
     * Details of a moderation failure, when available.
     */
    export interface Error {
      /**
       * The error code.
       */
      code: string | null;

      /**
       * A description of the error.
       */
      message: string;

      /**
       * The related request parameter.
       */
      param: string | null;

      /**
       * The error type.
       */
      type: string;

      /**
       * Public details for a `moderation_blocked` error, when available.
       */
      moderation_details?: Error.ModerationDetails;
    }

    export namespace Error {
      /**
       * Public details for a `moderation_blocked` error, when available.
       */
      export interface ModerationDetails {
        /**
         * Public moderation categories. New category values may be added over time.
         */
        categories: Array<string>;

        /**
         * The stage where moderation blocked the image generation call.
         */
        moderation_stage: 'input' | 'output' | 'unknown';
      }
    }

    export interface SvgUsage {
      input_tokens: number;

      model: string;

      output_tokens: number;

      reasoning_tokens: number;

      total_tokens: number;
    }
  }

  /**
   * A tool call to run a command on the local shell.
   */
  export interface LocalShellCall {
    /**
     * The unique ID of the local shell call.
     */
    id: string;

    /**
     * Execute a shell command on the server.
     */
    action: LocalShellCall.Action;

    /**
     * The unique ID of the local shell tool call generated by the model.
     */
    call_id: string;

    /**
     * The status of the local shell call.
     */
    status: 'in_progress' | 'completed' | 'incomplete';

    /**
     * The type of the local shell call. Always `local_shell_call`.
     */
    type: 'local_shell_call';
  }

  export namespace LocalShellCall {
    /**
     * Execute a shell command on the server.
     */
    export interface Action {
      /**
       * The command to run.
       */
      command: Array<string>;

      /**
       * Environment variables to set for the command.
       */
      env: { [key: string]: string };

      /**
       * The type of the local shell action. Always `exec`.
       */
      type: 'exec';

      /**
       * Optional timeout in milliseconds for the command.
       */
      timeout_ms?: number | null;

      /**
       * Optional user to run the command as.
       */
      user?: string | null;

      /**
       * Optional working directory to run the command in.
       */
      working_directory?: string | null;
    }
  }

  /**
   * The output of a local shell tool call.
   */
  export interface LocalShellCallOutput {
    /**
     * The unique ID of the local shell tool call generated by the model.
     */
    id: string;

    /**
     * A JSON string of the output of the local shell tool call.
     */
    output: string;

    /**
     * The type of the local shell tool call output. Always `local_shell_call_output`.
     */
    type: 'local_shell_call_output';

    /**
     * The status of the item. One of `in_progress`, `completed`, or `incomplete`.
     */
    status?: 'in_progress' | 'completed' | 'incomplete' | null;
  }

  /**
   * A tool representing a request to execute one or more shell commands.
   */
  export interface ShellCall {
    /**
     * The shell commands and limits that describe how to run the tool call.
     */
    action: ShellCall.Action;

    /**
     * The unique ID of the shell tool call generated by the model.
     */
    call_id: string;

    /**
     * The type of the item. Always `shell_call`.
     */
    type: 'shell_call';

    /**
     * The unique ID of the shell tool call. Populated when this item is returned via
     * API.
     */
    id?: string | null;

    /**
     * The execution context that produced this tool call.
     */
    caller?: ShellCall.Direct | ShellCall.Program | null;

    /**
     * The environment to execute the shell commands in.
     */
    environment?: ResponsesAPI.LocalEnvironment | ResponsesAPI.ContainerReference | null;

    /**
     * The status of the shell call. One of `in_progress`, `completed`, or
     * `incomplete`.
     */
    status?: 'in_progress' | 'completed' | 'incomplete' | null;
  }

  export namespace ShellCall {
    /**
     * The shell commands and limits that describe how to run the tool call.
     */
    export interface Action {
      /**
       * Ordered shell commands for the execution environment to run.
       */
      commands: Array<string>;

      /**
       * Maximum number of UTF-8 characters to capture from combined stdout and stderr
       * output.
       */
      max_output_length?: number | null;

      /**
       * Maximum wall-clock time in milliseconds to allow the shell commands to run.
       */
      timeout_ms?: number | null;
    }

    export interface Direct {
      /**
       * The caller type. Always `direct`.
       */
      type: 'direct';
    }

    export interface Program {
      /**
       * The call ID of the program item that produced this tool call.
       */
      caller_id: string;

      /**
       * The caller type. Always `program`.
       */
      type: 'program';
    }
  }

  /**
   * The streamed output items emitted by a shell tool call.
   */
  export interface ShellCallOutput {
    /**
     * The unique ID of the shell tool call generated by the model.
     */
    call_id: string;

    /**
     * Captured chunks of stdout and stderr output, along with their associated
     * outcomes.
     */
    output: Array<ResponsesAPI.ResponseFunctionShellCallOutputContent>;

    /**
     * The type of the item. Always `shell_call_output`.
     */
    type: 'shell_call_output';

    /**
     * The unique ID of the shell tool call output. Populated when this item is
     * returned via API.
     */
    id?: string | null;

    /**
     * The execution context that produced this tool call.
     */
    caller?: ShellCallOutput.Direct | ShellCallOutput.Program | null;

    /**
     * The maximum number of UTF-8 characters captured for this shell call's combined
     * output.
     */
    max_output_length?: number | null;

    /**
     * The status of the shell call output.
     */
    status?: 'in_progress' | 'completed' | 'incomplete' | null;
  }

  export namespace ShellCallOutput {
    export interface Direct {
      /**
       * The caller type. Always `direct`.
       */
      type: 'direct';
    }

    export interface Program {
      /**
       * The call ID of the program item that produced this tool call.
       */
      caller_id: string;

      /**
       * The caller type. Always `program`.
       */
      type: 'program';
    }
  }

  /**
   * A tool call representing a request to create, delete, or update files using diff
   * patches.
   */
  export interface ApplyPatchCall {
    /**
     * The unique ID of the apply patch tool call generated by the model.
     */
    call_id: string;

    /**
     * The specific create, delete, or update instruction for the apply_patch tool
     * call.
     */
    operation: ApplyPatchCall.CreateFile | ApplyPatchCall.DeleteFile | ApplyPatchCall.UpdateFile;

    /**
     * The status of the apply patch tool call. One of `in_progress` or `completed`.
     */
    status: 'in_progress' | 'completed';

    /**
     * The type of the item. Always `apply_patch_call`.
     */
    type: 'apply_patch_call';

    /**
     * The unique ID of the apply patch tool call. Populated when this item is returned
     * via API.
     */
    id?: string | null;

    /**
     * The execution context that produced this tool call.
     */
    caller?: ApplyPatchCall.Direct | ApplyPatchCall.Program | null;
  }

  export namespace ApplyPatchCall {
    /**
     * Instruction for creating a new file via the apply_patch tool.
     */
    export interface CreateFile {
      /**
       * Unified diff content to apply when creating the file.
       */
      diff: string;

      /**
       * Path of the file to create relative to the workspace root.
       */
      path: string;

      /**
       * The operation type. Always `create_file`.
       */
      type: 'create_file';
    }

    /**
     * Instruction for deleting an existing file via the apply_patch tool.
     */
    export interface DeleteFile {
      /**
       * Path of the file to delete relative to the workspace root.
       */
      path: string;

      /**
       * The operation type. Always `delete_file`.
       */
      type: 'delete_file';
    }

    /**
     * Instruction for updating an existing file via the apply_patch tool.
     */
    export interface UpdateFile {
      /**
       * Unified diff content to apply to the existing file.
       */
      diff: string;

      /**
       * Path of the file to update relative to the workspace root.
       */
      path: string;

      /**
       * The operation type. Always `update_file`.
       */
      type: 'update_file';
    }

    export interface Direct {
      /**
       * The caller type. Always `direct`.
       */
      type: 'direct';
    }

    export interface Program {
      /**
       * The call ID of the program item that produced this tool call.
       */
      caller_id: string;

      /**
       * The caller type. Always `program`.
       */
      type: 'program';
    }
  }

  /**
   * The streamed output emitted by an apply patch tool call.
   */
  export interface ApplyPatchCallOutput {
    /**
     * The unique ID of the apply patch tool call generated by the model.
     */
    call_id: string;

    /**
     * The status of the apply patch tool call output. One of `completed` or `failed`.
     */
    status: 'completed' | 'failed';

    /**
     * The type of the item. Always `apply_patch_call_output`.
     */
    type: 'apply_patch_call_output';

    /**
     * The unique ID of the apply patch tool call output. Populated when this item is
     * returned via API.
     */
    id?: string | null;

    /**
     * The execution context that produced this tool call.
     */
    caller?: ApplyPatchCallOutput.Direct | ApplyPatchCallOutput.Program | null;

    /**
     * Optional human-readable log text from the apply patch tool (e.g., patch results
     * or errors).
     */
    output?: string | null;
  }

  export namespace ApplyPatchCallOutput {
    export interface Direct {
      /**
       * The caller type. Always `direct`.
       */
      type: 'direct';
    }

    export interface Program {
      /**
       * The call ID of the program item that produced this tool call.
       */
      caller_id: string;

      /**
       * The caller type. Always `program`.
       */
      type: 'program';
    }
  }

  /**
   * A list of tools available on an MCP server.
   */
  export interface McpListTools {
    /**
     * The unique ID of the list.
     */
    id: string;

    /**
     * The label of the MCP server.
     */
    server_label: string;

    /**
     * The tools available on the server.
     */
    tools: Array<McpListTools.Tool>;

    /**
     * The type of the item. Always `mcp_list_tools`.
     */
    type: 'mcp_list_tools';

    /**
     * Error message if the server could not list tools.
     */
    error?: string | null;
  }

  export namespace McpListTools {
    /**
     * A tool available on an MCP server.
     */
    export interface Tool {
      /**
       * The JSON schema describing the tool's input.
       */
      input_schema: unknown;

      /**
       * The name of the tool.
       */
      name: string;

      /**
       * Additional annotations about the tool.
       */
      annotations?: unknown | null;

      /**
       * The description of the tool.
       */
      description?: string | null;
    }
  }

  /**
   * A request for human approval of a tool invocation.
   */
  export interface McpApprovalRequest {
    /**
     * The unique ID of the approval request.
     */
    id: string;

    /**
     * A JSON string of arguments for the tool.
     */
    arguments: string;

    /**
     * The name of the tool to run.
     */
    name: string;

    /**
     * The label of the MCP server making the request.
     */
    server_label: string;

    /**
     * The type of the item. Always `mcp_approval_request`.
     */
    type: 'mcp_approval_request';
  }

  /**
   * A response to an MCP approval request.
   */
  export interface McpApprovalResponse {
    /**
     * The ID of the approval request being answered.
     */
    approval_request_id: string;

    /**
     * Whether the request was approved.
     */
    approve: boolean;

    /**
     * The type of the item. Always `mcp_approval_response`.
     */
    type: 'mcp_approval_response';

    /**
     * The unique ID of the approval response
     */
    id?: string | null;

    /**
     * Optional reason for the decision.
     */
    reason?: string | null;
  }

  /**
   * An invocation of a tool on an MCP server.
   */
  export interface McpCall {
    /**
     * The unique ID of the tool call.
     */
    id: string;

    /**
     * A JSON string of the arguments passed to the tool.
     */
    arguments: string;

    /**
     * The name of the tool that was run.
     */
    name: string;

    /**
     * The label of the MCP server running the tool.
     */
    server_label: string;

    /**
     * The type of the item. Always `mcp_call`.
     */
    type: 'mcp_call';

    /**
     * Unique identifier for the MCP tool call approval request. Include this value in
     * a subsequent `mcp_approval_response` input to approve or reject the
     * corresponding tool call.
     */
    approval_request_id?: string | null;

    /**
     * The error from the tool call, if any.
     */
    error?: ResponsesAPI.McpToolCallError | null;

    /**
     * The output from the tool call.
     */
    output?: string | null;

    /**
     * The status of the tool call. One of `in_progress`, `completed`, `incomplete`,
     * `calling`, or `failed`.
     */
    status?: 'in_progress' | 'completed' | 'incomplete' | 'calling' | 'failed';
  }

  /**
   * Compacts the current context. Must be the final input item.
   */
  export interface CompactionTrigger {
    /**
     * The type of the item. Always `compaction_trigger`.
     */
    type: 'compaction_trigger';

    /**
     * The unique ID of this compaction trigger.
     */
    id?: string | null;
  }

  /**
   * An internal identifier for an item to reference.
   */
  export interface ItemReference {
    /**
     * The ID of the item to reference.
     */
    id: string;

    /**
     * The type of item to reference. Always `item_reference`.
     */
    type?: 'item_reference' | null;
  }

  export interface Program {
    /**
     * The unique ID of this program item.
     */
    id: string;

    /**
     * The stable call ID of the program item.
     */
    call_id: string;

    /**
     * The JavaScript source executed by programmatic tool calling.
     */
    code: string;

    /**
     * Opaque program replay fingerprint that must be round-tripped.
     */
    fingerprint: string;

    /**
     * The item type. Always `program`.
     */
    type: 'program';
  }

  export interface ProgramOutput {
    /**
     * The unique ID of this program output item.
     */
    id: string;

    /**
     * The call ID of the program item.
     */
    call_id: string;

    /**
     * The result produced by the program item.
     */
    result: string;

    /**
     * The terminal status of the program output.
     */
    status: 'completed' | 'incomplete';

    /**
     * The item type. Always `program_output`.
     */
    type: 'program_output';
  }
}

/**
 * A message to or from the model.
 */
export interface Message {
  /**
   * The unique ID of the message.
   */
  id: string;

  /**
   * The content of the message
   */
  content: Array<
    | ResponsesAPI.ResponseInputText
    | ResponsesAPI.ResponseOutputText
    | TextContent
    | SummaryTextContent
    | Message.ReasoningText
    | ResponsesAPI.ResponseOutputRefusal
    | ResponsesAPI.ResponseInputImage
    | ComputerScreenshotContent
    | ResponsesAPI.ResponseInputFile
  >;

  /**
   * The role of the message. One of `unknown`, `user`, `assistant`, `system`,
   * `critic`, `discriminator`, `developer`, or `tool`.
   */
  role: 'unknown' | 'user' | 'assistant' | 'system' | 'critic' | 'discriminator' | 'developer' | 'tool';

  /**
   * The status of item. One of `in_progress`, `completed`, or `incomplete`.
   * Populated when items are returned via API.
   */
  status: 'in_progress' | 'completed' | 'incomplete';

  /**
   * The type of the message. Always set to `message`.
   */
  type: 'message';

  /**
   * Labels an `assistant` message as intermediate commentary (`commentary`) or the
   * final answer (`final_answer`). When sending follow-up requests, preserve the
   * phase of each assistant message that includes one. Omit it for user messages.
   */
  phase?: 'commentary' | 'final_answer' | null;
}

export namespace Message {
  /**
   * Reasoning text from the model.
   */
  export interface ReasoningText {
    /**
     * The reasoning text from the model.
     */
    text: string;

    /**
     * The type of the reasoning text. Always `reasoning_text`.
     */
    type: 'reasoning_text';
  }
}

/**
 * A summary text from the model.
 */
export interface SummaryTextContent {
  /**
   * A summary of the reasoning output from the model so far.
   */
  text: string;

  /**
   * The type of the object. Always `summary_text`.
   */
  type: 'summary_text';
}

/**
 * A text content.
 */
export interface TextContent {
  text: string;

  type: 'text';
}

export type InputTextContent = ResponsesAPI.ResponseInputText;

export type OutputTextContent = ResponsesAPI.ResponseOutputText;

export type RefusalContent = ResponsesAPI.ResponseOutputRefusal;

export type InputImageContent = ResponsesAPI.ResponseInputImage;

export type InputFileContent = ResponsesAPI.ResponseInputFile;

export interface ConversationCreateParams {
  /**
   * Initial items to include in the conversation context. You may add up to 20 items
   * at a time.
   */
  items?: Array<ConversationInputItem> | null;

  /**
   * Set of 16 key-value pairs that can be attached to an object. This can be useful
   * for storing additional information about the object in a structured format.
   *
   * Keys are strings with a maximum length of 64 characters. Values are strings with
   * a maximum length of 512 characters.
   */
  metadata?: Shared.Metadata | null;

  /**
   * A stable identifier used for safety monitoring and abuse detection.
   */
  safety_identifier?: string | null;
}

export interface ConversationUpdateParams {
  /**
   * Set of 16 key-value pairs that can be attached to an object. This can be useful
   * for storing additional information about the object in a structured format, and
   * querying for objects via API or the dashboard. Keys are strings with a maximum
   * length of 64 characters. Values are strings with a maximum length of 512
   * characters.
   */
  metadata: Shared.Metadata | null;
}

Conversations.Items = Items;

export declare namespace Conversations {
  export {
    type ComputerScreenshotContent as ComputerScreenshotContent,
    type Conversation as Conversation,
    type ConversationDeleted as ConversationDeleted,
    type ConversationDeletedResource as ConversationDeletedResource,
    type ConversationInputItem as ConversationInputItem,
    type Message as Message,
    type SummaryTextContent as SummaryTextContent,
    type TextContent as TextContent,
    type InputTextContent as InputTextContent,
    type OutputTextContent as OutputTextContent,
    type RefusalContent as RefusalContent,
    type InputImageContent as InputImageContent,
    type InputFileContent as InputFileContent,
    type ConversationCreateParams as ConversationCreateParams,
    type ConversationUpdateParams as ConversationUpdateParams,
  };

  export {
    Items as Items,
    type ConversationItem as ConversationItem,
    type ConversationItemList as ConversationItemList,
    type ConversationItemsPage as ConversationItemsPage,
    type ItemCreateParams as ItemCreateParams,
    type ItemRetrieveParams as ItemRetrieveParams,
    type ItemListParams as ItemListParams,
    type ItemDeleteParams as ItemDeleteParams,
  };
}
