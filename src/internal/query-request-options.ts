// File generated from our OpenAPI spec by Castiron. See CONTRIBUTING.md for details.

import type { RequestOptions } from './request-options';

const queryPositionKeys = [
  'headers',
  'maxRetries',
  'onRetry',
  'onCallFinished',
  'timeout',
  'signal',
  'idempotencyKey',
  'query',
] as const;
const explicitKeys = [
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
] as const;
const allowedKeys = new Set<string>(queryPositionKeys);
const requestKeys = new Set<string>([...queryPositionKeys, ...explicitKeys]);
const legacyModelsTransportValues = new Map<string, unknown>([
  // Only the explicit second argument may select a Models destination.
  ['path', undefined],
  ['defaultBaseURL', undefined],
  ['method', 'get'],
  ['stream', false],
  ['body', null],
  ['__binaryResponse', false],
]);

// Keep the original fetchOptions for prepareOptions hooks. Mark the request,
// not the caller's object, which may also be used for other endpoints.
const legacyModelsFetch = Symbol('legacyModelsFetch');
export const modelsPageQuery = Symbol('modelsPageQuery');

// Keep the value used to construct the first URL on the page's request options.
// A mutable query or getter must not change the order paired with a cursor.
export function snapshotModelsQuery<T extends RequestOptions>(options: T): T {
  if (!(modelsPageQuery in options)) return options;

  // Keep the prepared object for auth and request hooks. Let buildRequest
  // read a getter-only query when it spreads the options, just as before.
  const descriptor = Object.getOwnPropertyDescriptor(options, 'query');
  if (!descriptor?.enumerable || !(descriptor.writable || descriptor.set)) return options;

  const query = options.query;
  if (query == null) return options;
  // A custom serializer can depend on a query object's prototype or internal slots.
  const prototype = Object.getPrototypeOf(query);
  if (prototype === null || prototype === Object.prototype) {
    Reflect.set(options, 'query', { ...query });
  }
  return options;
}

// Preserve the effective cursor and order, including defaults added by buildURL.
export function snapshotModelsContinuation(
  options: RequestOptions,
  sent: URLSearchParams,
): RequestOptions['query'] {
  // Carry only query fields visible to buildRequest's options spread.
  const descriptor = Object.getOwnPropertyDescriptor(options, 'query');
  // Accessors and read-only values can change during authentication. Use
  // the URL for those filters without reading the prepared property again.
  const query = descriptor?.enumerable ? descriptor.value : undefined;
  if (query instanceof URLSearchParams) return new URLSearchParams(sent);
  const prototype = query == null ? null : Object.getPrototypeOf(query);
  const useSent =
    (descriptor?.enumerable && !descriptor.writable) || (prototype && prototype !== Object.prototype);
  return {
    ...(useSent ? Object.fromEntries(sent) : query),
    after: sent.get('after') ?? undefined,
    order: sent.get('order') ?? undefined,
  };
}

// Request hooks can seal the options or redefine query. Leave their object intact.
export function withModelsPageQuery<T extends RequestOptions>(
  options: T,
  query: RequestOptions['query'],
): T & RequestOptions {
  return Object.create(Object.getPrototypeOf(options), {
    ...Object.getOwnPropertyDescriptors(options),
    query: { configurable: true, enumerable: true, value: query, writable: true },
  });
}

function validateModelsFetchOptions({ method, body }: Pick<RequestInit, 'method' | 'body'>) {
  if (
    (method !== undefined && (typeof method !== 'string' || method.toUpperCase() !== 'GET')) ||
    body != null
  ) {
    throw new TypeError('Pass transport overrides in the explicit request options argument.');
  }
}

// Snapshot again after hooks, before the client builds or authorizes the request.
export function snapshotModelsFetchOptions(options: RequestOptions): void {
  if (!(legacyModelsFetch in options) || options.fetchOptions == null) return;
  const init = { ...options.fetchOptions };
  validateModelsFetchOptions(init);
  options.fetchOptions = init;
}

function isLegacyModelsOption(key: string | symbol, queryKeys: ReadonlyArray<string>): boolean {
  // Preserve enumerable extensions for prepareOptions. A thenable would
  // change promise resolution, and prototype keys are unsafe to forward.
  if (typeof key === 'symbol') return true;
  if (queryKeys.includes(key)) return false;
  if (!requestKeys.has(key)) {
    return key !== 'then' && key !== '__proto__' && key !== 'constructor' && key !== 'prototype';
  }
  return (
    allowedKeys.has(key) ||
    legacyModelsTransportValues.has(key) ||
    key === 'fetchOptions' ||
    key === '__metadata' ||
    key === '__security' ||
    key === '__streamMode' ||
    key === '__streamClass' ||
    key === '__synthesizeEventData'
  );
}

