import { OpenAIError } from '../error';
import { buildHeaders } from '../internal/headers';
import { FallbackEncoder, observeJSONRequestBody, type RequestOptions } from '../internal/request-options';
import { decodeUTF8 } from '../internal/utils/bytes';
import { hasOwn, isObj, safeJSON } from '../internal/utils/values';
import type { ChatCompletionTool } from '../resources/chat/completions';
import type {
  FunctionTool,
  IncrementalToolUpdate,
  NamespaceTool,
  ParsedContent,
  ParsedResponse,
  ParsedResponseFunctionToolCall,
  ParsedResponseOutputItem,
  ReplaceToolUpdate,
  ReplayTool,
  Response,
  ResponseCreateParamsBase,
  ResponseCreateParamsNonStreaming,
  ResponseFormatTextJSONSchemaConfig,
  ResponseFunctionToolCall,
  ResponseInputItem,
  ResponseTextConfig,
  Tool,
  ToolDefinition,
  ToolReference,
} from '../resources/responses/responses';
import { isParseableResponseFormat, parseResponseFormatContent } from '../lib/parser';
import type { AutoParseableTextFormat } from '../lib/parser';

/** Response tools, a compatible chat completion tool, or no tools. */
export type ParseableToolsParams = Tool[] | ChatCompletionTool | null;

/** Response-creation parameters that may include tools recognized by parsing helpers. */
export type ResponseCreateParamsWithTools = ResponseCreateParamsBase & {
  /** Tools available to the model while producing the response. */
  tools?: ParseableToolsParams;
} & ResponseParsingInput;

/** Include tuples so inline input histories retain their order for parser inference. */
export type ResponseParsingInput = {
  input?: ResponseCreateParamsBase['input'] | [ResponseInputItem, ...ResponseInputItem[]];
};

/** Local parser settings for Responses helpers, alongside ordinary request options. */
export type ResponseParseOptions = RequestOptions & {
  /** Parse with this format without sending it to the API. Pass null to leave output text unparsed. */
  parseAs?: ResponseFormatTextJSONSchemaConfig | null | undefined;
};

/** Request fields that can select a plain-text or structured Responses API output format. */
type TextConfigParams = {
  /** Optional text output configuration, including its structured JSON format. */
  text?: ResponseTextConfig;
  input?: ResponseCreateParamsBase['input'];
};

/** Infers parsed output for each member of a possibly optional text-format union. */
type ParsedTextFormat<Format> = [Format] extends [never]
  ? null
  : Format extends AutoParseableTextFormat<infer ParsedT>
    ? ParsedT
    : Format extends ResponseFormatTextJSONSchemaConfig
      ? unknown
      : null;

type UpdatedContent<Item> = Item extends { type: 'configuration_update'; text?: infer Text }
  ? NonNullable<Text> extends { format: infer Format }
    ? ParsedTextFormat<Format>
    : never
  : never;

// Track possible later formats. For very long tuples, use the remaining union before hitting
// TypeScript's instantiation limit.
type ParsedHistory<Input, Fallback, Later = never, Seen extends 0[] = []> = [Input] extends [never]
  ? Fallback | Later
  : Input extends readonly [...infer Earlier, infer Last]
    ? Last extends { type: 'configuration_update'; text: { format: infer Format } }
      ? ParsedTextFormat<Format> | Later
      : Seen['length'] extends 256
        ? Fallback | Later | UpdatedContent<Input[number]>
        : ParsedHistory<Earlier, Fallback, Later | UpdatedContent<Last>, [...Seen, 0]>
    : Input extends readonly (infer Item)[]
      ? Fallback | Later | UpdatedContent<Item>
      : Fallback | Later;

type ParsedOverride<Format, Fallback> = Format extends undefined ? Fallback : ParsedTextFormat<Format>;

/** An explicit local parser takes precedence over the request's inferred output type. */
export type ParsedWithOptions<Options extends ResponseParseOptions, Fallback> = Options extends unknown
  ? 'parseAs' extends keyof Options
    ? ParsedOverride<Options['parseAs'], Fallback>
    : Fallback
  : never;

// A spread create request has an optional, fully widened input. It carries no specific
// update, so preserve its explicit top-level parser. A supplied history can refine it.
type ParsingHistory<Params extends TextConfigParams> = Params extends { input: infer Input }
  ? Input
  : ResponseCreateParamsBase['input'] extends Params['input']
    ? never
    : Params['input'];

/**
 * Resolves the type of `output_parsed` / `content[].parsed` for the given params.
 *
 * This must stay in sync with `isParseableResponseFormat()` and
 * `parseResponseFormatContent()`: formats built by an SDK helper carry their parsed
 * type in the brand, while a raw `{ type: 'json_schema' }` format is parsed with
 * `JSON.parse()` and so can only be described as `unknown`.
 */
