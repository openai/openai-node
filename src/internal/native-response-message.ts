// oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-runtime-typeof -- This validates captured provider data at the native replay boundary.
import { isObj } from './utils/values';

// Stored messages can include inherited or non-enumerable fields that JSON omits.
// oxlint-disable-next-line anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type -- The existing variant checks immediately validate this one captured, untrusted field.
function emitted(value: Record<string, unknown>, key: string): unknown {
  return Object.prototype.propertyIsEnumerable.call(value, key) ? value[key] : undefined;
}

// Inspect every captured slot; sparse arrays serialize holes as null.
function allEntries(value: unknown, accepts: (entry: unknown) => boolean): boolean {
  if (!Array.isArray(value)) {
    return false;
  }
  for (let index = 0; index < value.length; index += 1) {
    const entry = Object.getOwnPropertyDescriptor(value, index);
    if (!entry?.enumerable || !('value' in entry) || !accepts(entry.value)) {
      return false;
    }
  }
  return true;
}

function annotation(value: unknown): boolean {
  if (!isObj(value)) {
    return false;
  }
  switch (emitted(value, 'type')) {
    case 'file_citation': {
      return (
        typeof emitted(value, 'file_id') === 'string' &&
        typeof emitted(value, 'filename') === 'string' &&
        Number.isInteger(emitted(value, 'index'))
      );
    }
    case 'url_citation': {
      return (
        typeof emitted(value, 'url') === 'string' &&
        typeof emitted(value, 'title') === 'string' &&
        Number.isInteger(emitted(value, 'start_index')) &&
        Number.isInteger(emitted(value, 'end_index'))
      );
    }
    case 'container_file_citation': {
      return (
        typeof emitted(value, 'container_id') === 'string' &&
        typeof emitted(value, 'file_id') === 'string' &&
        typeof emitted(value, 'filename') === 'string' &&
        Number.isInteger(emitted(value, 'start_index')) &&
        Number.isInteger(emitted(value, 'end_index'))
      );
    }
    case 'file_path': {
      return typeof emitted(value, 'file_id') === 'string' && Number.isInteger(emitted(value, 'index'));
    }
    default: {
      return false;
    }
  }
}

function topLogprob(value: unknown): boolean {
  return (
    isObj(value) &&
    typeof emitted(value, 'token') === 'string' &&
    typeof emitted(value, 'logprob') === 'number' &&
    Number.isFinite(emitted(value, 'logprob')) &&
    allEntries(emitted(value, 'bytes'), Number.isInteger)
  );
}

function logprob(value: unknown): boolean {
  return isObj(value) && topLogprob(value) && allEntries(emitted(value, 'top_logprobs'), topLogprob);
}

function contentPart(value: unknown): boolean {
  if (!isObj(value)) {
    return false;
  }
  if (emitted(value, 'type') === 'refusal') {
    return typeof emitted(value, 'refusal') === 'string';
  }
  const logprobs = emitted(value, 'logprobs');
  return (
    emitted(value, 'type') === 'output_text' &&
    typeof emitted(value, 'text') === 'string' &&
    allEntries(emitted(value, 'annotations'), annotation) &&
    // Native Python output may serialize an absent optional logprobs list as null.
    (logprobs === undefined || logprobs === null || allEntries(logprobs, logprob))
  );
}

export function isCacheBreakpointTTL(ttl: unknown): ttl is '30m' | '12h' | undefined {
  return ttl === undefined || ttl === '30m' || ttl === '12h';
}

// Only user messages accept the nullable fields of ResponseUserInputContent.
function inputCacheBreakpoint(value: unknown, role: string): boolean {
  return (
    value === undefined ||
    (role === 'user' && value === null) ||
    (isObj(value) && emitted(value, 'mode') === 'explicit' && isCacheBreakpointTTL(emitted(value, 'ttl')))
  );
}

// Validate native replay fields without discarding provider extension fields.
// Runners impose any stronger completion rule at their own execution boundary.
export function isNativeResponseMessage(value: unknown): boolean {
  if (!isObj(value)) {
    return false;
  }
  const status = emitted(value, 'status');
  const phase = emitted(value, 'phase');
  return (
    emitted(value, 'type') === 'message' &&
    typeof emitted(value, 'id') === 'string' &&
    emitted(value, 'role') === 'assistant' &&
    (status === 'completed' || status === 'incomplete' || status === 'in_progress') &&
    (phase === undefined || phase === null || phase === 'commentary' || phase === 'final_answer') &&
    allEntries(emitted(value, 'content'), contentPart)
  );
}

function decodedBase64Bytes(payload: string): number {
  const padding = Number(payload.endsWith('=')) + Number(payload.endsWith('=='));
  return (payload.length / 4) * 3 - padding;
}

