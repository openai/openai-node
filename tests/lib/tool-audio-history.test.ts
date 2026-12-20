import { toResponseInputItem, toResponseInputItems } from 'openai/lib/responses/ResponseInputItems';
import type OpenAI from 'openai';
import type {
  BetaResponseCustomToolCallOutputItem,
  BetaResponseFunctionToolCallOutputItem,
  BetaResponseInputItem,
} from 'openai/resources/beta/responses/responses';
import type {
  ResponseCustomToolCallOutputItem,
  ResponseFunctionToolCallOutputItem,
} from 'openai/resources/responses/responses';

describe.each(['function_call_output', 'custom_tool_call_output'] as const)('%s replay', (type) => {
  function stored(
    part: Partial<Record<'file_id' | 'audio_url' | 'format' | 'prompt_cache_breakpoint', unknown>>,
  ): ResponseFunctionToolCallOutputItem | ResponseCustomToolCallOutputItem {
    // Include malformed audio from application-managed history.
    const wire = JSON.stringify({
      id: 'out_123',
      call_id: 'call_1',
      status: 'completed',
      type,
      output: [
        { type: 'input_text', text: 'before' },
        { type: 'input_audio', ...part },
        { type: 'input_text', text: 'after' },
      ],
    });
    return JSON.parse(wire);
  }

  test.each([
    { file_id: 'file-123', prompt_cache_breakpoint: { mode: 'explicit', ttl: '30m' } },
    { audio_url: 'data:audio/x-wav;base64,AQID' },
    {
      audio_url: `data:audio/pcm;base64,${'AAAA'.repeat(200)}`,
      format: { type: 'audio/pcm', sample_rate: 24_000 },
    },
  ])('keeps a usable recording in order', (part) => {
    const item = stored(part);
    const before = JSON.stringify(item);
    expect(toResponseInputItems([item])).toMatchObject([{ call_id: 'call_1', output: item.output }]);
    expect(JSON.stringify(item)).toBe(before);
  });

  class HistoryRecord<T extends string> {
    readonly #kind: T;
    constructor(kind: T) {
      this.#kind = kind;
    }
    get type() {
      return this.#kind;
    }
  }

  test.each(['inherited', 'non-enumerable'])('rejects %s audio types that JSON omits', (kind) => {
    const recording = Object.assign(new HistoryRecord('input_audio'), { file_id: 'file-audio' });
    if (kind === 'non-enumerable') {
      Object.defineProperty(recording, 'type', { value: 'input_audio', enumerable: false });
    }
    const item = stored({});
    item.output = [{ type: 'input_text', text: 'before' }, recording];
    expect(JSON.stringify(recording)).toBe('{"file_id":"file-audio"}');
    expect(() => toResponseInputItems([item])).toThrow('items[0].output[1]');
    expect(toResponseInputItem(item)).toBeNull();
  });

  test('rejects a result whose discriminator is a prototype getter', () => {
    const result =
      type === 'function_call_output'
        ? new HistoryRecord('function_call_output')
        : new HistoryRecord('custom_tool_call_output');
    const item = Object.assign(result, {
      call_id: 'call_1',
      output: [{ type: 'input_audio' as const, file_id: 'file-a' }],
    });
    expect(JSON.stringify(item)).not.toContain(type);
    expect(toResponseInputItem(item)).toBeNull();
    expect(() => toResponseInputItems([item])).toThrow('items[0].output[0]');
  });

  test.each(['type', 'call_id'] as const)('rejects a hidden or accessor-backed %s', (key) => {
    const item = stored({ file_id: 'file-a' });
    const value = item[key];
    Object.defineProperty(item, key, { enumerable: false });
    expect(toResponseInputItem(item)).toBeNull();
    expect(() => toResponseInputItems([item])).toThrow('items[0].output[1]');
    Object.defineProperty(item, key, { enumerable: true, get: () => value });
    expect(toResponseInputItem(item)).toBeNull();
    expect(() => toResponseInputItems([item])).toThrow('items[0].output[1]');
  });

  test('rejects a non-enumerable output that JSON would omit', () => {
    const item = stored({ file_id: 'file-a' });
    Object.defineProperty(item, 'output', { enumerable: false });
    expect(JSON.stringify(item)).not.toContain('"output"');
    expect(toResponseInputItem(item)).toBeNull();
    expect(() => toResponseInputItems([item])).toThrow('items[0].output[1]');
  });

  test('keeps non-enumerable array elements that JSON serializes by index', () => {
    const item = stored({ file_id: 'file-a' });
    Object.defineProperty(item.output, 1, { enumerable: false });
    const expected = JSON.stringify(item.output);
    expect(JSON.stringify(toResponseInputItem(item))).toContain(expected);
    expect(JSON.stringify(toResponseInputItems([item]))).toContain(expected);
  });

  test('rejects a recording whose toJSON would remove the audio source', () => {
    const recording = {
      type: 'input_audio' as const,
      file_id: 'file-a',
      toJSON() {
        return { type: this.type };
      },
    };
    const item = stored({});
    item.output = [{ type: 'input_text', text: 'before' }, recording];
    expect(JSON.stringify(recording)).toBe('{"type":"input_audio"}');
    expect(toResponseInputItem(item)).toBeNull();
    expect(() => toResponseInputItems([item])).toThrow('items[0].output[1]');
  });

  test.each(['item', 'output', 'recording', 'format', 'breakpoint'] as const)(
    'rejects a serialization hook on the %s without invoking it',
    (target) => {
      const hook = vi.fn(() => ({}));
      const format = { type: 'audio/pcm', sample_rate: 24_000 };
      const prototype = {};
      Object.setPrototypeOf(format, prototype);
      const breakpoint = { mode: 'explicit' as const };
      const recording = {
        type: 'input_audio' as const,
        file_id: 'file-a',
        format,
        prompt_cache_breakpoint: breakpoint,
      };
      const item = stored({});
      const output = [{ type: 'input_text' as const, text: 'before' }, recording];
      item.output = output;
      const targets = { item, output, recording, format: prototype, breakpoint };
      Object.defineProperty(
        targets[target],
        'toJSON',
        target === 'recording' ? { get: hook } : { value: hook, enumerable: target === 'item' },
      );
      expect(toResponseInputItem(item)).toBeNull();
      expect(() => toResponseInputItems([item])).toThrow('items[0].output[1]');
      expect(hook).not.toHaveBeenCalled();
    },
  );

  test.each(['format', 'prompt_cache_breakpoint'] as const)(
    'rejects a getter for %s without invoking it or its serialization hook',
    (key) => {
      const hook = vi.fn(() => ({}));
      const value = key === 'format' ? { type: 'audio/pcm', sample_rate: 24_000 } : { mode: 'explicit' };
      Object.defineProperty(value, 'toJSON', { value: hook });
      const get = vi.fn(() => value);
      const recording = { type: 'input_audio' as const, file_id: 'file-a' };
      Object.defineProperty(recording, key, { enumerable: true, get });
      const item = stored({});
      item.output = [{ type: 'input_text', text: 'before' }, recording];
      expect(toResponseInputItem(item)).toBeNull();
      expect(() => toResponseInputItems([item])).toThrow('items[0].output[1]');
      expect(get).not.toHaveBeenCalled();
      expect(hook).not.toHaveBeenCalled();
    },
  );

  test.each(['type', 'part', 'output', 'result'] as const)(
    'rejects a changing %s before it can disguise audio as text',
    (key) => {
      function fixture() {
        const item = stored({});
        const audio = { type: 'input_audio' as const };
        const text = { type: 'input_text' as const, text: 'before' };
        const output = [text, audio];
        item.output = output;
        const fields = {
          type: [audio, 'type', text.type, audio.type],
          part: [output, 1, text, audio],
          output: [item, 'output', 'ok', output],
          result: [item, 'type', 'function_call', type],
        } as const;
        const [owner, field, first, next] = fields[key];
        const get = vi.fn().mockReturnValueOnce(first).mockReturnValue(next);
        Object.defineProperty(owner, field, { enumerable: true, get });
        return { item, get };
      }
      const single = fixture();
      expect(toResponseInputItem(single.item)).toBeNull();
      expect(single.get).not.toHaveBeenCalled();
      const list = fixture();
      expect(() => toResponseInputItems([list.item])).toThrow(
        key === 'output' ? 'items[0].output' : 'items[0].output[1]',
      );
      expect(list.get).not.toHaveBeenCalled();
    },
  );

  test('rejects a text part that serializes as audio without running its hook', () => {
    const item = stored({});
    const toJSON = vi.fn(() => ({ type: 'input_audio' }));
    const text = { type: 'input_text' as const, text: 'before', toJSON };
    item.output = [text];
    expect(toResponseInputItem(item)).toBeNull();
    expect(() => toResponseInputItems([item])).toThrow('items[0].output[0]');
    expect(toJSON).not.toHaveBeenCalled();
  });

  test('rejects a tag that becomes audio only during serialization', () => {
    const item = stored({});
    const toJSON = vi.fn(() => 'input_audio');
    Object.defineProperty(item.output[1], 'type', { value: { toJSON } });
    expect(toResponseInputItem(item)).toBeNull();
    expect(() => toResponseInputItems([item])).toThrow('items[0].output[1]');
    expect(toJSON).not.toHaveBeenCalled();
  });

  test('checks every part even when the output overrides findIndex', () => {
    const item = stored({});
    Object.defineProperty(item.output, 'findIndex', { value: () => -1 });
    expect(toResponseInputItem(item)).toBeNull();
    expect(() => toResponseInputItems([item])).toThrow('items[0].output[1]');
  });

  test.each(['output', 'part', 'file_id', 'sample_rate', 'ttl'] as const)(
    'rejects a getter that could change %s after validation',
    (key) => {
      const item = stored({});
      const format = { type: 'audio/pcm', sample_rate: 24_000 };
      const breakpoint = { mode: 'explicit' as const, ttl: '30m' as const };
      const recording = {
        type: 'input_audio' as const,
        file_id: 'file-a',
        format,
        prompt_cache_breakpoint: breakpoint,
      };
      const output = [{ type: 'input_text' as const, text: 'before' }, recording];
      item.output = output;
      const fields = {
        output: [item, 'output', output],
        part: [output, 1, recording],
        file_id: [recording, 'file_id', recording.file_id],
        sample_rate: [format, 'sample_rate', format.sample_rate],
        ttl: [breakpoint, 'ttl', breakpoint.ttl],
      } as const;
      const [owner, field, value] = fields[key];
      const get = vi.fn(() => value);
      Object.defineProperty(owner, field, { enumerable: true, get });
      expect(toResponseInputItem(item)).toBeNull();
      expect(() => toResponseInputItems([item])).toThrow(
        key === 'output' ? 'items[0].output' : 'items[0].output[1]',
      );
      expect(get).not.toHaveBeenCalled();
    },
  );

  test('allows a recording with an inert toJSON guard', () => {
    const recording = { type: 'input_audio' as const, file_id: 'file-a' };
    Object.defineProperty(recording, 'toJSON', { value: undefined });
    const item = stored({});
    item.output = [recording];
    expect(toResponseInputItem(item)).toMatchObject({ output: [recording] });
    expect(toResponseInputItems([item])).toMatchObject([{ output: [recording] }]);
  });

  test.each([
    {},
    { file_id: ' ' },
    { file_id: 'file-secret', audio_url: 'data:audio/wav;base64,AQID' },
    { audio_url: 'https://example.org/secret' },
    { audio_url: 'data:audio/pcm;base64,AAA=' },
    { audio_url: 'data:audio/pcm;base64,AQID', format: { type: 'audio/pcm', sample_rate: 24_000 } },
    { audio_url: 'data:audio/wav;base64,AQID', format: { type: 'audio/mpeg' } },
    { file_id: 'file-secret', prompt_cache_breakpoint: { mode: 'explicit', ttl: '5s' } },
  ])('does not leave a call behind when replay fails', (part) => {
    const item = stored(part);
    const call =
      type === 'function_call_output'
        ? ({ type: 'function_call', name: 'record', arguments: '{}', call_id: 'call_1' } as const)
        : ({ type: 'custom_tool_call', name: 'record', input: 'record', call_id: 'call_1' } as const);
    const before = JSON.stringify(item);
    expect(toResponseInputItem(item)).toBeNull();
    expect(() => toResponseInputItems([call, item])).toThrow(
      new TypeError(
        'Cannot replay tool audio at items[1].output[1]. Supply the original recording or continue from the stored response.',
      ),
    );
    expect(JSON.stringify(item)).toBe(before);
  });
});