export type ExtractParsedContentFromParams<Params extends TextConfigParams> = ParsedHistory<
  ParsingHistory<Params>,
  ParsedTextFormat<NonNullable<Params['text']>['format']>
>;

/** Only the discriminator is required to select the parser carried by a format object. */
export type ResponseParserTextFormat = { readonly type: string } | null;

function isTextFormat(value: unknown): value is NonNullable<ResponseParserTextFormat> {
  return isObj(value) && typeof value['type'] === 'string';
}

/** Select the last visible update to the text format, independently of reasoning updates. */
function effectiveTextFormat(
  { body }: RequestOptions,
  parseAs?: ResponseParseOptions['parseAs'],
): ResponseParserTextFormat {
  if (parseAs === null || !isObj(body)) {
    return parseAs ?? null;
  }
  const { input } = body;
  if (Array.isArray(input)) {
    for (let index = input.length - 1; index >= 0; index -= 1) {
      const item: unknown = input[index];
      if (!isObj(item) || item['type'] !== 'configuration_update') {
        continue;
      }
      const { text } = item;
      if (!isObj(text)) {
        continue;
      }
      const { format } = text;
      if (!isTextFormat(format)) {
        continue;
      }
      if (format.type === 'text' && parseAs !== undefined) {
        throw new OpenAIError('Cannot use parseAs with a plain-text format update.');
      }
      return parseAs ?? format;
    }
  }
  const { text } = body;
  const format = isObj(text) ? text['format'] : null;
  return parseAs ?? (isTextFormat(format) ? format : null);
}

// The text selector already travels from the request serializer to both completion paths.
// Carry the tool selection on that same per-attempt object without changing its public type.
const capturedTools = Symbol('response function parsers');

type FunctionInput = TextConfigParams & { tools?: ParseableToolsParams | undefined };

function hasSerializer(
  item: ResponseInputItem,
): item is ResponseInputItem & { toJSON(key: string): ResponseInputItem | null } {
  return 'toJSON' in item && typeof item.toJSON === 'function';
}

// Project the local history once without reading messages. Keep text separate
// so unrelated configuration edits cannot invalidate a prepared tool parser.
function parserHistory({ tools, input, text }: FunctionInput) {
  const changes: ResponseInputItem[] = [];
  const formats: ResponseInputItem[] = [];
  if (Array.isArray(input)) {
    for (const [index, original] of input.entries()) {
      const item = hasSerializer(original) ? original.toJSON(String(index)) : original;
      if (!item) {
        continue;
      }
      const { type } = item;
      if (type === 'configuration_update') {
        const { tools: update, text: format } = item;
        if (update) {
          changes.push({ type, tools: update });
        }
        if (format) {
          formats.push({ type, text: format });
        }
      } else if (type === 'additional_tools' && item.role === 'developer') {
        changes.push({ type, role: 'developer', tools: item.tools });
      }
    }
  }
  return { functions: { tools, input: changes }, format: { text, input: formats } };
}

function isJSONObjectText(value: RequestOptions['body']): value is string {
  return typeof value === 'string' && value.trimStart().startsWith('{');
}

// Signing hooks may send JSON directly. Never consume a request stream or
// mistake an opaque body for a request that explicitly cleared its tools.
async function preparedJSON(body: RequestOptions['body']): Promise<ResponseCreateParamsBase | undefined> {
  let raw = body;
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    raw = await body.text();
  } else if (ArrayBuffer.isView(body)) {
    raw = decodeUTF8(new Uint8Array(body.buffer, body.byteOffset, body.byteLength));
  } else if (body instanceof ArrayBuffer) {
    raw = decodeUTF8(new Uint8Array(body));
  }
  if (!isJSONObjectText(raw)) {
    return;
  }
  const decoded: unknown = safeJSON(raw);
  return isObj(decoded) ? decoded : undefined;
}

function toolHistory(body: FunctionInput) {
  return JSON.stringify(parserHistory(body).functions);
}