type QueryPositionKey = (typeof queryPositionKeys)[number];
type ExplicitKey = (typeof explicitKeys)[number];
// Collect the keys of every variant, including fields unique to a streaming overload.
type QueryKeys<T> = T extends unknown ? keyof T : never;

// Only expose options supported by the installed runtime. Optional never fields
// reject transport overrides and mixed query/options even through variables.
export type QueryRequestOptions<T = unknown> = {
  [K in QueryPositionKey & keyof RequestOptions]?: RequestOptions[K];
} & { [K in ExplicitKey | QueryKeys<T>]?: never };

// Keep declared query fields (including stream) and any existing nullish variants.
export type QueryParams<T> = T &
  ({ [K in Exclude<QueryPositionKey | ExplicitKey, QueryKeys<T>>]?: never } | null | undefined);

export function normalizeRequestOptionsForQuery(
  value: unknown,
  queryKeys: ReadonlyArray<string>,
  options: RequestOptions | undefined,
): RequestOptions | undefined;
export function normalizeRequestOptionsForQuery(
  value: unknown,
  queryKeys: ReadonlyArray<string>,
  options: RequestOptions | undefined,
  legacyModelsOptions: boolean,
  readOnCallFinished?: () => unknown,
): RequestOptions | Promise<RequestOptions> | undefined;
export function normalizeRequestOptionsForQuery(
  value: unknown,
  queryKeys: ReadonlyArray<string>,
  options: RequestOptions | undefined,
  legacyModelsOptions?: boolean,
  readOnCallFinished?: () => unknown,
): RequestOptions | Promise<RequestOptions> | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  // Optional never fields can still be explicitly undefined unless consumers
  // enable exactOptionalPropertyTypes. Snapshot data without invoking getters.
  const entries = Object.entries(Object.getOwnPropertyDescriptors(value)).filter(
    ([, descriptor]) => descriptor.enumerable && (!('value' in descriptor) || descriptor.value !== undefined),
  );
  const keys = entries.map(([key]) => key);
  const requestOnly = keys.some((key) => requestKeys.has(key) && !queryKeys.includes(key));
  // Models.list has two distinct signatures. The sole argument is always
  // trusted RequestOptions. A filter object must have an explicit second
  // argument, even when that argument is undefined. Never infer trust by key.
  if (legacyModelsOptions === false && requestOnly) {
    throw new TypeError('Pass transport overrides in the explicit request options argument.');
  }
  if (!legacyModelsOptions && !requestOnly) return undefined;
  // Declared query fields, including stream, must use the query argument.
  // Mixing them with request-only options is ambiguous and could change the return type.
  if (
    options !== undefined ||
    keys.some((key) => queryKeys.includes(key) || (!legacyModelsOptions && !requestKeys.has(key)))
  ) {
    throw new TypeError('Query parameters and request options must be passed as separate arguments.');
  }
  if (
    entries.some(([key, descriptor]) => {
      if (!legacyModelsOptions) return !allowedKeys.has(key);
      if (!isLegacyModelsOption(key, queryKeys)) return true;
      return (
        legacyModelsTransportValues.has(key) &&
        'value' in descriptor &&
        descriptor.value !== legacyModelsTransportValues.get(key)
      );
    })
  ) {
    throw new TypeError('Pass transport overrides in the explicit request options argument.');
  }
  // Copy only the validated fields. Spreading value would reintroduce undefined
  // transport overrides, and deleting them would mutate the caller's object.
  if (!legacyModelsOptions) {
    return Object.fromEntries(
      entries.map(([key, descriptor]) => {
        if ('value' in descriptor) return [key, descriptor.value];
        return [key, descriptor.get ? Reflect.apply(descriptor.get, value, []) : undefined];
      }),
    ) as RequestOptions;
  }
  // Snapshot recognized options once at dispatch, including current enumerability.
  return Promise.resolve().then(() => {
    const snapshot: [string | symbol, unknown][] = [];
    for (const key of Reflect.ownKeys(value)) {
      // Accept legacy metadata without replacing the endpoint's auth policy
      // or the default bearer policy in SDKs with a single security scheme.
      if (key === '__security') continue;
      if (!isLegacyModelsOption(key, queryKeys) || !Object.prototype.propertyIsEnumerable.call(value, key))
        continue;
      const current =
        key === 'onCallFinished' && readOnCallFinished ? readOnCallFinished() : Reflect.get(value, key);
      if (current === undefined) continue;
      if (key === 'fetchOptions' && current != null) {
        validateModelsFetchOptions(current as RequestInit);
        snapshot.push([legacyModelsFetch, true]);
      }
      if (
        typeof key === 'string' &&
        legacyModelsTransportValues.has(key) &&
        current !== legacyModelsTransportValues.get(key)
      ) {
        throw new TypeError('Pass transport overrides in the explicit request options argument.');
      }
      snapshot.push([key, current]);
    }
    return Object.fromEntries(snapshot) as RequestOptions;
  });
}
