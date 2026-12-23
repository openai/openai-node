import {
  isReplayableAudioInput,
  isReplayableAudioPart,
  isReplayableVideoURL,
} from '../../internal/native-response-message';
import { isObj } from '../../internal/utils/values';
import type {
  ResponseFunctionShellCallOutputContent,
  ResponseInputItem,
  ResponseOutputItem,
  ResponseItem,
} from '../../resources/responses/responses';

/** A stored response input or output item that may be normalized for a later request. */
export type ResponseInputItemLike = ResponseInputItem | ResponseOutputItem | ResponseItem.Message;

type ResponseShellCallOutputInputItem = Extract<ResponseInputItem, { type: 'shell_call_output' }>;
type ResponseComputerCallOutputInputItem = Extract<ResponseInputItem, { type: 'computer_call_output' }>;
type ResponseCustomToolCallOutputInputItem = Extract<ResponseInputItem, { type: 'custom_tool_call_output' }>;
type ResponseAdditionalToolsInputItem = Extract<ResponseInputItem, { type: 'additional_tools' }>;

// Both input schemas bound diagnostics in Unicode code points, including line breaks.
const videoDiagnostic = /^[\s\S]{1,2000}$/u;
const videoCallId = /^[\s\S]{1,64}$/u;

/**
 * Normalizes a mixed array of stored response history items into clean
 * `ResponseInputItem`s that can be sent back to `responses.create()`. Known items
 * that cannot be replayed without changing their meaning are omitted. SDK-only
 * parsed values are removed without changing the stored items. Supply hosted
 * video calls and their results together. Unpaired hosted items are omitted.
 * Client calls and results can be supplied on separate turns. Stored messages
 * containing media without a usable source are omitted in full.
 *
 * @throws {TypeError} If the SDK cannot handle an item type or the supplied
 * history contains tool audio that cannot be resubmitted.
 */
export function toResponseInputItems(items: Iterable<ResponseInputItemLike>): ResponseInputItem[] {
  const inputItems: ResponseInputItem[] = [];
  const pending = new Map<string, number>();
  let itemIndex = 0;
  for (const item of items) {
    const inputItem = normalizeInputItem(item, itemIndex);
    itemIndex += 1;
    if (!inputItem) {
      continue;
    }
    // Calls can overlap. Record their original positions and match only usable results.
    if (
      (inputItem.type === 'video_read_call' || inputItem.type === 'video_metadata_call') &&
      inputItem.execution === 'server'
    ) {
      if (pending.has(inputItem.call_id)) {
        continue;
      }
      pending.set(inputItem.call_id, inputItems.length);
    } else if (
      (inputItem.type === 'video_read_call_output' || inputItem.type === 'video_metadata_call_output') &&
      inputItem.execution === 'server'
    ) {
      const index = pending.get(inputItem.call_id);
      const call = index === undefined ? undefined : inputItems[index];
      if (!call || `${call.type}_output` !== inputItem.type) {
        continue;
      }
      // Server reads may return only the tracks present in this time window.
      if (
        call.type === 'video_read_call' &&
        inputItem.type === 'video_read_call_output' &&
        // oxlint-disable-next-line anti-slop/no-runtime-typeof -- String diagnostics do not carry media.
        typeof inputItem.output !== 'string'
      ) {
        const { audio, frames } = inputItem.output;
        if (audio && !call.modalities?.includes('audio')) {
          continue;
        }
        if (frames?.length) {
          // Normalization already checked strict ordering, so the endpoints bound every frame.
          const first = frames[0];
          // oxlint-disable-next-line unicorn/prefer-at -- The SDK targets ES2020.
          const last = frames[frames.length - 1];
          if (
            !call.modalities?.includes('frames') ||
            !isVideoTime(call.start_seconds) ||
            !isVideoTime(call.end_seconds) ||
            !first ||
            !last ||
            first.timestamp_seconds < call.start_seconds ||
            last.timestamp_seconds >= call.end_seconds
          ) {
            continue;
          }
        }
      }
      pending.delete(inputItem.call_id);
    }
    inputItems.push(inputItem);
  }
  if (pending.size === 0) {
    return inputItems;
  }
  const unpaired = new Set(pending.values());
  return inputItems.filter((_, index) => !unpaired.has(index));
}