/** Strip local options and capture the parsers selected by each prepared request. */
export function resolveResponseParseOptions(params: TextConfigParams, options?: ResponseParseOptions) {
  const parseAs = options && hasOwn(options, 'parseAs') ? options.parseAs : undefined;
  const replay = 'response_id' in params ? parserHistory(params) : undefined;
  // Reject a visible plain-text reset before making the request.
  if (parseAs != null) {
    effectiveTextFormat({ body: replay?.format ?? params }, parseAs);
  }
  const requestOptions: ResponseParseOptions = { ...options };
  delete requestOptions.parseAs;
  function select(prepared: RequestOptions, functions?: FunctionScopes) {
    const format = effectiveTextFormat(prepared, parseAs);
    return {
      type: format?.type ?? 'text',
      $brand: format && '$brand' in format ? format.$brand : undefined,
      $parseRaw: format && '$parseRaw' in format ? format.$parseRaw : undefined,
      [capturedTools]: functions ?? activeFunctions(isObj(prepared.body) ? prepared.body : {}),
    };
  }
  if (replay) {
    // A resumed stream has no POST body. Run the same observer over just
    // the tool history so nested toJSON methods and local parsers both apply.
    const history = replay.functions;
    let functions: FunctionScopes | undefined;
    observeFunctionTools(history, history, (selected) => {
      functions = selected;
    });
    FallbackEncoder({ body: history, headers: buildHeaders([]) });
    const format = select({ body: replay.format }, functions);
    return { getTextFormat: (_prepared: RequestOptions): ResponseParserTextFormat => format, requestOptions };
  }
  // A preparation hook can replace input or tools on the original request.
  // Keep the declarations for matching copies without invoking request getters.
  const original: FunctionInput = {
    input: Object.getOwnPropertyDescriptor(params, 'input')?.value,
    tools: Object.getOwnPropertyDescriptor(params, 'tools')?.value,
  };
  let captured: ReturnType<typeof select> | undefined;
  let serialized: { functions: FunctionScopes; declarations: FunctionInput } | undefined;
  let encoded: RequestOptions['body'];
  requestOptions.__metadata = {
    ...options?.__metadata,
    observeResponseParser(body: ResponseCreateParamsBase) {
      serialized = undefined;
      observeFunctionTools(body, original, (functions, declarations) => {
        serialized = { functions, declarations };
      });
    },
    captureResponseParser(prepared: RequestOptions, body: RequestOptions['body']) {
      encoded = body;
      captured = select(prepared, serialized?.functions ?? activeFunctions(params));
    },
    async finalizeResponseParser(body: RequestOptions['body']) {
      // Only decode when the normal serializer was skipped or a hook replaced its output.
      if (!serialized || body !== encoded) {
        const wire = await preparedJSON(body);
        const previous = serialized && wire ? await preparedJSON(encoded) : undefined;
        if (wire && (!previous || toolHistory(wire) !== toolHistory(previous))) {
          if (serialized && previous) {
            useEncodedToolFields(serialized.declarations, previous);
          }
          // Match against what prepareOptions actually sent, including parsers
          // it introduced. A later replacement must still select its own parser.
          const functions = activeFunctions(wire, serialized?.declarations ?? original);
          if (captured) {
            captured[capturedTools] = functions;
          } else {
            captured = select({ body: params }, functions);
          }
        }
      }
      encoded = undefined;
      serialized = undefined;
    },
  };
  return {
    // Custom transports can skip request serialization.
    getTextFormat: (prepared: RequestOptions): ResponseParserTextFormat => captured ?? select(prepared),
    requestOptions,
  };
}

/**
 * Adds parsed-output fields to a response, invoking parsers only when its request
 * includes an auto-parseable text format or strict function tool.
 */
export function maybeParseResponse<
  Params extends ResponseCreateParamsBase | null,
  ParsedT = Params extends null ? null : ExtractParsedContentFromParams<NonNullable<Params>>,
>(
  response: Response,
  params: Params,
  format = params && effectiveTextFormat({ body: params }),
): ParsedResponse<ParsedT> {
  if (!params || !hasAutoParseableInput(params, format)) {
    const parsed = {
      ...response,
      output_parsed: null,
      output: response.output.map((item) => {
        if (item.type === 'function_call') {
          return {
            ...item,
            parsed_arguments: null,
          };
        }

        if (item.type === 'message') {
          return {
            ...item,
            content: item.content.map((content) => ({
              ...content,
              parsed: null,
            })),
          };
        }
        return item;
      }),
    };

    if (needsOutputText(response, parsed)) {
      // SAFETY: The copy retains every response field and only adds parsed metadata; addOutputText accepts that original response structure.
      addOutputText(parsed as Response);
    }

    return parsed;
  }

  return parseResponse(response, params, format);
}

/**
 * Parses completed response text and strict function-tool arguments, matching
 * namespaced functions by both namespace and name.
 *
 * Incomplete responses and messages with an explicit non-final phase stay unparsed.
 * `output_parsed` returns the first successfully parsed output-text item.
 */
export function parseResponse<
  Params extends ResponseCreateParamsBase,
  ParsedT = ExtractParsedContentFromParams<Params>,
