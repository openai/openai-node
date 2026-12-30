// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import type { RequestInit, RequestInfo, BodyInit } from './internal/builtin-types';
import type { HTTPMethod, PromiseOrValue, MergedRequestInit, FinalizedRequestInit } from './internal/types';
import { uuid4 } from './internal/utils/uuid';
import { validatePositiveInteger, isAbsoluteURL, safeJSON, hasOwn } from './internal/utils/values';
import { sleep } from './internal/utils/sleep';
import { addRequestAbortListener, retainRequestAbortCallback } from './internal/utils/abort';
export type { Logger, LogLevel } from './internal/utils/log';
import { castToError, isAbortError } from './internal/errors';
import { addRequestID, defaultParseResponse, type APIResponseProps } from './internal/parse';
import { getPlatformHeaders } from './internal/detect-platform';
import * as Shims from './internal/shims';
import * as Opts from './internal/request-options';
import {
  modelsPageQuery,
  snapshotModelsFetchOptions,
  snapshotModelsQuery,
  snapshotModelsContinuation,
  withModelsPageQuery,
} from './internal/query-request-options';
import { stringifyQuery } from './internal/utils/query';
import { VERSION } from './version';
import { resolveDataResidency, type DataResidency } from './internal/data-residency';
export type { DataResidency } from './internal/data-residency';
import * as Errors from './core/error';
import * as Pagination from './core/pagination';
import type { WorkloadIdentity, X509Credential, X509WorkloadIdentity } from './auth/types';
import { WorkloadIdentityAuth } from './auth/workload-identity-auth';
import { X509_API_BASE_URL, assertX509APIOrigin } from './internal/auth/x509-api-origin';
import {
  X509WorkloadIdentityAuth,
  assertX509RequestOptions,
  isX509WorkloadIdentity,
  snapshotX509RequestOptions,
} from './internal/auth/x509-workload-identity-auth';
import type { X509Transport } from './internal/auth/x509-transport-registry';
import {
  normalizeX509CredentialOptions,
  prepareX509ClientClone,
} from './internal/auth/x509-credential-options';
import { isTransientX509ConnectionError, markApprovedX509Client } from '#x509-transport-state';
import { OAuthError, SubjectTokenProviderError } from './core/error';
import {
  type ConversationCursorPageParams,
  ConversationCursorPageResponse,
  type CursorPageParams,
  CursorPageResponse,
  type NextCursorPageParams,
  NextCursorPageResponse,
  PageResponse,
  type TokenPageParams,
  TokenPageResponse,
} from './core/pagination';
import * as Uploads from './core/uploads';
import * as API from './resources/index';
import {
  Batch,
  BatchCreateParams,
  BatchError,
  BatchListParams,
  BatchRequestCounts,
  BatchUsage,
  Batches,
  BatchesPage,
} from './resources/batches';
import {
  Completion,
  CompletionChoice,
  CompletionCreateParams,
  CompletionCreateParamsNonStreaming,
  CompletionCreateParamsStreaming,
  CompletionUsage,
  Completions,
} from './resources/completions';
import {
  ContentProvenanceCheck,
  ContentProvenanceCheckCreateParams,
  ContentProvenanceChecks,
} from './resources/content-provenance-checks';
import {
  Decision,
  DecisionCreateParams,
  DecisionInputImage,
  DecisionInputJson,
  DecisionInputMessage,
  DecisionInputPart,
  DecisionInputText,
  DecisionPromptCacheBreakpoint,
  Decisions,
} from './resources/decisions';
import {
  CreateEmbeddingResponse,
  Embedding,
  EmbeddingCreateParams,
  EmbeddingModel,
  Embeddings,
} from './resources/embeddings';
import {
  FileContent,
  FileCreateParams,
  FileDeleted,
  FileListParams,
  FileObject,
  FileObjectsPage,
  FilePurpose,
  Files,
} from './resources/files';
import {
  Image,
  ImageCreateVariationParams,
  ImageEditCompletedEvent,
  ImageEditParams,
  ImageEditParamsNonStreaming,
  ImageEditParamsStreaming,
  ImageEditPartialImageEvent,
  ImageEditStreamEvent,
  ImageGenCompletedEvent,
  ImageGenPartialImageEvent,
  ImageGenStreamEvent,
  ImageGenerateParams,
  ImageGenerateParamsNonStreaming,
  ImageGenerateParamsStreaming,
  ImageModel,
  Images,
  ImagesResponse,
} from './resources/images';
import { Model, ModelDeleted, ModelListParams, Models, ModelsPage } from './resources/models';
import {
  CsamModeration,
  CsamModerationResponse,
  Moderation,
  ModerationCreateParams,
  ModerationCreateResponse,
  ModerationImageURLInput,
  ModerationModel,
  ModerationMultiModalInput,
  ModerationTextInput,
  Moderations,
} from './resources/moderations';
import {
  ImageInputReferenceParam,
  Video,
  VideoCreateCharacterParams,
  VideoCreateCharacterResponse,
  VideoCreateError,
  VideoCreateParams,
  VideoDeleteResponse,
  VideoDownloadContentParams,
  VideoEditParams,
  VideoExtendParams,
  VideoGetCharacterResponse,
  VideoListParams,
  VideoModel,
  VideoRemixParams,
  VideoSeconds,
  VideoSize,
  Videos,
  VideosPage,
} from './resources/videos';
import { Admin } from './resources/admin/admin';
import { Audio, AudioModel, AudioResponseFormat } from './resources/audio/audio';
import { Beta } from './resources/beta/beta';
import { Chat } from './resources/chat/chat';
import {
  ContainerCreateParams,
  ContainerCreateResponse,
  ContainerListParams,
  ContainerListResponse,
  ContainerListResponsesPage,
  ContainerRetrieveResponse,
  Containers,
} from './resources/containers/containers';
import { Conversations } from './resources/conversations/conversations';
import {
  EvalCreateParams,
  EvalCreateResponse,
  EvalCustomDataSourceConfig,
  EvalDeleteResponse,
  EvalListParams,
  EvalListResponse,
  EvalListResponsesPage,
  EvalRetrieveResponse,
  EvalStoredCompletionsDataSourceConfig,
  EvalUpdateParams,
  EvalUpdateResponse,
  Evals,
} from './resources/evals/evals';
import { FineTuning } from './resources/fine-tuning/fine-tuning';
import { Graders } from './resources/graders/graders';
import { Live } from './resources/live/live';
import { Realtime } from './resources/realtime/realtime';
import { Responses } from './resources/responses/responses';
import { Safety } from './resources/safety/safety';
import {
  DeletedSkill,
  Skill,
  SkillCreateParams,
  SkillList,
  SkillListParams,
  SkillUpdateParams,
  Skills,
  SkillsPage,
} from './resources/skills/skills';
import {
  Upload,
  UploadCompleteParams,
  UploadCreateParams,
  Uploads as UploadsAPIUploads,
} from './resources/uploads/uploads';
import {
  AutoFileChunkingStrategyParam,
  FileChunkingStrategy,
  FileChunkingStrategyParam,
  OtherFileChunkingStrategyObject,
  StaticFileChunkingStrategy,
  StaticFileChunkingStrategyObject,
  StaticFileChunkingStrategyObjectParam,
  VectorStore,
  VectorStoreCreateParams,
  VectorStoreDeleted,
  VectorStoreListParams,
  VectorStoreSearchParams,
  VectorStoreSearchResponse,
  VectorStoreSearchResponsesPage,
  VectorStoreUpdateParams,
  VectorStores,
  VectorStoresPage,
} from './resources/vector-stores/vector-stores';
import { Webhooks } from './resources/webhooks/webhooks';
import {
  ChatCompletion,
  ChatCompletionAllowedToolChoice,
  ChatCompletionAllowedTools,
  ChatCompletionAssistantMessageParam,
  ChatCompletionAudio,
  ChatCompletionAudioParam,
  ChatCompletionChunk,
  ChatCompletionContentPart,
  ChatCompletionContentPartImage,
  ChatCompletionContentPartInputAudio,
  ChatCompletionContentPartRefusal,
  ChatCompletionContentPartText,
  ChatCompletionCreateParams,
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletionCreateParamsStreaming,
  ChatCompletionCustomTool,
  ChatCompletionDeleted,
  ChatCompletionDeveloperMessageParam,
  ChatCompletionFunctionCallOption,
  ChatCompletionFunctionMessageParam,
  ChatCompletionFunctionTool,
  ChatCompletionListParams,
  ChatCompletionMessage,
  ChatCompletionMessageCustomToolCall,
  ChatCompletionMessageFunctionToolCall,
  ChatCompletionMessageParam,
  ChatCompletionMessageToolCall,
  ChatCompletionModality,
  ChatCompletionNamedToolChoice,
  ChatCompletionNamedToolChoiceCustom,
  ChatCompletionParseParams,
  ChatCompletionPredictionContent,
  ChatCompletionReasoningEffort,
  ChatCompletionRole,
  ChatCompletionStoreMessage,
  ChatCompletionStreamOptions,
  ChatCompletionSystemMessageParam,
  ChatCompletionTokenLogprob,
  ChatCompletionTool,
  ChatCompletionToolChoiceOption,
  ChatCompletionToolMessageParam,
  ChatCompletionUpdateParams,
  ChatCompletionUserMessageParam,
  ChatCompletionsPage,
  ParsedChatCompletion,
  ParsedChatCompletionMessage,
  ParsedChatCompletionMessageToolCall,
  ParsedChoice,
  ParsedFunction,
  ParsedFunctionToolCall,
} from './resources/chat/completions/completions';
import { APIPromise } from './core/api-promise';
import {
  getDeferredRealtimeAPIKeyCache,
  resolveRealtimeAPIKey,
  validateCapturedAPIKey,
} from './internal/realtime-credentials';
import { type Fetch } from './internal/builtin-types';
import { isRunningInBrowser } from './internal/detect-platform';
import { HeadersLike, NullableHeaders, buildHeaders } from './internal/headers';
import { mergeWebSocketAuthHeaders, webSocketHeaderRemovals } from './internal/ws';
import {
  configureProvider,
  isProviderTimeoutError,
  type Provider,
  type ProviderRuntime,
} from './internal/provider';
import { FinalRequestOptions, RequestOptions } from './internal/request-options';
import {
  finalizeStreamingFormRequestOptions,
  hasUploadableValue,
  maybeMultipartFormRequestOptions,
} from './internal/uploads';
import { readEnv } from './internal/utils/env';
import {
  type LogLevel,
  type Logger,
  formatRequestDetails,
  loggerFor,
  parseLogLevel,
  redactURL,
} from './internal/utils/log';
import { isEmptyObj } from './internal/utils/values';

function isRunningInBrowserOrBrowserWorker(): boolean {
  if (isRunningInBrowser()) return true;

  const scope = globalThis as any;
  return (
    typeof scope.WorkerGlobalScope === 'function' &&
    scope instanceof scope.WorkerGlobalScope &&
    typeof scope.WorkerNavigator === 'function' &&
    scope.navigator instanceof scope.WorkerNavigator &&
    typeof scope.navigator?.userAgent === 'string' &&
    scope.navigator.userAgent !== 'Cloudflare-Workers' &&
    scope.process?.versions?.node === undefined &&
    scope.Deno === undefined &&
    scope.Bun === undefined &&
    scope.EdgeRuntime === undefined &&
    scope.WebSocketPair === undefined
  );
}

const WORKLOAD_IDENTITY_API_KEY_PLACEHOLDER = 'workload-identity-auth';
const inheritedDataResidencySelection = Symbol('inheritedDataResidencySelection');
type InternalClientOptions = ClientOptions & { [inheritedDataResidencySelection]?: boolean };

export type ApiKeySetter = () => Promise<string>;

export interface ClientOptions {
  /**
   * API key used for authentication.
   *
   * - Accepts either a static string or an async function that resolves to a string.
   * - Defaults to process.env['OPENAI_API_KEY'].
   * - When a function is provided, it is invoked when building bearer authentication
   *   headers for each attempt, including retries and direct `buildRequest()` calls.
   *   Each invocation's result is used for its own request.
   * - The function must return a non-empty string; otherwise an OpenAIError is thrown.
   * - If the function throws, the error is wrapped in an OpenAIError with the original
   *   error available as `cause`.
   * - Mutually exclusive with `workloadIdentity`.
   */
  apiKey?: string | ApiKeySetter | null | undefined;

  /**
   * Defaults to process.env['OPENAI_ADMIN_KEY'].
   */
  adminAPIKey?: string | null | undefined;

  /**
   * Defaults to process.env['OPENAI_ORG_ID'].
   */
  organization?: string | null | undefined;

  /**
   * Defaults to process.env['OPENAI_PROJECT_ID'].
   */
  project?: string | null | undefined;

  /**
   * Defaults to process.env['OPENAI_WEBHOOK_SECRET'].
   */
  webhookSecret?: string | null | undefined;

  /**
   * Override the default base URL for the API, e.g., "https://api.example.com/v2/"
   *
   * Defaults to process.env['OPENAI_BASE_URL'].
   */
  baseURL?: string | null | undefined;

  /**
   * Select an OpenAI regional endpoint. This overrides an inherited or environment
   * base URL and is mutually exclusive with an explicit `baseURL` or `provider`.
   * Availability depends on your project and model; no fallback is performed.
   * `null` and `undefined` leave ordinary base URL resolution unchanged.
   */
  dataResidency?: DataResidency | null | undefined;

  /**
   * The maximum amount of time (in milliseconds) that the client should wait for a response
   * from the server before timing out a single request.
   *
   * Note that request timeouts are retried by default, so in a worst-case scenario you may wait
   * much longer than this timeout before the promise succeeds or fails.
   *
   * Node.js fetch enforces independent response-header and body-inactivity timeouts, typically
   * defaulting to five minutes, even when this timeout is longer. To increase them, install
   * `undici` and configure an Agent with the matching fetch implementation:
   *
   * ```ts
   * import { Agent, fetch } from 'undici';
   *
   * const timeout = 20 * 60 * 1000;
   * const client = new OpenAI({
   *   timeout,
   *   fetch,
   *   fetchOptions: {
   *     dispatcher: new Agent({ headersTimeout: timeout, bodyTimeout: timeout }),
   *   },
   * });
   * ```
   *
   * @unit milliseconds
   */
  timeout?: number | undefined;

  /**
   * Additional `RequestInit` options to be passed to `fetch` calls.
   * Properties will be overridden by per-request `fetchOptions`.
   */
  fetchOptions?: MergedRequestInit | undefined;

  /**
   * Specify a custom `fetch` function implementation.
   *
   * If not provided, we expect that `fetch` is defined globally.
   */
  fetch?: Fetch | undefined;

  /**
   * The maximum number of times that the client will retry a request in case of a
   * temporary failure, like a network error or a 5XX error from the server.
   *
   * @default 2
   */
  maxRetries?: number | undefined;

  /** Called just before each SDK retry wait. The return value is ignored. */
  onRetry?: ((event: RetryEvent) => void) | undefined;

  /** Called once on failure, parsed success, or handoff of a raw response or stream. */
  onCallFinished?: ((event: CallFinishedEvent) => void) | undefined;

  /**
   * Default headers to include with every request to the API.
   *
   * These can be removed in individual requests by explicitly setting the
   * header to `null` in request options.
   */
  defaultHeaders?: HeadersLike | undefined;

  /**
   * Default query parameters to include with every request to the API.
   *
   * These can be removed in individual requests by explicitly setting the
   * param to `undefined` in request options.
   */
  defaultQuery?: Record<string, string | undefined> | undefined;

  /**
   * By default, client-side use of this library is not allowed, as it risks exposing your secret API credentials to attackers.
   * Only set this option to `true` if you understand the risks and have appropriate mitigations in place.
   */
  dangerouslyAllowBrowser?: boolean | undefined;

  /**
   * Set the log level.
   *
   * Defaults to process.env['OPENAI_LOG'] or 'warn' if it isn't set.
   */
  logLevel?: LogLevel | undefined;

  /**
   * Set the logger.
   *
   * Defaults to globalThis.console.
   */
  logger?: Logger | undefined;

  /**
   * Workload identity configuration for OAuth2 token exchange authentication.
   * Mutually exclusive with `apiKey`.
   */
  workloadIdentity?: WorkloadIdentity | X509WorkloadIdentity | undefined;

  /** Approved, frozen Node.js certificate transport required only for X.509 workload identity. */
  x509Transport?: X509Transport | undefined;

  /** First-class certificate credential created with `fromX509` from `openai/auth/x509-transport`. */
  credential?: X509Credential | undefined;

  /**
   * Configure this client to use a third-party API provider.
   * Mutually exclusive with top-level authentication and `baseURL` options.
   */
  provider?: Provider | undefined;
}

