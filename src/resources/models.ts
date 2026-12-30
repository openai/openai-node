// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import { APIResource } from '../core/resource';
import { APIPromise } from '../core/api-promise';
import {
  type ConversationCursorPageParams,
  Page,
  PagePromise,
  type PageRequestOptions,
  type PageResponse,
} from '../core/pagination';
import { RequestOptions } from '../internal/request-options';
import { path } from '../internal/utils/path';
import { RequestPreparationFailure } from '../internal/request-options';
import {
  modelsPageQuery,
  normalizeRequestOptionsForQuery,
  type QueryParams,
} from '../internal/query-request-options';

/**
 * List and describe the various models available in the API.
 */
export class Models extends APIResource {
  /**
   * Retrieves a model instance, providing basic information about the model such as
   * the owner and permissioning.
   */
  retrieve(model: string, options?: RequestOptions): APIPromise<Model> {
    return this._client.get(
      path`/models/${model}`,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        ...options,
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Lists the models available to your organization.
   */
  /** Use list(filters, {}) for filters. Pass path and defaultBaseURL only in the second argument, e.g. list({}, options). */
  list(
    query: QueryParams<ModelListParams> | null | undefined,
    options: RequestOptions | undefined,
  ): PagePromise<ModelsPage, Model>;
  list(
    options?: Omit<RequestOptions, 'path' | 'defaultBaseURL'> & { [K in keyof ModelListParams]?: never },
  ): PagePromise<ModelsPage, Model>;
  list(
    query: ModelListParams | RequestOptions | null | undefined = {},
    options?: RequestOptions,
  ): PagePromise<ModelsPage, Model> {
    const modelsRequestOptions =
      arguments.length === 1 ? (query as RequestOptions | null | undefined) : options;
    let onCallFinishedRead = false;
    let onCallFinishedValue: RequestOptions['onCallFinished'];
    const readOnCallFinished = () => {
      if (!onCallFinishedRead) {
        onCallFinishedRead = true;
        onCallFinishedValue = modelsRequestOptions?.onCallFinished;
      }
      return onCallFinishedValue;
    };
    const capturedQueryOptions = new Promise<RequestOptions | undefined>((resolve) => {
      const normalized = normalizeRequestOptionsForQuery(
        query,
        ['after', 'limit', 'order'],
        options,
        arguments.length === 1,
        readOnCallFinished,
      );
      if (normalized !== undefined) {
        query = {};
      } else if (query != null) {
        const fields = query as Record<string, unknown>;
        query = Object.fromEntries(
          Object.keys(fields)
            .filter(
              (key) =>
                ![
                  'headers',
                  'maxRetries',
                  'onRetry',
                  'onCallFinished',
                  'timeout',
                  'signal',
                  'idempotencyKey',
                  'query',
                  'method',
                  'path',
                  'body',
                  'stream',
                  'httpAgent',
                  'fetchOptions',
                  'defaultBaseURL',
                  '__metadata',
                  '__binaryRequest',
                  '__binaryResponse',
                  '__streamClass',
                  '__streamMode',
                  '__security',
                  '__synthesizeEventData',
                ].includes(key),
            )
            .map((key) => [key, fields[key]]),
        );
      }
      resolve(normalized ?? options);
    })
      .then((request) => {
        // Snapshot explicit options in spread order so failures reuse the first callback read.
        const snapshot =
          request !== undefined && request === options
            ? (Object.fromEntries(
                Reflect.ownKeys(request).flatMap((key) =>
                  Object.prototype.propertyIsEnumerable.call(request, key)
                    ? [[key, key === 'onCallFinished' ? readOnCallFinished() : Reflect.get(request, key)]]
                    : [],
                ),
              ) as RequestOptions)
            : request;
        // A client hook can supply a query even when the caller did not.
        const merged = { ...snapshot, [modelsPageQuery]: true };
        // Models always returns a JSON page, even with shared parser options.
        if (merged.stream) merged.stream = false;
        if (merged.__binaryResponse) merged.__binaryResponse = false;
        if (!request || !query || Object.keys(query).length === 0) return merged;
        merged.query = { ...query, ...merged.query };
        return merged;
      })
      .catch((error: unknown) => {
        let onCallFinished: RequestOptions['onCallFinished'];
        try {
          onCallFinished = readOnCallFinished();
        } catch {
          // Report the original preparation error even when callback lookup fails.
          throw error;
        }
        if (typeof onCallFinished === 'function') {
          throw new RequestPreparationFailure(error, onCallFinished);
        }
        throw error;
      });
    query = query as ModelListParams | null | undefined;
    return this._client.getAPIList(
      '/models',
      ModelsPage,
      capturedQueryOptions.then<RequestOptions>((options) => ({
        ...(arguments.length > 1 ? { query } : {}),
        ...options,
        __security: { bearerAuth: true },
      })),
    );
  }

  /**
   * Delete a fine-tuned model. You must have the Owner role in your organization to
   * delete a model.
   */
  delete(model: string, options?: RequestOptions): APIPromise<ModelDeleted> {
    return this._client.delete(
      path`/models/${model}`,
      Promise.resolve(options).then<RequestOptions>((options) => ({
        ...options,
        __security: { bearerAuth: true },
      })),
    );
  }
}

interface ModelsCursorHistory {
  positions: Map<string, number>;
  length: number;
}

const modelsCursorStates = new WeakMap<
  ModelsPage,
  {
    sentAfter: string | undefined;
    earlier: ModelsCursorHistory | undefined;
  }
>();

function rememberModelsCursor(history: ModelsCursorHistory | undefined, cursor: string): ModelsCursorHistory {
  if (!history) {
    return { positions: new Map([[cursor, 1]]), length: 1 };
  }

  const { positions, length } = history;
  const position = positions.get(cursor);
  if (position !== undefined && position <= length) {
    return history;
  }

  // A page sees only the prefix it inherited. Extend a linear traversal in
  // place, and copy that prefix only when continuing an already extended page.
  let next = positions;
  if (length < positions.size) {
    next = new Map();
    for (const [previous, index] of positions) {
      if (index > length) {
        break;
      }
      next.set(previous, index);
    }
  }
  next.set(cursor, length + 1);
  return { positions: next, length: length + 1 };
}

export class ModelsPage extends Page<Model> {
  first_id?: string | null;
  last_id?: string | null;
  has_more?: boolean;

  constructor(
    client: ConstructorParameters<typeof Page>[0],
    response: ConstructorParameters<typeof Page>[1],
    body: PageResponse<Model> & { first_id?: string | null; last_id?: string | null; has_more?: boolean },
    options: ConstructorParameters<typeof Page>[3],
  ) {
    super(client, response, body, options);
    const after =
      options.query instanceof URLSearchParams
        ? options.query.get('after')
        : (options.query as { after?: unknown } | null)?.after;
    modelsCursorStates.set(this, {
      sentAfter: typeof after === 'string' ? after : undefined,
      earlier: undefined,
    });
    if (body.first_id !== undefined) {
      this.first_id = body.first_id;
    }
    if (body.last_id !== undefined) {
      this.last_id = body.last_id;
    }
    if (body.has_more !== undefined) {
      this.has_more = body.has_more;
    }
  }

  override async getNextPage(): Promise<this> {
    const page = await super.getNextPage();
    if (typeof page.has_more !== 'boolean') {
      throw new Error('Models pagination became unavailable during continuation. Restart the listing.');
    }
    const state = modelsCursorStates.get(this);
    const nextState = modelsCursorStates.get(page);
    if (state && nextState) {
      nextState.earlier =
        state.sentAfter === undefined ? state.earlier : rememberModelsCursor(state.earlier, state.sentAfter);
    }
    return page;
  }

  override nextPageRequestOptions(): PageRequestOptions | null {
    const cursor = this.last_id;
    const state = modelsCursorStates.get(this);
    if (this.has_more !== true || !cursor || cursor === state?.sentAfter) {
      return null;
    }
    const earlier = state?.earlier;
    const position = earlier?.positions.get(cursor);
    if (earlier && position !== undefined && position <= earlier.length) {
      return null;
    }
    const query =
      this.options.query instanceof URLSearchParams
        ? new URLSearchParams(this.options.query)
        : { ...this.options.query, after: cursor };
    if (query instanceof URLSearchParams) {
      query.set('after', cursor);
      // buildURL spreads the query into a record when merging client defaults.
      Object.assign(query, { after: cursor, order: query.get('order') ?? undefined });
    }
    const next = { ...this.options, query };
    // Each page is a new request with its own one-time token refresh.
    if (next.__metadata?.['workloadIdentityTokenRefreshed']) {
      next.__metadata = { ...next.__metadata };
      delete next.__metadata['workloadIdentityTokenRefreshed'];
    }
    return next;
  }
}

/**
 * Describes an OpenAI model offering that can be used with the API.
 */
export interface Model {
  /**
   * The model identifier, which can be referenced in the API endpoints.
   */
  id: string;

  /**
   * The Unix timestamp (in seconds) when the model was created.
   */
  created: number;

  /**
   * The object type, which is always "model".
   */
  object: 'model';

  /**
   * The organization that owns the model.
   */
  owned_by: string;

  /**
   * The date when the model will shut down, or null if not announced.
   */
  shutdown_date?: string | null;
}

export interface ModelDeleted {
  id: string;

  deleted: boolean;

  object: string;
}

export interface ModelListParams extends ConversationCursorPageParams {
  /**
   * Sort by creation time. Use `desc` for newest first (the default) or `asc` for
   * oldest first. Exact ties are ordered by model ID in the same direction. Keep the
   * same order when continuing.
   */
  order?: 'asc' | 'desc';
}

export declare namespace Models {
  export {
    type Model as Model,
    type ModelDeleted as ModelDeleted,
    type ModelsPage as ModelsPage,
    type ModelListParams as ModelListParams,
  };
}