>(
  response: Response,
  params: Params,
  format = effectiveTextFormat({ body: params }),
): ParsedResponse<ParsedT> {
  const shouldParse = !response.status || response.status === 'completed';
  let functions: FunctionScopes | undefined;
  const output: ParsedResponseOutputItem<ParsedT>[] = response.output.map(
    (item): ParsedResponseOutputItem<ParsedT> => {
      if (item.type === 'function_call') {
        return shouldParse
          ? parseToolCall((functions ??= selectedFunctions(params, format)), item)
          : { ...item, parsed_arguments: null };
      }
      if (item.type === 'message') {
        const content: ParsedContent<ParsedT>[] = item.content.map((content) => {
          if (content.type === 'output_text') {
            return {
              ...content,
              parsed:
                shouldParse && (item.phase == null || item.phase === 'final_answer')
                  ? parseResponseFormatContent<ParsedT>(format, content.text)
                  : null,
            };
          }

          return content;
        });

        return {
          ...item,
          content,
        };
      }

      return item;
    },
  );

  const parsed: Omit<ParsedResponse<ParsedT>, 'output_parsed'> = { ...response, output };
  if (needsOutputText(response, parsed)) {
    addOutputText(parsed);
  }

  Object.defineProperty(parsed, 'output_parsed', {
    enumerable: true,
    get() {
      for (const output of parsed.output) {
        if (output.type !== 'message') {
          continue;
        }

        for (const content of output.content) {
          if (content.type === 'output_text' && content.parsed !== null) {
            return content.parsed;
          }
        }
      }

      return null;
    },
  });

  // SAFETY: The output_parsed getter was installed immediately above and returns the first parsed content or null.
  return parsed as ParsedResponse<ParsedT>;
}

/** Returns whether the request includes an auto-parseable text format or strict function tool. */
export function hasAutoParseableInput(
  params: ResponseCreateParamsWithTools,
  format = effectiveTextFormat({ body: params }),
): boolean {
  if (isParseableResponseFormat(format)) {
    return true;
  }

  for (const scope of selectedFunctions(params, format).values()) {
    for (const tool of scope.values()) {
      if (isAutoParsableTool(tool) || tool.strict === true) {
        return true;
      }
    }
  }
  return false;
}

/** Type-level details used to infer a Responses API function tool's parser and callback. */
type ToolOptions = {
  /** Model-visible function name used to match generated tool calls. */
  name: string;
  /** Parsed argument value accepted by the optional execution callback. */
  arguments: any;
  /** Optional callback metadata associated with the parsed function tool. */
  function?: ((args: any) => any) | undefined;
};

/** A Responses API function tool with an argument parser and optional executable callback. */
export type AutoParseableResponseTool<
  OptionsT extends ToolOptions,
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- This public conditional type detects any callable callback without constraining its return type.
  HasFunction = OptionsT['function'] extends (...args: never[]) => unknown ? true : false,
> = FunctionTool & {
  /** Type-only marker for parsed tool arguments; this property does not exist at runtime. */
  __arguments: OptionsT['arguments']; // type-level only
  /** Type-only marker for the function name; this property does not exist at runtime. */
  __name: OptionsT['name']; // type-level only

  /** Non-enumerable SDK marker identifying a tool with an attached argument parser. */
  $brand: 'auto-parseable-tool';
  /** Optional callback available to helpers that execute parsed function tools. */
  $callback: ((args: OptionsT['arguments']) => any) | undefined;
  /** Parses the raw JSON argument string into the function's typed argument value. */
  $parseRaw(args: string): OptionsT['arguments'];
};

/** Copies a Responses API function tool and attaches non-enumerable parser and callback metadata. */
export function makeParseableResponseTool<OptionsT extends ToolOptions>(
  tool: FunctionTool,
  {
    parser,
    callback,
  }: {
    /** Converts the raw JSON argument string into the function's typed argument value. */
    parser: (content: string) => OptionsT['arguments'];
    /** Optional callback available to helpers that execute the parsed function. */
    callback: ((args: OptionsT['arguments']) => any) | undefined;
  },
): AutoParseableResponseTool<OptionsT> {
  const obj = { ...tool };

  Object.defineProperties(obj, {
    $brand: {
      value: 'auto-parseable-tool',
      enumerable: false,
    },
    $parseRaw: {
      value: parser,
      enumerable: false,
    },
    $callback: {
      value: callback,
      enumerable: false,
    },
  });

  // SAFETY: The non-enumerable parser brand and callbacks were installed on this copied tool immediately above.
  return obj as AutoParseableResponseTool<OptionsT>;
}

/** Returns whether a Responses API tool carries the SDK's argument-parser marker. */
export function isAutoParsableTool(tool: any): tool is AutoParseableResponseTool<any> {
  return tool?.['$brand'] === 'auto-parseable-tool';
}

type SerializedToolFields = {
  [key: string]:
    | string
    | boolean
    | SerializedToolFields
    | SerializedToolFields[]
    | NamespaceTool.Function['parameters']
    | AutoParseableResponseTool<ToolOptions>['$parseRaw'];
};

const toolLists = new Set(['tools', 'input', 'add', 'remove', 'replace']);
const toolObjects = new Set(['tools', 'definition', 'reference']);

