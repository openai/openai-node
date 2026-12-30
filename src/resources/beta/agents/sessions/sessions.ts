// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../../../../core/resource';
import * as SessionsAPI from './sessions';
import * as AgentsAPI from '../agents';
import { AgentSessionsPage } from '../agents';
import * as ArtifactsAPI from './artifacts';
import {
  ArtifactContentParams,
  ArtifactDeleteParams,
  ArtifactListParams,
  ArtifactRetrieveParams,
  Artifacts,
  SessionArtifact,
  SessionArtifactDeleted,
  SessionArtifactsPage,
} from './artifacts';
import * as EventsAPI from './events';
import { EventCreateParams, EventStreamParams, Events } from './events';
import * as ItemsAPI from './items';
import { ItemListParams, Items } from './items';
import * as OutcomeEvaluationsAPI from './outcome-evaluations';
import {
  OutcomeEvaluation,
  OutcomeEvaluationListParams,
  OutcomeEvaluationRetrieveParams,
  OutcomeEvaluations,
  OutcomeEvaluationsPage,
} from './outcome-evaluations';
import * as TracesAPI from './traces';
import { SessionTrace, SessionTracesPage, TraceListParams, Traces } from './traces';
import * as SubagentsAPI from './subagents/subagents';
import { SubagentListParams, SubagentRetrieveParams, Subagents } from './subagents/subagents';
import * as TurnsAPI from './turns/turns';
import { Turn, TurnListParams, TurnRetrieveParams, Turns, TurnsPage } from './turns/turns';
import { APIPromise } from '../../../../core/api-promise';
import { CursorPage, type CursorPageParams, PagePromise } from '../../../../core/pagination';
import { Stream } from '../../../../core/streaming';
import { buildHeaders } from '../../../../internal/headers';
import { RequestOptions } from '../../../../internal/request-options';
import { path } from '../../../../internal/utils/path';
import {
  normalizeRequestOptionsForQuery,
  type QueryParams,
  type QueryRequestOptions,
} from '../../../../internal/query-request-options';
import {
  AgentSessionStream,
  type AgentSessionStreamParams,
  type AgentToolHandler,
} from '../../../../lib/agents/agent-session-stream';
import {
  type AgentSessionCreateStream,
  withAgentTurnResult,
  captureCreationTools,
} from '../../../../lib/beta/agents/agent-session-create-stream';
import type { AgentOutputFormat } from '../../../../lib/beta/agents/output-format-types';
import { captureAgentOutput } from '../../../../lib/beta/agents/parse-result';

function withBodyFinalization<T extends RequestOptions>(
  options: T,
  finalization: { streamFromBody?: true; finalizeMultipart?: true },
): T {
  return { ...options, __metadata: { ...options.__metadata, ...finalization } };
}

export class Sessions extends APIResource {
  subagents: SubagentsAPI.Subagents = new SubagentsAPI.Subagents(this._client);
  artifacts: ArtifactsAPI.Artifacts = new ArtifactsAPI.Artifacts(this._client);
  items: ItemsAPI.Items = new ItemsAPI.Items(this._client);
  outcomeEvaluations: OutcomeEvaluationsAPI.OutcomeEvaluations = new OutcomeEvaluationsAPI.OutcomeEvaluations(
    this._client,
  );
  events: EventsAPI.Events = new EventsAPI.Events(this._client);
  traces: TracesAPI.Traces = new TracesAPI.Traces(this._client);
  turns: TurnsAPI.Turns = new TurnsAPI.Turns(this._client);