/**
 * Normalizes a stored response history item into a clean `ResponseInputItem`, or
 * returns `null` when a known item cannot be replayed without changing its
 * meaning. SDK-only parsed values are removed without changing the stored item.
 * Use `toResponseInputItems` to match hosted video calls to their results.
 *
 * @throws {TypeError} If the item type is not supported by the installed SDK.
 */
export function toResponseInputItem(item: ResponseInputItemLike): ResponseInputItem | null {
  return normalizeInputItem(item);
}

function normalizeInputItem(item: ResponseInputItemLike, itemIndex?: number): ResponseInputItem | null {
  const partIndex = invalidToolOutputIndex(item);
  if (partIndex !== null) {
    // Dropping a result from a transcript would leave a call without its output.
    if (itemIndex === undefined) {
      return null;
    }
    const location = partIndex < 0 ? 'output' : `output[${partIndex}]`;
    throw new TypeError(
      `Cannot replay tool audio at items[${itemIndex}].${location}. Supply the original recording or continue from the stored response.`,
    );
  }
  switch (item.type) {
    case undefined:
    case 'message': {
      // Both messages and item references may omit their type.
      if (!('role' in item)) {
        return stripCreatedBy(item);
      }
      if (!isReplayableMessage(item)) {
        return null;
      }
      if (item.role !== 'assistant' || !('id' in item) || !Array.isArray(item.content)) {
        return stripCreatedBy(item);
      }
      const content = item.content.map((part) => {
        if ((part.type === 'output_text' || part.type === 'refusal') && 'parsed' in part) {
          const { parsed: _parsed, ...inputPart } = part;
          return inputPart;
        }
        return part;
      });
      if (content.every((part, index) => part === item.content[index])) {
        return stripCreatedBy(item);
      }
      return { ...stripCreatedBy(item), content };
    }

    case 'function_call': {
      const inputItem = stripCreatedBy(item);
      if (!('parsed_arguments' in inputItem)) {
        return inputItem;
      }
      const { parsed_arguments: _parsedArguments, ...withoutParsedArguments } = inputItem;
      return withoutParsedArguments;
    }

    case 'video_metadata_call':
    case 'video_read_call':
    case 'video_metadata_call_output':
    case 'video_read_call_output': {
      // Validate the same enumerable fields that will survive replay before pairing.
      const video = { ...item };
      if (video.type !== item.type || !hasSource(video.call_id) || !videoCallId.test(video.call_id)) {
        return null;
      }
      if (video.type === 'video_metadata_call' || video.type === 'video_read_call') {
        if (!hasSource(video.id)) {
          return null;
        }
        const { file_id, video_id } = video;
        // Completed replay requires a mode, even when the output omits it.
        const execution =
          video.type === 'video_read_call'
            ? (video.execution ?? (file_id === undefined || file_id === null ? 'client' : 'server'))
            : video.execution;
        if (
          execution === 'server'
            ? !isVideoId(file_id) || (video_id !== undefined && video_id !== null)
            : execution !== 'client' || !isVideoId(video_id) || (file_id !== undefined && file_id !== null)
        ) {
          return null;
        }
        if (video.type === 'video_read_call') {
          if (!isReplayableVideoRead(video)) {
            return null;
          }
          return { ...stripCreatedBy(video), execution };
        }
      } else if (
        video.id !== undefined &&
        video.id !== null &&
        // oxlint-disable-next-line anti-slop/no-runtime-typeof -- Stored result IDs must be strings when present.
        typeof video.id !== 'string'
      ) {
        return null;
      }
      if (video.type === 'video_metadata_call_output') {
        if (video.execution !== undefined && video.execution !== 'client' && video.execution !== 'server') {
          return null;
        }
        // oxlint-disable-next-line anti-slop/no-runtime-typeof -- Only hosted metadata can return a diagnostic.
        if (typeof video.output === 'string') {
          if (video.execution !== 'server' || !videoDiagnostic.test(video.output)) {
            return null;
          }
        } else {
          if (!isStoredObject(video.output)) {
            return null;
          }
          const metadata = { ...video.output };
          const { duration_seconds, source_fps } = metadata;
          if (
            // oxlint-disable-next-line anti-slop/no-runtime-typeof -- An incomplete result must not consume the pending call.
            typeof metadata.has_audio !== 'boolean' ||
            !hasVideoDimensions(metadata) ||
            !isFinitePositive(duration_seconds) ||
            (source_fps === undefined || source_fps === null
              ? video.execution !== 'server'
              : !isFinitePositive(source_fps))
          ) {
            return null;
          }
        }
      }
      if (video.type === 'video_read_call_output') {
        if (video.status !== 'completed' || (video.execution !== 'server' && video.execution !== 'client')) {
          return null;
        }
        // oxlint-disable-next-line anti-slop/no-runtime-typeof -- A diagnostic is replayable as a string. The media variant requires inline URLs.
        if (typeof video.output === 'string') {
          if (!videoDiagnostic.test(video.output)) {
            return null;
          }
        } else {
          if (!isStoredObject(video.output)) {
            return null;
          }
          const { audio, frames } = video.output;
          if (
            (frames !== undefined &&
              frames !== null &&
              (!isStoredObject(video.output, 'frames') ||
                !Array.isArray(frames) ||
                frames.length > 16_384)) ||
            (video.execution === 'server' && !audio && !frames?.length) ||
            (audio !== undefined &&
              audio !== null &&
              (!isStoredObject(video.output, 'audio') ||
                !isStoredObject(audio, 'start_seconds', 'audio_url') ||
                !isVideoTime(audio.start_seconds) ||
                !isReplayableVideoURL(audio.audio_url, video.execution)))
          ) {
            return null;
          }
          let previous = -1;
          for (const frame of frames ?? []) {
            if (
              !isStoredObject(frame, 'timestamp_seconds', 'image_url') ||
              !isVideoTime(frame.timestamp_seconds) ||
              frame.timestamp_seconds <= previous ||
              !isReplayableVideoURL(frame.image_url, 'frame')
            ) {
              return null;
            }
            previous = frame.timestamp_seconds;
          }
        }
      }
      // SAFETY: The retained call fields and completed outputs match the replay input variants.
      return stripCreatedBy(video) as ResponseInputItem;
    }

    case 'additional_tools': {
      if (item.role !== 'developer') {
        return null;
      }
      // SAFETY: The item discriminator selects its matching input type; removing output-only provenance fields preserves the remaining wire input fields.
      return stripCreatedBy(item) as ResponseAdditionalToolsInputItem;
    }

    case 'shell_call_output': {
      // SAFETY: The item discriminator selects its matching input type; removing output-only provenance fields preserves the remaining wire input fields.
      const output: ResponseShellCallOutputInputItem['output'] = item.output.map(
        (chunk) => stripCreatedBy(chunk) as ResponseFunctionShellCallOutputContent,
      );
      // SAFETY: The item discriminator selects its matching input type; removing output-only provenance fields preserves the remaining wire input fields.
      return {
        ...(stripCreatedBy(item) as ResponseShellCallOutputInputItem),
        output,
      };
    }

    case 'computer_call_output': {
      // SAFETY: Runtime API items may contain the output-only created_by field; this view permits removing it without changing the declared input type.
      const { created_by: _createdBy, ...withoutCreatedBy } = item as typeof item & {
        created_by?: string;
      };
      if (withoutCreatedBy.status === 'failed') {
        return null;
      }
      // SAFETY: The item discriminator selects its matching input type; removing output-only provenance fields preserves the remaining wire input fields.
      return withoutCreatedBy as ResponseComputerCallOutputInputItem;
    }

    case 'custom_tool_call_output': {
      // SAFETY: Runtime API items may contain the output-only created_by field; this view permits removing it without changing the declared input type.
      const {
        created_by: _createdBy,
        status,
        ...inputItem
      } = item as typeof item & { created_by?: string; status?: string | null };
      if (status !== undefined && status !== null && status !== 'completed') {
        return null;
      }
      // SAFETY: The item discriminator selects its matching input type; removing output-only provenance fields preserves the remaining wire input fields.
      return inputItem as ResponseCustomToolCallOutputInputItem;
    }

    case 'apply_patch_call':
    case 'apply_patch_call_output':
    case 'code_interpreter_call':
    case 'compaction':
    case 'compaction_trigger':
    case 'computer_call':
    case 'configuration_update':
    case 'custom_tool_call':
    case 'file_search_call':
    case 'function_call_output':
    case 'image_generation_call':
    case 'item_reference':
    case 'local_shell_call':
    case 'local_shell_call_output':
    case 'mcp_approval_request':
    case 'mcp_approval_response':
    case 'mcp_call':
    case 'mcp_list_tools':
    case 'program':
    case 'program_output':
    case 'reasoning':
    case 'reasoning_deadline':
    case 'current_time_reminder':
    case 'clock_call':
    case 'clock_call_output':
    case 'shell_call':
    case 'tool_search_call':
    case 'tool_search_output':
    case 'web_search_call':
    case null: {
      // SAFETY: The item discriminator selects its matching input type; removing output-only provenance fields preserves the remaining wire input fields.
      return stripCreatedBy(item) as ResponseInputItem;
    }

    default: {
      return assertNever(item);
    }
  }
}