function isToolField(
  key: string,
  value: unknown,
): value is string | boolean | NamespaceTool.Function['parameters'] {
  if (value === null) {
    return ['strict', 'parameters', 'description', 'allowed_callers', 'output_schema'].includes(key);
  }
  if (key === 'parameters' || key === 'output_schema') {
    return isObj(value);
  }
  if (key === 'allowed_callers') {
    return Array.isArray(value);
  }
  if (key === 'strict' || key === 'defer_loading' || key === 'async') {
    return typeof value === 'boolean';
  }
  return (
    (key === 'type' || key === 'name' || key === 'namespace' || key === 'role' || key === 'description') &&
    typeof value === 'string'
  );
}

// Remember the source of each snapshot. A tool can appear in several places,
// and the same parser callback can depend on different receivers.
const originalTool = Symbol('original function tool');
type LocalTool = NonNullable<ReturnType<typeof localTool>> & { [originalTool]?: object };

function parserIdentity(tool: LocalTool) {
  return isAutoParsableTool(tool) ? (tool[originalTool] ?? tool) : undefined;
}

// Follow the serializer's values after toJSON. Keep schema references only
// while checking whether a copied declaration still matches its local parser.
function observeFunctionTools(
  body: FunctionInput,
  original: FunctionInput,
  capture: (functions: FunctionScopes, declarations: FunctionInput) => void,
) {
  const request: SerializedToolFields = {};
  const frames = new WeakMap<object, SerializedToolFields | SerializedToolFields[]>();
  let started = false;
  const stop = observeJSONRequestBody(body, {
    value(holder, key, value) {
      if (!started) {
        started = true;
        if (isObj(value)) {
          frames.set(value, request);
        }
        return;
      }
      const parent = frames.get(holder);
      if (!parent) {
        return;
      }
      if (Array.isArray(parent)) {
        if (isObj(value)) {
          const item = {};
          frames.set(value, item);
          parent.push(item);
        }
        return;
      }
      if (parent === request && ((key !== 'input' && key !== 'tools') || !Array.isArray(value))) {
        return;
      }
      if (toolLists.has(key) && Array.isArray(value)) {
        const items: SerializedToolFields[] = [];
        frames.set(value, items);
        parent[key] = items;
      } else if (toolObjects.has(key) && isObj(value)) {
        const item = {};
        frames.set(value, item);
        parent[key] = item;
      } else if (isToolField(key, value)) {
        parent[key] = value;
        if (key === 'type' && value === 'function') {
          Object.assign(parent, { [originalTool]: holder });
          if (isAutoParsableTool(holder)) {
            parent['$brand'] = holder.$brand;
            parent['$parseRaw'] = holder.$parseRaw.bind(holder);
          }
        }
      }
    },
    complete() {
      stop();
      capture(activeFunctions(request, original), request);
    },
  });
  // Serialization is synchronous. Also detach if it throws or the transport uses an opaque body.
  queueMicrotask(stop);
}

type FunctionScope = Map<string, NamespaceTool.Function>;
type FunctionScopes = Map<string | undefined, FunctionScope>;

function selectedFunctions(
  params: ResponseCreateParamsBase,
  format: (ResponseParserTextFormat & { [capturedTools]?: FunctionScopes }) | null,
): FunctionScopes {
  return format?.[capturedTools] ?? activeFunctions(params);
}

// A spread or structured clone drops the non-enumerable Zod callback. Only
// recover it from the same declaration, never from another same-name update.
function localTool(body: RequestOptions['body'], ...path: PropertyKey[]) {
  let source = body;
  for (const key of path) {
    if (source == null) {
      return;
    }
    source = Object.getOwnPropertyDescriptor(source, key)?.value;
  }
  return isObj(source) ? source : undefined;
}

// A hook can insert entries into any tool list. Read stored declarations
// without running request getters again. References have no local parser.
function* localDeclarations(
  tools: ParseableToolsParams | NamespaceTool['tools'] | ReplaceToolUpdate['replace'] | undefined,
  wrapped = false,
) {
  if (!Array.isArray(tools)) {
    return;
  }
  for (let i = 0; i < tools.length; i += 1) {
    const tool = wrapped ? localTool(tools, i, 'definition') : localTool(tools, i);
    const type = tool && Object.getOwnPropertyDescriptor(tool, 'type')?.value;
    const name = tool && Object.getOwnPropertyDescriptor(tool, 'name')?.value;
    if (tool && (type === 'function' || type === 'namespace') && isToolField('name', name)) {
      yield { key: `${type}:${name}`, type, tool };
    }
  }
}

function uniqueLocalTools(tools: ParseableToolsParams | NamespaceTool['tools'] | undefined) {
  const locals = new Map<string, ReturnType<typeof localTool>>();
  for (const { key, tool } of localDeclarations(tools)) {
    locals.set(key, locals.has(key) ? undefined : tool);
  }
  return locals;
}