  /**
   * Creates a managed agent session, optionally submits initial input, and returns
   * the session or streams its events when stream is true. See
   * [running sessions](https://developers.openai.com/api/docs/guides/agents-api/sessions).
   *
   * @example
   * ```ts
   * const agentSession =
   *   await client.beta.agents.sessions.create({
   *     agent_id: 'agent_123',
   *     environment: { type: 'none' },
   *     input: 'Hello',
   *   });
   * ```
   */
  create<T>(
    body: SessionCreateParamsStreaming & { agent: { text: { format: AgentOutputFormat<T> } } },
    options?: RequestOptions,
  ): APIPromise<AgentSessionCreateStream<T>>;
  create(body: SessionCreateParamsNonStreaming, options?: RequestOptions): APIPromise<AgentsAPI.AgentSession>;
  create(body: SessionCreateParamsStreaming, options?: RequestOptions): APIPromise<AgentSessionCreateStream>;
  create(
    body: SessionCreateParamsBase,
    options?: RequestOptions,
  ): APIPromise<AgentSessionCreateStream | AgentsAPI.AgentSession>;
  create(
    body: SessionCreateParams,
    options?: RequestOptions,
  ): APIPromise<AgentsAPI.AgentSession> | APIPromise<AgentSessionCreateStream> {
    const creation = captureCreationTools(body, options);
    const output = captureAgentOutput(creation.body, creation.options);
    const request = (body: typeof output.body, options?: RequestOptions) =>
      this._client.post<AgentsAPI.AgentSession | Stream<AgentsAPI.AgentSessionEvent>>(
        '/agents/sessions',
        Promise.resolve(options).then<RequestOptions>((options) =>
          withBodyFinalization(
            {
              body,
              ...options,
              headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
              stream: body.stream ?? false,
              __streamMode: 'events',
              __security: { bearerAuth: true },
            },
            { streamFromBody: true },
          ),
        ),
      );
    return request(output.body, output.options)._thenUnwrap((data, { options }) =>
      // SAFETY: defaultParseResponse uses this same resolved flag to return the configured stream instance.
      options.stream
        ? withAgentTurnResult(
            data as Stream<AgentsAPI.AgentSessionEvent>,
            output.format,
            creation.handlers
              ? { sessions: this, handlers: creation.handlers, options: output.options }
              : undefined,
          )
        : data,
    ) as APIPromise<AgentsAPI.AgentSession> | APIPromise<AgentSessionCreateStream>;
  }

