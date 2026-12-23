/** Opt-in advisory checks. No request-loop hooks and no inference calls. */
import metadata from './job_input_rules.json' with { type: 'json' };

const CHAT_CREATE =
  'https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create';
const RESPONSES_CREATE = 'https://developers.openai.com/api/reference/resources/responses/methods/create';

interface Diagnostic {
  code: string;
  path: string;
  allowed: unknown[];
  source: string;
  metadata_version: number;
}
interface SettingsRule {
  efforts: string[];
  chat_effort?: boolean;
  chat_function_tools_require_none?: boolean;
  unverified_chat_efforts?: string[];
  none_only?: string[];
  default_effort?: string;
  source: string;
}
const data: {
  version: number;
  settings: Record<string, SettingsRule>;
  image_source: string;
  schema_source: string;
} = metadata;
const diagnostic = (code: string, path: string, allowed: unknown[], source: string): Diagnostic => ({
  code,
  path,
  allowed,
  source,
  metadata_version: data.version,
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Responses only: warn about a non-null top-level retired prompt field. */
export function checkResponsesRequest(body: unknown): Diagnostic[] {
  if (!isRecord(body) || !Object.hasOwn(body, 'prompt')) {
    return [];
  }
  const { prompt } = body;
  if (prompt === null || prompt === undefined) {
    return [];
  }
  return [
    diagnostic(
      'saved_prompts_deprecated',
      '/prompt',
      ['inline model, instructions, and input'],
      'https://developers.openai.com/api/docs/guides/prompting/migrate-from-prompt-object',
    ),
  ];
}

function omittedSchemaValue(value: unknown) {
  return value === undefined || typeof value === 'function' || typeof value === 'symbol';
}

// JSON uses enumerable own fields and preserves explicit null.
function schemaField(s: Record<string, unknown>, key: string) {
  if (!Object.prototype.propertyIsEnumerable.call(s, key)) {
    return;
  }
  const value = s[key];
  return omittedSchemaValue(value) ? undefined : value;
}

function hasSetting(settings: unknown, field: string): boolean {
  return isRecord(settings) && Object.hasOwn(settings, field) && (settings[field] ?? null) !== null;
}

function topLogprobsError(top: unknown, chat: boolean): string | null {
  if (top === null) {
    return null;
  }
  // Node sends 1.0 as 1, but serializes magnitudes of 1e21 or more with an exponent.
  if (typeof top !== 'number' || !Number.isInteger(top) || Math.abs(top) >= 1e21) {
    return 'invalid_type';
  }
  // Chat's model-specific limit can vary. The API uses signed 64-bit integers.
  if (top < 0 || top >= 2 ** 63 || (!chat && top > 20)) {
    return 'out_of_range';
  }
  return null;
}

function chatLogprobsErrors(
  logprobs: unknown,
  top: unknown,
  requiresNone: boolean,
  rule: SettingsRule,
): Diagnostic[] {
  const topError = topLogprobsError(top, true);
  const invalid: { code: string; path: string }[] = [];
  if (logprobs !== null && typeof logprobs !== 'boolean') {
    invalid.push({ code: 'invalid_type', path: '/logprobs' });
  }
  if (topError) {
    invalid.push({ code: topError, path: '/top_logprobs' });
  }
  if (invalid.length === 0) {
    return [];
  }
  const hasTop = top !== null;
  const allowed = [hasTop ? 'omit logprobs and top_logprobs' : 'omit field'];
  if (rule.efforts.includes('none')) {
    let use = hasTop ? 'set logprobs=true and use an integer for top_logprobs' : 'use a JSON boolean';
    if (topError === 'out_of_range') {
      use = 'set logprobs=true and use a nonnegative integer such as 0 for top_logprobs';
    }
    allowed.push(requiresNone ? `${use} with reasoning_effort=none` : use);
  }
  return invalid.map(({ code, path }) => diagnostic(code, path, [...allowed], CHAT_CREATE));
}

function checkChatLogprobs(
  settings: Record<string, unknown>,
  requiresNone: boolean,
  rule: SettingsRule,
): Diagnostic[] {
  const logprobs = Object.hasOwn(settings, 'logprobs') ? (settings['logprobs'] ?? null) : null;
  const top = Object.hasOwn(settings, 'top_logprobs') ? (settings['top_logprobs'] ?? null) : null;
  const hasTop = top !== null;
  const invalid = chatLogprobsErrors(logprobs, top, requiresNone, rule);
  if (invalid.length > 0) {
    return invalid;
  }
  if (!hasTop && logprobs !== true) {
    return [];
  }
  const omit = hasTop ? 'omit logprobs and top_logprobs' : 'omit field';
  if (!rule.efforts.includes('none')) {
    const path = logprobs === true ? '/logprobs' : '/top_logprobs';
    return [diagnostic('unsupported_parameter', path, [omit], rule.source)];
  }
  if (requiresNone) {
    const path = logprobs === null ? '/top_logprobs' : '/logprobs';
    const use = hasTop ? 'reasoning_effort=none and logprobs=true' : 'reasoning_effort=none';
    return [diagnostic('requires_none_effort', path, [omit, use], rule.source)];
  }
  if (logprobs !== true) {
    return [
      diagnostic(
        'requires_logprobs',
        '/top_logprobs',
        ['omit top_logprobs', 'logprobs=true'],
        'https://developers.openai.com/api/docs/api-reference/chat/create#chat-create-logprobs',
      ),
    ];
  }
  return [];
}

// Null means the array exceeded the advisory scan budget.
function includesLogprobs(settings: Record<string, unknown>, item: string): boolean | null {
  const include = Object.hasOwn(settings, 'include') ? settings['include'] : null;
  if (!Array.isArray(include)) {
    return false;
  }
  return include.length > 16_384 ? null : Array.prototype.includes.call(include, item);
}

function checkResponsesLogprobs(
  settings: Record<string, unknown>,
  requiresNone: boolean,
  rule: SettingsRule,
): Diagnostic[] {
  const top = Object.hasOwn(settings, 'top_logprobs') ? (settings['top_logprobs'] ?? null) : null;
  const result: Diagnostic[] = [];
  if (hasSetting(settings, 'logprobs')) {
    result.push(diagnostic('unsupported_parameter', '/logprobs', ['omit logprobs'], RESPONSES_CREATE));
  }
  const topError = topLogprobsError(top, false);
  let useTop = requiresNone ? 'use a JSON integer such as 2' : 'use a JSON integer such as 0';
  if (topError === 'out_of_range') {
    useTop = 'use an integer from 0 to 20';
  }
  if (!requiresNone) {
    if (topError) {
      result.push(diagnostic(topError, '/top_logprobs', ['omit field', useTop], RESPONSES_CREATE));
    }
    return result;
  }

  const fixTop = topError !== null || (typeof top === 'number' && top > 0);
  const item = 'message.output_text.logprobs';
  const included = includesLogprobs(settings, item);
  if (included === null) {
    result.push(diagnostic('include_budget', '/include', ['review include separately'], RESPONSES_CREATE));
  }
  if (!fixTop && !included) {
    return result;
  }
  let keepEffort = 'omit top_logprobs or set it to 0';
  // Changing the count alone may leave a log probability request in an unscanned array.
  if (included !== false) {
    const remove = `remove every ${item} entry from include`;
    keepEffort = fixTop ? `set top_logprobs=0 and ${remove}` : remove;
  }
  const allowed = [keepEffort];
  if (rule.efforts.includes('none')) {
    allowed.push(topError ? `${useTop} with reasoning.effort=none` : 'reasoning.effort=none');
  }
  if (topError) {
    result.push(diagnostic(topError, '/top_logprobs', allowed, RESPONSES_CREATE));
  } else {
    const path = included ? '/include' : '/top_logprobs';
    result.push(diagnostic('requires_none_effort', path, allowed, rule.source));
  }
  return result;
}

// Skip defaults. Responses replaces top_p truncated to zero with the model default.
function samplingValue(value: unknown, field: string, maximum: number, chat: boolean) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { error: 'invalid_type', zeroTopP: false };
  }
  // The API truncates to 16 decimal places before checking the bounds.
  const zeroTopP = field === 'top_p' && Math.abs(value) < 1e-16;
  if (chat || field === 'temperature' ? value === 1 : zeroTopP) {
    return null;
  }
  const error = value <= -1e-16 || value > maximum ? 'out_of_range' : null;
  return { error, zeroTopP };
}