function audioInputFormat(value: unknown, payload?: string): boolean {
  if (!isObj(value)) {
    return false;
  }
  const encoding = emitted(value, 'type');
  if (
    Object.keys(value).some(
      (key) =>
        key !== 'type' &&
        !(encoding === 'audio/pcm' && key === 'sample_rate') &&
        emitted(value, key) !== undefined,
    )
  ) {
    return false;
  }
  const rate = emitted(value, 'sample_rate');
  if (encoding === 'audio/pcm') {
    if (typeof rate !== 'number' || !Number.isInteger(rate) || rate < 8000 || rate > 48_000) {
      return false;
    }
    if (payload === undefined) {
      // Only the server can inspect a file_id.
      return true;
    }
    // Count mono PCM16 samples without decoding the recording. Accept 12.5 ms to 20 minutes.
    const samples = decodedBase64Bytes(payload) / 2;
    return Number.isInteger(samples) && samples >= rate * 0.0125 && samples <= rate * 1200;
  }
  return (
    rate === undefined &&
    ['audio/wav', 'audio/mpeg', 'audio/mp4', 'audio/webm', 'audio/ogg'].some((type) => type === encoding)
  );
}

// Data URLs also accept these MIME aliases for the canonical request formats.
const audioMimeAliases = new Map([
  ['audio/wave', 'audio/wav'],
  ['audio/x-wav', 'audio/wav'],
  ['audio/mp3', 'audio/mpeg'],
  ['audio/m4a', 'audio/mp4'],
  ['audio/x-m4a', 'audio/mp4'],
]);

const maxAudioURLLength = 50 * 1024 * 1024;
const maxVideoFrameBytes = 50 * 1024 * 1024;

function isBase64Payload(payload: string): boolean {
  return payload.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/u.test(payload);
}

const videoMediaTypes = {
  frame: ['image/png', 'image/jpeg'],
  server: ['audio/pcm'],
  client: ['audio/wav', 'audio/wave', 'audio/x-wav', 'audio/mp4', 'audio/m4a', 'audio/x-m4a'],
};

// Only video results allow MIME parameters on either side of a case-insensitive base64 marker.
const videoMediaHeader = /^\s*data:[^;,]+(?:;[^;,=]+=[^;,]*)*;[Bb][Aa][Ss][Ee]64(?:;[^;,=]+=[^;,]*)*,/u;

// A hosted read already contains PCM. Preserve its original URL without
// applying the format and duration checks for a new audio input.
export function isReplayableVideoURL(value: unknown, kind: keyof typeof videoMediaTypes): boolean {
  if (typeof value !== 'string' || (kind !== 'frame' && value.length > maxAudioURLLength)) {
    return false;
  }
  const header = videoMediaHeader.exec(value)?.[0];
  if (!header) {
    return false;
  }
  const mime = header.slice(header.indexOf(':') + 1, header.indexOf(';'));
  if (!videoMediaTypes[kind].includes(mime)) {
    return false;
  }
  // oxlint-disable-next-line unicorn/prefer-string-replace-all -- Public SDK source targets ES2020.
  const payload = value.slice(header.length).replace(/\s+/gu, '');
  const bytes = decodedBase64Bytes(payload);
  if (kind === 'frame' && bytes > maxVideoFrameBytes) {
    return false;
  }
  return isBase64Payload(payload) && (kind !== 'server' || bytes % 2 === 0);
}

function audioURLMatchesFormat(url: unknown, format: unknown): boolean {
  if (typeof url !== 'string' || url.length > maxAudioURLLength) {
    return false;
  }
  const header = /^data:audio\/[a-z0-9-]+;base64,/u.exec(url)?.[0];
  if (!header) {
    return false;
  }
  const source = header.slice('data:'.length, -';base64,'.length);
  const mime = audioMimeAliases.get(source) ?? source;
  // Only a container can supply its own sample rate when format is absent.
  const declared = format === undefined ? { type: mime } : format;
  if (!isObj(declared) || emitted(declared, 'type') !== mime) {
    return false;
  }
  const payload = url.slice(header.length);
  return isBase64Payload(payload) && audioInputFormat(declared, payload);
}

// Replaying a user message or a tool result requires the same audio source checks.
export function isReplayableAudioPart(value: unknown): boolean {
  if (!isObj(value)) {
    return false;
  }
  const fileId = emitted(value, 'file_id');
  const audioURL = emitted(value, 'audio_url');
  const format = emitted(value, 'format');
  const validSource =
    audioURL === undefined
      ? typeof fileId === 'string' &&
        fileId.trim().length > 0 &&
        (format === undefined || audioInputFormat(format))
      : fileId === undefined && audioURLMatchesFormat(audioURL, format);
  return validSource && inputCacheBreakpoint(emitted(value, 'prompt_cache_breakpoint'), 'user');
}

export function isReplayableAudioInput(value: unknown, role: string): boolean {
  return role === 'user' && isReplayableAudioPart(value);
}

function inputImageDetail(detail: unknown, role: string): boolean {
  if (detail === undefined || detail === null) {
    return role === 'user';
  }
  return detail === 'auto' || detail === 'low' || detail === 'high' || detail === 'original';
}