// Listed messages may contain redacted audio or a format that create cannot accept.
// Reject the entire message so replay never silently changes its meaning.
function isReplayableMessage(
  item: Extract<ResponseInputItemLike, { type?: 'message' }>,
): item is Extract<ResponseInputItem, { type?: 'message' }> {
  if (!Array.isArray(item.content)) {
    return true;
  }
  for (const part of item.content) {
    if (!isStoredObject(part, 'type')) {
      return false;
    }
    if (part.type === 'input_video_reference') {
      if (item.role !== 'user') {
        return false;
      }
      const valid =
        part.execution === 'server'
          ? isStoredObject(part, 'execution', 'file_id') &&
            isVideoId(part.file_id) &&
            /^file[a-zA-Z0-9_-]*$/u.test(part.file_id) &&
            (!('video_id' in part) || part.video_id === undefined)
          : part.execution === 'client' &&
            isStoredObject(part, 'execution', 'video_id') &&
            isVideoId(part.video_id) &&
            (!('file_id' in part) || part.file_id === undefined);
      if (!valid) {
        return false;
      }
    }
    if (part.type === 'input_audio' && !isReplayableAudioInput(part, item.role)) {
      return false;
    }
  }
  return true;
}

// Inspect own data fields before using a tag to skip audio validation. A getter
// could otherwise present text here and serialize as audio on the next read.
// Return -1 when the output itself is unsafe and no part can be identified.
function invalidToolOutputIndex(item: ResponseInputItemLike): number | null {
  if (!('output' in item)) {
    return null;
  }
  const type = hasDataField(item, 'type') ? item.type : undefined;
  if (type !== undefined && type !== 'function_call_output' && type !== 'custom_tool_call_output') {
    return null;
  }
  const field = Object.getOwnPropertyDescriptor(item, 'output');
  if (!field || !('value' in field)) {
    return -1;
  }
  const output = item.output;
  const unsafeResult =
    type === undefined ||
    !field.enumerable ||
    !isObj(item) ||
    hasUnsafeAudioFields(item) ||
    ((Array.isArray(output) || isObj(output)) && hasJSONHook(output));
  if (!Array.isArray(output)) {
    return unsafeResult ? -1 : null;
  }

  for (let index = 0; index < output.length; index += 1) {
    if (!hasDataField(output, index)) {
      return index;
    }
    const part = output[index];
    if (
      !isObj(part) ||
      !hasDataField(part, 'type') ||
      // oxlint-disable-next-line anti-slop/no-runtime-typeof -- A boxed tag can serialize as audio after bypassing a literal comparison.
      typeof part.type !== 'string' ||
      hasUnsafeAudioFields(part)
    ) {
      return index;
    }
    if (
      part.type === 'input_audio' &&
      (unsafeResult ||
        (('call_id' in item || type === 'custom_tool_call_output') && !hasDataField(item, 'call_id')) ||
        (type === 'custom_tool_call_output' &&
          (!('call_id' in item) || item.call_id === undefined || item.call_id === null)) ||
        hasUnsafeAudioFields(Object.getOwnPropertyDescriptor(part, 'format')?.value) ||
        hasUnsafeAudioFields(Object.getOwnPropertyDescriptor(part, 'prompt_cache_breakpoint')?.value) ||
        !isReplayableAudioPart(part))
    ) {
      return index;
    }
  }
  return unsafeResult ? -1 : null;
}

