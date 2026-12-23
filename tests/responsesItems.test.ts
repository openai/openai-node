import OpenAI from 'openai/index';
import { toResponseInputItem, toResponseInputItems } from 'openai/lib/responses/ResponseInputItems';
import type {
  BetaResponseInputItem,
  BetaResponseInputMessageItem,
  BetaResponseOutputItem,
} from 'openai/resources/beta/responses/responses';
import type {
  ResponseInputItem,
  ResponseInputMessageItem,
  ResponseItem,
  ResponseOutputItem,
} from 'openai/resources/responses/responses';
import { expectType } from './utils/typing';

const openai = new OpenAI({ apiKey: 'example-api-key' });

function isInputCompatibleOutputItem(
  item: OpenAI.Responses.ResponseOutputItem,
): item is Exclude<
  OpenAI.Responses.ResponseOutputItem,
  | OpenAI.Responses.ResponseComputerToolCallOutputItem
  | OpenAI.Responses.ResponseOutputItem.AdditionalTools
  | Extract<ResponseOutputItem, { type: `video_${string}` }>
> {
  return (
    item.type !== 'computer_call_output' &&
    item.type !== 'additional_tools' &&
    !item.type.startsWith('video_')
  );
}

describe('responses item types', () => {
  test('replays a compacted tool update without adding function defaults', () => {
    const history = [
      { id: 'cmp_123', type: 'compaction', encrypted_content: 'synthetic' },
      {
        id: 'cnfu_123',
        type: 'configuration_update',
        tools: { add: [{ definition: { type: 'function', name: 'lookup' } }] },
      },
    ] satisfies ResponseOutputItem[];

    expectType<BetaResponseOutputItem[]>(history);
    expectType<ResponseInputItem[]>(history);
    expectType<BetaResponseInputItem[]>(history);
    expect(toResponseInputItems(history)).toEqual(history);
  });

  test('incomplete web search calls are valid stable and beta input and output items', () => {
    const item = {
      id: 'ws_123',
      type: 'web_search_call',
      status: 'incomplete',
      action: { type: 'search', query: 'synthetic query' },
    } as const;

    expectType<ResponseOutputItem>(item);
    expectType<ResponseInputItem>(item);
    expectType<BetaResponseOutputItem>(item);
    expectType<BetaResponseInputItem>(item);
  });

  test('response output items are compatible with input items', async () => {
    expect(true).toBe(true);
  });
});

const unused = async () => {
  const response = await openai.responses.create({
    model: 'gpt-5.1',
    input: 'You are a helpful assistant.',
  });

  const history: (ResponseInputItem | ResponseOutputItem)[] = [
    {
      type: 'function_call_output',
      call_id: 'call_123',
      output: 'done',
    },
    ...response.output,
  ];

  await openai.responses.create({
    model: 'gpt-5.1',
    // check type compatibility
    input: response.output.filter(isInputCompatibleOutputItem),
  });
  await openai.responses.create({
    model: 'gpt-5.1',
    // check mixed history normalization
    input: toResponseInputItems(history),
  });
  expect(true).toBe(true);
};

function frame(timestamp_seconds: number) {
  return { timestamp_seconds, image_url: 'data:image/jpeg;base64,AAAA' };
}