function checkSampling(
  settings: Record<string, unknown>,
  chat: boolean,
  restricted: string[],
  rule: SettingsRule,
): Diagnostic[] {
  const result: Diagnostic[] = [];
  const source = chat ? CHAT_CREATE : RESPONSES_CREATE;
  const correction = chat ? 'reasoning_effort=none' : 'reasoning.effort=none';
  for (const [field, maximum] of [
    ['temperature', 2],
    ['top_p', 1],
  ] as const) {
    if (!hasSetting(settings, field)) {
      continue;
    }
    const sample = samplingValue(settings[field], field, maximum, chat);
    if (!sample) {
      continue;
    }
    const { error, zeroTopP } = sample;
    const chatTopP = chat && field === 'top_p';
    const requiresNone = restricted.includes(field);
    // A value inside the numeric range can still require an unavailable effort.
    if ((chatTopP || error) && !rule.efforts.includes('none')) {
      result.push(diagnostic(error ?? 'unsupported_parameter', `/${field}`, ['omit field'], source));
    } else if (error || (zeroTopP && !requiresNone)) {
      let use = `use a JSON number from 0 to ${maximum}`;
      if (error === 'invalid_type') {
        use = 'use a JSON number';
      } else if (chatTopP) {
        use = 'use a positive JSON number up to 1, such as 0.5';
      }
      if (requiresNone) {
        use += ` with ${correction}`;
      }
      result.push(diagnostic(error ?? 'out_of_range', `/${field}`, ['omit field', use], source));
    } else if (requiresNone) {
      // Some Chat models reject top_p truncated to zero even at effort none.
      const change = zeroTopP ? `set top_p=0.5 with ${correction}` : correction;
      result.push(diagnostic('requires_none_effort', `/${field}`, ['omit field', change], rule.source));
    }
  }
  return result;
}