function hasDataField<T extends object>(value: T, key: PropertyKey): boolean {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  // JSON serializes object fields by enumeration, but array elements by index.
  return (
    descriptor !== undefined &&
    'value' in descriptor &&
    (descriptor.enumerable === true || Array.isArray(value))
  );
}

// Replay keeps the original recording and metadata. A getter could produce a
// different value when JSON reads it again, even if the first value is valid.
function hasUnsafeAudioFields<T>(value: T): boolean {
  return isObj(value) && (hasJSONHook(value) || Object.keys(value).some((key) => !hasDataField(value, key)));
}

// A serializer can redact a recording after validation. Inspect the first
// descriptor JSON would see without running a getter or the hook itself.
// oxlint-disable-next-line anti-slop/no-object-parameters -- Serialization applies to both arrays and records, regardless of their prototype.
function hasJSONHook(value: object | null | undefined): boolean {
  for (let owner = value; owner !== null && owner !== undefined; owner = Object.getPrototypeOf(owner)) {
    const hook = Object.getOwnPropertyDescriptor(owner, 'toJSON');
    if (hook) {
      // oxlint-disable-next-line anti-slop/no-runtime-typeof -- JSON calls only callable toJSON values. An undefined guard is safe.
      return !('value' in hook) || typeof hook.value === 'function';
    }
  }
  return false;
}