/**
 * API Client for interfacing with the OpenAI API.
 */
export class OpenAI {
  apiKey: string | null;
  adminAPIKey: string | null;
  organization: string | null;
  project: string | null;
  webhookSecret: string | null;

  baseURL: string;
  maxRetries: number;
  timeout: number;
  logger: Logger;
  logLevel: LogLevel | undefined;
  fetchOptions: MergedRequestInit | undefined;

  private fetch: Fetch;
  #encoder: Opts.RequestEncoder;
  #x509Authentication: X509WorkloadIdentityAuth | undefined;
  #x509Credential: X509Credential | undefined;
  #x509Fetch: Fetch | undefined;
  // Preserve an explicit global selection without storing a second routing URL.
  #explicitDataResidency = false;
  // Bridge the existing auth and transport hooks without exposing telemetry in their arguments.
  #deferredTokenReadyAt?: WeakMap<AbortController, number | 'failed'>;
  #responseAttempts = new WeakMap<
    AbortController,
    {
      timeout: number;
      retriesRemaining: number;
      hasStreamingBody: boolean;
      observer?: CallObserver;
      authentication?: X509WorkloadIdentityAuth;
      helperMethod?: unknown;
      continueRequest?: <T>(operation: () => Promise<T>) => Promise<T>;
    }
  >();
  static #sanitizedLoggers = new globalThis.WeakSet<Logger>();
  protected idempotencyHeader?: string;
  protected _options: ClientOptions;
  private _provider: ProviderRuntime | undefined;
  private _apiKeyInvocation = 0;
  private _lastCachedAPIKeyInvocation = 0;
  private _workloadIdentityAuth?: WorkloadIdentityAuth | X509WorkloadIdentityAuth;

  /**
   * API Client for interfacing with the OpenAI API.
   *
   * @param {string | null | undefined} [opts.apiKey=process.env['OPENAI_API_KEY'] ?? null]
   * @param {string | null | undefined} [opts.adminAPIKey=process.env['OPENAI_ADMIN_KEY'] ?? null]
   * @param {string | null | undefined} [opts.organization=process.env['OPENAI_ORG_ID'] ?? null]
   * @param {string | null | undefined} [opts.project=process.env['OPENAI_PROJECT_ID'] ?? null]
   * @param {string | null | undefined} [opts.webhookSecret=process.env['OPENAI_WEBHOOK_SECRET'] ?? null]
   * @param {string} [opts.baseURL=process.env['OPENAI_BASE_URL'] ?? https://api.openai.com/v1] - Override the default base URL for the API.
   * @param {Provider} [opts.provider] - Configure a third-party API provider. Mutually exclusive with top-level authentication and base URL options.
   * @param {number} [opts.timeout=10 minutes] - The maximum amount of time (in milliseconds) the client will wait for a response before timing out.
   * @param {MergedRequestInit} [opts.fetchOptions] - Additional `RequestInit` options to be passed to `fetch` calls.
   * @param {Fetch} [opts.fetch] - Specify a custom `fetch` function implementation.
   * @param {number} [opts.maxRetries=2] - The maximum number of times the client will retry a request.
   * @param {HeadersLike} opts.defaultHeaders - Default headers to include with every request to the API.
   * @param {Record<string, string | undefined>} opts.defaultQuery - Default query parameters to include with every request to the API.
   * @param {boolean} [opts.dangerouslyAllowBrowser=false] - By default, client-side use of this library is not allowed, as it risks exposing your secret API credentials to attackers.
   */
  constructor(clientOptions: ClientOptions = {}) {
    const { credential, options: normalizedOptions } = normalizeX509CredentialOptions(clientOptions);
    clientOptions = normalizedOptions;
    const residencyBaseURL = resolveDataResidency(clientOptions);
    const provider = clientOptions.provider;
    const {
      baseURL = provider ? null : readEnv('OPENAI_BASE_URL'),
      dataResidency: _dataResidency,
      [inheritedDataResidencySelection]: inheritedResidencySelection = false,
      apiKey = provider ? null : (readEnv('OPENAI_API_KEY') ?? null),
      adminAPIKey = provider ? null : (readEnv('OPENAI_ADMIN_KEY') ?? null),
      organization = provider ? null : (readEnv('OPENAI_ORG_ID') ?? null),
      project = provider ? null : (readEnv('OPENAI_PROJECT_ID') ?? null),
      webhookSecret = readEnv('OPENAI_WEBHOOK_SECRET') ?? null,
      workloadIdentity,
      x509Transport,
      credential: _credential,
      ...opts
    } = clientOptions as InternalClientOptions;
    if (provider) {
      const conflictingOptions = (
        ['apiKey', 'adminAPIKey', 'workloadIdentity', 'x509Transport', 'baseURL', 'dataResidency'] as const
      ).filter((key) => (key === 'workloadIdentity' ? workloadIdentity : clientOptions[key]) != null);
      if (conflictingOptions.length) {
        throw new Errors.OpenAIError(
          `The \`provider\` option cannot be used with ${conflictingOptions
            .map((key) => `\`${key}\``)
            .join(', ')}. Configure authentication and the base URL through the provider instead.`,
        );
      }
    }
    const identity = isX509WorkloadIdentity(workloadIdentity)
      ? { x509: workloadIdentity, legacy: undefined }
      : { x509: undefined, legacy: workloadIdentity };
    const x509Identity = identity.x509;
    const usesX509Identity = x509Identity !== undefined;
    const providerRuntime = provider ? configureProvider(provider) : undefined;
    const options: ClientOptions = {
      apiKey,
      adminAPIKey,
      organization,
      project,
      webhookSecret,
      workloadIdentity,
      x509Transport,
      provider,
      ...opts,
      baseURL:
        providerRuntime?.baseURL ??
        residencyBaseURL ??
        (baseURL || (usesX509Identity ? X509_API_BASE_URL : `https://api.openai.com/v1`)),
    };

    if (x509Transport && !usesX509Identity) {
      throw new Errors.OpenAIError('An X.509 transport requires an X.509 workload identity.');
    }

    if (usesX509Identity) {
      if (residencyBaseURL !== undefined || inheritedResidencySelection) {
        throw new Errors.OpenAIError('X.509 workload identity does not support data residency selection.');
      }
      if (clientOptions.fetch !== undefined) {
        throw new Errors.OpenAIError(
          'X.509 workload identity does not support a custom fetch implementation.',
        );
      }
      assertX509APIOrigin(options.baseURL!);
      assertX509RequestOptions(options.fetchOptions);
      if (
        this.fetchWithAuth !== OpenAI.prototype.fetchWithAuth ||
        this.fetchWithTimeout !== OpenAI.prototype.fetchWithTimeout
      ) {
        throw new Errors.OpenAIError(
          'X.509 workload identity does not support overridden fetch dispatch hooks.',
        );
      }
    }

    if (apiKey && workloadIdentity) {
      throw new Errors.OpenAIError('The `apiKey` and `workloadIdentity` options are mutually exclusive');
    }

    if (!providerRuntime && !apiKey && !adminAPIKey && !workloadIdentity) {
      throw new Errors.OpenAIError(
        'Missing credentials. Please pass an `apiKey`, `workloadIdentity`, `adminAPIKey`, or set the `OPENAI_API_KEY` or `OPENAI_ADMIN_KEY` environment variable.',
      );
    }

    if (!options.dangerouslyAllowBrowser && isRunningInBrowserOrBrowserWorker()) {
      throw new Errors.OpenAIError(
        "It looks like you're running in a browser-like environment.\n\nThis is disabled by default, as it risks exposing your secret API credentials to attackers.\nIf you understand the risks and have appropriate mitigations in place,\nyou can set the `dangerouslyAllowBrowser` option to `true`, e.g.,\n\nnew OpenAI({ apiKey, dangerouslyAllowBrowser: true });\n\nhttps://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety\n",
      );
    }

    this.baseURL = options.baseURL!;
    this.#explicitDataResidency = residencyBaseURL !== undefined || inheritedResidencySelection;
    this.timeout = options.timeout ?? OpenAI.DEFAULT_TIMEOUT; /* 10 minutes */
    this.logger = this.#sanitizeLogger(options.logger ?? console);
    const defaultLogLevel = 'warn';
    // Set default logLevel early so that we can log a warning in parseLogLevel.
    this.logLevel = defaultLogLevel;
    this.logLevel =
      parseLogLevel(options.logLevel, 'ClientOptions.logLevel', this) ??
      parseLogLevel(readEnv('OPENAI_LOG'), "process.env['OPENAI_LOG']", this) ??
      defaultLogLevel;
    this.fetchOptions = options.fetchOptions;
    this.maxRetries = this.#normalizeRetries(options.maxRetries);
    this.fetch = options.fetch ?? Shims.getDefaultFetch();
    this.#encoder = Opts.FallbackEncoder;

    const customHeadersEnv = provider || credential ? undefined : readEnv('OPENAI_CUSTOM_HEADERS');
    if (customHeadersEnv) {
      const parsed: Record<string, string> = {};
      for (const line of customHeadersEnv.split('\n')) {
        const colon = line.indexOf(':');
        if (colon >= 0) {
          parsed[line.substring(0, colon).trim()] = line.substring(colon + 1).trim();
        }
      }
      options.defaultHeaders = buildHeaders([parsed, options.defaultHeaders]);
    }

    this._options = options;
    this._provider = providerRuntime;

    if (x509Identity) {
      const authentication = new X509WorkloadIdentityAuth(x509Identity, x509Transport, organization, project);
      this._workloadIdentityAuth = authentication;
      this.#x509Authentication = authentication;
      this.#x509Credential = credential;
      this.#x509Fetch = authentication.fetch();
      this.fetch = this.#x509Fetch;
      markApprovedX509Client(this);
    } else if (identity.legacy) {
      this._workloadIdentityAuth = new WorkloadIdentityAuth(identity.legacy, this.fetch);
    }

    this.apiKey = typeof apiKey === 'string' ? apiKey : null;
    this.adminAPIKey = adminAPIKey;
    this.organization = organization;
    this.project = project;
    this.webhookSecret = webhookSecret;
  }

  /**
   * Create a new client instance re-using the same options given to the current client with optional overriding.
   */
  withOptions(options: Partial<ClientOptions>): this {
    const residencyBaseURL = resolveDataResidency(options);
    const x509Authentication = this.#x509Authentication;
    const inheritedOptions: ClientOptions = {
      ...this._options,
      baseURL: this.baseURL,
      maxRetries: this.maxRetries,
      timeout: this.timeout,
      logger: this.logger,
      logLevel: this.logLevel,
      fetch: this.#x509Authentication ? undefined : this.fetch,
      fetchOptions: this.fetchOptions,
      apiKey: this._options.apiKey,
      adminAPIKey: this.adminAPIKey,
      workloadIdentity: x509Authentication?.identitySnapshot() ?? this._options.workloadIdentity,
      x509Transport: this._options.x509Transport,
      organization: this.organization,
      project: this.project,
      webhookSecret: this.webhookSecret,
    };
    const { credential, provider } = prepareX509ClientClone(
      inheritedOptions,
      options,
      this.#x509Credential,
      x509Authentication !== undefined,
    );
    if (residencyBaseURL !== undefined) {
      delete inheritedOptions.baseURL;
    }

    const clientOptions: InternalClientOptions = {
      ...inheritedOptions,
      ...options,
      credential,
      provider,
      [inheritedDataResidencySelection]:
        this.#explicitDataResidency &&
        residencyBaseURL === undefined &&
        !hasOwn(options, 'baseURL') &&
        options.credential === undefined &&
        !provider,
    };
    const client = new (this.constructor as any as new (props: ClientOptions) => typeof this)(clientOptions);
    if (provider && new URL(client.baseURL).origin !== new URL(this.baseURL).origin) {
      Object.assign(client._options, {
        defaultHeaders: options.defaultHeaders,
        defaultQuery: options.defaultQuery,
        fetchOptions: options.fetchOptions,
        fetch: options.fetch,
      });
      client.fetchOptions = options.fetchOptions;
      client.fetch = options.fetch ?? Shims.getDefaultFetch();
      client.organization = options.organization ?? null;
      client.project = options.project ?? null;
    }
    if (
      this.#x509Authentication &&
      client.#x509Authentication &&
      this.baseURL === client.baseURL &&
      this.#x509Authentication.matches(client.#x509Authentication)
    ) {
      client._workloadIdentityAuth = this.#x509Authentication;
      client.#x509Authentication = this.#x509Authentication;
      client.#x509Fetch = this.#x509Fetch;
    }
    return client;
  }