// Null cannot identify an endpoint, but the API receives explicit nulls in a request body.
function checkNullFields(settings: Record<string, unknown>, chat: boolean): Diagnostic[] {
  const fields = chat
    ? ['input', 'reasoning', 'reasoning_effort']
    : ['messages', 'reasoning_effort', 'logprobs'];
  return fields
    .filter(
      (field) => Object.prototype.propertyIsEnumerable.call(settings, field) && settings[field] === null,
    )
    .map((field) =>
      diagnostic('omit_null_field', `/${field}`, ['omit field'], chat ? CHAT_CREATE : RESPONSES_CREATE),
    );
}

// Match the fields JSON includes when choosing the endpoint and checking tools.
function setting(value: unknown, field: string) {
  return isRecord(value) ? (schemaField(value, field) ?? null) : null;
}

function functionToolPath(settings: Record<string, unknown>): string | null {
  const functions = setting(settings, 'functions');
  if (Array.isArray(functions) && functions.length > 0) {
    return '/functions';
  }
  const tools = setting(settings, 'tools');
  if (
    Array.isArray(tools) &&
    Array.prototype.some.call(tools, (tool: unknown) => setting(tool, 'type') === 'function')
  ) {
    return '/tools';
  }
  return null;
}

function effortAdvice(
  rule: SettingsRule,
  chat: boolean,
  explicit: unknown,
  settings: Record<string, unknown>,
) {
  const unverified = chat ? (rule.unverified_chat_efforts ?? []) : [];
  const toolPath =
    chat && setting(rule, 'chat_function_tools_require_none') === true ? functionToolPath(settings) : null;
  const effort = explicit ?? rule.default_effort;
  const path = chat ? '/reasoning_effort' : '/reasoning/effort';
  const allowed = rule.efforts.filter(
    (value) => !unverified.includes(value) && (!toolPath || value === 'none'),
  );
  const unsupported = effort !== undefined && (typeof effort !== 'string' || !rule.efforts.includes(effort));
  const result: Diagnostic[] = [];
  if (unsupported || (toolPath && allowed.length && effort !== 'none')) {
    result.push(diagnostic('unsupported_effort', path, allowed, rule.source));
  } else if (typeof explicit === 'string' && unverified.includes(explicit)) {
    result.push(diagnostic('unverified_effort', path, allowed, rule.source));
  }
  if (toolPath && !allowed.length) {
    result.push(diagnostic('unsupported_parameter', toolPath, [], rule.source));
  }
  return { effort, unsupported, result };
}