// Message input also includes earlier assistant output, but assistant easy inputs remain valid.
export function isNativeResponseMessageInput(value: unknown): boolean {
  if (!isObj(value)) {
    return false;
  }
  const role = emitted(value, 'role');
  const content = emitted(value, 'content');
  if (role !== 'user' && role !== 'assistant' && role !== 'system' && role !== 'developer') {
    return false;
  }
  const phase = emitted(value, 'phase');
  if (
    (typeof content === 'string' || role === 'assistant') &&
    phase !== undefined &&
    phase !== null &&
    phase !== 'commentary' &&
    phase !== 'final_answer'
  ) {
    return false;
  }
  if (typeof content === 'string') {
    return true;
  }
  if (
    Array.isArray(content) &&
    content.some(
      (part) =>
        isObj(part) && (emitted(part, 'type') === 'output_text' || emitted(part, 'type') === 'refusal'),
    )
  ) {
    return isNativeResponseMessage(value);
  }
  return allEntries(content, (part) => {
    if (!isObj(part)) {
      return false;
    }
    switch (emitted(part, 'type')) {
      case 'input_text': {
        return (
          typeof emitted(part, 'text') === 'string' &&
          inputCacheBreakpoint(emitted(part, 'prompt_cache_breakpoint'), role)
        );
      }
      case 'input_image': {
        return (
          inputImageDetail(emitted(part, 'detail'), role) &&
          ['image_url', 'file_id'].every((name) => {
            const field = emitted(part, name);
            return field === undefined || field === null || typeof field === 'string';
          }) &&
          inputCacheBreakpoint(emitted(part, 'prompt_cache_breakpoint'), role)
        );
      }
      case 'input_audio': {
        return isReplayableAudioInput(part, role);
      }
      case 'input_file': {
        const detail = emitted(part, 'detail');
        const fileId = emitted(part, 'file_id');
        return (
          (detail === undefined || detail === 'auto' || detail === 'low' || detail === 'high') &&
          (fileId === undefined || fileId === null || typeof fileId === 'string') &&
          ['file_data', 'file_url', 'filename'].every((name) => {
            const field = emitted(part, name);
            return field === undefined || (role === 'user' && field === null) || typeof field === 'string';
          }) &&
          inputCacheBreakpoint(emitted(part, 'prompt_cache_breakpoint'), role)
        );
      }
      default: {
        return false;
      }
    }
  });
}

function reasoningUpdate(value: unknown): boolean {
  if (!isObj(value)) {
    return false;
  }
  const effort = emitted(value, 'effort');
  const experimental = emitted(value, 'experimental');
  if (experimental !== undefined) {
    if (!isObj(experimental)) {
      return false;
    }
    const persistent = emitted(experimental, 'persistent');
    if (persistent !== undefined) {
      return (
        (effort === undefined || effort === null) &&
        isObj(persistent) &&
        emitted(persistent, 'deadline') === '24h'
      );
    }
  }
  return (
    typeof effort === 'string' &&
    ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].includes(effort)
  );
}

function textUpdate(value: unknown): boolean {
  const format = isObj(value) && emitted(value, 'format');
  if (!isObj(format)) {
    return false;
  }
  const type = emitted(format, 'type');
  if (type === 'text') {
    return true;
  }
  const description = emitted(format, 'description');
  const strict = emitted(format, 'strict');
  return (
    type === 'json_schema' &&
    typeof emitted(format, 'name') === 'string' &&
    isObj(emitted(format, 'schema')) &&
    (description === undefined || typeof description === 'string') &&
    (strict === undefined || strict === null || typeof strict === 'boolean')
  );
}

// Replaying a configuration update must not change the runner's registered tools.
export function validateResponseConfigurationUpdate(value: unknown): void {
  if (!isObj(value) || Object.keys(value).some((key) => !['type', 'id', 'reasoning', 'text'].includes(key))) {
    throw new TypeError('Ledger configuration update has unsupported fields.');
  }
  const id = emitted(value, 'id');
  const reasoning = emitted(value, 'reasoning');
  const text = emitted(value, 'text');
  if (
    (id !== undefined && id !== null && typeof id !== 'string') ||
    (reasoning === undefined && text === undefined) ||
    (reasoning !== undefined && !reasoningUpdate(reasoning)) ||
    (text !== undefined && !textUpdate(text))
  ) {
    throw new TypeError('Ledger history requires native configuration update fields.');
  }
}

// Accept only native reasoning fields that can be replayed as Responses input.
export function isNativeResponseReasoning(value: unknown): boolean {
  if (!isObj(value)) {
    return false;
  }
  const status = emitted(value, 'status');
  const content = emitted(value, 'content');
  const encrypted_content = emitted(value, 'encrypted_content');
  return (
    emitted(value, 'type') === 'reasoning' &&
    typeof emitted(value, 'id') === 'string' &&
    allEntries(
      emitted(value, 'summary'),
      (part) =>
        isObj(part) && emitted(part, 'type') === 'summary_text' && typeof emitted(part, 'text') === 'string',
    ) &&
    (content === undefined ||
      allEntries(
        content,
        (part) =>
          isObj(part) &&
          emitted(part, 'type') === 'reasoning_text' &&
          typeof emitted(part, 'text') === 'string',
      )) &&
    (encrypted_content === undefined ||
      encrypted_content === null ||
      typeof encrypted_content === 'string') &&
    (status === undefined || status === 'completed' || status === 'incomplete' || status === 'in_progress')
  );
}