  /**
   * Check whether the base URL is set to its default.
   */
  #baseURLOverridden(): boolean {
    return (
      this.#explicitDataResidency ||
      this._provider !== undefined ||
      this.baseURL !== 'https://api.openai.com/v1'
    );
  }

  protected defaultQuery(): Record<string, string | undefined> | undefined {
    return this._options.defaultQuery;
  }

  /** @internal Client request headers for each new WebSocket handshake. */
  _buildWebSocketHeaders(
    authHeaders: Record<string, string>,
    removedHeaders?: Set<string>,
  ): Record<string, string> {
    const context = webSocketHeaderRemovals.get(this);
    if (context?.baseHeaders) {
      return mergeWebSocketAuthHeaders(
        { headers: context.baseHeaders },
        authHeaders,
        context.removedHeaders ?? new Set(),
      ).headers;
    }
    const headers = buildHeaders([
      {
        'User-Agent': this.getUserAgent(),
        ...getPlatformHeaders(),
        'OpenAI-Organization': this.organization,
        'OpenAI-Project': this.project,
      },
      authHeaders,
      this._options.defaultHeaders,
    ]);
    headers.nulls.forEach((name) => (removedHeaders ?? context?.removedHeaders)?.add(name));
    const result = Object.fromEntries(headers.values);
    if (context) {
      context.baseHeaders = { ...result };
    }
    return result;
  }

  protected validateHeaders(
    { values, nulls }: NullableHeaders,
    schemes: { bearerAuth?: boolean; adminAPIKeyAuth?: boolean } = {
      bearerAuth: true,
      adminAPIKeyAuth: true,
    },
  ) {
    if (values.get('authorization') || values.get('api-key')) {
      return;
    }
    if (nulls.has('authorization') || nulls.has('api-key')) {
      return;
    }

    if (this._workloadIdentityAuth && schemes.bearerAuth) {
      return;
    }

    throw new Error(
      'Could not resolve authentication method. Expected either apiKey or adminAPIKey to be set. Or for one of the "Authorization" or "api-key" headers to be explicitly omitted',
    );
  }

  protected async authHeaders(
    opts: FinalRequestOptions,
    schemes: { bearerAuth?: boolean; adminAPIKeyAuth?: boolean } = {
      bearerAuth: true,
      adminAPIKeyAuth: true,
    },
  ): Promise<NullableHeaders | undefined> {
    const authentication = this.#x509Authentication ?? this._workloadIdentityAuth;
    if (
      authentication instanceof X509WorkloadIdentityAuth &&
      schemes.adminAPIKeyAuth &&
      this.adminAPIKey !== null
    ) {
      return await this.adminAPIKeyAuth(opts);
    }
    return buildHeaders([
      schemes.bearerAuth ? await this.bearerAuth(opts) : null,
      schemes.adminAPIKeyAuth ? await this.adminAPIKeyAuth(opts) : null,
    ]);
  }

  protected async bearerAuth(opts: FinalRequestOptions): Promise<NullableHeaders | undefined> {
    const authentication = this.#x509Authentication ?? this._workloadIdentityAuth;
    if (authentication) {
      if (authentication instanceof X509WorkloadIdentityAuth) {
        if (
          authentication === this._workloadIdentityAuth &&
          (this.fetchWithAuth !== OpenAI.prototype.fetchWithAuth ||
            this.fetchWithTimeout !== OpenAI.prototype.fetchWithTimeout)
        ) {
          throw new Errors.OpenAIError(
            'X.509 workload identity does not support overridden fetch dispatch hooks.',
          );
        }
        const snapshots = authentication.headerSnapshots();
        if (
          !X509WorkloadIdentityAuth.shouldAuthenticate(
            opts,
            snapshots.defaultHeaders,
            snapshots.requestHeaders,
          )
        ) {
          return undefined;
        }
      }
      const token =
        authentication instanceof X509WorkloadIdentityAuth
          ? await authentication.getToken(opts, {
              apiURL: authentication.requestAPIURL(),
              ...authentication.headerSnapshots(),
              ...authentication.requestSnapshot(),
              signal: authentication.effectiveSignal(),
              ...authentication.tenantSnapshot(),
            })
          : await authentication.getToken();
      return buildHeaders([{ Authorization: `Bearer ${token}` }]);
    }
    const { apiKey } = await resolveRealtimeAPIKey(this);
    if (apiKey == null) {
      return undefined;
    }
    return buildHeaders([{ Authorization: `Bearer ${apiKey}` }]);
  }

  protected async adminAPIKeyAuth(opts: FinalRequestOptions): Promise<NullableHeaders | undefined> {
    if (this.adminAPIKey == null) {
      return undefined;
    }
    return buildHeaders([{ Authorization: `Bearer ${this.adminAPIKey}` }]);
  }

  protected stringifyQuery(query: object | Record<string, unknown>): string {
    return stringifyQuery(query);
  }

  private getUserAgent(): string {
    return `${this.constructor.name}/JS ${VERSION}`;
  }

  protected defaultIdempotencyKey(): string {
    return `stainless-node-retry-${uuid4()}`;
  }

  protected makeStatusError(
    status: number,
    error: Object,
    message: string | undefined,
    headers: Headers,
  ): Errors.APIError {
    const normalizedError =
      error && typeof error === 'object' && (error as { error?: unknown }).error == null ? { error } : error;
    return Errors.APIError.generate(status, normalizedError, message, headers);
  }

  _hasApiKeyProvider(): boolean {
    return typeof this._options.apiKey === 'function';
  }

  /**
   * Resolves and retains a provider key, returning whether a provider was invoked.
   * Overrides should forward `capture` (or call it with their resolved key) for local credentials.
   * @internal
   */
  async _callApiKey(capture?: (apiKey: string | null) => void): Promise<boolean> {
    if (this._provider) {
      capture?.(this.apiKey);
      return false;
    }

    const apiKey = this._options.apiKey;
    if (typeof apiKey !== 'function') {
      capture?.(this.apiKey);
      return false;
    }

    const deferredCache = getDeferredRealtimeAPIKeyCache(this);
    const invocation = ++this._apiKeyInvocation;
    let token: unknown;
    try {
      token = await apiKey();
    } catch (err: any) {
      if (err instanceof Errors.OpenAIError) throw err;
      throw new Errors.OpenAIError(
        `Failed to get token from 'apiKey' function: ${err.message}`,
        // @ts-ignore
        { cause: err },
      );
    }

    if (typeof token !== 'string' || !token) {
      throw new Errors.OpenAIError(
        `Expected 'apiKey' function argument to return a string but it returned ${token}`,
      );
    }
    const resolvedToken = token;
    const commit = () => {
      if (capture) validateCapturedAPIKey(this, resolvedToken);
      if (invocation < this._lastCachedAPIKeyInvocation) {
        return resolvedToken;
      }
      this.apiKey = resolvedToken;
      const cached = capture ? this.apiKey : resolvedToken;
      this._lastCachedAPIKeyInvocation = invocation;
      return cached;
    };
    if (deferredCache) {
      deferredCache.providerKey = resolvedToken;
      deferredCache.commit = commit;
    }
    const cached = deferredCache ? validateCapturedAPIKey(this, resolvedToken) : commit();
    capture?.(cached);
    return true;
  }

  buildURL(
    path: string,
    query: Record<string, unknown> | null | undefined,
    defaultBaseURL?: string | undefined,
  ): string {
    const baseURL = (!this.#baseURLOverridden() && defaultBaseURL) || this.baseURL;
    let url: URL;
    let baseQuery: Record<string, string> = {};
    let baseParams: URLSearchParams | undefined;
    if (isAbsoluteURL(path)) {
      url = new URL(path);
    } else if (baseURL.includes('?')) {
      const base = new URL(baseURL);
      baseParams = new URLSearchParams(base.search);
      baseQuery = Object.fromEntries(baseParams);
      base.search = '';
      base.hash = '';
      url = new URL(
        base.toString() + (base.pathname.endsWith('/') && path.startsWith('/') ? path.slice(1) : path),
      );
    } else {
      url = new URL(baseURL + (baseURL.endsWith('/') && path.startsWith('/') ? path.slice(1) : path));
    }

    const defaultQuery = this.defaultQuery();
    const pathQuery = Object.fromEntries(url.searchParams);
    let overridingQuery: Record<string, unknown> | undefined;
    if (!isEmptyObj(baseQuery) || !isEmptyObj(defaultQuery) || !isEmptyObj(pathQuery)) {
      overridingQuery = { ...pathQuery, ...defaultQuery, ...query };
      query = { ...baseQuery, ...overridingQuery };
    }

    if (typeof query === 'object' && query && !Array.isArray(query)) {
      url.search = this.stringifyQuery(query);
      if (baseParams && overridingQuery) {
        const seen = new Set<string>();
        const repeated = new Set<string>();
        for (const key of baseParams.keys()) {
          if (seen.has(key) && !hasOwn(overridingQuery, key)) {
            repeated.add(key);
          }
          seen.add(key);
        }
        if (repeated.size) {
          const merged = new URLSearchParams();
          for (const [key, value] of url.searchParams) {
            if (!repeated.has(key)) merged.append(key, value);
          }
          for (const [key, value] of baseParams) {
            if (repeated.has(key)) merged.append(key, value);
          }
          url.search = merged.toString();
        }
      }
    }

    return url.toString();
  }

  #normalizeRetries(value: unknown): number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 2;
  }

  #isSensitiveLogKey(key: string): boolean {
    const normalized = key.replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (
      /authorization|authentication|cookie|session|signature|assertion|connectionstring|devicecode|codeverifier|accountkey|mtlskey|proxyauth|^(?:auth|key|sig|sas|jwt|bearer|pfx|p12)$|(?:sid|token|secret|password|passwd|pwd|credential|passphrase|apikey|accesskey|privatekey|username)s?$/.test(
        normalized,
      )
    ) {
      return true;
    }
    // Search the normalized alphanumeric key once per part, rather than retrying
    // a greedy suffix search at every occurrence of a credential prefix.
    const prefix =
      /api|access|secret|private|security|refresh|id|bearer|aws|azure|openai|admin|client|proxy|auth/.exec(
        normalized,
      );
    return (
      prefix !== null &&
      /key|token|secret|password|passwd|pwd|credential|auth/.test(
        normalized.slice(prefix.index + prefix[0].length),
      )
    );
  }

  #sanitizeLogValue(value: unknown, seen: WeakMap<object, unknown>): unknown {
    const maxDepth = 64;
    const maxValues = 4096;
    const redactString = (entry: string): string =>
      entry
        // Leave the scheme outside the match: an optional scheme retries its
        // entire tail at every letter in a long resource ID.
        .replace(/(\/\/)([^/\s?#]*@)(?=[^/\s?#]+)/g, '$1[REDACTED]@')
        .replace(/(^|[\s/])([^/\s]+)/g, (match, prefix: string, token: string) => {
          // Scan each bare proxy token once. A slash only permits a later '(' or
          // '=' boundary; otherwise the token must start the string or follow whitespace.
          const start = prefix === '/' ? token.search(/[=(]/) + 1 : 0;
          if (prefix === '/' && start === 0) return match;
          const colon = token.indexOf(':', start + 1);
          let at = token.length - 2;
          while (at >= 0 && (token[at] !== '@' || token[at + 1] === '@')) at--;
          return colon >= 0 && at > colon
            ? `${prefix}${token.slice(0, start)}[REDACTED]${token.slice(at)}`
            : match;
        })
        .replace(/(^|[\s,;])([a-z][a-z0-9_-]*)(\s*:\s*)([^\r\n,;]+)/gi, (match, prefix, key, separator) =>
          this.#isSensitiveLogKey(key) ? `${prefix}${key}${separator}[REDACTED]` : match,
        )
        .replace(/(^|[?&#;])([^=&;\s?#/]+)=([^&;\s#]+)/g, (match, separator, key) => {
          let decoded = key;
          try {
            decoded = globalThis.decodeURIComponent(key);
          } catch {}
          return this.#isSensitiveLogKey(decoded) ? `${separator}${key}=[REDACTED]` : match;
        });
    const getLogString = (entry: unknown): string | undefined => {
      try {
        return globalThis.String.prototype.valueOf.call(entry);
      } catch {
        return undefined;
      }
    };
    const isSensitiveLogLabel = (entry: unknown): boolean => {
      const label = getLogString(entry);
      if (label !== undefined) return this.#isSensitiveLogKey(label);
      try {
        return entry instanceof globalThis.String;
      } catch {
        return true;
      }
    };

    type PendingLogValue = {
      value: unknown;
      depth: number;
      assign: (sanitized: unknown) => void;
    };
    type LogPropertyDescriptor = {
      descriptor: PropertyDescriptor | undefined;
      failed: boolean;
    };
    const pending: PendingLogValue[] = [];
    const pendingMaps: Array<{
      map: Map<unknown, unknown>;
      entries: Array<[unknown, unknown]>;
    }> = [];
    let sanitizedValue: unknown;

    const getOwnLogDescriptor = (entry: object, key: PropertyKey): LogPropertyDescriptor => {
      try {
        return {
          descriptor: globalThis.Object.getOwnPropertyDescriptor(entry, key),
          failed: false,
        };
      } catch {
        return { descriptor: undefined, failed: true };
      }
    };

    const enqueue = (entry: unknown, depth: number, assign: (sanitized: unknown) => void): void => {
      if (depth > maxDepth || pending.length >= maxValues) {
        assign('[REDACTED]');
        return;
      }
      pending.push({ value: entry, depth, assign });
    };

    enqueue(value, 0, (entry) => {
      sanitizedValue = entry;
    });

    for (let cursor = 0; cursor < pending.length; cursor += 1) {
      const { value: current, depth, assign } = pending[cursor]!;

      if (typeof current === 'string') {
        assign(redactString(current));
        continue;
      }
      // Functions can carry inspection hooks; symbols can expose secret descriptions.
      if (typeof current === 'function' || typeof current === 'symbol') {
        assign('[REDACTED]');
        continue;
      }
      if (typeof current !== 'object' || current === null) {
        assign(current);
        continue;
      }

      const previous = seen.get(current);
      if (previous !== undefined) {
        assign(previous);
        continue;
      }

      // Brand checks and native operations can throw for caller-provided proxies.
      try {
        const boxedString = getLogString(current);
        if (boxedString !== undefined) {
          const sanitized = new globalThis.String(redactString(boxedString));
          seen.set(current, sanitized);
          assign(sanitized);
          continue;
        }
        // Proxies and counterfeit String objects cannot expose their native payload.
        // Do not let their indexed characters bypass whole-string redaction.
        if (current instanceof globalThis.String) {
          seen.set(current, '[REDACTED]');
          assign('[REDACTED]');
          continue;
        }

        const RuntimeHeaders = globalThis.Headers;
        if (typeof RuntimeHeaders === 'function' && current instanceof RuntimeHeaders) {
          const sanitized = new RuntimeHeaders();
          seen.set(current, sanitized);
          assign(sanitized);
          RuntimeHeaders.prototype.forEach.call(current, (entry: string, key: string) => {
            sanitized.set(key, this.#isSensitiveLogKey(key) ? '[REDACTED]' : redactString(entry));
          });
          continue;
        }

        if (current instanceof URL) {
          const sanitized = new URL(URL.prototype.toString.call(current));
          seen.set(current, sanitized);
          assign(sanitized);
          if (sanitized.username) sanitized.username = '[REDACTED]';
          if (sanitized.password) sanitized.password = '[REDACTED]';
          for (const [key] of sanitized.searchParams) {
            if (this.#isSensitiveLogKey(key)) sanitized.searchParams.set(key, '[REDACTED]');
          }
          if (sanitized.hash) sanitized.hash = redactString(sanitized.hash);
          continue;
        }

        if (Array.isArray(current)) {
          const lengthDescriptor = getOwnLogDescriptor(current, 'length');
          if (
            lengthDescriptor.failed ||
            !lengthDescriptor.descriptor ||
            !('value' in lengthDescriptor.descriptor) ||
            typeof lengthDescriptor.descriptor.value !== 'number'
          ) {
            seen.set(current, '[REDACTED]');
            assign('[REDACTED]');
            continue;
          }

          const sanitized: unknown[] = [];
          seen.set(current, sanitized);
          assign(sanitized);
          const limit = Math.min(lengthDescriptor.descriptor.value, maxValues);
          const firstDescriptor = getOwnLogDescriptor(current, '0');
          const firstKey =
            !firstDescriptor.failed && firstDescriptor.descriptor && 'value' in firstDescriptor.descriptor
              ? firstDescriptor.descriptor.value
              : undefined;
          for (let index = 0; index < limit; index += 1) {
            const property = index === 0 ? firstDescriptor : getOwnLogDescriptor(current, `${index}`);
            if (property.failed) {
              sanitized[index] = '[REDACTED]';
              continue;
            }
            const descriptor = property.descriptor;
            if (!descriptor?.enumerable) continue;
            if (
              index === 1 &&
              (firstDescriptor.failed ||
                (firstDescriptor.descriptor && !('value' in firstDescriptor.descriptor)) ||
                isSensitiveLogLabel(firstKey))
            ) {
              sanitized[index] = '[REDACTED]';
              continue;
            }
            if (!('value' in descriptor)) {
              sanitized[index] = '[REDACTED]';
              continue;
            }
            enqueue(descriptor.value, depth + 1, (entry) => {
              sanitized[index] = entry;
            });
          }
          sanitized.length = limit;
          if (lengthDescriptor.descriptor.value > limit) sanitized[limit] = '[REDACTED]';
          continue;
        }

        if (current instanceof globalThis.Map) {
          const sanitized = new globalThis.Map<unknown, unknown>();
          const entries: Array<[unknown, unknown]> = [];
          pendingMaps.push({ map: sanitized, entries });
          seen.set(current, sanitized);
          assign(sanitized);
          globalThis.Map.prototype.forEach.call(current, (entry: unknown, key: unknown) => {
            const pair: [unknown, unknown] = ['[REDACTED]', '[REDACTED]'];
            entries.push(pair);
            enqueue(key, depth + 1, (safeKey) => {
              // Unsupported values must not expose the original object as a key.
              if (
                typeof safeKey !== 'function' &&
                typeof safeKey !== 'symbol' &&
                !(typeof key === 'object' && key !== null && safeKey === key)
              ) {
                pair[0] = safeKey;
              }
            });
            if (isSensitiveLogLabel(key)) {
              return;
            }
            enqueue(entry, depth + 1, (safeEntry) => {
              pair[1] = safeEntry;
            });
          });
          continue;
        }

        if (current instanceof globalThis.Set) {
          const sanitized = new globalThis.Set<unknown>();
          seen.set(current, sanitized);
          assign(sanitized);
          globalThis.Set.prototype.forEach.call(current, (entry: unknown) => {
            enqueue(entry, depth + 1, (safeEntry) => {
              sanitized.add(safeEntry);
            });
          });
          continue;
        }

        if (current instanceof globalThis.Date) {
          assign(new globalThis.Date(globalThis.Date.prototype.getTime.call(current)));
          continue;
        }

        const RuntimeReadableStream = (globalThis as any).ReadableStream;
        if (
          (typeof RuntimeReadableStream === 'function' && current instanceof RuntimeReadableStream) ||
          current instanceof globalThis.ArrayBuffer ||
          globalThis.ArrayBuffer.isView(current)
        ) {
          // Opaque payloads may carry credentials or custom inspection hooks.
          // Redact their log representation without reading or consuming them.
          seen.set(current, '[REDACTED]');
          assign('[REDACTED]');
          continue;
        }

        let keys: PropertyKey[];
        try {
          keys = globalThis.Reflect.ownKeys(current);
        } catch {
          seen.set(current, '[REDACTED]');
          assign('[REDACTED]');
          continue;
        }

        const sanitized: Record<string, unknown> = {};
        seen.set(current, sanitized);
        assign(sanitized);
        for (const key of keys) {
          if (typeof key !== 'string') continue;
          const property = getOwnLogDescriptor(current, key);
          if (property.failed) {
            sanitized[key] = '[REDACTED]';
            continue;
          }
          const descriptor = property.descriptor;
          if (!descriptor?.enumerable) continue;
          if (this.#isSensitiveLogKey(key)) {
            sanitized[key] = '[REDACTED]';
            continue;
          }
          if (!('value' in descriptor)) {
            sanitized[key] = '[REDACTED]';
            continue;
          }
          enqueue(descriptor.value, depth + 1, (safeEntry) => {
            sanitized[key] = safeEntry;
          });
        }
      } catch {
        seen.set(current, '[REDACTED]');
        assign('[REDACTED]');
      }
    }

    // Populate in input order after both keys and values have been sanitized.
    // Budget fallbacks can assign immediately while earlier entries are queued.
    for (const { map, entries } of pendingMaps) {
      for (const [key, entry] of entries) map.set(key, entry);
    }

    return sanitizedValue;
  }
  #sanitizeLogger(logger: Logger): Logger {
    if (OpenAI.#sanitizedLoggers.has(logger)) return logger;

    const sanitized = new globalThis.Proxy(Object.create(null) as Logger, {
      get: (_facade, property) => {
        const value = globalThis.Reflect.get(logger, property, logger);
        if (typeof value !== 'function') return value;
        if (
          typeof property !== 'string' ||
          !['debug', 'info', 'warn', 'error', 'trace', 'log'].includes(property)
        ) {
          return value.bind(logger);
        }

        return (...args: unknown[]) => {
          const seen = new WeakMap<object, unknown>();
          return globalThis.Reflect.apply(
            value,
            logger,
            args.map((entry) => this.#sanitizeLogValue(entry, seen)),
          );
        };
      },
      set: (_facade, property, value) => globalThis.Reflect.set(logger, property, value, logger),
    });
    OpenAI.#sanitizedLoggers.add(sanitized);
    return sanitized;
  }

  /**
   * Used as a callback for mutating the given `FinalRequestOptions` object.
   * Function-based credentials are resolved later, when building authentication
   * headers, including for direct `buildRequest()` calls. Overriding this hook
   * does not bypass that resolution.
   */
  protected async prepareOptions(options: FinalRequestOptions): Promise<void> {}

  /**
   * Used as a callback for mutating the given `RequestInit` object.
   *
   * This is useful for cases where you want to add certain headers based off of
   * the request properties, e.g. `method` or `url`.
   */
  protected async prepareRequest(
    request: RequestInit,
    { url, options }: { url: string; options: FinalRequestOptions },
  ): Promise<void> {}

  get<Rsp>(path: string, opts?: PromiseOrValue<RequestOptions>): APIPromise<Rsp> {
    return this.methodRequest('get', path, opts);
  }

  post<Rsp>(path: string, opts?: PromiseOrValue<RequestOptions>): APIPromise<Rsp> {
    return this.methodRequest('post', path, opts);
  }

  patch<Rsp>(path: string, opts?: PromiseOrValue<RequestOptions>): APIPromise<Rsp> {
    return this.methodRequest('patch', path, opts);
  }

  put<Rsp>(path: string, opts?: PromiseOrValue<RequestOptions>): APIPromise<Rsp> {
    return this.methodRequest('put', path, opts);
  }

  delete<Rsp>(path: string, opts?: PromiseOrValue<RequestOptions>): APIPromise<Rsp> {
    return this.methodRequest('delete', path, opts);
  }

  private methodRequest<Rsp>(
    method: HTTPMethod,
    path: string,
    opts?: PromiseOrValue<RequestOptions>,
  ): APIPromise<Rsp> {
    return this.request(
      Promise.resolve(opts).then((opts) => {
        return { method, path, ...opts };
      }),
    );
  }

  request<Rsp>(
    options: PromiseOrValue<FinalRequestOptions>,
    remainingRetries: number | null = null,
  ): APIPromise<Rsp> {
    const request = this.startRequest(options, remainingRetries);
    return this.responsePromise<Rsp>(request);
  }

  private async startRequest(
    input: PromiseOrValue<FinalRequestOptions>,
    remainingRetries: number | null,
  ): Promise<APIResponseProps> {
    const started = performance.now();
    let observer: CallObserver | undefined;
    try {
      const options: FinalRequestOptions & Pick<ClientOptions, 'onRetry' | 'onCallFinished'> = await input;
      const onRetry = options.onRetry ?? this._options.onRetry;
      const onCallFinished = options.onCallFinished ?? this._options.onCallFinished;
      if (onRetry || onCallFinished) observer = new CallObserver(started, onRetry, onCallFinished);
      const authentication = this.#x509Authentication ?? this._workloadIdentityAuth;
      const send = () => this.makeRequest(options, remainingRetries, undefined, observer);
      return await (authentication instanceof X509WorkloadIdentityAuth
        ? authentication.runRequest(send, this)
        : send());
    } catch (error) {
      // Multipart preparation can reject before the request options resolve.
      // Notify the original request observer and preserve the caller's rejection.
      const failure = error instanceof Opts.RequestPreparationFailure ? error : undefined;
      const cause = failure ? failure.cause : error;
      if (!observer) {
        const onCallFinished = failure?.onCallFinished ?? this._options.onCallFinished;
        if (onCallFinished) observer = new CallObserver(started, undefined, onCallFinished);
      }
      observer?.failed(cause);
      throw cause;
    }
  }

  private responsePromise<Rsp>(
    request: Promise<APIResponseProps>,
    parse: (client: OpenAI, props: APIResponseProps) => Promise<any> = (client, props) =>
      this.parseResponseWithTimeout<Rsp>(client, props),
  ): APIPromise<Rsp> {
    const promise = new APIPromise<Rsp>(this, request, (client, props) => {
      const attempt = this.#responseAttempts.get(props.controller);
      const resume = attempt?.continueRequest;
      const result = resume ? resume(() => parse(client, props)) : parse(client, props);
      const observer = attempt?.observer;
      if (!observer) return result;
      return result.then(
        (data) => {
          observer.finish('success');
          return data;
        },
        (error) => {
          observer.failed(error);
          throw error;
        },
      );
    });
    promise.asResponse = () =>
      request.then((props) => {
        this.#responseAttempts.get(props.controller)?.observer?.finish('success');
        return props.response;
      });

    // A body timeout can retry after the original raw response has arrived. Wait for
    // parsing before selecting the response so withResponse() reports the retry.
    promise.withResponse = async () => {
      const data = await promise;
      const { response } = await request;
      return { data, response, request_id: response.headers.get('x-request-id') };
    };
    promise._thenUnwrap = <Next>(transform: (data: Rsp, props: APIResponseProps) => Next) =>
      this.responsePromise<Next>(request, async (client, props) =>
        addRequestID(transform(await parse(client, props), props), props.response),
      );

    return promise;
  }

  private async parseResponseWithTimeout<Rsp>(client: OpenAI, props: APIResponseProps): Promise<any> {
    if (
      props.options.stream ||
      props.options.__binaryResponse ||
      props.response.status === 204 ||
      props.response.headers.get('content-length') === '0'
    ) {
      return defaultParseResponse<Rsp>(client, props);
    }

    while (true) {
      const attempt = this.#responseAttempts.get(props.controller);
      const timeout = attempt?.timeout ?? props.options.timeout ?? this.timeout;
      const x509Authentication = attempt?.authentication;
      const callerSignal = x509Authentication ? props.controller.signal : props.options.signal;
      const abortError = () =>
        x509Authentication && callerSignal
          ? this._makeUserAbortError(callerSignal)
          : new Errors.APIUserAbortError();
      let remaining: number;
      try {
        remaining =
          x509Authentication?.remainingTimeout(props.options, timeout) ??
          Math.max(0, props.startTime + timeout - Date.now());
      } catch (error) {
        const cancellation = callerSignal?.aborted ? abortError() : undefined;
        props.controller.abort();
        void Shims.CancelReadableStream(props.response.body).catch(() => undefined);
        throw cancellation ?? error;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      let abortListener: (() => void) | undefined;
      let timedOut = false;

      try {
        // Tool runners preserve a completed buffered turn before cancellation stops the next request.
        if (callerSignal?.aborted && attempt?.helperMethod !== 'runTools') {
          throw abortError();
        }

        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            timedOut = true;
            props.controller.abort();
            reject(new Errors.APIConnectionTimeoutError());
          }, remaining);

          if (callerSignal) {
            abortListener = () => {
              if (!timedOut) reject(abortError());
            };
            callerSignal.addEventListener('abort', abortListener, { once: true });
          }
        });

        return await Promise.race([defaultParseResponse<Rsp>(client, props), timeoutPromise]);
      } catch (error) {
        if (callerSignal?.aborted && !timedOut) {
          throw abortError();
        }
        if (!timedOut) {
          // A hook can replace the signal used by fetch. Preserve the reader's
          // original rejection and distinguish it from the SDK's own timeout.
          const signal = props.requestSignal;
          if (attempt?.observer && signal?.aborted && (error === signal.reason || isAbortError(error))) {
            attempt.observer.finish('cancelled');
          }
          if (x509Authentication && error instanceof SyntaxError) {
            throw new SyntaxError('X.509 workload identity API response contains invalid JSON.');
          }
          if (x509Authentication && !(error instanceof Errors.OpenAIError)) {
            throw new Errors.APIConnectionError({
              message: 'X.509 workload identity API response body could not be read.',
            });
          }
          throw error;
        }

        const retriesRemaining = attempt?.retriesRemaining ?? 0;
        // A hook may have replaced the body after encoding. Keep the timeout decision and summary in sync.
        const hasStreamingBody =
          attempt?.hasStreamingBody ||
          (retriesRemaining > 0 &&
            (props.options.__metadata?.['hasStreamingBody'] ||
              ((globalThis as any).ReadableStream &&
                props.options.body instanceof (globalThis as any).ReadableStream) ||
              (typeof props.options.body === 'object' &&
                props.options.body !== null &&
                (Symbol.asyncIterator in props.options.body ||
                  (Symbol.iterator in props.options.body &&
                    'next' in props.options.body &&
                    typeof props.options.body.next === 'function')))));
        if (!retriesRemaining || hasStreamingBody) {
          if (attempt?.observer) {
            attempt.observer.stopReason = hasStreamingBody ? 'streaming_body' : 'retries_exhausted';
          }
          throw new Errors.APIConnectionTimeoutError();
        }

        if (timer !== undefined) clearTimeout(timer);
        if (abortListener) callerSignal?.removeEventListener('abort', abortListener);
        abortListener = undefined;

        const next = await this.retryRequest(
          props.options,
          retriesRemaining,
          props.retryOfRequestLogID ?? props.requestLogID,
          attempt?.observer,
          'timeout',
          undefined,
          props.requestSignal,
        );
        Object.assign(props, next);
      } finally {
        if (timer !== undefined) clearTimeout(timer);
        if (abortListener) callerSignal?.removeEventListener('abort', abortListener);
      }
    }
  }

  /** Reading the final HTTP error body uses the time left after receiving headers. */
  private async readResponseError(
    response: Response,
    options: FinalRequestOptions,
    timeout: number,
    controller: AbortController,
    monotonicStart: number,
    requestSignal: AbortSignal | null | undefined,
  ): Promise<string> {
    const authentication = this.#x509Authentication;
    const deadline = new AbortController();
    // The transport can also be aborted by the SDK's own fetch timeout.
    const x509Signal = authentication ? controller.signal : undefined;
    const signals = authentication ? [x509Signal] : [requestSignal, options.signal];
    const cancel = () => deadline.abort(x509Signal?.reason);
    x509Signal?.addEventListener('abort', cancel, { once: true });
    if (x509Signal?.aborted) cancel();

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const readBody = async (expiresAt: number) => {
      // Leave reader ownership with instance and subclass text() overrides.
      let prototype = Object.getPrototypeOf(response);
      while (
        prototype &&
        Object.getOwnPropertyDescriptor(prototype, Symbol.toStringTag)?.value !== 'Response'
      ) {
        prototype = Object.getPrototypeOf(prototype);
      }
      const text = response.text;
      if (!prototype || text !== Object.getOwnPropertyDescriptor(prototype, 'text')?.value) {
        return text.call(response);
      }
      const body = response.body;
      if (!body?.getReader || response.bodyUsed) return text.call(response);

      // Undici acquires the reader synchronously in text(). Capture it for cancellation while
      // letting the original response decode or redact its own error. Never change a prototype.
      const original = Object.getOwnPropertyDescriptor(body, 'getReader');
      const getReader = body.getReader.bind(body);
      const capture = (options?: Parameters<typeof body.getReader>[0]) => {
        if (options?.mode === 'byob') return getReader(options);
        reader = getReader();
        const read = reader.read.bind(reader);
        let chunks = 0;
        reader.read = async () => {
          // Immediately readable chunks can starve both timeout and caller abort timers.
          if (++chunks % 256 === 0) await sleep(0, deadline.signal);
          if (performance.now() >= expiresAt) throw new Errors.APIConnectionTimeoutError();
          return read();
        };
        return reader;
      };
      const installed = Reflect.defineProperty(body, 'getReader', {
        configurable: true,
        writable: true,
        value: capture,
      });
      try {
        return text.call(response);
      } finally {
        if (installed && body.getReader === capture) {
          if (original) Object.defineProperty(body, 'getReader', original);
          else Reflect.deleteProperty(body, 'getReader');
        }
      }
    };

    try {
      const started = performance.now();
      const remaining =
        authentication?.remainingTimeout(options, timeout) ?? monotonicStart + timeout - started;
      if (remaining <= 0) throw new Errors.APIConnectionTimeoutError();
      const wait = authentication
        ? authentication.waitForRetry(remaining, deadline.signal)
        : sleep(remaining, deadline.signal, ...signals);
      const expiresAt = started + remaining;
      const expiration = wait.then(() => null);
      // Preserve the HTTP status on read failures, including synchronous throws from custom fetch.
      const text = readBody(expiresAt).catch((err: unknown) =>
        authentication
          ? 'X.509 workload identity API response body could not be read.'
          : castToError(err).message,
      );
      const body = await Promise.race([text, expiration]);
      // A custom text() can finish past the deadline before the timer gets a turn.
      if (body === null || performance.now() >= expiresAt) throw new Errors.APIConnectionTimeoutError();
      const aborted = signals.find((signal) => signal?.aborted);
      if (aborted) throw this._makeUserAbortError(aborted);
      return body;
    } catch (error) {
      const aborted = signals.find((signal) => signal?.aborted);
      if (aborted || error instanceof Errors.APIConnectionTimeoutError) {
        controller.abort();
        const cancellation = reader ? reader.cancel() : Shims.CancelReadableStream(response.body);
        void cancellation.catch(() => undefined);
      }
      if (aborted && !(error instanceof Errors.APIUserAbortError)) {
        throw this._makeUserAbortError(aborted);
      }
      throw error;
    } finally {
      reader?.releaseLock();
      x509Signal?.removeEventListener('abort', cancel);
      deadline.abort();
    }
  }

  private async makeRequest(
    options: FinalRequestOptions,
    retriesRemaining: number | null,
    retryOfRequestLogID: string | undefined,
    observer: CallObserver | undefined,
  ): Promise<APIResponseProps> {
    const maxRetries = this.#normalizeRetries(options.maxRetries ?? this.maxRetries);
    if (retriesRemaining == null) {
      retriesRemaining = maxRetries;
    } else {
      retriesRemaining = Math.min(this.#normalizeRetries(retriesRemaining), maxRetries);
    }

    const x509Authentication = this.#x509Authentication;
    x509Authentication?.beginRequestPreparation();
    await this.prepareOptions(options);
    options = snapshotModelsQuery(options);

    x509Authentication?.beginRequestPlanning();
    let built: { req: FinalizedRequestInit; url: string; timeout: number };
    let modelsQuery: ReturnType<typeof snapshotModelsContinuation> | undefined;
    try {
      const candidate = await this.buildRequest(options, {
        retryCount: maxRetries - retriesRemaining,
      });
      built = { req: candidate.req, url: candidate.url, timeout: candidate.timeout };
      if (modelsPageQuery in options) {
        // Use the query that was built, before either transport path runs request hooks.
        modelsQuery = snapshotModelsContinuation(options, new URL(built.url, this.baseURL).searchParams);
      }
      if (x509Authentication) {
        validatePositiveInteger('timeout', built.timeout);
        x509Authentication.authorizePlannedRequest(built.url, built.req, built.timeout);
        if (X509WorkloadIdentityAuth.isStreamingRequestBody(built.req.body)) {
          options.__metadata = { ...options.__metadata, hasStreamingBody: true };
        }
        await this.prepareRequest(built.req, { url: built.url, options });
        await this._provider?.prepareRequest?.(built.req, {
          url: built.url,
          options,
          timeout: built.timeout,
        });
        x509Authentication.beginRequestPlanning();
        x509Authentication.authorizePlannedRequest(built.url, built.req, built.timeout, true);
        if (X509WorkloadIdentityAuth.isStreamingRequestBody(built.req.body)) {
          options.__metadata = { ...options.__metadata, hasStreamingBody: true };
        }
        const callerSignal = x509Authentication.requestSnapshot().signal;
        if (callerSignal?.aborted || built.req.signal?.aborted) {
          throw this._makeUserAbortError(callerSignal?.aborted ? callerSignal : built.req.signal!);
        }
        x509Authentication.setEffectiveSignal(
          built.req.signal || callerSignal
            ? createRequestController(built.req.signal ?? callerSignal, callerSignal).signal
            : undefined,
        );
        x509Authentication.beginRequestNetwork();
        const security = options.__security ?? { bearerAuth: true };
        const authenticationHeaders = await this.authHeaders(options, security);
        const suppliedHeaders = x509Authentication.headerSnapshots();
        const supplied = buildHeaders([suppliedHeaders.defaultHeaders, suppliedHeaders.requestHeaders]);
        for (const [name, value] of authenticationHeaders?.values ?? []) {
          if (!supplied.nulls.has(name) && !built.req.headers.has(name)) {
            built.req.headers.set(name, value);
          }
        }
        this.validateHeaders(buildHeaders([supplied, built.req.headers]), security);
      }
    } catch (error) {
      x509Authentication?.retireRequestBody();
      if (x509Authentication && X509WorkloadIdentityAuth.isRetryableFailure(error)) {
        const streaming = options.__metadata?.['hasStreamingBody'];
        if (retriesRemaining && !streaming) {
          return await this.retryRequest(
            options,
            retriesRemaining,
            retryOfRequestLogID ?? 'x509-token-exchange',
            observer,
            'authentication',
            X509WorkloadIdentityAuth.retryHeaders(error),
          );
        }
        if (observer) observer.stopReason = streaming ? 'streaming_body' : 'retries_exhausted';
      }
      throw error;
    }
    const { req, url } = built;
    const timeout = x509Authentication
      ? Math.min(built.timeout, x509Authentication.requestSnapshot().timeout)
      : built.timeout;
    x509Authentication?.bindRequest(options, req, this.adminAPIKey);
    let hasStreamingBody = options.__metadata?.['hasStreamingBody'] === true;

    let providerAuthStartedAt: { wallTime: number; monotonicTime: number } | undefined;
    let providerAuthTimeout: Errors.APIConnectionTimeoutError | undefined;
    if (!x509Authentication) {
      await this.prepareRequest(req, { url, options });
      if (this._provider?.timeoutIncludesAuth) {
        providerAuthStartedAt = { wallTime: Date.now(), monotonicTime: performance.now() };
      }
      try {
        await this._provider?.prepareRequest?.(req, { url, options, timeout });
      } catch (error) {
        if (!providerAuthStartedAt || !isProviderTimeoutError(error)) {
          // A provider loaded from another SDK copy has its own error classes.
          // Both copies observe the same caller and prepared request signals.
          if (observer && (options.signal?.aborted || req.signal?.aborted)) {
            observer.finish('cancelled');
          }
          throw error;
        }
        providerAuthTimeout = error;
      }
    }
    // Request and provider hooks can replace the encoded body on any attempt.
    const finalizeResponseParser = options.__metadata?.['finalizeResponseParser'];
    if (typeof finalizeResponseParser === 'function') {
      await finalizeResponseParser(req.body);
    }
    x509Authentication?.adoptRequestHeaders(req);
    if (x509Authentication && X509WorkloadIdentityAuth.isStreamingRequestBody(req.body)) {
      hasStreamingBody = true;
    }

    /** Not an API request ID, just for correlating local log entries. */
    const requestLogID = 'log_' + ((Math.random() * (1 << 24)) | 0).toString(16).padStart(6, '0');
    const retryLogStr = retryOfRequestLogID === undefined ? '' : `, retryOf: ${retryOfRequestLogID}`;
    let monotonicStart = providerAuthStartedAt?.monotonicTime ?? performance.now();
    const startTime =
      x509Authentication?.requestStartedAt(options) ?? providerAuthStartedAt?.wallTime ?? Date.now();

    if (this.logLevel === 'debug') {
      // Summarize serialized strings without reparsing or re-running caller serialization hooks.
      const body = typeof req.body === 'string' ? { type: 'string', length: req.body.length } : req.body;
      loggerFor(this).debug(
        `[${requestLogID}] sending request`,
        formatRequestDetails({
          retryOfRequestLogID,
          method: options.method,
          url,
          options: x509Authentication
            ? { body, ...x509Authentication.requestSnapshot() }
            : { ...options, body },
          headers: req.headers,
        }),
      );
    }

    const callerSignal = x509Authentication ? x509Authentication.requestSnapshot().signal : options.signal;
    if (callerSignal?.aborted || req.signal?.aborted) {
      throw this._makeUserAbortError(callerSignal?.aborted ? callerSignal : req.signal!);
    }
    const security = options.__security ?? { bearerAuth: true };
    // Request hooks may replace the caller signal before it reaches fetch.
    const controller =
      x509Authentication || this.fetchWithTimeout === OpenAI.prototype.fetchWithTimeout
        ? createRequestController(
            req.signal ?? (x509Authentication ? callerSignal : undefined),
            x509Authentication ? callerSignal : undefined,
          )
        : new AbortController();
    const remainingTimeout =
      x509Authentication?.remainingTimeout(options, timeout) ??
      (providerAuthStartedAt ? timeout - (performance.now() - providerAuthStartedAt.monotonicTime) : timeout);
    if (providerAuthStartedAt && remainingTimeout <= 0) {
      providerAuthTimeout ??= new Errors.APIConnectionTimeoutError();
    }
    const fetchWithAuth = x509Authentication ? OpenAI.prototype.fetchWithAuth : this.fetchWithAuth;
    x509Authentication?.releaseRequestBody(req.body);
    let response: Response | globalThis.Error | undefined;
    let tokenFailed: boolean;
    try {
      response =
        providerAuthTimeout ??
        (await fetchWithAuth.call(this, url, req, remainingTimeout, controller, security).catch(castToError));
    } finally {
      // A custom dispatch hook can throw before returning a promise. Count that
      // invocation without converting its exception into a retryable rejection.
      const tokenReadyAt = this.#deferredTokenReadyAt?.get(controller);
      this.#deferredTokenReadyAt?.delete(controller);
      tokenFailed = tokenReadyAt === 'failed' && response instanceof globalThis.Error;
      // Legacy token exchange precedes the transport timer. Providers can explicitly include auth.
      if (!providerAuthStartedAt && typeof tokenReadyAt === 'number') monotonicStart = tokenReadyAt;
      if (!providerAuthTimeout && !tokenFailed) observer?.sent();
    }
    const headersTime = Date.now();

    if (response instanceof globalThis.Error) {
      const retryMessage = `retrying, ${retriesRemaining} attempts remaining`;
      if (callerSignal?.aborted || req.signal?.aborted) {
        throw this._makeUserAbortError(callerSignal?.aborted ? callerSignal : req.signal!);
      }
      // detect native connection timeout errors
      // deno throws "TypeError: error sending request for url (https://example/): client error (Connect): tcp connect error: Operation timed out (os error 60): Operation timed out (os error 60)"
      // undici throws "TypeError: fetch failed" with cause "ConnectTimeoutError: Connect Timeout Error (attempted address: example:443, timeout: 1ms)"
      // others do not provide enough information to distinguish timeouts from other connection errors
      const isTimeout =
        isAbortError(response) ||
        /timed? ?out/i.test(String(response) + ('cause' in response ? String(response.cause) : ''));
      const shouldRetry = !x509Authentication || isTransientX509ConnectionError(response);
      if (retriesRemaining && !hasStreamingBody && shouldRetry) {
        if (this.logLevel === 'info' || this.logLevel === 'debug') {
          loggerFor(this).info(
            `[${requestLogID}] connection ${isTimeout ? 'timed out' : 'failed'} - ${retryMessage}`,
          );
        }
        if (this.logLevel === 'debug') {
          loggerFor(this).debug(
            `[${requestLogID}] connection ${isTimeout ? 'timed out' : 'failed'} (${retryMessage})`,
            formatRequestDetails({
              retryOfRequestLogID,
              url,
              durationMs: headersTime - startTime,
              message: x509Authentication
                ? 'X.509 workload identity API connection failed.'
                : response.message,
            }),
          );
        }
        return this.retryRequest(
          options,
          retriesRemaining,
          retryOfRequestLogID ?? requestLogID,
          observer,
          tokenFailed ? 'authentication' : isTimeout ? 'timeout' : 'connection',
          undefined,
          req.signal,
        );
      }
      if (observer) {
        observer.stopReason = !shouldRetry
          ? 'non_retryable'
          : hasStreamingBody
            ? 'streaming_body'
            : 'retries_exhausted';
      }
      const terminalMessage = !shouldRetry
        ? 'error; not retryable'
        : hasStreamingBody
          ? 'error; streaming body cannot be retried'
          : 'error; no more retries left';
      if (this.logLevel === 'info' || this.logLevel === 'debug') {
        loggerFor(this).info(
          `[${requestLogID}] connection ${isTimeout ? 'timed out' : 'failed'} - ${terminalMessage}`,
        );
      }
      if (this.logLevel === 'debug') {
        loggerFor(this).debug(
          `[${requestLogID}] connection ${isTimeout ? 'timed out' : 'failed'} (${terminalMessage})`,
          formatRequestDetails({
            retryOfRequestLogID,
            url,
            durationMs: headersTime - startTime,
            message: x509Authentication ? 'X.509 workload identity API connection failed.' : response.message,
          }),
        );
      }
      if (response instanceof OAuthError || response instanceof SubjectTokenProviderError) {
        throw response;
      }
      if (isTimeout) {
        const transportCause = 'cause' in response ? response.cause : undefined;
        const isHeadersTimeout =
          typeof transportCause === 'object' &&
          transportCause !== null &&
          'code' in transportCause &&
          transportCause.code === 'UND_ERR_HEADERS_TIMEOUT';
        const timeoutError = isHeadersTimeout
          ? new Errors.APIConnectionTimeoutError({
              message:
                'Request timed out. Node.js fetch timed out waiting for response headers; ' +
                'configure a matching undici fetch and fetchOptions.dispatcher with an Agent whose headersTimeout is at least the SDK timeout.',
            })
          : new Errors.APIConnectionTimeoutError();
        if (x509Authentication) {
          throw new Errors.APIConnectionTimeoutError();
        }
        throw Object.assign(timeoutError, { cause: response });
      }
      if (x509Authentication) {
        throw new Errors.APIConnectionError({ message: 'X.509 workload identity API connection failed.' });
      }
      throw new Errors.APIConnectionError({
        message: getConnectionErrorMessage(response),
        cause: response,
      });
    }

    observer?.received(response);
    const formatResponseInfo = (received: Response, requestID = received.headers.get('x-request-id')) => {
      const requestIDHeader = requestID == null ? '' : ', x-request-id: ' + JSON.stringify(requestID);
      return `[${requestLogID}${retryLogStr}${requestIDHeader}] ${req.method} ${redactURL(url)} ${
        received.ok ? 'succeeded' : 'failed'
      } with status ${received.status} in ${headersTime - startTime}ms`;
    };

    if (!response.ok) {
      // A custom transport can change both the headers and log level during cancellation.
      // Snapshot the original request ID before awaiting the retry decision.
      const originalRequestID = response.headers.get('x-request-id');
      const rejectedX509Credential =
        response.status === 401 &&
        x509Authentication &&
        security.bearerAuth &&
        x509Authentication.usedWorkloadToken(options);
      if (rejectedX509Credential) {
        x509Authentication.invalidateToken();
      }
      const canRefreshWorkloadToken =
        response.status === 401 &&
        (x509Authentication || this._workloadIdentityAuth) &&
        security.bearerAuth &&
        (!x509Authentication || x509Authentication.usedWorkloadToken(options)) &&
        !options.__metadata?.['workloadIdentityTokenRefreshed'];
      if (canRefreshWorkloadToken && (!x509Authentication || retriesRemaining > 0) && !hasStreamingBody) {
        if (x509Authentication) {
          void Shims.CancelReadableStream(response.body).catch(() => undefined);
        } else {
          await Shims.CancelReadableStream(response.body);
          this._workloadIdentityAuth?.invalidateToken();
        }

        const replayOptions = {
          ...options,
          __metadata: {
            ...options.__metadata,
            workloadIdentityTokenRefreshed: true,
          },
        };
        return this.makeRequest(
          replayOptions,
          x509Authentication ? retriesRemaining - 1 : retriesRemaining,
          retryOfRequestLogID ?? requestLogID,
          observer,
        );
      }

      const shouldRetry =
        rejectedX509Credential && options.__metadata?.['workloadIdentityTokenRefreshed']
          ? false
          : await this.shouldRetry(response);
      if (retriesRemaining && shouldRetry && !hasStreamingBody) {
        const retryMessage = `retrying, ${retriesRemaining} attempts remaining`;

        // We don't need the body of this response.
        if (x509Authentication) {
          void Shims.CancelReadableStream(response.body).catch(() => undefined);
        } else {
          await Shims.CancelReadableStream(response.body);
        }
        if (this.logLevel === 'info' || this.logLevel === 'debug') {
          loggerFor(this).info(`${formatResponseInfo(response, originalRequestID)} - ${retryMessage}`);
        }
        if (this.logLevel === 'debug') {
          loggerFor(this).debug(
            `[${requestLogID}] response error (${retryMessage})`,
            formatRequestDetails({
              retryOfRequestLogID,
              url: response.url,
              status: response.status,
              headers: response.headers,
              durationMs: headersTime - startTime,
            }),
          );
        }
        return this.retryRequest(
          options,
          retriesRemaining,
          retryOfRequestLogID ?? requestLogID,
          observer,
          'http',
          response.headers,
          req.signal,
        );
      }

      // A 401 may allow a token refresh even when ordinary HTTP policy denies a retry.
      const retryable = shouldRetry || canRefreshWorkloadToken;
      if (observer) {
        observer.stopReason = !retryable
          ? 'non_retryable'
          : hasStreamingBody
            ? 'streaming_body'
            : 'retries_exhausted';
      }
      const retryMessage = retryable
        ? hasStreamingBody
          ? `error; streaming body cannot be retried`
          : `error; no more retries left`
        : `error; not retryable`;

      if (this.logLevel === 'info' || this.logLevel === 'debug') {
        loggerFor(this).info(`${formatResponseInfo(response, originalRequestID)} - ${retryMessage}`);
      }

      const errText = await this.readResponseError(
        response,
        options,
        timeout,
        controller,
        monotonicStart,
        req.signal,
      );
      const errJSON = safeJSON(errText) as any;
      const errMessage = errJSON ? undefined : errText;

      if (this.logLevel === 'debug') {
        loggerFor(this).debug(
          `[${requestLogID}] response error (${retryMessage})`,
          formatRequestDetails({
            retryOfRequestLogID,
            url: response.url,
            status: response.status,
            headers: response.headers,
            message: errMessage,
            durationMs: Date.now() - startTime,
          }),
        );
      }

      const err = this.makeStatusError(response.status, errJSON, errMessage, response.headers);
      throw err;
    }

    if (this.logLevel === 'info' || this.logLevel === 'debug') {
      loggerFor(this).info(formatResponseInfo(response));
    }
    if (this.logLevel === 'debug') {
      loggerFor(this).debug(
        `[${requestLogID}] response start`,
        formatRequestDetails({
          retryOfRequestLogID,
          url: response.url,
          status: response.status,
          headers: response.headers,
          durationMs: headersTime - startTime,
        }),
      );
    }

    const continueRequest = x509Authentication?.continuation();
    x509Authentication?.releaseRequestCredentials();
    this.#responseAttempts.set(controller, {
      timeout,
      retriesRemaining,
      hasStreamingBody,
      ...(observer ? { observer } : {}),
      ...(x509Authentication ? { authentication: x509Authentication } : {}),
      helperMethod: options.__metadata?.['helperMethod'],
      ...(continueRequest ? { continueRequest } : {}),
    });
    if (modelsQuery) options = withModelsPageQuery(options, modelsQuery);
    return {
      response,
      options,
      controller,
      requestSignal: req.signal,
      requestLogID,
      retryOfRequestLogID,
      startTime,
    };
  }

  getAPIList<Item, PageClass extends Pagination.AbstractPage<Item> = Pagination.AbstractPage<Item>>(
    path: string,
    Page: new (...args: any[]) => PageClass,
    opts?: PromiseOrValue<RequestOptions>,
  ): Pagination.PagePromise<PageClass, Item> {
    return this.requestAPIList(
      Page,
      opts && 'then' in opts
        ? opts.then((opts) => ({ method: 'get', path, ...opts }))
        : { method: 'get', path, ...opts },
    );
  }

  requestAPIList<
    Item = unknown,
    PageClass extends Pagination.AbstractPage<Item> = Pagination.AbstractPage<Item>,
  >(
    Page: new (...args: ConstructorParameters<typeof Pagination.AbstractPage>) => PageClass,
    options: PromiseOrValue<FinalRequestOptions>,
  ): Pagination.PagePromise<PageClass, Item> {
    const request = this.startRequest(options, null);
    const page = new Pagination.PagePromise<PageClass, Item>(this as any as OpenAI, request, Page);
    const guarded = this.responsePromise<PageClass>(request, async (client, props) => {
      const body = await this.parseResponseWithTimeout(client, props);
      return new Page(client, props.response, body, props.options);
    });
    page.then = guarded.then.bind(guarded);
    page.catch = guarded.catch.bind(guarded);
    page.finally = guarded.finally.bind(guarded);
    page.asResponse = guarded.asResponse.bind(guarded);
    page.withResponse = guarded.withResponse.bind(guarded);
    page._thenUnwrap = guarded._thenUnwrap.bind(guarded);
    return page;
  }

  protected async fetchWithAuth(
    url: RequestInfo,
    init: RequestInit,
    timeout: number,
    controller: AbortController,
    schemes: { bearerAuth?: boolean; adminAPIKeyAuth?: boolean } = {
      bearerAuth: true,
      adminAPIKeyAuth: true,
    },
  ): Promise<Response> {
    if (this._workloadIdentityAuth && !this.#x509Fetch && schemes.bearerAuth) {
      const headers = init.headers as Headers;
      const authHeader = headers.get('Authorization');
      if (authHeader === `Bearer ${WORKLOAD_IDENTITY_API_KEY_PLACEHOLDER}`) {
        const readyAt = (this.#deferredTokenReadyAt ??= new WeakMap());
        try {
          const token = await this._workloadIdentityAuth.getToken();
          headers.set('Authorization', `Bearer ${token}`);
          readyAt.set(controller, performance.now());
        } catch (error) {
          readyAt.set(controller, 'failed');
          throw error;
        }
      }
    }

    const fetchWithTimeout = this.#x509Fetch ? OpenAI.prototype.fetchWithTimeout : this.fetchWithTimeout;
    const response = await fetchWithTimeout.call(this, url, init, timeout, controller);

    return response;
  }

  async fetchWithTimeout(
    url: RequestInfo,
    init: RequestInit | undefined,
    ms: number,
    controller: AbortController,
  ): Promise<Response> {
    const { signal, method, ...options } = init || {};
    const abort = this._makeAbort(controller);
    const composed = !!signal && composedCallerSignals.get(controller) === signal;
    const cleanup =
      signal && !composed ? addRequestAbortListener(signal, abort, controller.signal) : undefined;

    const timeout = setTimeout(abort, ms);

    const isReadableBody =
      ((globalThis as any).ReadableStream && options.body instanceof (globalThis as any).ReadableStream) ||
      (typeof options.body === 'object' && options.body !== null && Symbol.asyncIterator in options.body);

    const fetchOptions: RequestInit = {
      signal: controller.signal as any,
      ...(isReadableBody ? { duplex: 'half' } : {}),
      method: 'GET',
      ...options,
    };
    if (method) {
      // Custom methods like 'patch' need to be uppercased
      // See https://github.com/nodejs/undici/issues/2294
      fetchOptions.method = method.toUpperCase();
    }

    try {
      // use undefined this binding; fetch errors if bound to something else in browser/cloudflare
      const response = await (this.#x509Fetch ?? this.fetch).call(undefined, url, fetchOptions);
      if (cleanup) {
        retainRequestAbortCallback(response.body ?? response, abort, controller.signal);
      }
      return response;
    } catch (err) {
      cleanup?.();
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async shouldRetry(response: Response): Promise<boolean> {
    // Note this is not a standard header.
    const shouldRetryHeader = response.headers.get('x-should-retry');

    // If the server explicitly says whether or not to retry, obey.
    if (shouldRetryHeader === 'true') return true;
    if (shouldRetryHeader === 'false') return false;

    // Retry on request timeouts.
    if (response.status === 408) return true;

    // Retry on lock timeouts.
    if (response.status === 409) return true;

    // Retry on rate limits.
    if (response.status === 429) return true;

    // Retry internal errors.
    if (response.status >= 500) return true;

    return false;
  }

  private async retryRequest(
    options: FinalRequestOptions,
    retriesRemaining: number,
    requestLogID: string,
    observer: CallObserver | undefined,
    reason: RetryEvent['reason'],
    responseHeaders?: Headers | undefined,
    requestSignal: AbortSignal | null | undefined = options.signal,
  ): Promise<APIResponseProps> {
    let timeoutMillis: number | undefined;
    let delaySource: RetryEvent['delaySource'] = 'backoff';

    // Number requires the whole value. Exclude its non-decimal forms and skip empty headers.
    const parseDelay = (value: string) => (/^0[box]/i.test(value) ? NaN : Number(value));
    const retryAfterMillisHeader = responseHeaders?.get('retry-after-ms')?.trim();
    let rejectedMillis: number | undefined;
    if (retryAfterMillisHeader) {
      const timeoutMs = parseDelay(retryAfterMillisHeader);
      if (Number.isFinite(timeoutMs)) {
        if (timeoutMs < 0) {
          rejectedMillis = timeoutMs;
        } else {
          timeoutMillis = timeoutMs;
          delaySource = 'retry-after-ms';
        }
      }
    }

    // Keep the existing parser for secondary fields that were already eligible.
    const newlyConsidered =
      timeoutMillis === undefined &&
      retryAfterMillisHeader !== undefined &&
      !Number.isNaN(parseFloat(retryAfterMillisHeader));
    const rawRetryAfter = responseHeaders?.get('retry-after');
    // Check before trim() can erase a non-ASCII space or control character.
    const retryAfterHeader =
      newlyConsidered && rawRetryAfter && /[^\t\x20-\x7e]/.test(rawRetryAfter)
        ? undefined
        : rawRetryAfter?.trim();

    const parseDateDelay = (value: string): number => {
      if (!newlyConsidered) return Date.parse(value) - Date.now();

      // Normalize the two obsolete HTTP forms to GMT and reject dates the runtime silently fixes.
      const now = Date.now();
      let standard = value;
      if (value.length === 24) {
        standard = value
          .replace(/^(\w{3}) (\w{3}) ([ \d]\d) (\d\d:\d\d:\d\d) (\d{4})$/, '$1, $3 $2 $5 $4 GMT')
          .replace(',  ', ', 0');
      } else if (value.indexOf(',') > 3) {
        const rfc850 =
          /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d\d)-(\w{3})-(\d\d) (\d\d:\d\d:\d\d) GMT$/.exec(
            value,
          );
        if (!rfc850) return NaN;
        // A two-digit year more than 50 years ahead belongs in the previous century.
        const limit = new Date(now);
        const month = limit.getUTCMonth();
        limit.setUTCFullYear(limit.getUTCFullYear() + 50);
        // Keep a February 29 cutoff from rolling into March in a non-leap year.
        if (limit.getUTCMonth() !== month) limit.setUTCHours(0, 0, 0, -1);
        const year = Math.floor(limit.getUTCFullYear() / 100) * 100 + Number(rfc850[4]);
        const format = (yyyy: number) =>
          `${value.slice(0, 3)}, ${rfc850[2]} ${rfc850[3]} ${yyyy} ${rfc850[5]} GMT`;
        standard = format(year);
        if (Date.parse(standard) > limit.getTime()) standard = format(year - 100);
      }
      if (standard.length !== 29) return NaN;
      const date = Date.parse(standard);
      return new Date(date).toUTCString() === standard ? date - now : NaN;
    };

    if (retryAfterHeader && timeoutMillis === undefined) {
      delaySource = 'retry-after';
      const timeoutSeconds = parseDelay(retryAfterHeader);
      if (!Number.isNaN(timeoutSeconds)) {
        timeoutMillis = timeoutSeconds * 1000;
      } else if (Number.isNaN(parseFloat(retryAfterHeader))) {
        // Date.parse can read a malformed numeric delay such as "1junk" as a date.
        timeoutMillis = parseDateDelay(retryAfterHeader);
      }
    }

    const serverDelayMs =
      timeoutMillis !== undefined && Number.isFinite(timeoutMillis) && timeoutMillis >= 0
        ? timeoutMillis
        : (rejectedMillis ?? timeoutMillis);
    // If the API asks us to wait a certain amount of time, just do what it
    // says, but otherwise calculate a default
    if (
      timeoutMillis === undefined ||
      !Number.isFinite(timeoutMillis) ||
      timeoutMillis < 0 ||
      timeoutMillis > 60 * 1000
    ) {
      const maxRetries = this.#normalizeRetries(options.maxRetries ?? this.maxRetries);
      delaySource = 'backoff';
      timeoutMillis = this.calculateDefaultRetryTimeoutMillis(retriesRemaining, maxRetries);
    }
    const x509Authentication = this.#x509Authentication;
    if (x509Authentication) {
      const remaining = x509Authentication.remainingTimeout(
        options,
        x509Authentication.requestSnapshot().timeout,
      );
      if (timeoutMillis >= remaining) {
        throw new Errors.APIConnectionTimeoutError();
      }
    }
    if (observer && !requestSignal?.aborted && !options.signal?.aborted) {
      // A legacy 401 can replay once without consuming a retry. X.509 uses the regular budget.
      const canReplay401 =
        this._workloadIdentityAuth &&
        !x509Authentication &&
        (options.__security ?? { bearerAuth: true }).bearerAuth &&
        !options.__metadata?.['workloadIdentityTokenRefreshed'];
      const remainingSends = retriesRemaining + (canReplay401 ? 1 : 0);
      observer.scheduled(reason, remainingSends, serverDelayMs, timeoutMillis, delaySource);
    }
    const waitStarted = observer ? performance.now() : 0;
    try {
      if (x509Authentication) {
        await x509Authentication.waitForRetry(timeoutMillis, x509Authentication.effectiveSignal());
      } else {
        const retrySignals =
          requestSignal === options.signal ? [requestSignal] : [requestSignal, options.signal];
        try {
          await sleep(timeoutMillis, ...retrySignals);
        } catch (error) {
          const abortedSignal = retrySignals.find((signal) => signal?.aborted);
          if (abortedSignal) {
            throw this._makeUserAbortError(abortedSignal);
          }
          throw error;
        }
      }
    } finally {
      observer?.waited(waitStarted);
    }

    return this.makeRequest(options, retriesRemaining - 1, requestLogID, observer);
  }

  private calculateDefaultRetryTimeoutMillis(retriesRemaining: number, maxRetries: number): number {
    const initialRetryDelay = 0.5;
    const maxRetryDelay = 8.0;

    const numRetries = maxRetries - retriesRemaining;

    // Apply exponential backoff, but not more than the max.
    const sleepSeconds = Math.min(initialRetryDelay * Math.pow(2, numRetries), maxRetryDelay);

    // Apply some jitter, take up to at most 25 percent of the retry time.
    const jitter = 1 - Math.random() * 0.25;

    return sleepSeconds * jitter * 1000;
  }

  /**
   * Builds a request, resolving callback credentials when constructing authentication
   * headers, after any subclass request-option rewrites. Calling this method directly
   * also resolves credentials. Complete replacement builders own authentication and
   * can call `this.authHeaders()` to resolve headers with request-local credentials.
   */
  async buildRequest(
    inputOptions: FinalRequestOptions,
    { retryCount = 0 }: { retryCount?: number } = {},
  ): Promise<{ req: FinalizedRequestInit; url: string; timeout: number }> {
    if (this.#x509Authentication && !this.#x509Authentication.inRequest(this)) {
      const authentication = this.#x509Authentication;
      return await authentication.runRequest(async () => {
        const built = await OpenAI.prototype.buildRequest.call(this, inputOptions, { retryCount });
        authentication.releaseRequestBody(built.req.body);
        return built;
      }, this);
    }
    const options = { ...inputOptions };
    const x509Authentication = this.#x509Authentication;
    // Keep original descriptors for the authenticated request validator.
    if (!x509Authentication) snapshotModelsFetchOptions(options);
    const x509Tenant = x509Authentication?.snapshotTenant(this.organization, this.project);
    const x509Headers = x509Authentication?.snapshotHeaders(this._options.defaultHeaders, options.headers);
    if (x509Headers) {
      options.headers = x509Headers.requestHeaders;
    }
    const x509ClientFetchOptions = x509Authentication
      ? snapshotX509RequestOptions(this.fetchOptions)
      : undefined;
    const x509RequestFetchOptions = x509Authentication
      ? snapshotX509RequestOptions(options.fetchOptions)
      : undefined;
    const { method, path, query, defaultBaseURL } = options;

    const url = this.buildURL(path!, query as Record<string, unknown>, defaultBaseURL);
    x509Authentication?.snapshotAPIURL(url);
    const explicitTimeout = 'timeout' in options;
    if (explicitTimeout) validatePositiveInteger('timeout', options.timeout);
    options.timeout = options.timeout ?? this.timeout;
    if (x509Authentication && x509RequestFetchOptions) {
      x509Authentication.snapshotRequest(options.signal, options.timeout, x509RequestFetchOptions);
    }
    if (x509Authentication) {
      const snapshot = x509Authentication.requestSnapshot();
      options.timeout = snapshot.timeout;
      if (snapshot.signal === undefined) {
        delete options.signal;
      } else {
        options.signal = snapshot.signal;
      }
    }
    const authenticationHeaders =
      this._provider || x509Authentication
        ? undefined
        : await this.authHeaders(inputOptions, inputOptions.__security ?? { bearerAuth: true });
    if (options.__metadata?.['finalizeMultipart'] === true && hasUploadableValue(options.body)) {
      // Multipart encoding owns its Content-Type; retain all other caller headers.
      const multipartHeaders = buildHeaders([options.headers]);
      multipartHeaders.values.delete('content-type');
      multipartHeaders.nulls.delete('content-type');
      const finalized = await maybeMultipartFormRequestOptions(
        { ...options, headers: multipartHeaders },
        this,
        options.__metadata?.['preserveMultipartFilenames'] === true ? { stripFilenames: false } : undefined,
      );
      inputOptions.body = options.body = finalized.body;
      // Encoding headers belong to this body; keep caller headers for a replacement on retry.
      options.headers = finalized.headers;
      inputOptions.__metadata = options.__metadata = {
        ...finalized.__metadata,
        finalizedMultipart: {
          body: finalized.body,
          contentType: buildHeaders([finalized.headers]).values.get('content-type'),
        },
      };
    }
    if (options.__metadata?.['streamFromBody'] === true) {
      finalizeStreamingFormRequestOptions(options);
      inputOptions.stream = options.stream;
    }
    const isRawJSON = (JSON as typeof JSON & { isRawJSON?: (value: unknown) => value is { rawJSON: string } })
      .isRawJSON;
    let jsonRoot: unknown;
    let jsonRootVisited = false;
    let jsonStream = false;
    let jsonSerialized = false;
    const stopObserving =
      options.__metadata?.['streamFromBody'] === true &&
      typeof options.body === 'object' &&
      options.body !== null
        ? Opts.observeJSONRequestBody(options.body, {
            value(holder, key, value) {
              if (!jsonRootVisited) {
                jsonRootVisited = true;
                jsonRoot = value;
              } else if (holder === jsonRoot && key === 'stream') {
                jsonStream = value === true;
                if (isRawJSON?.(value)) {
                  jsonStream = value.rawJSON === 'true';
                } else if (value !== null && typeof value === 'object') {
                  try {
                    // JSON.stringify unboxes Boolean objects using their internal value.
                    jsonStream = Boolean.prototype.valueOf.call(value);
                  } catch {
                    // Other objects are not boolean stream discriminators.
                  }
                }
              }
              return undefined;
            },
            complete() {
              jsonSerialized = true;
            },
          })
        : undefined;
    let encodedBody: ReturnType<OpenAI['buildBody']>;
    try {
      encodedBody = this.buildBody({ options });
    } finally {
      stopObserving?.();
    }
    const { bodyHeaders, body, isStreamingBody } = encodedBody;
    // Capture the local response parser after serialization and before dispatch.
    const captureResponseParser = options.__metadata?.['captureResponseParser'];
    if (typeof captureResponseParser === 'function') {
      captureResponseParser(options, body);
    }

    // Choose the parser from the encoded payload. Opaque bodies retain the
    // caller's parser choice; JSON and multipart fields reflect serialization.
    if (options.__metadata?.['streamFromBody'] === true) {
      if (body instanceof FormData) {
        inputOptions.stream = options.stream = body.get('stream') === 'true';
      } else if (
        jsonSerialized &&
        jsonRoot !== null &&
        typeof jsonRoot === 'object' &&
        !Array.isArray(jsonRoot) &&
        !isRawJSON?.(jsonRoot)
      ) {
        // Observe the existing serializer without parsing a second object graph.
        inputOptions.stream = options.stream = jsonStream;
      }
    }

    if (isStreamingBody) {
      inputOptions.__metadata = {
        ...inputOptions.__metadata,
        hasStreamingBody: true,
      };
      x509Authentication?.ownRequestBody(body, options.body);
    }

    // Retain encoding ownership on retries, but never transfer it to a replacement body.
    let finalizedContentType: string | null | undefined;
    const finalizedMultipart = options.__metadata?.['finalizedMultipart'];
    if (
      typeof finalizedMultipart === 'object' &&
      finalizedMultipart !== null &&
      'body' in finalizedMultipart &&
      'contentType' in finalizedMultipart
    ) {
      const { body: multipartBody, contentType } = finalizedMultipart;
      if (multipartBody === body) {
        if (typeof contentType === 'string') {
          finalizedContentType = contentType;
        } else if (contentType === null) {
          finalizedContentType = null;
        }
      }
    }
    const reqHeaders = await this.buildHeaders({
      options: inputOptions,
      method,
      bodyHeaders,
      authenticationHeaders,
      retryCount,
      x509Headers,
      x509Timeout: explicitTimeout ? options.timeout : undefined,
      x509Tenant,
    });
    // Apply the encoding header after authentication has composed its request snapshot.
    if (finalizedContentType === null) reqHeaders.delete('content-type');
    else if (finalizedContentType !== undefined) reqHeaders.set('content-type', finalizedContentType);

    const req: FinalizedRequestInit = {
      method,
      headers: reqHeaders,
      ...(options.signal && { signal: options.signal }),
      ...((globalThis as any).ReadableStream &&
        body instanceof (globalThis as any).ReadableStream && { duplex: 'half' }),
      ...(body && { body }),
      ...(((x509Authentication ? x509ClientFetchOptions : this.fetchOptions) as any) ?? {}),
      ...(((x509Authentication ? x509RequestFetchOptions : options.fetchOptions) as any) ?? {}),
    };

    return { req, url, timeout: options.timeout };
  }

  private async buildHeaders({
    options,
    method,
    bodyHeaders,
    authenticationHeaders,
    retryCount,
    x509Headers,
    x509Timeout,
    x509Tenant,
  }: {
    options: FinalRequestOptions;
    method: HTTPMethod;
    bodyHeaders: HeadersLike;
    authenticationHeaders: NullableHeaders | undefined;
    retryCount: number;
    x509Headers?: { defaultHeaders: NullableHeaders; requestHeaders: NullableHeaders } | undefined;
    x509Timeout: number | undefined;
    x509Tenant?: { organization: string | null; project: string | null } | undefined;
  }): Promise<Headers> {
    let idempotencyHeaders: HeadersLike = {};
    if (this.idempotencyHeader && method !== 'get') {
      if (!options.idempotencyKey) options.idempotencyKey = this.defaultIdempotencyKey();
      idempotencyHeaders[this.idempotencyHeader] = options.idempotencyKey;
    }

    const helperMethod = options.__metadata?.['helperMethod'];
    const timeout = x509Headers ? x509Timeout : options.timeout;
    const headers = buildHeaders([
      idempotencyHeaders,
      {
        Accept: 'application/json',
        ...(!isRunningInBrowserOrBrowserWorker() ? { 'User-Agent': this.getUserAgent() } : undefined),
        'X-Stainless-Retry-Count': String(retryCount),
        ...(timeout ? { 'X-Stainless-Timeout': String(Math.trunc(timeout / 1000)) } : {}),
        ...getPlatformHeaders(),
        ...(typeof helperMethod === 'string' ? { 'X-Stainless-Helper-Method': helperMethod } : {}),
        'OpenAI-Organization': x509Tenant ? x509Tenant.organization : this.organization,
        'OpenAI-Project': x509Tenant ? x509Tenant.project : this.project,
      },
      // X.509 owns streaming uploads before authentication so it can retire them on failure.
      this.#x509Authentication && !this.#x509Authentication.isPlanningRequest()
        ? await this.authHeaders(options, options.__security ?? { bearerAuth: true })
        : authenticationHeaders,
      x509Headers?.defaultHeaders ?? this._options.defaultHeaders,
      bodyHeaders,
      x509Headers?.requestHeaders ?? options.headers,
    ]);

    if (!this._provider && !this.#x509Authentication?.isPlanningRequest()) {
      this.validateHeaders(headers, options.__security ?? { bearerAuth: true });
    }

    return headers.values;
  }

  private _makeAbort(controller: AbortController) {
    // note: we can't just inline this method inside `fetchWithTimeout()` because then the closure
    //       would capture all request options, and cause a memory leak.
    return () => controller.abort();
  }

  private _makeUserAbortError(signal: NonNullable<RequestInit['signal']>): Errors.APIUserAbortError {
    const error = new Errors.APIUserAbortError();
    Object.defineProperty(error, 'cause', { value: signal.reason, writable: true, configurable: true });
    return error;
  }

  private buildBody({ options }: { options: FinalRequestOptions }): {
    bodyHeaders: HeadersLike;
    body: BodyInit | undefined;
    isStreamingBody: boolean;
  } {
    const { body, headers: rawHeaders } = options;
    if (!body) {
      // A resource method always passes a `body` key when its operation defines a
      // request body, even if the caller omitted an optional body param. Keep the
      // content-type for those, and only elide it for operations with no body at
      // all (e.g. GET/DELETE).
      if (body === undefined && 'body' in options) {
        return { ...this.#encoder({ body, headers: buildHeaders([rawHeaders]) }), isStreamingBody: false };
      }
      return { bodyHeaders: undefined, body: undefined, isStreamingBody: false };
    }
    const headers = buildHeaders([rawHeaders]);

    const isReadableStream =
      typeof (globalThis as any).ReadableStream !== 'undefined' &&
      body instanceof (globalThis as any).ReadableStream;

    const isRetryableBody =
      !isReadableStream &&
      (typeof body === 'string' ||
        body instanceof ArrayBuffer ||
        ArrayBuffer.isView(body) ||
        (typeof (globalThis as any).Blob !== 'undefined' && body instanceof (globalThis as any).Blob) ||
        body instanceof URLSearchParams ||
        body instanceof FormData);

    if (
      // Pass raw type verbatim
      ArrayBuffer.isView(body) ||
      body instanceof ArrayBuffer ||
      body instanceof DataView ||
      (typeof body === 'string' &&
        // Preserve legacy string encoding behavior for now
        headers.values.has('content-type')) ||
      // `Blob` is superset of `File`
      ((globalThis as any).Blob && body instanceof (globalThis as any).Blob) ||
      // `FormData` -> `multipart/form-data`
      body instanceof FormData ||
      // `URLSearchParams` -> `application/x-www-form-urlencoded`
      body instanceof URLSearchParams ||
      // Send chunked stream (each chunk has own `length`)
      isReadableStream
    ) {
      return { bodyHeaders: undefined, body: body as BodyInit, isStreamingBody: !isRetryableBody };
    } else if (
      typeof body === 'object' &&
      (Symbol.asyncIterator in body ||
        (Symbol.iterator in body && 'next' in body && typeof body.next === 'function'))
    ) {
      return {
        bodyHeaders: undefined,
        body: Shims.ReadableStreamFrom(body as AsyncIterable<Uint8Array>),
        isStreamingBody: true,
      };
    } else if (
      typeof body === 'object' &&
      headers.values.get('content-type') === 'application/x-www-form-urlencoded'
    ) {
      return {
        bodyHeaders: { 'content-type': 'application/x-www-form-urlencoded' },
        body: this.stringifyQuery(body),
        isStreamingBody: false,
      };
    } else {
      return { ...this.#encoder({ body, headers }), isStreamingBody: false };
    }
  }

  static OpenAI = this;
  static DEFAULT_TIMEOUT = 600000; // 10 minutes

  static OpenAIError = Errors.OpenAIError;
  static APIError = Errors.APIError;
  static APIConnectionError = Errors.APIConnectionError;
  static APIConnectionTimeoutError = Errors.APIConnectionTimeoutError;
  static APIUserAbortError = Errors.APIUserAbortError;
  static NotFoundError = Errors.NotFoundError;
  static ConflictError = Errors.ConflictError;
  static RateLimitError = Errors.RateLimitError;
  static BadRequestError = Errors.BadRequestError;
  static AuthenticationError = Errors.AuthenticationError;
  static InternalServerError = Errors.InternalServerError;
  static PermissionDeniedError = Errors.PermissionDeniedError;
  static UnprocessableEntityError = Errors.UnprocessableEntityError;
  static InvalidWebhookSignatureError = Errors.InvalidWebhookSignatureError;

  static toFile = Uploads.toFile;
  static toStreamingFile = Uploads.toStreamingFile;

  decisions: API.Decisions = new API.Decisions(this);
  /**
   * Given a prompt, the model will return one or more predicted completions, and can also return the probabilities of alternative tokens at each position.
   */
  completions: API.Completions = new API.Completions(this);
  chat: API.Chat = new API.Chat(this);
  /**
   * Get a vector representation of a given input that can be easily consumed by machine learning models and algorithms.
   */
  embeddings: API.Embeddings = new API.Embeddings(this);
  /**
   * Files are used to upload documents that can be used with features like Assistants and Fine-tuning.
   */
  files: API.Files = new API.Files(this);
  /**
   * Given a prompt and/or an input image, the model will generate a new image.
   */
  images: API.Images = new API.Images(this);
  contentProvenanceChecks: API.ContentProvenanceChecks = new API.ContentProvenanceChecks(this);
  audio: API.Audio = new API.Audio(this);
  /**
   * Given text and/or image inputs, classifies if those inputs are potentially harmful.
   */
  moderations: API.Moderations = new API.Moderations(this);
  /**
   * List and describe the various models available in the API.
   */
  models: API.Models = new API.Models(this);
  fineTuning: API.FineTuning = new API.FineTuning(this);
  graders: API.Graders = new API.Graders(this);
  vectorStores: API.VectorStores = new API.VectorStores(this);
  safety: API.Safety = new API.Safety(this);
  webhooks: API.Webhooks = new API.Webhooks(this);
  beta: API.Beta = new API.Beta(this);
  /**
   * Create large batches of API requests to run asynchronously.
   */
  batches: API.Batches = new API.Batches(this);
  /**
   * Use Uploads to upload large files in multiple parts.
   */
  uploads: API.Uploads = new API.Uploads(this);
  admin: API.Admin = new API.Admin(this);
  /**
   * Create and manage model responses.
   */
  responses: API.Responses = new API.Responses(this);
  live: API.Live = new API.Live(this);
  realtime: API.Realtime = new API.Realtime(this);
  /**
   * Manage conversations and conversation items.
   */
  conversations: API.Conversations = new API.Conversations(this);
  /**
   * Manage and run evals in the OpenAI platform.
   *
   * @deprecated The Evals API is deprecated. OpenAI scheduled its shutdown for November 30, 2026. Use Promptfoo instead.
   */
  evals: API.Evals = new API.Evals(this);
  containers: API.Containers = new API.Containers(this);
  skills: API.Skills = new API.Skills(this);
  /**
   * @deprecated The Sora API shut down on September 24, 2026.
   */
  videos: API.Videos = new API.Videos(this);
}

OpenAI.Decisions = Decisions;
OpenAI.Completions = Completions;
OpenAI.Chat = Chat;
OpenAI.Embeddings = Embeddings;
OpenAI.Files = Files;
OpenAI.Images = Images;
OpenAI.ContentProvenanceChecks = ContentProvenanceChecks;
OpenAI.Audio = Audio;
OpenAI.Moderations = Moderations;
OpenAI.Models = Models;
OpenAI.FineTuning = FineTuning;
OpenAI.Graders = Graders;
OpenAI.VectorStores = VectorStores;
OpenAI.Safety = Safety;
OpenAI.Webhooks = Webhooks;
OpenAI.Beta = Beta;
OpenAI.Batches = Batches;
OpenAI.Uploads = UploadsAPIUploads;
OpenAI.Admin = Admin;
OpenAI.Responses = Responses;
OpenAI.Live = Live;
OpenAI.Realtime = Realtime;
OpenAI.Conversations = Conversations;
OpenAI.Evals = Evals;
OpenAI.Containers = Containers;
OpenAI.Skills = Skills;
OpenAI.Videos = Videos;
OpenAI.ConversationCursorPage = Pagination.ConversationCursorPage;
OpenAI.CursorPage = Pagination.CursorPage;
OpenAI.NextCursorPage = Pagination.NextCursorPage;
OpenAI.Page = Pagination.Page;
OpenAI.TokenPage = Pagination.TokenPage;

const composedCallerSignals = new WeakMap<AbortController, AbortSignal>();

function createRequestController(
  callerSignal: AbortSignal | null | undefined,
  originalSignal?: AbortSignal | null,
): AbortController {
  const controller = new AbortController();
  if (!callerSignal) return controller;

  const nativeAbortSignal = (globalThis as any).AbortSignal;
  if (typeof nativeAbortSignal?.any !== 'function' || !(callerSignal instanceof nativeAbortSignal)) {
    return controller;
  }

  try {
    // Native composition keeps cancellation active after response headers without
    // retaining an abort listener on the caller's signal or changing its reason.
    const signals = [controller.signal, callerSignal];
    if (originalSignal && originalSignal !== callerSignal) {
      signals.push(originalSignal);
    }
    const composed = nativeAbortSignal.any(signals) as AbortSignal;
    Object.defineProperty(controller, 'signal', { value: composed, configurable: true });
    composedCallerSignals.set(controller, callerSignal);
  } catch {
    // Older or incompatible runtimes retain the existing listener-based fallback.
  }

  return controller;
}

function getConnectionErrorMessage(error: Error): string | undefined {
  if (isUndiciDispatcherVersionMismatchError(error)) {
    return `Connection error. This may be caused by passing an undici dispatcher, such as ProxyAgent, that is incompatible with the fetch implementation. If you are using undici's ProxyAgent, pass the fetch implementation from the same undici package: import { fetch, ProxyAgent } from 'undici'; new OpenAI({ fetch, fetchOptions: { dispatcher: new ProxyAgent(...) } });`;
  }

  return undefined;
}

type ErrorLikeWithCause = {
  code?: unknown;
  message?: unknown;
  cause?: unknown;
};

function isUndiciDispatcherVersionMismatchError(error: unknown): boolean {
  let current = error;

  for (let i = 0; i < 8 && current && typeof current === 'object'; i++) {
    const err = current as ErrorLikeWithCause;
    if (
      err.code === 'UND_ERR_INVALID_ARG' &&
      typeof err.message === 'string' &&
      err.message.includes('invalid onRequestStart method')
    ) {
      return true;
    }

    current = err.cause;
  }

  return false;
}

interface AttemptInfo {
  /** Local to one SDK call. Never sent to the API. */
  readonly callId: string;
  /** The most recent attempt's response, if it received one. */
  readonly status: number | null;
  readonly requestId: string | null;
}

/** A retry wait is about to start. Cancellation can still prevent the next send. */
export interface RetryEvent extends AttemptInfo {
  /** API attempts dispatched so far. Token exchange can retry before the first send. */
  readonly attempt: number;
  readonly nextAttempt: number;
  /** Upper bound on API sends, including any unused legacy 401 token refresh replay. */
  readonly maxAttempts: number;
  readonly reason: 'http' | 'connection' | 'timeout' | 'authentication';
  /** Parsed server hint, even when outside the SDK's accepted range. */
  readonly serverDelayMs: number | null;
  readonly plannedDelayMs: number;
  readonly delaySource: 'retry-after-ms' | 'retry-after' | 'backoff';
}

/** One SDK call, through parsing or handoff of a raw response or stream. */
export interface CallFinishedEvent extends AttemptInfo {
  readonly outcome: 'success' | 'error' | 'cancelled';
  readonly stopReason:
    | 'success'
    | 'cancelled'
    | 'retries_exhausted'
    | 'streaming_body'
    | 'non_retryable'
    | 'error';
  /** SDK transport dispatches. Requests made internally by a custom transport are opaque. */
  readonly attemptsSent: number;
  readonly retriesSent: number;
  /** Time actually spent in SDK backoff, including interrupted waits. */
  readonly totalWaitMs: number;
  /** Time from call entry, including waiting for asynchronous request options. */
  readonly elapsedMs: number;
}

function notifyObserver<T extends object>(callback: ((event: T) => void) | undefined, event: T): void {
  if (!callback) return;
  try {
    // Observe rejected promises without waiting for telemetry or changing the call's result.
    void Promise.resolve(callback(Object.freeze(event))).catch(() => {});
  } catch {
    // Observers may also throw synchronously.
  }
}

// Per logical call, never stored on reusable request options or sent over the wire.
class CallObserver {
  private readonly callId = uuid4();
  private readonly started: number;
  private attemptsSent = 0;
  private totalWaitMs = 0;
  private status: number | null = null;
  private requestId: string | null = null;
  private finished = false;
  stopReason: CallFinishedEvent['stopReason'] = 'error';

  private readonly onRetry: ClientOptions['onRetry'];
  private readonly onCallFinished: ClientOptions['onCallFinished'];

  constructor(
    started: number,
    onRetry: ClientOptions['onRetry'],
    onCallFinished: ClientOptions['onCallFinished'],
  ) {
    this.started = started;
    this.onRetry = onRetry;
    this.onCallFinished = onCallFinished;
  }

  sent(): void {
    this.attemptsSent++;
    this.status = null;
    this.requestId = null;
  }

  received(response: Response): void {
    this.status = response.status;
    this.requestId = response.headers.get('x-request-id');
  }

  scheduled(
    reason: RetryEvent['reason'],
    remainingSends: number,
    serverDelayMs: number | undefined,
    plannedDelayMs: number,
    delaySource: RetryEvent['delaySource'],
  ): void {
    if (this.finished || !this.onRetry) return;
    notifyObserver<RetryEvent>(this.onRetry, {
      callId: this.callId,
      attempt: this.attemptsSent,
      nextAttempt: this.attemptsSent + 1,
      maxAttempts: this.attemptsSent + remainingSends,
      reason,
      status: this.status,
      requestId: this.requestId,
      serverDelayMs: serverDelayMs !== undefined && Number.isFinite(serverDelayMs) ? serverDelayMs : null,
      plannedDelayMs,
      delaySource,
    });
  }

  waited(started: number): void {
    this.totalWaitMs += performance.now() - started;
  }

  failed(error: unknown): void {
    this.finish(error instanceof Errors.APIUserAbortError ? 'cancelled' : 'error');
  }

  finish(outcome: CallFinishedEvent['outcome']): void {
    if (this.finished) return;
    this.finished = true;
    if (!this.onCallFinished) return;
    notifyObserver<CallFinishedEvent>(this.onCallFinished, {
      callId: this.callId,
      outcome,
      stopReason: outcome === 'error' ? this.stopReason : outcome,
      attemptsSent: this.attemptsSent,
      retriesSent: Math.max(0, this.attemptsSent - 1),
      status: this.status,
      requestId: this.requestId,
      totalWaitMs: this.totalWaitMs,
      elapsedMs: performance.now() - this.started,
    });
  }
}

export declare namespace OpenAI {
  export { type DataResidency as DataResidency };
  export type RequestOptions = Opts.RequestOptions;

  export import Page = Pagination.Page;
  export { type PageResponse as PageResponse };

  export import CursorPage = Pagination.CursorPage;
  export { type CursorPageParams as CursorPageParams, type CursorPageResponse as CursorPageResponse };

  export import ConversationCursorPage = Pagination.ConversationCursorPage;
  export {
    type ConversationCursorPageParams as ConversationCursorPageParams,
    type ConversationCursorPageResponse as ConversationCursorPageResponse,
  };

  export import NextCursorPage = Pagination.NextCursorPage;
  export {
    type NextCursorPageParams as NextCursorPageParams,
    type NextCursorPageResponse as NextCursorPageResponse,
  };

  export import TokenPage = Pagination.TokenPage;
  export { type TokenPageParams as TokenPageParams, type TokenPageResponse as TokenPageResponse };

  export {
    Decisions as Decisions,
    type Decision as Decision,
    type DecisionInputImage as DecisionInputImage,
    type DecisionInputMessage as DecisionInputMessage,
    type DecisionInputPart as DecisionInputPart,
    type DecisionInputText as DecisionInputText,
    type DecisionPromptCacheBreakpoint as DecisionPromptCacheBreakpoint,
    type DecisionInputJson as DecisionInputJson,
    type DecisionCreateParams as DecisionCreateParams,
  };

  export {
    Completions as Completions,
    type Completion as Completion,
    type CompletionChoice as CompletionChoice,
    type CompletionUsage as CompletionUsage,
    type CompletionCreateParams as CompletionCreateParams,
    type CompletionCreateParamsNonStreaming as CompletionCreateParamsNonStreaming,
    type CompletionCreateParamsStreaming as CompletionCreateParamsStreaming,
  };

  export {
    Chat as Chat,
    type ChatCompletion as ChatCompletion,
    type ChatCompletionAllowedToolChoice as ChatCompletionAllowedToolChoice,
    type ChatCompletionAssistantMessageParam as ChatCompletionAssistantMessageParam,
    type ChatCompletionAudio as ChatCompletionAudio,
    type ChatCompletionAudioParam as ChatCompletionAudioParam,
    type ChatCompletionChunk as ChatCompletionChunk,
    type ChatCompletionContentPart as ChatCompletionContentPart,
    type ChatCompletionContentPartImage as ChatCompletionContentPartImage,
    type ChatCompletionContentPartInputAudio as ChatCompletionContentPartInputAudio,
    type ChatCompletionContentPartRefusal as ChatCompletionContentPartRefusal,
    type ChatCompletionContentPartText as ChatCompletionContentPartText,
    type ChatCompletionCustomTool as ChatCompletionCustomTool,
    type ChatCompletionDeleted as ChatCompletionDeleted,
    type ChatCompletionDeveloperMessageParam as ChatCompletionDeveloperMessageParam,
    type ChatCompletionFunctionCallOption as ChatCompletionFunctionCallOption,
    type ChatCompletionFunctionMessageParam as ChatCompletionFunctionMessageParam,
    type ChatCompletionFunctionTool as ChatCompletionFunctionTool,
    type ChatCompletionMessage as ChatCompletionMessage,
    type ChatCompletionMessageCustomToolCall as ChatCompletionMessageCustomToolCall,
    type ChatCompletionMessageFunctionToolCall as ChatCompletionMessageFunctionToolCall,
    type ChatCompletionMessageParam as ChatCompletionMessageParam,
    type ChatCompletionMessageToolCall as ChatCompletionMessageToolCall,
    type ChatCompletionModality as ChatCompletionModality,
    type ChatCompletionNamedToolChoice as ChatCompletionNamedToolChoice,
    type ChatCompletionNamedToolChoiceCustom as ChatCompletionNamedToolChoiceCustom,
    type ChatCompletionPredictionContent as ChatCompletionPredictionContent,
    type ChatCompletionRole as ChatCompletionRole,
    type ChatCompletionStoreMessage as ChatCompletionStoreMessage,
    type ChatCompletionStreamOptions as ChatCompletionStreamOptions,
    type ChatCompletionSystemMessageParam as ChatCompletionSystemMessageParam,
    type ChatCompletionTokenLogprob as ChatCompletionTokenLogprob,
    type ChatCompletionTool as ChatCompletionTool,
    type ChatCompletionToolChoiceOption as ChatCompletionToolChoiceOption,
    type ChatCompletionToolMessageParam as ChatCompletionToolMessageParam,
    type ChatCompletionUserMessageParam as ChatCompletionUserMessageParam,
    type ChatCompletionAllowedTools as ChatCompletionAllowedTools,
    type ChatCompletionReasoningEffort as ChatCompletionReasoningEffort,
    type ParsedFunction as ParsedFunction,
    type ParsedFunctionToolCall as ParsedFunctionToolCall,
    type ParsedChatCompletionMessageToolCall as ParsedChatCompletionMessageToolCall,
    type ParsedChatCompletionMessage as ParsedChatCompletionMessage,
    type ParsedChoice as ParsedChoice,
    type ParsedChatCompletion as ParsedChatCompletion,
    type ChatCompletionsPage as ChatCompletionsPage,
    type ChatCompletionCreateParams as ChatCompletionCreateParams,
    type ChatCompletionCreateParamsNonStreaming as ChatCompletionCreateParamsNonStreaming,
    type ChatCompletionCreateParamsStreaming as ChatCompletionCreateParamsStreaming,
    type ChatCompletionUpdateParams as ChatCompletionUpdateParams,
    type ChatCompletionListParams as ChatCompletionListParams,
    type ChatCompletionParseParams as ChatCompletionParseParams,
  };

  export {
    Embeddings as Embeddings,
    type CreateEmbeddingResponse as CreateEmbeddingResponse,
    type Embedding as Embedding,
    type EmbeddingModel as EmbeddingModel,
    type EmbeddingCreateParams as EmbeddingCreateParams,
  };

  export {
    Files as Files,
    type FileDeleted as FileDeleted,
    type FileObject as FileObject,
    type FilePurpose as FilePurpose,
    type FileContent as FileContent,
    type FileObjectsPage as FileObjectsPage,
    type FileCreateParams as FileCreateParams,
    type FileListParams as FileListParams,
  };

  export {
    Images as Images,
    type Image as Image,
    type ImageEditCompletedEvent as ImageEditCompletedEvent,
    type ImageEditPartialImageEvent as ImageEditPartialImageEvent,
    type ImageEditStreamEvent as ImageEditStreamEvent,
    type ImageGenCompletedEvent as ImageGenCompletedEvent,
    type ImageGenPartialImageEvent as ImageGenPartialImageEvent,
    type ImageGenStreamEvent as ImageGenStreamEvent,
    type ImageModel as ImageModel,
    type ImagesResponse as ImagesResponse,
    type ImageCreateVariationParams as ImageCreateVariationParams,
    type ImageEditParams as ImageEditParams,
    type ImageEditParamsNonStreaming as ImageEditParamsNonStreaming,
    type ImageEditParamsStreaming as ImageEditParamsStreaming,
    type ImageGenerateParams as ImageGenerateParams,
    type ImageGenerateParamsNonStreaming as ImageGenerateParamsNonStreaming,
    type ImageGenerateParamsStreaming as ImageGenerateParamsStreaming,
  };

  export {
    ContentProvenanceChecks as ContentProvenanceChecks,
    type ContentProvenanceCheck as ContentProvenanceCheck,
    type ContentProvenanceCheckCreateParams as ContentProvenanceCheckCreateParams,
  };

  export { Audio as Audio, type AudioModel as AudioModel, type AudioResponseFormat as AudioResponseFormat };

  export {
    Moderations as Moderations,
    type CsamModeration as CsamModeration,
    type CsamModerationResponse as CsamModerationResponse,
    type Moderation as Moderation,
    type ModerationImageURLInput as ModerationImageURLInput,
    type ModerationModel as ModerationModel,
    type ModerationMultiModalInput as ModerationMultiModalInput,
    type ModerationTextInput as ModerationTextInput,
    type ModerationCreateResponse as ModerationCreateResponse,
    type ModerationCreateParams as ModerationCreateParams,
  };

  export {
    Models as Models,
    type Model as Model,
    type ModelDeleted as ModelDeleted,
    type ModelsPage as ModelsPage,
    type ModelListParams as ModelListParams,
  };

  export { FineTuning as FineTuning };

  export { Graders as Graders };

  export {
    VectorStores as VectorStores,
    type AutoFileChunkingStrategyParam as AutoFileChunkingStrategyParam,
    type FileChunkingStrategy as FileChunkingStrategy,
    type FileChunkingStrategyParam as FileChunkingStrategyParam,
    type OtherFileChunkingStrategyObject as OtherFileChunkingStrategyObject,
    type StaticFileChunkingStrategy as StaticFileChunkingStrategy,
    type StaticFileChunkingStrategyObject as StaticFileChunkingStrategyObject,
    type StaticFileChunkingStrategyObjectParam as StaticFileChunkingStrategyObjectParam,
    type VectorStore as VectorStore,
    type VectorStoreDeleted as VectorStoreDeleted,
    type VectorStoreSearchResponse as VectorStoreSearchResponse,
    type VectorStoresPage as VectorStoresPage,
    type VectorStoreSearchResponsesPage as VectorStoreSearchResponsesPage,
    type VectorStoreCreateParams as VectorStoreCreateParams,
    type VectorStoreUpdateParams as VectorStoreUpdateParams,
    type VectorStoreListParams as VectorStoreListParams,
    type VectorStoreSearchParams as VectorStoreSearchParams,
  };

  export { Safety as Safety };

  export { Webhooks as Webhooks };

  export { Beta as Beta };

  export {
    Batches as Batches,
    type Batch as Batch,
    type BatchError as BatchError,
    type BatchRequestCounts as BatchRequestCounts,
    type BatchUsage as BatchUsage,
    type BatchesPage as BatchesPage,
    type BatchCreateParams as BatchCreateParams,
    type BatchListParams as BatchListParams,
  };

  export {
    UploadsAPIUploads as Uploads,
    type Upload as Upload,
    type UploadCreateParams as UploadCreateParams,
    type UploadCompleteParams as UploadCompleteParams,
  };

  export { Admin as Admin };

  export { Responses as Responses };

  export { Live as Live };

  export { Realtime as Realtime };

  export { Conversations as Conversations };

  export {
    Evals as Evals,
    type EvalCustomDataSourceConfig as EvalCustomDataSourceConfig,
    type EvalStoredCompletionsDataSourceConfig as EvalStoredCompletionsDataSourceConfig,
    type EvalCreateResponse as EvalCreateResponse,
    type EvalRetrieveResponse as EvalRetrieveResponse,
    type EvalUpdateResponse as EvalUpdateResponse,
    type EvalListResponse as EvalListResponse,
    type EvalDeleteResponse as EvalDeleteResponse,
    type EvalListResponsesPage as EvalListResponsesPage,
    type EvalCreateParams as EvalCreateParams,
    type EvalUpdateParams as EvalUpdateParams,
    type EvalListParams as EvalListParams,
  };

  export {
    Containers as Containers,
    type ContainerCreateResponse as ContainerCreateResponse,
    type ContainerRetrieveResponse as ContainerRetrieveResponse,
    type ContainerListResponse as ContainerListResponse,
    type ContainerListResponsesPage as ContainerListResponsesPage,
    type ContainerCreateParams as ContainerCreateParams,
    type ContainerListParams as ContainerListParams,
  };

  export {
    Skills as Skills,
    type DeletedSkill as DeletedSkill,
    type Skill as Skill,
    type SkillList as SkillList,
    type SkillsPage as SkillsPage,
    type SkillCreateParams as SkillCreateParams,
    type SkillUpdateParams as SkillUpdateParams,
    type SkillListParams as SkillListParams,
  };

  export {
    Videos as Videos,
    type ImageInputReferenceParam as ImageInputReferenceParam,
    type Video as Video,
    type VideoCreateError as VideoCreateError,
    type VideoModel as VideoModel,
    type VideoSeconds as VideoSeconds,
    type VideoSize as VideoSize,
    type VideoDeleteResponse as VideoDeleteResponse,
    type VideoCreateCharacterResponse as VideoCreateCharacterResponse,
    type VideoGetCharacterResponse as VideoGetCharacterResponse,
    type VideosPage as VideosPage,
    type VideoCreateParams as VideoCreateParams,
    type VideoListParams as VideoListParams,
    type VideoCreateCharacterParams as VideoCreateCharacterParams,
    type VideoDownloadContentParams as VideoDownloadContentParams,
    type VideoEditParams as VideoEditParams,
    type VideoExtendParams as VideoExtendParams,
    type VideoRemixParams as VideoRemixParams,
  };

  export type AllModels = API.AllModels;
  export type ChatModel = API.ChatModel;
  export type ComparisonFilter = API.ComparisonFilter;
  export type CompoundFilter = API.CompoundFilter;
  export type CustomToolInputFormat = API.CustomToolInputFormat;
  export type DecisionInputJSON = API.DecisionInputJSON;
  export type DecisionQuestionInputImage = API.DecisionQuestionInputImage;
  export type DecisionQuestionInputPart = API.DecisionQuestionInputPart;
  export type DecisionQuestionInputText = API.DecisionQuestionInputText;
  export type ErrorObject = API.ErrorObject;
  export type FunctionDefinition = API.FunctionDefinition;
  export type FunctionParameters = API.FunctionParameters;
  export type Metadata = API.Metadata;
  export type OAuthErrorCode = API.OAuthErrorCode;
  export type Reasoning = API.Reasoning;
  export type ReasoningEffort = API.ReasoningEffort;
  export type ResponseFormatJSONObject = API.ResponseFormatJSONObject;
  export type ResponseFormatJSONSchema = API.ResponseFormatJSONSchema;
  export type ResponseFormatText = API.ResponseFormatText;
  export type ResponseFormatTextGrammar = API.ResponseFormatTextGrammar;
  export type ResponseFormatTextPython = API.ResponseFormatTextPython;
  export type ResponsesModel = API.ResponsesModel;
}