function checkEffort(
  rule: SettingsRule,
  settings: Record<string, unknown>,
  chatEffort: unknown,
  nested: unknown,
  chat: boolean,
): Diagnostic[] {
  if (nested !== null && !isRecord(nested)) {
    return [diagnostic('invalid_reasoning_shape', '/reasoning', ['object', 'null'], rule.source)];
  }
  const explicit = nested === null ? chatEffort : setting(nested, 'effort');
  const { effort, unsupported, result } = effortAdvice(rule, chat, explicit, settings);
  if (unsupported) {
    return result;
  }
  const reasoningEnabled = effort !== undefined && effort !== 'none';
  const restricted = reasoningEnabled ? (rule.none_only ?? []) : [];
  result.push(...checkSampling(settings, chat, restricted, rule));
  const penalty =
    chat && Object.prototype.propertyIsEnumerable.call(settings, 'presence_penalty')
      ? settings['presence_penalty']
      : null;
  if (typeof penalty === 'number' && Number.isFinite(penalty) && Math.abs(penalty) > 2) {
    result.push(diagnostic('out_of_range', '/presence_penalty', ['omit field'], CHAT_CREATE));
  }
  // Responses disallows log probabilities with reasoning even when sampling settings vary by model.
  result.push(
    ...(chat
      ? checkChatLogprobs(settings, restricted.includes('logprobs'), rule)
      : checkResponsesLogprobs(settings, reasoningEnabled || !rule.efforts.includes('none'), rule)),
    ...checkNullFields(settings, chat),
  );
  return result;
}

/**
 * Compare only the exact model and endpoint pairs in the shared example snapshot.
 * An unknown pair has no advice here. Only the API can determine support.
 */
export function checkSettings(model: unknown, settings: unknown): Diagnostic[] {
  const rule =
    typeof model === 'string' && Object.hasOwn(data.settings, model) ? data.settings[model] : undefined;
  const chatEffort = setting(settings, 'reasoning_effort');
  const chat = chatEffort !== null || setting(settings, 'messages') !== null;
  if (!rule || (chat && !rule.chat_effort)) {
    return [
      diagnostic('unknown_model_settings', '/model', [], 'https://developers.openai.com/api/docs/models'),
    ];
  }
  if (!isRecord(settings)) {
    return [diagnostic('invalid_settings_shape', '/settings', ['object'], rule.source)];
  }
  const nested = setting(settings, 'reasoning');
  const responses = nested !== null || setting(settings, 'input') !== null;
  if (chatEffort !== null && nested !== null) {
    return [
      diagnostic(
        'ambiguous_reasoning',
        '/reasoning_effort',
        ['Chat Completions uses reasoning_effort', 'Responses uses reasoning.effort'],
        rule.source,
      ),
    ];
  }
  if (chat && responses) {
    return [diagnostic('ambiguous_endpoint', '/settings', ['use fields for one API'], rule.source)];
  }
  if (!chat && !responses) {
    return [];
  }
  return checkEffort(rule, settings, chatEffort, nested, chat);
}

// Matching URLs or references with a regular expression can expose them through RegExp.input.
const lettersAndDigits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function isToken(value: string, alphabet: string): boolean {
  for (const char of value) {
    if (!alphabet.includes(char)) {
      return false;
    }
  }
  return value.length > 0;
}

function validImageDataURL(value: string): boolean {
  const marker = ';base64,';
  const separator = value.indexOf(marker);
  // A raw # starts a URL fragment, so exclude it from the MIME subtype.
  const subtypeChars = `${lettersAndDigits}!$%&'*+.^_\`{|}~-`;
  if (separator === -1 || !isToken(value.slice('data:image/'.length, separator), subtypeChars)) {
    return false;
  }
  const body = value.slice(separator + marker.length);
  if (body.length % 4 !== 0) {
    return false;
  }
  // Each padding character leaves two unused bits in the last Base64 symbol.
  const padding = Number(body.endsWith('=')) + Number(body.endsWith('=='));
  const encoded = body.slice(0, body.length - padding);
  const alphabet = `${lettersAndDigits}+/`;
  return isToken(encoded, alphabet) && alphabet.indexOf(encoded.slice(-1)) % 4 ** padding === 0;
}

function hasInvalidUrlCharacter(value: string): boolean {
  for (const char of value) {
    // Unlike Unicode White_Space, trim() includes U+FEFF and excludes U+0085.
    if (char <= ' ' || char === '\\' || char === '\u007F' || char === '\u0085') {
      return true;
    }
    if (char > '\u007F' && char !== '\uFEFF' && !char.trim()) {
      return true;
    }
  }
  return false;
}

