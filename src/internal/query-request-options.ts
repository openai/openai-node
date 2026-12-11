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
): QueryRequestOptions | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  // Optional never fields can still be explicitly undefined unless consumers
  // enable exactOptionalPropertyTypes. Snapshot data without invoking getters.
  const entries = Object.entries(Object.getOwnPropertyDescriptors(value)).filter(
    ([, descriptor]) => descriptor.enumerable && (!('value' in descriptor) || descriptor.value !== undefined),
  );
  const keys = entries.map(([key]) => key);
  const requestOnly = keys.some((key) => requestKeys.has(key) && !queryKeys.includes(key));
  if (!requestOnly) return undefined;
  // Declared query fields, including stream, must use the query argument.
  // Mixing them with request-only options is ambiguous and could change the return type.
  if (options !== undefined || keys.some((key) => !requestKeys.has(key) || queryKeys.includes(key))) {
    throw new TypeError('Query parameters and request options must be passed as separate arguments.');
  }
  // The query position must not gain authority to change the request destination
  // or transport. Those overrides require the explicit request options argument.
  if (keys.some((key) => !allowedKeys.has(key))) {
    throw new TypeError('Pass transport overrides in the explicit request options argument.');
  }
  // Copy only the validated fields. Spreading value would reintroduce undefined
  // transport overrides, and deleting them would mutate the caller's object.
  return Object.fromEntries(
    entries.map(([key, descriptor]) => {
      if ('value' in descriptor) return [key, descriptor.value];
      return [key, descriptor.get ? Reflect.apply(descriptor.get, value, []) : undefined];
    }),
  ) as QueryRequestOptions;
}