test('only custom tool audio requires a call ID', () => {
  const output = [{ type: 'input_audio' as const, file_id: 'file-a' }];
  const item = { type: 'function_call_output' as const, output };
  expect(toResponseInputItem(item)).toStrictEqual(item);
  expect(toResponseInputItems([item])).toStrictEqual([item]);

  const custom = { type: 'custom_tool_call_output' as const, call_id: 'call_1', output };
  Reflect.deleteProperty(custom, 'call_id');
  expect(toResponseInputItem(custom)).toBeNull();
  expect(() => toResponseInputItems([custom])).toThrow('items[0].output[0]');
});

test.each([null, undefined])('replays custom audio with status %s', (status) => {
  const call = { type: 'custom_tool_call', name: 'record', input: 'record', call_id: 'call_1' } as const;
  const result = {
    type: 'custom_tool_call_output',
    call_id: call.call_id,
    output: [{ type: 'input_audio', file_id: 'file-audio' }],
  } satisfies OpenAI.Responses.ResponseInputItem;
  const item = { ...result, status };
  expect(toResponseInputItem(item)).toStrictEqual(result);
  expect(toResponseInputItems([call, item])).toStrictEqual([call, result]);
});

function compileOnly(
  client: OpenAI,
  savedFunction: ResponseFunctionToolCallOutputItem,
  savedCustom: ResponseCustomToolCallOutputItem,
  betaFunction: BetaResponseFunctionToolCallOutputItem,
  betaCustom: BetaResponseCustomToolCallOutputItem,
) {
  const custom: OpenAI.Responses.ResponseCustomToolCallOutput = {
    type: 'custom_tool_call_output',
    call_id: 'call_a',
    output: [
      { type: 'input_text', text: 'Recording from the meeting' },
      { type: 'input_audio', file_id: 'file-test' },
    ],
  };
  const result: OpenAI.Responses.ResponseInputItem.FunctionCallOutput = {
    type: 'function_call_output',
    call_id: 'call_b',
    output: [{ type: 'input_audio', audio_url: 'data:audio/wav;base64,AAAA' }],
  };
  client.responses.create({ model: 'test', input: [custom, result] });
  const mixed = {
    type: 'custom_tool_call_output',
    call_id: 'call_c',
    output: [
      { type: 'input_text', text: 'Recording', prompt_cache_breakpoint: null },
      { type: 'input_image', file_id: 'file-image' },
      { type: 'input_audio', file_id: 'file-audio' },
    ],
  } satisfies OpenAI.Responses.ResponseInputItem;
  // Both new requests and previously stored results must be accepted.
  const input = [
    savedFunction,
    savedCustom,
    { ...mixed, status: null },
  ] satisfies OpenAI.Responses.ResponseInputItem[];
  const betaInput = [betaFunction, betaCustom, { ...mixed, status: null }] satisfies BetaResponseInputItem[];
  client.responses.create({ model: 'test', input });
  client.responses.compact({ model: 'test', input });
  client.responses.inputTokens.count({ model: 'test', input });
  client.beta.responses.create({ model: 'test', input: betaInput });
  client.beta.responses.compact({ model: 'test', input: betaInput });
  client.beta.responses.inputTokens.count({ model: 'test', input: betaInput });

  // Stored images still have a detail level even when the caller omitted it.
  for (const { output } of [savedCustom, betaCustom]) {
    if (typeof output === 'string') {
      continue;
    }
    for (const part of output) {
      if (part.type === 'input_image') {
        part.detail.toUpperCase();
      }
    }
  }
}
void compileOnly;