export function checkImageUrl(value: unknown): Diagnostic[] {
  let valid = false;
  if (typeof value === 'string' && !hasInvalidUrlCharacter(value)) {
    // The API checks literal prefixes. A valid URL scheme can still need different casing.
    const prefixes = ['http://', 'https://', 'data:image/'];
    const lower = value.slice(0, 'data:image/'.length).toLowerCase();
    const prefix = prefixes.find((candidate) => lower.startsWith(candidate));
    if (prefix && !value.startsWith(prefix)) {
      return [diagnostic('image_url_prefix', '/image_url', prefixes, data.image_source)];
    }
    if (prefix === 'data:image/') {
      valid = validImageDataURL(value);
    } else if (prefix && !'/?#'.includes(value.charAt(prefix.length))) {
      try {
        const url = new URL(value);
        valid = !!url.hostname && url.port !== '0' && !url.username && !url.password;
      } catch {
        /* Return only a static diagnostic. */
      }
    }
  }
  return valid
    ? []
    : [
        diagnostic(
          'image_url_syntax',
          '/image_url',
          ['http:// or https:// without credentials', 'data:image/...;base64, with standard Base64 padding'],
          data.image_source,
        ),
      ];
}

/** Check image sources in one message's content array without echoing the input. */
export function checkImageContent(content: unknown): Diagnostic[] {
  if (!Array.isArray(content)) {
    return [];
  }
  const result: Diagnostic[] = [];
  // Allow one text part per image at the documented 1,500-image limit.
  const count = Math.min(content.length, 3000);
  for (let index = 0; index < count; index += 1) {
    const part: unknown = Object.hasOwn(content, index) ? content[index] : undefined;
    if (!isRecord(part) || !Object.hasOwn(part, 'type')) {
      continue;
    }
    const { type } = part;
    if (type !== 'image_url' && type !== 'input_image') {
      continue;
    }
    let url = Object.hasOwn(part, 'image_url') ? part['image_url'] : undefined;
    let path = `/content/${index}/image_url`;
    if (type === 'image_url') {
      // Check a legacy Chat URL string at its original path.
      if (typeof url !== 'string') {
        url = isRecord(url) && Object.hasOwn(url, 'url') ? url['url'] : undefined;
        path += '/url';
      }
    } else {
      const hasUrl = url !== null && url !== undefined;
      const hasFile = hasSetting(part, 'file_id');
      if (hasUrl === hasFile) {
        // Keep a specific URL problem and offer one complete correction per choice.
        const [warning] = hasUrl ? checkImageUrl(url) : [];
        if (warning) {
          result.push({
            ...warning,
            path,
            allowed: ['omit image_url and use a valid file_id', 'omit file_id and supply a valid image_url'],
          });
          continue;
        }
        result.push(
          diagnostic(
            'image_source_count',
            `/content/${index}`,
            ['provide exactly one non-null image_url or file_id'],
            RESPONSES_CREATE,
          ),
        );
        continue;
      }
      if (hasFile) {
        continue;
      }
    }
    for (const warning of checkImageUrl(url)) {
      result.push({ ...warning, path });
    }
  }
  if (count < content.length) {
    result.push(
      diagnostic('image_content_budget', '/content', ['check remaining parts separately'], data.image_source),
    );
  }
  return result;
}

interface SchemaEntry {
  node: unknown;
  path: string;
  parentType?: unknown;
  inUnion?: boolean;
  directBranch?: boolean;
}

interface Traversal {
  stack: (SchemaEntry | { leave: object })[];
  scheduled: number;
  unknownKeys: number;
  definitionNames?: Set<string>;
  truncated: boolean;
}

function enqueueMap(values: unknown, path: string, state: Traversal): string[] | undefined {
  if (!isRecord(values)) {
    return;
  }
  const keys: string[] = [];
  for (const key in values) {
    if (state.scheduled < 1000) {
      // Count each inspected key. Only serialized fields get a position.
      state.scheduled += 1;
      const child = schemaField(values, key);
      if (child === undefined) {
        continue;
      }
      state.stack.push({ node: child, path: `${path}/@${keys.length}` });
      keys.push(key);
    } else {
      state.truncated = true;
      return;
    }
  }
  return keys;
}