// Nested objects are serialized in place. Required fields must be visible to JSON.
function isStoredObject<T>(value: T, ...required: (keyof NonNullable<T>)[]): value is T & object {
  return isObj(value) && required.every((key) => Object.prototype.propertyIsEnumerable.call(value, key));
}

function isVideoTime(value: number | null | undefined): value is number {
  return value !== undefined && value !== null && Number.isFinite(value) && value >= 0;
}

function isUint32(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 4_294_967_295;
}

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function hasVideoDimensions(value: { width: number; height: number }): boolean {
  return (
    isStoredObject(value, 'width', 'height') &&
    value.width > 0 &&
    value.height > 0 &&
    isUint32(value.width) &&
    isUint32(value.height)
  );
}

// Output events may still be streaming. The checks below prove that all fields
// required for a completed replay are present before we normalize execution.
function isReplayableVideoRead(
  item: Extract<ResponseInputItemLike, { type: 'video_read_call' }>,
): item is typeof item &
  Pick<
    Extract<ResponseInputItem, { type: 'video_read_call' }>,
    'status' | 'start_seconds' | 'end_seconds' | 'modalities'
  > {
  const { start_seconds, end_seconds, compression, modalities, frames } = item;
  if (!Array.isArray(modalities) || modalities.length === 0 || modalities.length > 2) {
    return false;
  }
  // A sparse slot serializes as null and must not reserve the call ID.
  for (const modality of modalities) {
    if (modality !== 'audio' && (modality !== 'frames' || !frames)) {
      return false;
    }
  }
  if (frames !== undefined && frames !== null) {
    if (!isStoredObject(frames, 'fps')) {
      return false;
    }
    const { fps, size, crop } = frames;
    if (!isFinitePositive(fps) || (size !== undefined && size !== null && !hasVideoDimensions(size))) {
      return false;
    }
    if (
      crop !== undefined &&
      crop !== null &&
      (!isStoredObject(crop, 'x', 'y') || !hasVideoDimensions(crop) || !isUint32(crop.x) || !isUint32(crop.y))
    ) {
      return false;
    }
  }
  return (
    item.status === 'completed' &&
    isVideoTime(start_seconds) &&
    isVideoTime(end_seconds) &&
    end_seconds > start_seconds &&
    (compression === undefined ||
      compression === null ||
      (Number.isFinite(compression) && compression >= 0 && compression <= 1)) &&
    (modalities.length === 1 || modalities[0] !== modalities[1])
  );
}

function isVideoId(value: string | null | undefined): boolean {
  return hasSource(value) && value.length <= 64 && new TextEncoder().encode(value).length <= 64;
}

function hasSource(value: string | null | undefined): value is string {
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- Stored media from the API may lack a usable source.
  return typeof value === 'string' && value.length > 0;
}

function stripCreatedBy<T extends object>(item: T): T {
  if (!('created_by' in item)) {
    return item;
  }

  // SAFETY: Runtime API items may contain the output-only created_by field; this view permits removing it without changing the declared input type.
  const { created_by: _createdBy, ...rest } = item as T & { created_by?: string };
  // SAFETY: Only the optional output provenance property was removed; every field belonging to the generic input contract remains.
  return rest as T;
}

function assertNever(value: never): never {
  // SAFETY: This always-throwing path reports a runtime discriminator outside the current TypeScript union without accepting it as a valid item.
  const type = (value as { type?: unknown }).type;
  throw new TypeError(`Unsupported response item type: ${String(type)}`);
}