// A preparation hook may move a declaration between tools and input.
function functionDeclarations({ tools: topLevel, input }: FunctionInput) {
  const groups = new Map<string, LocalTool[]>();
  function add(identity: string, tool: LocalTool) {
    const group = groups.get(identity) ?? [];
    group.push(tool);
    groups.set(identity, group);
  }
  function collect(declarations: ReturnType<typeof localDeclarations>) {
    for (const { key, type, tool } of declarations) {
      if (type === 'function') {
        add(key, tool);
        continue;
      }
      // A namespace member keeps its validator across description, sibling, and operation edits.
      const members = Object.getOwnPropertyDescriptor(tool, 'tools')?.value;
      for (const member of localDeclarations(members)) {
        add(JSON.stringify([key, member.key]), member.tool);
      }
    }
  }

  for (let i = 0; Array.isArray(input) && i < input.length; i += 1) {
    const item = localTool(input, i);
    const tools = item && Object.getOwnPropertyDescriptor(item, 'tools')?.value;
    if (!item || !tools) {
      continue;
    }
    const type = Object.getOwnPropertyDescriptor(item, 'type')?.value;
    let operation: 'add' | 'replace' | 'developer';
    if (type === 'configuration_update') {
      operation = Object.getOwnPropertyDescriptor(tools, 'replace')?.value === undefined ? 'add' : 'replace';
    } else if (
      type === 'additional_tools' &&
      Object.getOwnPropertyDescriptor(item, 'role')?.value === 'developer'
    ) {
      operation = 'developer';
    } else {
      continue;
    }
    const entries =
      operation === 'developer' ? tools : Object.getOwnPropertyDescriptor(tools, operation)?.value;
    collect(localDeclarations(entries, operation !== 'developer'));
  }
  const inline = new Set(groups.keys());
  collect(localDeclarations(topLevel));
  return { groups, inline };
}

// Both views describe the same pre-hook JSON, so each name's occurrences still
// line up. Keep the observer's local parsers, but never re-run nested serializers.
function useEncodedToolFields(observed: FunctionInput, encoded: FunctionInput) {
  const snapshots = functionDeclarations(encoded).groups;
  for (const [key, tools] of functionDeclarations(observed).groups) {
    const group = snapshots.get(key);
    for (const [index, tool] of tools.entries()) {
      const snapshot = group?.[index];
      if (snapshot) {
        for (const field of ['parameters', 'output_schema', 'allowed_callers']) {
          tool[field] = snapshot[field];
        }
      }
    }
  }
}

// Visit each object in the serialized snapshot once. Sort only its own keys,
// keeping arrays in order and avoiding additional getter or serializer calls.
function schemaKey(value: SerializedToolFields | NamespaceTool.Function['parameters']) {
  const json = JSON.stringify(value);
  if (json === undefined) {
    return json;
  }
  return JSON.stringify(JSON.parse(json), (_key, item) => {
    if (!isObj(item)) {
      return item;
    }
    const keys = Object.keys(item);
    if (keys.length < 2) {
      return item;
    }
    keys.sort();
    return Object.fromEntries(keys.map((key) => [key, item[key]]));
  });
}

// Two functions can share a schema but use different local refinements.
// Compare their declared fields, excluding parser metadata and serializers.
function declarationKey(tool: LocalTool) {
  const fields: SerializedToolFields = {};
  for (const key of [
    'description',
    'parameters',
    'strict',
    'defer_loading',
    'async',
    'allowed_callers',
    'output_schema',
  ]) {
    const value = Object.getOwnPropertyDescriptor(tool, key)?.value;
    if (isToolField(key, value)) {
      fields[key] = value;
    }
  }
  return schemaKey(fields);
}

function rejectAmbiguousToolCall(): never {
  throw new OpenAIError(
    'Ambiguous tool call. Cannot match identical tool definitions to an argument parser. Preserve the original tool objects when preparing the request.',
  );
}

function matchDeclarations(declarations: LocalTool[], tools: LocalTool[]) {
  const matches = new Map<
    string,
    { source: LocalTool; count: number; ambiguous: boolean; copies: LocalTool[] }
  >();
  for (const source of declarations) {
    const id = declarationKey(source);
    const match = matches.get(id);
    if (match) {
      match.count += 1;
      match.ambiguous ||= parserIdentity(match.source) !== parserIdentity(source);
    } else {
      matches.set(id, { source, count: 1, ambiguous: false, copies: [] });
    }
  }
  for (const tool of tools) {
    matches.get(declarationKey(tool))?.copies.push(tool);
  }
  return matches.values();
}