function lintObject(
  s: Record<string, unknown>,
  path: string,
  result: Diagnostic[],
  inUnion: boolean,
  state: Traversal,
): void {
  const issue = (code: string, field: string, allowed: unknown[]) =>
    result.push(diagnostic(code, `${path}/${field}`, allowed, data.schema_source));
  const additional = schemaField(s, 'additionalProperties');
  if (additional !== false) {
    issue('schema_additional_properties', 'additionalProperties', [false]);
  }
  const props = schemaField(s, 'properties');
  const keys = enqueueMap(props, `${path}/properties`, state);
  const raw = schemaField(s, 'required');
  const required = raw === undefined ? [] : raw;
  if (!Array.isArray(required)) {
    issue('schema_required', 'required', ['all property names']);
    return;
  }
  if (required.length > 1000) {
    state.truncated = true;
    return;
  }
  const names = new Set(required.filter((x) => typeof x === 'string'));
  if (names.size !== required.length) {
    issue('schema_required', 'required', ['all property names']);
    return;
  }
  if (!isRecord(props)) {
    if (props !== undefined || !inUnion) {
      issue('schema_properties', 'properties', ['object']);
    }
    return;
  }
  if (keys && (keys.length !== names.size || keys.some((key) => !names.has(key)))) {
    issue('schema_required', 'required', ['all property names']);
  }
}

// A custom serializer can replace the value. Do not invoke it or its getter.
function hasSerializer(value: Record<string, unknown> | readonly unknown[]): boolean {
  if (!('toJSON' in value)) {
    return false;
  }
  const field = Object.getOwnPropertyDescriptor(value, 'toJSON');
  return !field || !('value' in field) || typeof field.value === 'function';
}

// A typed or literal wrapper can satisfy a union through just one branch.
function directAnyOf(s: Record<string, unknown>, path: string, kind: unknown): boolean {
  return (
    (kind === undefined || kind === null) &&
    !path.includes('/anyOf/') &&
    schemaField(s, 'const') === undefined
  );
}

function enqueueChildren(
  s: Record<string, unknown>,
  path: string,
  state: Traversal,
  context: { kind: unknown; object: boolean; array: boolean; branch: boolean },
): void {
  for (const keyword of ['items', 'additionalProperties']) {
    const enabled = keyword === 'items' ? context.array : context.object;
    const child = enabled ? schemaField(s, keyword) : undefined;
    if (isRecord(child)) {
      if (state.scheduled >= 1000) {
        state.truncated = true;
        break;
      }
      state.stack.push({
        node: child,
        path: `${path}/${keyword}`,
        inUnion: context.branch || keyword === 'additionalProperties',
      });
      state.scheduled += 1;
    }
  }
  for (const keyword of ['anyOf', 'allOf', 'oneOf', 'prefixItems']) {
    if (keyword === 'prefixItems' && !context.array) {
      continue;
    }
    const values = schemaField(s, keyword);
    if (Array.isArray(values)) {
      const count = Math.min(values.length, 1000 - state.scheduled);
      if (count < values.length) {
        state.truncated = true;
      }
      const directBranch =
        keyword === 'anyOf' &&
        !context.branch &&
        directAnyOf(s, path, context.kind) &&
        !hasSerializer(values);
      for (let index = 0; index < count; index += 1) {
        state.stack.push({
          node: values[index],
          directBranch,
          path: `${path}/${keyword}/${index}`,
          parentType: keyword === 'anyOf' ? context.kind : undefined,
          inUnion: keyword === 'anyOf' || (keyword === 'prefixItems' && context.branch),
        });
      }
      state.scheduled += count;
    }
  }
}

const schemaFields = ['properties', 'required', 'additionalProperties', 'items', 'prefixItems'];
const schemaAlternatives = ['anyOf', '$ref', 'const', 'enum', 'oneOf', 'allOf', 'not'];
const annotations = [
  'title',
  'description',
  'default',
  'examples',
  'readOnly',
  'writeOnly',
  'deprecated',
  '$comment',
];
const untypedFields = new Set([...schemaFields, ...schemaAlternatives, 'type', ...annotations]);

function hasUnknownSchemaField(s: Record<string, unknown>, state: Traversal): boolean {
  if (state.unknownKeys > 1000) {
    return true;
  }
  for (const key in s) {
    if (untypedFields.has(key)) {
      continue;
    }
    state.unknownKeys += 1;
    if (state.unknownKeys > 1000) {
      state.truncated = true;
      return true;
    }
    // A future keyword can define a schema. Avoid invoking unknown getters.
    const field = Object.getOwnPropertyDescriptor(s, key);
    if (field && (field.get || !omittedSchemaValue(field.value))) {
      return true;
    }
  }
  return false;
}