describe('normalizing video history', () => {
  const clientCall = {
    type: 'video_metadata_call',
    id: 'vmc_1',
    call_id: 'client-metadata',
    execution: 'client',
    video_id: 'clip',
  } as const;
  const host = { execution: 'server', file_id: 'file-clip' } as const;
  const hostedMetadataCall = {
    ...host,
    type: 'video_metadata_call',
    id: 'vmc_2',
    call_id: 'hosted-metadata',
  } as const;
  const hostedMetadata = {
    type: 'video_metadata_call_output',
    id: 'vmco_2',
    call_id: 'hosted-metadata',
    execution: 'server',
    output: { width: 640, height: 480, duration_seconds: 1 / 30, has_audio: false },
  } as const;
  const hostedReadCall = {
    ...host,
    type: 'video_read_call',
    id: 'vrc_1',
    call_id: 'hosted-read',
    status: 'completed',
    start_seconds: 0,
    end_seconds: 1,
    modalities: ['audio'],
  } satisfies ResponseOutputItem;
  const hostedRead = {
    type: 'video_read_call_output',
    id: 'vrco_1',
    call_id: 'hosted-read',
    status: 'completed',
    execution: 'server',
    output: 'Audio unavailable',
  } as const;
  const clientMetadata = {
    type: 'video_metadata_call_output',
    id: 'vmco_1',
    call_id: 'client-metadata',
    execution: 'client',
    output: { width: 640, height: 480, duration_seconds: 1, source_fps: 30, has_audio: false },
  } as const;
  test('keeps client calls and results supplied on separate turns', () => {
    expect(toResponseInputItems([clientCall])).toEqual([clientCall]);
    expect(toResponseInputItems([clientMetadata])).toEqual([clientMetadata]);
  });

  test('only explicit server metadata may omit the frame rate or supply a diagnostic', () => {
    const { execution: _execution, ...implicitClient } = clientMetadata;
    for (const item of [clientMetadata, implicitClient]) {
      expectType<ResponseInputItem>(item);
      expectType<BetaResponseInputItem>(item);
      expect(toResponseInputItem(item)).toEqual(item);
      for (const output of [
        'unavailable',
        hostedMetadata.output,
        { ...hostedMetadata.output, source_fps: null },
      ]) {
        const invalid = { ...item };
        Reflect.set(invalid, 'output', output);
        expect(toResponseInputItem(invalid)).toBeNull();
      }
    }
    for (const item of [hostedMetadata, { ...hostedMetadata, output: 'unavailable' }]) {
      expectType<ResponseInputItem>(item);
      expectType<BetaResponseInputItem>(item);
      expect(toResponseInputItems([hostedMetadataCall, item])).toEqual([hostedMetadataCall, item]);
    }
    const unknownMode = { ...clientMetadata };
    Reflect.set(unknownMode, 'execution', 'unknown');
    expect(toResponseInputItem(unknownMode)).toBeNull();
  });

  test('matches only calls and results whose required fields survive projection', () => {
    for (const [call, result] of [
      [hostedMetadataCall, hostedMetadata],
      [hostedReadCall, hostedRead],
    ] as const) {
      const first = { ...call };
      Object.defineProperty(first, 'id', { enumerable: false });
      expect(toResponseInputItem(first)).toBeNull();
      expect(toResponseInputItems([first, call, result])).toEqual([call, result]);
      const hidden = { ...result };
      Object.defineProperty(hidden, 'output', { enumerable: false });
      expect(toResponseInputItem(hidden)).toBeNull();
      expect(toResponseInputItems([call, hidden, result])).toEqual([call, result]);
    }
  });

  test('rejects nested media fields that JSON will omit before pairing', () => {
    const metadata = { ...hostedMetadata, output: { ...hostedMetadata.output } };
    Object.defineProperty(metadata.output, 'has_audio', { enumerable: false });
    expect(toResponseInputItems([hostedMetadataCall, metadata, hostedMetadata])).toEqual([
      hostedMetadataCall,
      hostedMetadata,
    ]);
    const audio = { start_seconds: 0, audio_url: 'data:audio/pcm;base64,AAAAAA==' };
    Object.defineProperty(audio, 'audio_url', { enumerable: false });
    const read = { ...hostedRead, output: { audio } };
    expect(toResponseInputItems([hostedReadCall, read, hostedRead])).toEqual([hostedReadCall, hostedRead]);
  });

  test('checks optional result IDs before consuming a pending video call', () => {
    for (const [call, result] of [
      [hostedMetadataCall, hostedMetadata],
      [hostedReadCall, hostedRead],
    ] as const) {
      const invalid = { ...result };
      Reflect.set(invalid, 'id', 7);
      expect(toResponseInputItems([call, invalid, result])).toEqual([call, result]);
      const { id: _id, ...withoutId } = result;
      for (const valid of [withoutId, { ...result, id: null }]) {
        expect(toResponseInputItems([call, valid])).toEqual([call, valid]);
      }
    }
  });

  test('skips missing or malformed output before pairing a usable hosted result', () => {
    for (const [call, result] of [
      [hostedMetadataCall, hostedMetadata],
      [hostedReadCall, hostedRead],
    ] as const) {
      const invalid = { ...result };
      Reflect.deleteProperty(invalid, 'output');
      expect(toResponseInputItems([call, invalid, result])).toEqual([call, result]);
      for (const output of [null, false, [], { frames: {} }, { frames: [null] }]) {
        Reflect.set(invalid, 'output', output);
        expect(toResponseInputItems([call, invalid, result])).toEqual([call, result]);
      }
    }
  });

  test('skips sparse modalities and frames without displacing a valid hosted pair', () => {
    const call = {
      ...hostedReadCall,
      modalities: ['frames'],
      frames: { fps: 1 },
    } satisfies ResponseOutputItem;
    const result = { ...hostedRead, output: { frames: [frame(0)] } };
    const partialCall = { ...call, modalities: [...call.modalities] };
    const partialResult = { ...result, output: { frames: [...result.output.frames] } };
    Reflect.deleteProperty(partialCall.modalities, 0);
    Reflect.deleteProperty(partialResult.output.frames, 0);
    expect(toResponseInputItems([partialCall, call, hostedRead])).toEqual([call, hostedRead]);
    expect(toResponseInputItems([call, partialResult, result])).toEqual([call, result]);
  });

  test('checks diagnostic length in Unicode code points before pairing hosted video results', () => {
    for (const output of ['', 'x'.repeat(2001), '🎞'.repeat(2001)]) {
      const read = { ...hostedRead, output };
      const metadata = { ...hostedMetadata, output };
      expect(toResponseInputItems([hostedReadCall, read, hostedRead])).toEqual([hostedReadCall, hostedRead]);
      expect(toResponseInputItems([hostedMetadataCall, metadata, hostedMetadata])).toEqual([
        hostedMetadataCall,
        hostedMetadata,
      ]);
    }
    for (const output of ['x', 'Line 1\nLine 2', '🎞'.repeat(2000)]) {
      const pair = [hostedReadCall, { ...hostedRead, output }];
      const metadata = [hostedMetadataCall, { ...hostedMetadata, output }];
      expect(toResponseInputItems(pair)).toEqual(pair);
      expect(toResponseInputItems(metadata)).toEqual(metadata);
    }
  });

  test('omits the completed diagnostic for an incomplete read with no file ID', () => {
    const rejected = {
      type: 'video_read_call',
      id: 'vrc_rejected',
      status: 'incomplete',
      call_id: hostedRead.call_id,
    } as const;
    expect(toResponseInputItems([rejected, hostedRead])).toEqual([]);
  });

  test('retains interleaved hosted pairs in order and drops only the pair with redacted media', () => {
    const items = [hostedReadCall, hostedMetadataCall, hostedRead, hostedMetadata];
    expect(toResponseInputItems(items)).toEqual(items);
    const redacted = { ...hostedRead, output: { audio: { start_seconds: 0 } } };
    expect(toResponseInputItems([hostedReadCall, hostedMetadataCall, redacted, hostedMetadata])).toEqual([
      hostedMetadataCall,
      hostedMetadata,
    ]);
  });

  test('replays a local read without an explicit execution mode before its client result', () => {
    const call = {
      id: 'vrc_local',
      type: 'video_read_call',
      call_id: 'local-read',
      video_id: 'clip',
      status: 'completed',
      start_seconds: 0,
      end_seconds: 1,
      modalities: ['audio'],
    } satisfies ResponseOutputItem;
    const result = { ...hostedRead, id: 'vrco_local', call_id: call.call_id, execution: 'client' } as const;
    expect(toResponseInputItems([call, result])).toEqual([{ ...call, execution: 'client' }, result]);
    expect(call).not.toHaveProperty('execution');
    expect(toResponseInputItems([{ ...call, file_id: 'file-clip' }])).toEqual([]);
    expect(toResponseInputItems([{ ...call, execution: 'server' } satisfies ResponseOutputItem])).toEqual([]);
  });

  test('infers server execution for an unambiguous hosted read before pairing it', () => {
    const { execution: _execution, ...call } = hostedReadCall;
    expect(toResponseInputItems([call])).toEqual([]);
    expect(toResponseInputItems([call, hostedRead])).toEqual([hostedReadCall, hostedRead]);
    expect(toResponseInputItems([{ ...call, video_id: 'clip' }, hostedRead])).toEqual([]);
    expect(
      toResponseInputItems([{ ...call, execution: 'client' } satisfies ResponseOutputItem, hostedRead]),
    ).toEqual([]);
    expect(call).not.toHaveProperty('execution');
  });

  test('does not let a stored call without an item ID displace the complete pair', () => {
    for (const [call, result] of [
      [hostedReadCall, hostedRead],
      [hostedMetadataCall, hostedMetadata],
    ] as const) {
      const missingID = { ...call };
      Reflect.deleteProperty(missingID, 'id');
      expect(toResponseInputItems([missingID, call, result])).toEqual([call, result]);
    }
  });

  test('preserves video data URL parameters without rewriting the recorded media', () => {
    const call = {
      ...hostedReadCall,
      modalities: ['frames', 'audio'],
      frames: { fps: 1 },
    } satisfies ResponseOutputItem;
    const frames = [{ ...frame(0), image_url: 'data:image/png;name=frame.png;base64, AA==' }];
    const audio = { start_seconds: 0, audio_url: 'data:audio/pcm;BaSe64;rate=24000,AQID BA==' };
    const read = { ...hostedRead, output: { frames, audio } };
    expect(toResponseInputItems([call, read])).toEqual([call, read]);

    const client = {
      ...hostedRead,
      execution: 'client',
      output: {
        frames: [{ ...frame(0), image_url: 'data:image/png;BASE64,AA==' }],
        audio: { start_seconds: 0, audio_url: 'data:audio/wav;name=clip;bAsE64,UklGRgAAAABXQVZF' },
      },
    } satisfies ResponseOutputItem;
    expect(toResponseInputItem(client)).toEqual(client);
  });

  test('invalid hosted media cannot claim a pending call before its usable result', () => {
    const call = {
      ...hostedReadCall,
      modalities: ['frames', 'audio'],
      frames: { fps: 1 },
    } satisfies ResponseOutputItem;
    for (const audio_url of [
      'https://example.invalid/clip.wav',
      'data:audio/wav;base64,AAAA',
      'data:audio/pcm;base64,',
      'data:audio/pcm;base64,not-base64',
      'data:audio/pcm;rate=24000,AAAAAA==',
      'data:audio/pcm;base64;BASE64,AAAAAA==',
      'data:audio/pcm;rate=24000;BASE64,AA==',
      'data:audio/pcm;rate=24000;BASE64,AA?=',
    ]) {
      const invalid = { ...hostedRead, output: { audio: { start_seconds: 0, audio_url } } };
      expect(toResponseInputItems([call, invalid, hostedRead])).toEqual([call, hostedRead]);
    }
    for (const image_url of [
      'https://example.invalid/frame.jpg',
      'data:image/png;base64,',
      'data:image/png;name=frame.png;BASE64,AA?=',
      'data:image/png;BASE64,AAA',
      'data:text/plain;base64,AAAA',
    ]) {
      const invalid = { ...hostedRead, output: { frames: [{ timestamp_seconds: 0, image_url }] } };
      expect(toResponseInputItems([call, invalid, hostedRead])).toEqual([call, hostedRead]);
    }
  });

  test('checks source IDs in UTF-8 bytes and call IDs in code points before pairing', () => {
    const limit = '🎬'.repeat(64);
    const source = 'é'.repeat(32);
    expect(toResponseInputItem({ ...clientCall, video_id: `${source}é` })).toBeNull();
    expect(toResponseInputItem({ ...hostedReadCall, file_id: `${source}é` })).toBeNull();
    for (const invalid of ['', 'x'.repeat(65), `${limit}x`]) {
      for (const [call, result] of [
        [hostedReadCall, hostedRead],
        [hostedMetadataCall, hostedMetadata],
      ] as const) {
        expect(toResponseInputItems([{ ...call, file_id: invalid }, call, result])).toEqual([call, result]);
        expect(toResponseInputItem({ ...call, call_id: invalid })).toBeNull();
        expect(toResponseInputItem({ ...result, call_id: invalid })).toBeNull();
      }
      expect(toResponseInputItem({ ...clientCall, video_id: invalid })).toBeNull();
    }
    const pair = [
      { ...hostedReadCall, file_id: source, call_id: limit },
      { ...hostedRead, call_id: limit },
    ];
    expect(toResponseInputItems(pair)).toEqual(pair);
    expect(toResponseInputItem({ ...clientCall, video_id: source })).not.toBeNull();
  });

  const pcmResult = (payload: string) => ({
    ...hostedRead,
    output: { audio: { start_seconds: 0, audio_url: `data:audio/pcm;base64,${payload}` } },
  });

  test('skips odd-length PCM and oversized audio URLs without losing a later result', () => {
    for (const payload of ['AA==', 'AAAA', 'AAAAAAA=']) {
      expect(toResponseInputItems([hostedReadCall, pcmResult(payload), hostedRead])).toEqual([
        hostedReadCall,
        hostedRead,
      ]);
    }
    expect(toResponseInputItem(pcmResult('A'.repeat(50 * 1024 * 1024)))?.type).toBeUndefined();
    for (const payload of ['AAA=', 'AAAAAA==', 'AAAAAAAA']) {
      const pair = [hostedReadCall, pcmResult(payload)];
      expect(toResponseInputItems(pair)).toEqual(pair);
    }
  });

  test('validates frame options before reserving a read ID', () => {
    const size = { width: 1, height: 4_294_967_295 };
    const crop = { ...size, x: 0, y: 4_294_967_295 };
    const call = {
      ...hostedReadCall,
      modalities: ['frames'],
      frames: { fps: 1, size, crop },
    } satisfies ResponseOutputItem;
    for (const frames of [
      { fps: 1, size: { width: 0, height: 1 } },
      { fps: 1, size: { ...size, height: 4_294_967_296 } },
      { fps: 1, crop: { ...crop, width: 1.5 } },
      { fps: 1, crop: { ...crop, x: -1 } },
      { fps: 1, crop: { ...crop, y: 4_294_967_296 } },
      { fps: 1, crop: { ...crop, y: 0.5 } },
      { fps: 0 },
      { fps: Number.NaN },
    ]) {
      expect(toResponseInputItems([{ ...call, frames }, call, hostedRead])).toEqual([call, hostedRead]);
    }
    const duplicate = { ...call, modalities: ['frames', 'frames'] } satisfies ResponseOutputItem;
    expect(toResponseInputItems([duplicate, call, hostedRead])).toEqual([call, hostedRead]);
  });

  test('checks the decoded frame size before consuming a hosted read', () => {
    const call = {
      ...hostedReadCall,
      modalities: ['frames'],
      frames: { fps: 1 },
    } satisfies ResponseOutputItem;
    // Both payloads have the same encoded length. One padding byte makes exactly 50 MiB.
    const prefix = `data:image/jpeg;base64,${'A'.repeat(Math.ceil((50 * 1024 * 1024) / 3) * 4 - 1)}`;
    const result = (suffix: string) => ({
      ...hostedRead,
      output: { frames: [{ timestamp_seconds: 0, image_url: `${prefix}${suffix}` }] },
    });
    const atLimit = result('=');
    const replay = toResponseInputItems([call, result('A'), atLimit]);
    expect(replay[1]?.type === 'video_read_call_output' && replay[1].output === atLimit.output).toBe(true);
  });

  test('checks the frame count before consuming a hosted read', () => {
    const call = {
      ...hostedReadCall,
      modalities: ['frames'],
      frames: { fps: 1 },
    } satisfies ResponseOutputItem;
    const frames = Array.from({ length: 16_385 }, (_, i) => frame(i / 16_385));
    const oversized = { ...hostedRead, output: { frames } };
    const replay = toResponseInputItems([call, oversized, hostedRead]);
    expect(replay[1]?.type === 'video_read_call_output' && replay[1].output === hostedRead.output).toBe(true);
    expect(toResponseInputItem({ ...hostedRead, output: { frames: frames.slice(1) } })).not.toBeNull();
  });

  test('rejects invalid video timing before pairing a hosted result', () => {
    const call = {
      ...hostedReadCall,
      modalities: ['frames', 'audio'],
      frames: { fps: 1 },
    } satisfies ResponseOutputItem;
    const audio = { audio_url: 'data:audio/pcm;base64,AAAAAA==', start_seconds: 0 };
    const good = { ...hostedRead, output: { audio, frames: [frame(0), frame(0.5)] } };
    for (const output of [
      { audio: { ...audio, start_seconds: -1 } },
      { audio: { ...audio, start_seconds: Number.NaN } },
      { frames: [frame(-1)] },
      { frames: [frame(Infinity)] },
      { frames: [frame(0), frame(0)] },
      { frames: [frame(0.5), frame(0)] },
    ]) {
      const invalid = { ...hostedRead, output };
      expect(toResponseInputItem(invalid)).toBeNull();
      expect(toResponseInputItems([call, invalid, good])).toEqual([call, good]);
    }
  });

  test('checks the inclusive start and exclusive end before consuming a hosted read', () => {
    const call = {
      ...hostedReadCall,
      start_seconds: 0.25,
      modalities: ['frames'],
      frames: { fps: 4 },
    } satisfies ResponseOutputItem;
    const good = { ...hostedRead, output: { frames: [frame(0.25), frame(0.75)] } };
    for (const frames of [[frame(0)], [frame(0), frame(0.5)], [frame(1)], [frame(0.5), frame(1)]]) {
      const invalid = { ...hostedRead, output: { frames } };
      expect(toResponseInputItems([call, invalid, good])).toEqual([call, good]);
    }
  });

  test('checks read parameters before reserving a hosted call ID', () => {
    for (const change of [
      { start_seconds: -1 },
      { start_seconds: Number.NaN },
      { start_seconds: 1 },
      { end_seconds: -1 },
      { end_seconds: Infinity },
      { compression: -0.1 },
      { compression: 1.1 },
      { compression: Number.NaN },
    ]) {
      const invalid = { ...hostedReadCall, ...change };
      expect(toResponseInputItem(invalid)).toBeNull();
      expect(toResponseInputItems([invalid, hostedReadCall, hostedRead])).toEqual([
        hostedReadCall,
        hostedRead,
      ]);
    }
    for (const compression of [0, 1, null]) {
      const call = { ...hostedReadCall, compression };
      expect(toResponseInputItems([call, hostedRead])).toEqual([call, hostedRead]);
    }
  });

  test('requires a boolean has_audio before pairing a metadata result', () => {
    const incomplete = { ...hostedMetadata, output: { ...hostedMetadata.output } };
    Reflect.deleteProperty(incomplete.output, 'has_audio');
    expect(toResponseInputItems([hostedMetadataCall, incomplete, hostedMetadata])).toEqual([
      hostedMetadataCall,
      hostedMetadata,
    ]);
    Reflect.set(incomplete.output, 'has_audio', 'false');
    expect(toResponseInputItem(incomplete)).toBeNull();
  });

  test('requires a positive video duration and a positive frame rate when supplied', () => {
    for (const key of ['duration_seconds', 'source_fps']) {
      for (const value of [0, -1, Infinity, Number.NaN]) {
        const bad = { ...hostedMetadata, output: { ...hostedMetadata.output, [key]: value } };
        expect(toResponseInputItems([hostedMetadataCall, bad, hostedMetadata])).toEqual([
          hostedMetadataCall,
          hostedMetadata,
        ]);
        expect(
          toResponseInputItem({ ...clientMetadata, output: { ...clientMetadata.output, [key]: value } }),
        ).toBeNull();
      }
    }
    const valid = { ...clientMetadata, output: { ...clientMetadata.output, source_fps: 0.25 } };
    expect(toResponseInputItem(valid)).toEqual(valid);
  });

  test('requires positive 32-bit pixel dimensions for server and client metadata', () => {
    for (const key of ['width', 'height']) {
      for (const value of [0, -1, 1.5, 4_294_967_296, Infinity, Number.NaN]) {
        const bad = { ...hostedMetadata, output: { ...hostedMetadata.output, [key]: value } };
        expect(toResponseInputItems([hostedMetadataCall, bad, hostedMetadata])).toEqual([
          hostedMetadataCall,
          hostedMetadata,
        ]);
        expect(
          toResponseInputItem({ ...clientMetadata, output: { ...clientMetadata.output, [key]: value } }),
        ).toBeNull();
      }
    }
    const valid = {
      ...clientMetadata,
      output: { ...clientMetadata.output, width: 1, height: 4_294_967_295 },
    };
    expect(toResponseInputItem(valid)).toEqual(valid);
  });

  test('preserves the original PCM data URL when replaying a hosted read', () => {
    const audio = { start_seconds: 0, audio_url: 'data:audio/pcm;base64,AAAAAA==' };
    const result = { ...hostedRead, output: { audio } };
    const history = [hostedReadCall, result];
    const before = structuredClone(history);
    expect(toResponseInputItems(history)).toEqual(before);
    expect(history).toEqual(before);
  });

  test('replays the available tracks for a hosted interval and rejects unrequested media', () => {
    const call = {
      ...hostedReadCall,
      modalities: ['frames', 'audio'],
      frames: { fps: 1 },
    } satisfies ResponseOutputItem;
    const audio = { start_seconds: 0, audio_url: 'data:audio/pcm;base64,AAAAAA==' };
    const frames = [frame(0)];
    for (const output of [{ audio }, { audio, frames: [] }, { frames }, { frames, audio }]) {
      const pair = [call, { ...hostedRead, output }];
      expect(toResponseInputItems(pair)).toEqual(pair);
    }
    const framesOnly = { ...call, modalities: ['frames'] } satisfies ResponseOutputItem;
    for (const request of [framesOnly, hostedReadCall]) {
      const unexpected = { ...hostedRead, output: { frames, audio } };
      expect(toResponseInputItems([request, unexpected])).toEqual([]);
      expect(toResponseInputItems([request, unexpected, hostedRead])).toEqual([request, hostedRead]);
    }
    expect(toResponseInputItems([call, hostedRead])).toEqual([call, hostedRead]);
  });

  test('requires a preceding hosted call of the same kind and a usable result', () => {
    expect(toResponseInputItems([hostedRead, hostedReadCall])).toEqual([]);
    const wrongKind = { ...hostedMetadata, call_id: hostedRead.call_id };
    expect(toResponseInputItems([hostedReadCall, wrongKind])).toEqual([]);
    expect(toResponseInputItems([hostedReadCall, { ...hostedRead, output: { frames: [] } }])).toEqual([]);
    const missingOptions = { ...hostedReadCall, modalities: ['frames'] } satisfies ResponseOutputItem;
    expect(toResponseInputItems([missingOptions, hostedRead])).toEqual([]);
    expect(toResponseInputItems([hostedReadCall, hostedReadCall, hostedRead])).toEqual([
      hostedReadCall,
      hostedRead,
    ]);
  });

  test('keeps completed calls and diagnostics and omits in-progress items', () => {
    expect(
      toResponseInputItems([
        hostedMetadataCall,
        hostedMetadata,
        hostedReadCall,
        hostedRead,
        { ...hostedReadCall, status: 'in_progress', id: 'vrc_pending', call_id: 'pending' },
        {
          type: 'video_read_call_output',
          id: 'vrco_pending',
          call_id: 'pending',
          status: 'in_progress',
          execution: 'server',
        },
        clientCall,
        clientMetadata,
      ]),
    ).toEqual([hostedMetadataCall, hostedMetadata, hostedReadCall, hostedRead, clientCall, clientMetadata]);
  });
});