function resolveFunctionParsers(request: FunctionInput, original?: FunctionInput) {
  if (!original || (!Array.isArray(original.input) && !Array.isArray(request.input))) {
    return withLocalParser;
  }
  const locals = new WeakMap<object, ReturnType<typeof localTool>>();
  const sources = functionDeclarations(original);
  const targets = functionDeclarations(request);
  // Leave purely top-level tools to the existing unique-name lookup.
  for (const key of new Set([...sources.inline, ...targets.inline])) {
    const tools = targets.groups.get(key);
    const declarations = sources.groups.get(key);
    if (!tools || !declarations || tools.every(isAutoParsableTool)) {
      continue;
    }
    if (declarations.length === 1 && tools.length === 1 && tools[0]) {
      locals.set(tools[0], declarations[0]);
      continue;
    }
    // An unmatched or intact plain tool must not inherit the previous top-level parser.
    for (const tool of tools) {
      locals.set(tool, undefined);
    }
    const intact = new Set<object>(declarations);
    for (const { source, count, ambiguous, copies } of matchDeclarations(declarations, tools)) {
      // An extra copy could be a new plain definition or a clone of a parsed tool.
      const reject = ambiguous || (copies.length > count && isAutoParsableTool(source));
      for (const tool of copies) {
        if (intact.has(tool[originalTool] ?? tool) || isAutoParsableTool(tool)) {
          continue;
        }
        if (reject) {
          // Defer the error until the response actually calls this function.
          Object.assign(tool, { $brand: 'auto-parseable-tool', $parseRaw: rejectAmbiguousToolCall });
        } else {
          locals.set(tool, source);
        }
      }
    }
  }
  return (tool: NamespaceTool.Function, topLevel?: ReturnType<typeof localTool>) =>
    withLocalParser(tool, locals.has(tool) ? locals.get(tool) : topLevel);
}

function withLocalParser(tool: NamespaceTool.Function, local?: ReturnType<typeof localTool>) {
  if (isAutoParsableTool(tool) || !isAutoParsableTool(local) || local.name !== tool.name) {
    return tool;
  }
  // The serializer already read accessors. Only compare locally stored flags.
  for (const key of ['strict', 'defer_loading'] as const) {
    const flag = Object.getOwnPropertyDescriptor(local, key);
    if (!flag?.get && flag?.value !== tool[key]) {
      return tool;
    }
  }
  if (local.parameters !== tool.parameters && schemaKey(local.parameters) !== schemaKey(tool.parameters)) {
    return tool;
  }
  // Only detached serializer snapshots and decoded JSON have a local source.
  // Keep a recovered parser on that declaration for subsequent hook edits.
  return Object.assign(tool, {
    [originalTool]: local,
    $brand: local.$brand,
    $parseRaw: local.$parseRaw.bind(local),
  });
}

// Keep disabled definitions available for later references. Only the active set
// participates in parsing, and neither map mutates the request or copies branded tools.
function activeFunctions({ tools, input }: FunctionInput, original?: FunctionInput): FunctionScopes {
  const known: FunctionScopes = new Map();
  const active: FunctionScopes = new Map();
  const resolveParser = resolveFunctionParsers({ tools, input }, original);
  // Defer removals until replay ends. Restoring a namespace then only has
  // to forget its pending removals, even for a large catalog.
  const removed = new WeakMap<FunctionScope, Set<string>>();

  function setFunction(scopes: FunctionScopes, tool: NamespaceTool.Function, namespace?: string) {
    let scope = scopes.get(namespace);
    if (!scope) {
      scope = new Map();
      scopes.set(namespace, scope);
    }
    scope.set(tool.name, tool);
    removed.get(scope)?.delete(tool.name);
  }

  function define(tool: Tool | ToolDefinition | ReplayTool, local?: ReturnType<typeof localTool>) {
    if (tool.type === 'function') {
      const selected = resolveParser(tool, local);
      setFunction(known, selected);
      setFunction(active, selected);
    } else if (tool.type === 'namespace') {
      const functions = new Map<string, NamespaceTool.Function>();
      if (!Array.isArray(tool.tools)) {
        return;
      }
      const members =
        local && Object.getOwnPropertyDescriptor(local, 'name')?.value === tool.name
          ? Object.getOwnPropertyDescriptor(local, 'tools')?.value
          : undefined;
      const sources = uniqueLocalTools(members);
      for (const nested of tool.tools) {
        if (nested.type === 'function' && !functions.has(nested.name)) {
          functions.set(nested.name, resolveParser(nested, sources.get(`function:${nested.name}`)));
        }
      }
      known.set(tool.name, functions);
      active.set(tool.name, functions);
    }
  }

  function remove(refs?: ToolReference[]) {
    for (const ref of refs ?? []) {
      if (ref.type === 'function') {
        const scope = active.get(ref.namespace);
        if (scope?.has(ref.name)) {
          const names = removed.get(scope) ?? new Set<string>();
          names.add(ref.name);
          removed.set(scope, names);
        }
      }
      if (ref.type === 'namespace') {
        active.delete(ref.name);
      }
    }
  }

  function restore(ref: ToolReference) {
    if (ref.type === 'function') {
      const tool = known.get(ref.namespace)?.get(ref.name);
      if (tool) {
        setFunction(active, tool, ref.namespace);
      }
    } else if (ref.type === 'namespace') {
      const functions = known.get(ref.name);
      if (functions) {
        removed.delete(functions);
        active.set(ref.name, functions);
      }
    }
  }

  function defineTopLevel() {
    if (!Array.isArray(tools)) {
      return;
    }
    const locals = uniqueLocalTools(original?.tools);
    // The first matching declaration wins in the top-level array.
    for (let i = tools.length - 1; i >= 0; i -= 1) {
      const tool = tools[i];
      if (tool?.type === 'function' || tool?.type === 'namespace') {
        const key = `${tool.type}:${tool.name}`;
        define(tool, locals.get(key));
        locals.delete(key);
      }
    }
  }

  defineTopLevel();
  if (Array.isArray(input)) {
    for (const item of input) {
      if (item.type === 'additional_tools' && item.role === 'developer' && Array.isArray(item.tools)) {
        for (const tool of item.tools) {
          define(tool);
        }
        continue;
      }
      if (item.type !== 'configuration_update' || !item.tools) {
        continue;
      }
      // JSON omits undefined properties. Only a supplied replacement clears the active set.
      const update: IncrementalToolUpdate & Partial<ReplaceToolUpdate> = item.tools;
      if (update.replace === undefined) {
        remove(update.remove);
      } else {
        active.clear();
      }
      const operation = update.replace === undefined ? 'add' : 'replace';
      for (const entry of update[operation] ?? []) {
        if ('definition' in entry && entry.definition !== undefined) {
          define(entry.definition);
        } else if ('reference' in entry) {
          restore(entry.reference);
        }
      }
    }
  }
  for (const scope of active.values()) {
    for (const name of removed.get(scope) ?? []) {
      scope.delete(name);
    }
  }
  return active;
}