function structuredLiteral(value: unknown): boolean {
  if (Array.isArray(value)) {
    return !hasSerializer(value);
  }
  if (!isRecord(value) || hasSerializer(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function singleStructuredChoice(choices: unknown): boolean {
  return (
    Array.isArray(choices) &&
    choices.length === 1 &&
    !hasSerializer(choices) &&
    structuredLiteral(Object.getOwnPropertyDescriptor(choices, '0')?.value)
  );
}

type SchemaIssue = (code: string, field: string, allowed: unknown[]) => void;

// Enums and typed constants can satisfy a composition through a single branch.
// Check only unambiguous shapes without scanning literal values.
function lintAlternatives(
  s: Record<string, unknown>,
  path: string,
  kind: unknown,
  state: Traversal,
  issue: SchemaIssue,
): boolean {
  const check = !path.includes('/anyOf/') && schemaField(s, 'anyOf') === undefined;
  const choices = schemaField(s, 'enum');
  if (choices !== undefined) {
    if (check && singleStructuredChoice(choices)) {
      issue('schema_literal', 'enum', ['use a scalar or describe the structure explicitly']);
    }
    return true;
  }
  const literal = schemaField(s, 'const');
  if (literal === undefined) {
    if (check) {
      for (const key of ['oneOf', 'not']) {
        if (schemaField(s, key) !== undefined) {
          issue('schema_composition', key, [`express the same constraints without ${key}`]);
        }
      }
    }
    return false;
  }
  if (check && structuredLiteral(literal)) {
    issue('schema_literal', 'const', ['use a scalar or describe the structure explicitly']);
  } else if (
    check &&
    path !== '/schema' &&
    kind === undefined &&
    !['oneOf', 'allOf', 'not'].some((key) => schemaField(s, key) !== undefined) &&
    !hasUnknownSchemaField(s, state)
  ) {
    issue('schema_missing_type', 'type', ['set the intended schema type']);
  }
  return kind !== undefined && kind !== null;
}

function lintReference(
  s: Record<string, unknown>,
  ref: unknown,
  path: string,
  state: Traversal,
  issue: SchemaIssue,
): void {
  if (typeof ref !== 'string' || !ref.startsWith('#')) {
    return;
  }
  if ([...schemaFields, 'type', 'anyOf', 'oneOf', 'allOf'].some((key) => schemaField(s, key) !== undefined)) {
    issue('schema_ref_siblings', '$ref', ['use a standalone $ref or inline the schema']);
    return;
  }
  const prefix = ['#/$defs/', '#/definitions/'].find((candidate) => ref.startsWith(candidate));
  if (!prefix || !state.definitionNames) {
    return;
  }
  const target = ref.slice(prefix.length);
  if (target.length > 256 || !isToken(target, `${lettersAndDigits}_.-`)) {
    return;
  }
  if (!state.definitionNames.has(target)) {
    issue('schema_missing_definition', '$ref', ['define the target in the active root map']);
  } else if (
    path === '/schema' &&
    ['$defs', 'definitions'].every((key) => {
      const field = Object.getOwnPropertyDescriptor(s, key);
      return field?.enumerable && !omittedSchemaValue(field.value);
    })
  ) {
    issue('schema_ref_siblings', '$ref', ['keep only the active root definition map']);
  }
}

function lintLeaf(
  s: Record<string, unknown>,
  entry: SchemaEntry,
  kind: unknown,
  plain: boolean,
  state: Traversal,
  issue: SchemaIssue,
): boolean {
  const { path } = entry;
  const ref = schemaField(s, '$ref');
  if (ref !== undefined) {
    // Only standalone references in direct, untyped anyOf branches are unambiguous.
    if (path.includes('/anyOf/')) {
      if (!entry.directBranch) {
        return true;
      }
      for (const key in s) {
        if (key !== '$ref') {
          return true;
        }
      }
    }
    lintReference(s, ref, path, state, issue);
    return true;
  }
  if (lintAlternatives(s, path, kind, state, issue)) {
    return true;
  }
  if (plain && path !== '/schema' && kind === undefined) {
    if (hasUnknownSchemaField(s, state)) {
      return true;
    }
    issue('schema_missing_type', 'type', ['set the intended schema type']);
    return true;
  }
  return false;
}

function enqueueDefinitions(s: Record<string, unknown>, state: Traversal): void {
  if (!('$defs' in s) && !('definitions' in s)) {
    state.definitionNames = new Set();
    return;
  }
  // Both reference spellings use $defs when the root provides it.
  const defs = schemaField(s, '$defs');
  const keyword = defs === undefined ? 'definitions' : '$defs';
  const map = defs === undefined ? schemaField(s, 'definitions') : defs;
  const keys = enqueueMap(map, `/schema/${keyword}`, state);
  if (keys && isRecord(map) && !hasSerializer(map)) {
    state.definitionNames = new Set(keys);
  }
}

function lintConstraints(
  s: Record<string, unknown>,
  entry: SchemaEntry,
  types: unknown[],
  issue: SchemaIssue,
): void {
  if (
    entry.path === '/schema' ||
    (!entry.directBranch && entry.path.includes('/anyOf/')) ||
    hasSerializer(types)
  ) {
    return;
  }
  const format = Object.getOwnPropertyDescriptor(s, 'format');
  if (format?.enumerable && format.value === 'uri' && types.includes('string')) {
    issue('schema_uri_format', 'format', [
      'omit format and check the returned string against your URI rules before use',
    ]);
  }
  const unique = Object.getOwnPropertyDescriptor(s, 'uniqueItems');
  if (unique?.enumerable && unique.value === true && types.includes('array')) {
    issue('schema_unique_items', 'uniqueItems', [
      'omit uniqueItems and check for duplicates before using the array or converting it to a set',
    ]);
  }
}

function lintNode(
  s: Record<string, unknown>,
  entry: SchemaEntry,
  kind: unknown,
  state: Traversal,
  result: Diagnostic[],
): void {
  const { path, inUnion } = entry;
  const issue = (code: string, field: string, allowed: unknown[]) =>
    result.push(diagnostic(code, `${path}/${field}`, allowed, data.schema_source));
  const root = path === '/schema';
  const types = Array.isArray(kind) ? kind : [kind];
  if (root && schemaField(s, '$ref') === undefined && (types.length !== 1 || types[0] !== 'object')) {
    issue('schema_root_type', 'type', ['object']);
  }
  if (root && schemaField(s, 'anyOf') !== undefined) {
    issue('schema_root_union', 'anyOf', ['omit anyOf at root']);
  }
  if (types.length > 1000) {
    state.truncated = true;
  }
  // anyOf branches inherit the wrapper type. Array items stay in the branch.
  // Named properties start a separate schema.
  const plain = types.length <= 1000 && !schemaAlternatives.some((key) => schemaField(s, key) !== undefined);
  const object = plain && types.includes('object');
  const array = plain && !root && types.includes('array');
  const branch = inUnion || types.length > 1;
  if (object) {
    lintObject(s, path, result, branch, state);
  }
  if (root) {
    enqueueDefinitions(s, state);
  }
  if (lintLeaf(s, entry, kind, plain, state, issue)) {
    return;
  }
  if (plain) {
    lintConstraints(s, entry, types, issue);
  }
  if (array && !isRecord(schemaField(s, 'items'))) {
    issue('schema_items', 'items', ['object schema']);
  }
  enqueueChildren(s, path, state, { kind, object, array, branch });
}

export function lintSchema(schema: unknown): Diagnostic[] {
  const result: Diagnostic[] = [];
  const state: Traversal = {
    stack: [{ node: schema, path: '/schema' }],
    scheduled: 1,
    unknownKeys: 0,
    truncated: false,
  };
  const active = new Set<object>();
  while (state.stack.length) {
    const entry = state.stack.pop();
    if (!entry) {
      break;
    }
    // Remove ancestors on exit so shared schemas can inherit different types.
    if ('leave' in entry) {
      active.delete(entry.leave);
      continue;
    }
    const { node, path, parentType } = entry;
    if (!isRecord(node) || active.has(node) || hasSerializer(node)) {
      continue;
    }
    active.add(node);
    state.stack.push({ leave: node });
    if ((entry.directBranch || !path.includes('/anyOf/')) && schemaField(node, 'allOf') !== undefined) {
      result.push(
        diagnostic(
          'schema_all_of',
          `${path}/allOf`,
          ['express the same constraints without allOf'],
          data.schema_source,
        ),
      );
    }
    const kind = schemaField(node, 'type');
    lintNode(node, entry, kind === undefined ? parentType : kind, state, result);
  }
  if (state.truncated) {
    result.push(
      diagnostic('schema_lint_budget', '/schema', ['review remaining schema privately'], data.schema_source),
    );
  }
  if (!isRecord(schema)) {
    result.push(diagnostic('schema_object', '/schema', ['object schema'], data.schema_source));
  }
  return result;
}