type ReturnedInputMessage = ResponseItem.Message;

function storedMessage(
  content: ReturnedInputMessage['content'],
  role: ReturnedInputMessage['role'] = 'user',
): ReturnedInputMessage {
  return { id: 'msg_stored', type: 'message', role, content };
}

// Compile against the published annotations and actual list resource types. Never
// execute these calls: the regression concerns source compatibility, not a model.
const replayPublishedMessages = async (
  client: OpenAI,
  stable: ResponseInputMessageItem,
  beta: BetaResponseInputMessageItem,
) => {
  expectType<ResponseInputItem>(stable);
  expectType<BetaResponseInputItem>(beta);
  toResponseInputItems([stable, beta]);
  await client.responses.create({ model: 'test-model', input: [stable] });
  await client.beta.responses.create({ model: 'test-model', input: [beta] });
  const {
    data: [listed],
  } = await client.responses.inputItems.list('resp_test');
  if (listed?.type === 'message' && listed.role !== 'assistant') {
    await client.responses.create({ model: 'test-model', input: toResponseInputItems([listed]) });
  }
  const {
    data: [betaListed],
  } = await client.beta.responses.inputItems.list('resp_test');
  if (betaListed?.type === 'message' && betaListed.role !== 'assistant') {
    await client.beta.responses.create({ model: 'test-model', input: toResponseInputItems([betaListed]) });
  }
};