function getInputToolByName(
  tools: FunctionScopes,
  { name, namespace }: ResponseFunctionToolCall,
): NamespaceTool.Function | undefined {
  const scope = tools.get(namespace ?? undefined);
  // Hosted discovery exposes a deferred top-level function under its own name.
  // A declared namespace owns that identity, even if it has no matching function.
  if (!scope && namespace === name) {
    const top = tools.get(undefined)?.get(name);
    return top?.defer_loading ? top : undefined;
  }
  return scope?.get(name);
}

function parseToolCall(
  tools: FunctionScopes,
  toolCall: ResponseFunctionToolCall,
): ParsedResponseFunctionToolCall {
  const inputTool = getInputToolByName(tools, toolCall);

  // oxlint-disable-next-line anti-slop/no-known-value-widening -- Parsing replaces the initial null with an arbitrary caller-parser result, so unknown is required.
  let parsedArguments: unknown = null;
  if (isAutoParsableTool(inputTool)) {
    parsedArguments = inputTool.$parseRaw(toolCall.arguments);
  } else if (inputTool?.strict) {
    parsedArguments = parseResponseFormatContent(
      { type: 'json_schema', $parseRaw: undefined },
      toolCall.arguments,
    );
  }

  return {
    ...toolCall,
    parsed_arguments: parsedArguments,
  };
}

/** Matches a response function call to a strict or auto-parseable tool by namespace and name. */
export function shouldParseToolCall(
  params: ResponseCreateParamsNonStreaming | null | undefined,
  toolCall: ResponseFunctionToolCall,
): boolean {
  if (!params) {
    return false;
  }

  const inputTool = getInputToolByName(activeFunctions(params), toolCall);
  return isAutoParsableTool(inputTool) || inputTool?.strict || false;
}

/**
 * Validates that compatible chat completion tools can be automatically parsed.
 *
 * @throws {OpenAIError} If a tool is not a function or is missing `strict: true`.
 */
export function validateInputTools(tools: ChatCompletionTool[] | undefined) {
  for (const tool of tools ?? []) {
    if (tool.type !== 'function') {
      throw new OpenAIError(
        `Currently only \`function\` tool types support auto-parsing; Received \`${tool.type}\``,
      );
    }

    if (tool.function.strict !== true) {
      throw new OpenAIError(
        `The \`${tool.function.name}\` tool is not marked with \`strict: true\`. Only strict function tools can be auto-parsed`,
      );
    }
  }
}

function needsOutputText(
  response: Response,
  target: { output_text?: Response['output_text'] | null },
): boolean {
  return !Object.getOwnPropertyDescriptor(response, 'output_text') || target.output_text == null;
}

/** Replaces `output_text` with the concatenated text from every response output message. */
export function addOutputText(rsp: Response): void {
  const texts: string[] = [];
  for (const output of rsp.output) {
    if (output.type !== 'message') {
      continue;
    }

    for (const content of output.content) {
      if (content.type === 'output_text') {
        texts.push(content.text);
      }
    }
  }

  rsp.output_text = texts.join('');
}