  /**
   * Retrieves the current state of a managed agent session. See
   * [managing sessions](https://developers.openai.com/api/docs/guides/agents-api/sessions/manage).
   *
   * @example
   * ```ts
   * const agentSession =
   *   await client.beta.agents.sessions.retrieve('session_id');
   * ```
   */
  retrieve(sessionID: string, options?: RequestOptions): APIPromise<AgentsAPI.AgentSession> {
    return this._client.get(
      path`/agents/sessions/${sessionID}`,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Updates session tools, vaults, metadata, model, reasoning effort, service tier,
   * or the default prompt cache lifetime. Model settings apply to subsequent turns.
   * Omitted fields are unchanged. See
   * [managing sessions](https://developers.openai.com/api/docs/guides/agents-api/sessions/manage).
   *
   * @example
   * ```ts
   * const agentSession =
   *   await client.beta.agents.sessions.update('session_id');
   * ```
   */
  update(
    sessionID: string,
    body: SessionUpdateParams | null | undefined = {},
    options?: RequestOptions,
  ): APIPromise<AgentsAPI.AgentSession> {
    return this._client.post(
      path`/agents/sessions/${sessionID}`,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        body,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Lists managed agent sessions using ID-based pagination and the requested sort
   * order. See
   * [managing sessions](https://developers.openai.com/api/docs/guides/agents-api/sessions/manage).
   *
   * @example
   * ```ts
   * // Automatically fetches more pages as needed.
   * for await (const agentSession of client.beta.agents.sessions.list()) {
   *   // ...
   * }
   * ```
   */
  list(
    query?: QueryParams<SessionListParams> | null | undefined,
    options?: RequestOptions,
  ): PagePromise<AgentSessionsPage, AgentsAPI.AgentSession>;
  list(
    options?: QueryRequestOptions<SessionListParams>,
  ): PagePromise<AgentSessionsPage, AgentsAPI.AgentSession>;
  list(
    query: SessionListParams | QueryRequestOptions | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<AgentSessionsPage, AgentsAPI.AgentSession> {
    const normalizedOptions = normalizeRequestOptionsForQuery(
      query,
      ['after', 'agent_id', 'fleet_id', 'limit', 'metadata', 'order'],
      options,
    );
    if (normalizedOptions !== undefined) {
      options = normalizedOptions;
      query = {};
    }
    query = query as SessionListParams | null | undefined;
    return this._client.getAPIList(
      '/agents/sessions',
      CursorPage<AgentsAPI.AgentSession>,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        query,
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Removes a managed agent session from the public API and returns a deletion
   * confirmation. If backend execution has ended, deletion can cancel a still-open
   * public turn and abandon unpublished outputs. Deletion may stop an active turn.
   * If an active turn prevents deletion, cancel it or wait for it to finish, then
   * retry. Physical cleanup may continue asynchronously. See
   * [managing sessions](https://developers.openai.com/api/docs/guides/agents-api/sessions/manage).
   *
   * @example
   * ```ts
   * const agentSessionDeleted =
   *   await client.beta.agents.sessions.delete('session_id');
   * ```
   */
  delete(sessionID: string, options?: RequestOptions): APIPromise<AgentsAPI.AgentSessionDeleted> {
    return this._client.delete(
      path`/agents/sessions/${sessionID}`,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        ...options,
        headers: buildHeaders([{ 'OpenAI-Beta': 'agents=v1' }, options?.headers]),
        __security: { bearerAuth: true },
      })),
    );
  }

  /** Stream one turn on an idle session with a single input writer. See AgentSessionStream for lifecycle and tool handling. */
  stream<T = never>(
    sessionID: string,
    params: AgentSessionStreamParams<T>,
    options?: RequestOptions,
  ): AgentSessionStream<T> {
    return new AgentSessionStream(this, sessionID, params, options);
  }
}

export type SessionCreateParams = SessionCreateParamsNonStreaming | SessionCreateParamsStreaming;

export interface SessionCreateParamsBase {
  /**
   * Cyber access program for all turns in this session. Omit to use the model
   * default.
   */
  access_programs?: SessionCreateParams.AccessPrograms;

  /**
   * Pass an inline agent with a model, overrides alongside `agent_id`, or an edited
   * agent returned by GET. Changes apply only to this session.
   */
  agent?: SessionCreateParams.Agent;

  /**
   * The ID of an agent saved in your project or published by OpenAI. Omit `agent` to
   * use its settings unchanged.
   */
  agent_id?: string;

  /**
   * An execution environment or template for this session. Omit to use the agent's
   * default environment. When overriding that default inline with the same type,
   * omitted or null fields keep their saved values. Each supplied value replaces the
   * whole field. Supply at most one of `environment` and
   * `agent.default_environment`.
   */
  environment?: AgentsAPI.EnvironmentParam;

  /**
   * Initial events may contain a set_outcome command, a message, or both in that
   * order. Supply a message in either input or events, never both.
   */
  events?: Array<AgentsAPI.AgentSessionInputParam> | null;

  /**
   * Inactivity timeout. Send null to disable expiration. If session expiration is
   * unavailable, omit this field. Even null is rejected.
   */
  expires_after?: AgentsAPI.AgentSessionExpirationParam | null;

  /**
   * Initial input to submit when the session is created. A string is shorthand for a
   * single user message. Required when `environment.type` is `none`, or when
   * `stream` is `true` for an environment that is not `self_hosted`; optional for
   * self-hosted and non-streaming execution environments.
   */
  input?:
    | string
    | Array<
        | SessionCreateParams.SessionMessageParamUser
        | SessionCreateParams.SessionMessageParamDeveloper
        | SessionCreateParams.SessionMessageParamAssistant
        | SessionCreateParams.SessionFunctionParamFunctionCall
        | SessionCreateParams.SessionFunctionParamFunctionCallOutput
      >
    | null;

  /**
   * Up to 16 string key-value pairs, with keys up to 64 and values up to 512
   * characters. Omission or null defaults to an empty map.
   */
  metadata?: { [key: string]: string } | null;

  /**
   * Default prompt cache lifetime for turns in this session. Omit to use the model
   * default.
   */
  prompt_cache_options?: SessionCreateParams.PromptCacheOptions | null;

  /**
   * Action review mode. Omit to use none.
   *
   * - `none` - Keep the existing execution behavior without automatic action review.
   * - `auto_review` - Review eligible actions automatically. Deny manual approval
   *   fallbacks.
   */
  review?: 'none' | 'auto_review';

  /**
   * Optional spending limit in USD cents. Omission or null creates an unlimited
   * session.
   */
  spend_control?: SessionCreateParams.SpendControl | null;

  /**
   * Whether to stream session events as server-sent events. Defaults to `false`.
   */
  stream?: boolean;

  /**
   * Options for the event stream. Only allowed when `stream` is `true`.
   */
  stream_options?: SessionCreateParams.StreamOptions;

  /**
   * The IDs of vaults made available to the session.
   */
  vault_ids?: Array<string> | null;
}

export namespace SessionCreateParams {
  /**
   * Cyber access program for all turns in this session. Omit to use the model
   * default.
   */
  export interface AccessPrograms {
    /**
     * Selects a cyber access program compatible with the model. Daybreak requires
     * access to the selected tier. Omit to use the model default.
     */
    cyber?: 'standard' | 'daybreak_blue' | 'daybreak_red';
  }

  /**
   * Pass an inline agent with a model, overrides alongside `agent_id`, or an edited
   * agent returned by GET. Changes apply only to this session.
   */
  export interface Agent {
    /**
     * The ID returned by GET. Include `object` and omit `agent_id` when using this
     * form.
     */
    id?: string;

    /**
     * Context compaction settings.
     */
    compaction?: Agent.Compaction | null;

    /**
     * Ignored when passing an agent returned by GET.
     */
    created_at?: number;

    /**
     * Settings for this session. Omit or pass null to use the agent's defaults. With
     * the same environment type, omitted or null fields keep their saved values. Each
     * supplied value replaces the whole field, including all packages or all
     * environment variables. Changing the type replaces the whole environment.
     */
    default_environment?: Agent.AgentEnvironmentParamNone | Agent.AgentEnvironmentParamOpenAIHosted | null;

    /**
     * Experimental settings to merge by key. Omitted settings keep their current
     * values.
     */
    experimental?: Agent.Experimental;

    /**
     * Additional instructions appended to the agent's default base instructions. Omit
     * to leave unchanged.
     */
    instructions?: string | null;

    /**
     * Agent metadata is ignored. Pass session metadata at the top level.
     */
    metadata?: { [key: string]: string };

    /**
     * The model to use for the agent. The requested model name is preserved.
     */
    model?: string;

    /**
     * Configuration for creating and coordinating subagents.
     */
    multi_agent?: AgentsAPI.MultiAgentConfigParam | AgentsAPI.MultiAgentConfig | null;

    /**
     * Ignored when passing an agent returned by GET.
     */
    name?: string | null;

    /**
     * Always `agent` when passing an agent returned by GET.
     */
    object?: 'agent';

    /**
     * Configuration for model reasoning. Omit to keep the current settings; pass
     * `null` to reset to the model's default effort.
     */
    reasoning?: AgentsAPI.AgentReasoningParam | null;

    /**
     * The service tier used for model requests.
     *
     * - `auto` - Selects the service tier automatically.
     * - `default` - Uses the default service tier.
     * - `flex` - Uses the flex service tier.
     * - `priority` - Uses the priority service tier.
     * - `fast` - Uses the fast service tier.
     * - `ultrafast` - Uses the ultrafast service tier.
     */
    service_tier?: 'auto' | 'default' | 'flex' | 'priority' | 'fast' | 'ultrafast' | null;

    /**
     * Configuration for text generated by the agent.
     */
    text?: AgentsAPI.AgentTextParam | null;

    /**
     * Tools available to the agent. Omit to inherit, or pass null to clear them. The
     * resolved tool list must fit within 8 MiB (8,388,608 bytes) of compact UTF-8
     * JSON.
     */
    tools?: Array<AgentsAPI.AgentToolParam> | null;

    /**
     * Ignored when passing an agent returned by GET.
     */
    updated_at?: number;
  }

  export namespace Agent {
    /**
     * Context compaction settings.
     */
    export interface Compaction {
      /**
       * Accepted for compatibility and ignored. Context compaction is always blocking.
       */
      async?: boolean | null;
    }

    /**
     * Run without a sandbox.
     */
    export interface AgentEnvironmentParamNone {
      /**
       * The type of the object. Always `none`.
       */
      type: 'none';
    }

    /**
     * Provision a new OpenAI-hosted sandbox for each session.
     */
    export interface AgentEnvironmentParamOpenAIHosted {
      /**
       * The type of the object. Always `openai_hosted`.
       */
      type: 'openai_hosted';

      /**
       * Directories that contain capabilities exposed to the agent. Defaults to an empty
       * list.
       */
      capability_directories?: Array<string> | null;

      /**
       * The container size. Omit or pass null to inherit the saved size or use the
       * project default.
       */
      container_size?: 'small' | 'medium' | 'large' | null;

      /**
       * Desktop provisioning. Omission or null inherits the template setting, or
       * defaults to disabled.
       */
      desktop?: AgentEnvironmentParamOpenAIHosted.Desktop | null;

      /**
       * Environment variables made available to the agent.
       */
      env?: { [key: string]: string } | null;

      /**
       * Files available before the agent starts. Defaults to an empty list.
       */
      files?: Array<AgentsAPI.HostedEnvironmentFileParam> | null;

      /**
       * Network access policy for the environment. If omitted, the API version
       * determines whether network access is enabled or disabled.
       */
      network?: AgentEnvironmentParamOpenAIHosted.Network | null;

      /**
       * Packages to install in the environment. Defaults to empty package lists.
       */
      packages?: AgentEnvironmentParamOpenAIHosted.Packages | null;

      /**
       * Plugins provided as inline ZIP archives. Defaults to an empty list.
       */
      plugins?: Array<AgentsAPI.HostedPluginParam> | null;

      /**
       * Ordered, confidential setup commands. Command bodies are never returned.
       */
      setup_commands?: Array<AgentsAPI.SetupCommandParam> | null;

      /**
       * Skills referenced by ID or provided as inline ZIP archives. Defaults to an empty
       * list.
       */
      skills?: Array<AgentsAPI.HostedSkillParam> | null;
    }

    export namespace AgentEnvironmentParamOpenAIHosted {
      /**
       * Desktop provisioning. Omission or null inherits the template setting, or
       * defaults to disabled.
       */
      export interface Desktop {
        /**
         * Whether to provision the desktop and its browser proxy.
         */
        enabled: boolean;
      }

      /**
       * Network access policy for the environment. If omitted, the API version
       * determines whether network access is enabled or disabled.
       */
      export interface Network {
        /**
         * The environment's network access mode.
         *
         * - `enabled` - Allows unrestricted network access.
         * - `disabled` - Disables network access.
         * - `restricted` - Applies the configured domain restrictions.
         */
        access: 'enabled' | 'disabled' | 'restricted';

        /**
         * Domains the environment may access when network access is restricted.
         */
        allowed_domains?: Array<string> | null;

        /**
         * Domains blocked for both executor and browser when access is restricted. A
         * nonempty list requires `access: restricted` and cannot be combined with nonempty
         * `allowed_domains`. Wildcard domains are not supported.
         */
        blocked_domains?: Array<string> | null;
      }

      /**
       * Packages to install in the environment. Defaults to empty package lists.
       */
      export interface Packages {
        /**
         * npm packages to install globally. Defaults to an empty list.
         */
        npm?: Array<string> | null;

        /**
         * Python packages to install. Defaults to an empty list.
         */
        python?: Array<string> | null;

        /**
         * System packages to install. Defaults to an empty list.
         */
        system?: Array<string> | null;
      }
    }

    /**
     * Experimental settings to merge by key. Omitted settings keep their current
     * values.
     */
    export interface Experimental {
      /**
       * Whether to give the model periodic current-time reminders. Omit to keep the
       * current setting.
       */
      time_awareness?: boolean;
    }
  }

  /**
   * A user message with text or structured content.
   */
  export interface SessionMessageParamUser {
    /**
     * The content of the message.
     */
    content: string | Array<AgentsAPI.InputContentParam>;

    /**
     * The type of the object. Always `user`.
     */
    role: 'user';

    /**
     * The type of a message item.
     */
    type?: 'message';
  }

  export interface SessionMessageParamDeveloper {
    content: string | Array<SessionMessageParamDeveloper.InputTextPart>;

    /**
     * The type of the object. Always `developer`.
     */
    role: 'developer';

    /**
     * The type of a message item.
     */
    type?: 'message';
  }

  export namespace SessionMessageParamDeveloper {
    export interface InputTextPart {
      text: string;

      /**
       * The type of the object. Always `input_text`.
       */
      type: 'input_text';
    }
  }

  export interface SessionMessageParamAssistant {
    content:
      | string
      | Array<SessionMessageParamAssistant.InputTextPart>
      | Array<SessionMessageParamAssistant.OutputTextPart>;

    /**
     * The type of the object. Always `assistant`.
     */
    role: 'assistant';

    /**
     * The phase of an assistant message.
     *
     * - `commentary` - Commentary produced while the agent works.
     * - `final_answer` - The agent's final answer.
     */
    phase?: 'commentary' | 'final_answer' | null;

    /**
     * The type of a message item.
     */
    type?: 'message';
  }

  export namespace SessionMessageParamAssistant {
    export interface InputTextPart {
      text: string;

      /**
       * The type of the object. Always `input_text`.
       */
      type: 'input_text';
    }

    export interface OutputTextPart {
      text: string;

      /**
       * The type of the object. Always `output_text`.
       */
      type: 'output_text';
    }
  }

  /**
   * A historical call. If a result is supplied, it must follow the call and use its
   * ID.
   */
  export interface SessionFunctionParamFunctionCall {
    arguments: string;

    call_id: string;

    name: string;

    /**
     * The type of the object. Always `function_call`.
     */
    type: 'function_call';
  }

  export interface SessionFunctionParamFunctionCallOutput {
    call_id: string;

    output: string;

    /**
     * The type of the object. Always `function_call_output`.
     */
    type: 'function_call_output';
  }

  /**
   * Default prompt cache lifetime for turns in this session. Omit to use the model
   * default.
   */
  export interface PromptCacheOptions {
    /**
     * Minimum lifetime for new prompt cache entries. Defaults to 30 minutes.
     */
    ttl?: '30m' | '12h';
  }

  /**
   * Optional spending limit in USD cents. Omission or null creates an unlimited
   * session.
   */
  export interface SpendControl {
    /**
     * Positive USD cents, or null to remove the limit.
     */
    limit: number | null;
  }

  /**
   * Options for the event stream. Only allowed when `stream` is `true`.
   */
  export interface StreamOptions {
    /**
     * Whether to include obfuscation padding in events on this connection. Defaults to
     * `true`.
     */
    include_obfuscation?: boolean;
  }

  export type SessionCreateParamsNonStreaming = SessionsAPI.SessionCreateParamsNonStreaming;
  export type SessionCreateParamsStreaming = SessionsAPI.SessionCreateParamsStreaming;
}

export interface SessionCreateParamsNonStreaming extends SessionCreateParamsBase {
  /**
   * Whether to stream session events as server-sent events. Defaults to `false`.
   */
  stream?: false;
}

export interface SessionCreateParamsStreaming extends SessionCreateParamsBase {
  /**
   * Whether to stream session events as server-sent events. Defaults to `false`.
   */
  stream: true;
}

export interface SessionUpdateParams {
  /**
   * Cyber program for subsequent turns. Send null to restore the model default.
   */
  access_programs?: SessionUpdateParams.AccessPrograms | null;

  /**
   * Agent settings to update on this session. Omitted fields stay unchanged.
   */
  agent?: SessionUpdateParams.Agent;

  /**
   * Inactivity timeout. Send null to disable expiration. If session expiration is
   * unavailable, omit this field. Even null is rejected.
   */
  expires_after?: AgentsAPI.AgentSessionExpirationParam | null;

  /**
   * Replaces all metadata. Omit to leave unchanged, or pass null or {} to clear it.
   * Up to 16 string key-value pairs, with keys up to 64 and values up to 512
   * characters.
   */
  metadata?: { [key: string]: string } | null;

  /**
   * Default prompt cache lifetime for future turns. Send null to clear the session
   * default.
   */
  prompt_cache_options?: SessionUpdateParams.PromptCacheOptions | null;

  /**
   * Default action review for new root turns. Existing turns and their subagents
   * keep their review mode.
   *
   * - `none` - Keep the existing execution behavior without automatic action review.
   * - `auto_review` - Review eligible actions automatically. Deny manual approval
   *   fallbacks.
   */
  review?: 'none' | 'auto_review';

  /**
   * Omit to retain the limit; null or a null limit removes it without resetting
   * spend.
   */
  spend_control?: SessionUpdateParams.SpendControl | null;

  /**
   * Replaces the session's referenced vaults. Omit to retain them; null or [] clears
   * them.
   */
  vault_ids?: Array<string> | null;
}

export namespace SessionUpdateParams {
  /**
   * Cyber program for subsequent turns. Send null to restore the model default.
   */
  export interface AccessPrograms {
    /**
     * Cyber access program for subsequent turns. Omit to keep the current selection or
     * send null to restore the model default.
     */
    cyber?: 'standard' | 'daybreak_blue' | 'daybreak_red' | null;
  }

  /**
   * Agent settings to update on this session. Omitted fields stay unchanged.
   */
  export interface Agent {
    /**
     * The model for subsequent turns. Omit to keep the current model.
     */
    model?: string;

    /**
     * Reasoning settings to update. Omit to keep the current effort.
     */
    reasoning?: Agent.Reasoning;

    /**
     * Omit to keep the current tier. Null resets it to auto.
     *
     * - `auto` - Selects the service tier automatically.
     * - `default` - Uses the default service tier.
     * - `flex` - Uses the flex service tier.
     * - `priority` - Uses the priority service tier.
     * - `fast` - Uses the fast service tier.
     * - `ultrafast` - Uses the ultrafast service tier.
     */
    service_tier?: 'auto' | 'default' | 'flex' | 'priority' | 'fast' | 'ultrafast' | null;

    /**
     * Replaces the session tools. Functions and MCP servers change on the next model
     * call. Built-in tools change by the next turn. Omit to keep the current tools, or
     * pass null or an empty array to clear them.
     */
    tools?: Array<AgentsAPI.AgentToolParam> | null;
  }

  export namespace Agent {
    /**
     * Reasoning settings to update. Omit to keep the current effort.
     */
    export interface Reasoning {
      /**
       * Omit to keep the current effort. Null selects the model's default effort.
       */
      effort?: 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'persistent' | null;
    }
  }

  /**
   * Default prompt cache lifetime for future turns. Send null to clear the session
   * default.
   */
  export interface PromptCacheOptions {
    /**
     * Minimum lifetime for new prompt cache entries. Defaults to 30 minutes.
     */
    ttl?: '30m' | '12h';
  }

  /**
   * Omit to retain the limit; null or a null limit removes it without resetting
   * spend.
   */
  export interface SpendControl {
    /**
     * Positive USD cents, or null to remove the limit.
     */
    limit: number | null;
  }
}

export interface SessionListParams extends CursorPageParams {
  /**
   * Only return sessions whose root agent has this ID. Omit to return sessions for
   * all agents.
   */
  agent_id?: string;

  /**
   * Deprecated. Retained only for compatibility with earlier TypeScript clients.
   */
  fleet_id?: string;

  /**
   * Exact string matches supplied as `metadata[key]=value`. All supplied pairs must
   * match. Up to 16 pairs, with keys from 1 to 64 characters and values up to 512
   * characters. New sessions and metadata updates may take time to appear in
   * filtered results.
   */
  metadata?: { [key: string]: string };

  /**
   * The order in which resources are returned. Defaults to `desc`.
   *
   * - `asc` - Returns resources in ascending order.
   * - `desc` - Returns resources in descending order.
   */
  order?: 'asc' | 'desc';
}

export interface SessionCreateParamsNonStreaming {
  toolHandlers?: never;
}
export interface SessionCreateParamsStreaming {
  /** Beta: local function handlers run during iteration and are never sent to the API. */
  toolHandlers?: Record<string, AgentToolHandler>;
}

Sessions.Subagents = Subagents;
Sessions.Artifacts = Artifacts;
Sessions.Items = Items;
Sessions.OutcomeEvaluations = OutcomeEvaluations;
Sessions.Events = Events;
Sessions.Traces = Traces;
Sessions.Turns = Turns;

export declare namespace Sessions {
  export {
    type SessionCreateParams as SessionCreateParams,
    type SessionCreateParamsNonStreaming as SessionCreateParamsNonStreaming,
    type SessionCreateParamsStreaming as SessionCreateParamsStreaming,
    type SessionUpdateParams as SessionUpdateParams,
    type SessionListParams as SessionListParams,
  };

  export {
    Subagents as Subagents,
    type SubagentRetrieveParams as SubagentRetrieveParams,
    type SubagentListParams as SubagentListParams,
  };

  export {
    Artifacts as Artifacts,
    type SessionArtifact as SessionArtifact,
    type SessionArtifactDeleted as SessionArtifactDeleted,
    type SessionArtifactsPage as SessionArtifactsPage,
    type ArtifactRetrieveParams as ArtifactRetrieveParams,
    type ArtifactListParams as ArtifactListParams,
    type ArtifactDeleteParams as ArtifactDeleteParams,
    type ArtifactContentParams as ArtifactContentParams,
  };

  export { Items as Items, type ItemListParams as ItemListParams };

  export {
    OutcomeEvaluations as OutcomeEvaluations,
    type OutcomeEvaluation as OutcomeEvaluation,
    type OutcomeEvaluationsPage as OutcomeEvaluationsPage,
    type OutcomeEvaluationRetrieveParams as OutcomeEvaluationRetrieveParams,
    type OutcomeEvaluationListParams as OutcomeEvaluationListParams,
  };

  export {
    Events as Events,
    type EventCreateParams as EventCreateParams,
    type EventStreamParams as EventStreamParams,
  };

  export {
    Traces as Traces,
    type SessionTrace as SessionTrace,
    type SessionTracesPage as SessionTracesPage,
    type TraceListParams as TraceListParams,
  };

  export {
    Turns as Turns,
    type Turn as Turn,
    type TurnsPage as TurnsPage,
    type TurnRetrieveParams as TurnRetrieveParams,
    type TurnListParams as TurnListParams,
  };
}

export { type AgentSessionsPage };