describe('normalizing stored media messages', () => {
  test.each([
    { sample_rate: 8000, replayable: true },
    { sample_rate: 7999, replayable: false },
  ])('validates $sample_rate Hz audio when the message type is omitted', ({ sample_rate, replayable }) => {
    const message = {
      role: 'user',
      content: [{ type: 'input_audio', file_id: 'file_audio', format: { type: 'audio/pcm', sample_rate } }],
    } satisfies ResponseInputItem;
    expect(toResponseInputItem(message)).toBe(replayable ? message : null);
    expect(toResponseInputItems([message])).toEqual(replayable ? [message] : []);
  });

  test('preserves item references with an omitted type', () => {
    const reference = { id: 'item_1' };
    expect(toResponseInputItem(reference)).toBe(reference);
  });

  test('omits audio whose only source is not enumerable', () => {
    const audio = { type: 'input_audio', file_id: 'file_audio' } as const;
    Object.defineProperty(audio, 'file_id', { enumerable: false });
    const message = storedMessage([audio]);
    expect(toResponseInputItem(message)).toBeNull();
    expect(toResponseInputItems([message])).toEqual([]);
  });

  test('ignores audio format fields that JSON serialization omits', () => {
    const format = { type: 'audio/wav' } as const;
    // JavaScript callers can explicitly pass undefined for an optional property.
    Object.assign(format, { sample_rate: undefined });
    const message = storedMessage([
      { type: 'input_text', text: 'Keep this recording' },
      { type: 'input_audio', file_id: 'file_audio', format },
    ]);
    expect(toResponseInputItem(message)).toBe(message);
    expect(toResponseInputItems([message])).toEqual([message]);
  });

  test('preserves valid source data, fields, and object identity', () => {
    const message = storedMessage([
      { type: 'input_text', text: 'Keep this recording' },
      { type: 'input_audio', file_id: 'file_audio', format: { type: 'audio/wav' } },
      {
        type: 'input_audio',
        audio_url: `data:audio/pcm;base64,${Buffer.alloc(600).toString('base64')}`,
        format: { type: 'audio/pcm', sample_rate: 24_000 },
      },
      { type: 'input_video_reference', execution: 'server', file_id: 'file_video' },
    ]);
    const before = structuredClone(message);
    expect(toResponseInputItem(message)).toBe(message);
    expect(toResponseInputItems([message])).toEqual([before]);
    expect(message).toEqual(before);
  });

  test.each([
    { type: 'input_audio', file_id: 'file_audio' },
    { type: 'input_audio', audio_url: 'data:audio/wav;base64,AAAA' },
    { type: 'input_video_reference', execution: 'client', video_id: 'clip' },
  ] satisfies ReturnedInputMessage['content'])('preserves each usable source: %j', (part) => {
    const message = storedMessage([part]);
    expect(toResponseInputItem(message)).toBe(message);
  });

  test.each([
    { type: 'input_audio' },
    { type: 'input_audio', file_id: '' },
    { type: 'input_audio', audio_url: 'https://example.invalid/audio.wav' },
    { type: 'input_audio', audio_url: 'data:audio/wav;rate=8000;base64,AAAA' },
    { type: 'input_audio', audio_url: 'data:audio/wav;BASE64,AAAA' },
    { type: 'input_audio', file_id: 'file_audio', audio_url: 'data:audio/wav;base64,AAAA' },
    { type: 'input_audio', file_id: 'file_audio', format: { type: 'unknown' } },
    { type: 'input_audio', file_id: 'file_audio', format: { type: 'audio/wav', sample_rate: 24_000 } },
    { type: 'input_audio', file_id: 'file_audio', format: { type: 'audio/pcm' } },
    { type: 'input_audio', file_id: 'file_audio', format: { type: 'audio/pcm', sample_rate: 7999 } },
    { type: 'input_audio', file_id: 'file_audio', format: { type: 'audio/pcm', sample_rate: 48_001 } },
    { type: 'input_audio', file_id: 'file_audio', format: { type: 'audio/pcm', sample_rate: 24_000.5 } },
  ] satisfies ReturnedInputMessage['content'])(
    'omits the whole message with unrepresentable audio: %j',
    (part) => {
      const message = storedMessage([
        { type: 'input_text', text: 'Do not silently remove just the audio' },
        part,
      ]);
      expect(toResponseInputItem(message)).toBeNull();
      expect(toResponseInputItems([message])).toEqual([]);
    },
  );

  test.each(['developer', 'system'] as const)('does not replay media from a %s message', (role) => {
    expect(
      toResponseInputItem(storedMessage([{ type: 'input_audio', file_id: 'file_audio' }], role)),
    ).toBeNull();
  });

  test.each([32, 33])('checks %i two-byte characters in a client video ID with adjacent text', (length) => {
    const message = storedMessage([
      { type: 'input_text', text: 'Watch this clip' },
      { type: 'input_video_reference', execution: 'client', video_id: 'é'.repeat(length) },
    ]);
    expect(toResponseInputItems([message])).toEqual(length === 32 ? [message] : []);
  });

  test('accepts an omitted video source represented by undefined', () => {
    const hosted = {
      type: 'input_video_reference',
      execution: 'server',
      file_id: 'file_video',
      video_id: undefined,
    } as const;
    const client = {
      type: 'input_video_reference',
      execution: 'client',
      video_id: 'clip',
      file_id: undefined,
    } as const;
    const message = storedMessage([hosted, client]);
    expect(toResponseInputItem(message)).toBe(message);
  });

  test('drops a sparse media message instead of replaying null content', () => {
    const message = storedMessage([
      { type: 'input_text', text: 'Watch this clip' },
      { type: 'input_video_reference', execution: 'server', file_id: 'file_video' },
    ]);
    Reflect.deleteProperty(message.content, 1);
    expect(toResponseInputItems([message])).toEqual([]);
  });

  test('omits invalid stored video IDs without mutating the message', () => {
    const message = storedMessage([
      { type: 'input_video_reference', execution: 'server', file_id: 'file_video' },
    ]);
    const [video] = message.content;
    if (video && 'file_id' in video) {
      Reflect.deleteProperty(video, 'file_id');
    }
    const before = structuredClone(message);
    expect(toResponseInputItem(message)).toBeNull();
    expect(message).toEqual(before);
  });

  test.each(['clip', 'File-123', 'file-foo.bar', 'file-🔥', `file${'x'.repeat(61)}`])(
    'omits the whole message for an invalid hosted reference %s',
    (file_id) => {
      const message = storedMessage([
        { type: 'input_text', text: 'Watch this clip' },
        { type: 'input_video_reference', execution: 'server', file_id },
      ]);
      expect(toResponseInputItems([message])).toEqual([]);
    },
  );

  test('removes output provenance while preserving unrelated media fields', () => {
    const message = {
      ...storedMessage([{ type: 'input_audio', file_id: 'file_audio' }]),
      created_by: 'agent_fixture',
    };
    const input = toResponseInputItem(message);
    expect(input).toEqual({ id: message.id, type: 'message', role: 'user', content: message.content });
    expect(input).not.toBe(message);
    expect(message.created_by).toBe('agent_fixture');
  });
});
