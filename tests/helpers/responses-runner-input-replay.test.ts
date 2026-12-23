import OpenAI from 'openai';
import { ResponsesToolRunner } from 'openai/helpers/responses-tool-runner';
import type { ResponsesRunnerCheckpoint } from 'openai/helpers/responses-tool-runner';
import { expect, test } from 'vitest';

const message = {
  id: 'msg_fixture',
  type: 'message',
  role: 'assistant',
  status: 'completed',
  content: [{ type: 'output_text', text: 'done', annotations: [] }],
};

const fileCases = [
  { fields: { file_data: 42 }, accepted: false },
  { fields: { file_id: 42 }, accepted: false },
  { fields: { file_url: 42 }, accepted: false },
  { fields: { filename: 42 }, accepted: false },
  { fields: { detail: 'original' }, accepted: false },
  { fields: { detail: null }, accepted: false },
  { fields: { file_data: null }, accepted: true },
  { fields: { file_url: null }, accepted: true },
  { fields: { filename: null }, accepted: true },
  { fields: { prompt_cache_breakpoint: null }, accepted: true },
  { fields: { prompt_cache_breakpoint: {} }, accepted: false },
  { fields: { prompt_cache_breakpoint: { mode: 'automatic' } }, accepted: false },
  { fields: {}, accepted: true },
  { fields: { file_id: null }, accepted: true },
  {
    fields: {
      file_data: '',
      file_id: null,
      file_url: '',
      filename: '',
      detail: 'auto',
      prompt_cache_breakpoint: { mode: 'explicit' },
      extension: 'retained',
    },
    accepted: true,
  },
].map(({ fields, accepted }) => ({
  replay: { role: 'user', content: [{ type: 'input_file', ...fields }] },
  accepted,
}));

function pcmAudio(byteCount: number) {
  return {
    type: 'input_audio',
    audio_url: `data:audio/pcm;base64,${Buffer.alloc(byteCount).toString('base64')}`,
    format: { type: 'audio/pcm', sample_rate: 8000 },
  };
}

const replayCases = [
  ...fileCases,
  {
    replay: {
      role: 'user',
      content: [
        { type: 'input_audio', file_id: 'file-a' },
        { type: 'input_image', file_id: 'file-i' },
      ],
    } satisfies OpenAI.Responses.ResponseMediaUserMessage,
    accepted: true,
  },
  {
    replay: {
      type: 'message',
      role: 'user',
      content: [
        { type: 'input_audio', file_id: 'file-a' },
        { type: 'input_text', text: 'Summarize', prompt_cache_breakpoint: null },
        { type: 'input_file', file_id: 'file-doc', filename: null },
      ],
    } satisfies OpenAI.Responses.ResponseMediaUserMessage,
    accepted: true,
  },
  {
    replay: { type: 'reasoning_deadline', id: 'rd_1', deadline: '24hZ', reason: 'activated' },
    accepted: false,
  },
  ...[undefined, '30m', '12h', '24h', null, 30].map((ttl) => ({
    replay: {
      role: 'user',
      content: [
        {
          type: 'input_audio',
          file_id: 'file-synthetic',
          prompt_cache_breakpoint: { mode: 'explicit', ...(ttl === undefined ? {} : { ttl }) },
        },
      ],
    },
    accepted: ttl === undefined || ttl === '30m' || ttl === '12h',
  })),
  ...['developer', 'system', 'assistant'].flatMap((role) =>
    [
      { type: 'input_audio', file_id: 'file-synthetic' },
      { type: 'input_image', file_id: 'file-i' },
      { type: 'input_image', detail: null },
      { type: 'input_image', detail: 'low', prompt_cache_breakpoint: null },
      { type: 'input_text', text: 'Summarize', prompt_cache_breakpoint: null },
      { type: 'input_file', file_id: 'file-doc', filename: null },
      { type: 'input_file', prompt_cache_breakpoint: null },
    ].map((part) => ({ replay: { role, content: [part] }, accepted: false })),
  ),
  ...[
    { type: 'input_audio', file_id: 42 },
    { type: 'input_audio', audio_url: 42 },
    { type: 'input_audio' },
    { type: 'input_audio', file_id: '' },
    { type: 'input_audio', audio_url: '   ' },
    { type: 'input_audio', audio_url: 'https://example.invalid/clip.wav' },
    { type: 'input_audio', audio_url: 'data:audio/pcm;base64,AAAAAA==' },
    // Shorter than 12.5 ms, then a partial PCM16 sample.
    pcmAudio(198),
    pcmAudio(201),
    { type: 'input_audio', audio_url: 'data:audio/pcm;base64,AAAAAA==', format: { type: 'audio/wav' } },
    { type: 'input_audio', audio_url: 'data:audio/pcm;base64,AAAAAA==', format: { type: 'audio/pcm' } },
    { type: 'input_audio', audio_url: 'data:audio/wav;base64,AAAA', format: { type: 'audio/mpeg' } },
    { type: 'input_audio', audio_url: 'data:audio/wav;base64,not-base64' },
    { type: 'input_audio', file_id: 'file-synthetic', audio_url: 'data:audio/wav;base64,AAAA' },
    { type: 'input_audio', file_id: 'file-synthetic', audio_url: '' },
    { type: 'input_audio', file_id: null, audio_url: 'data:audio/wav;base64,AAAA' },
    { type: 'input_audio', file_id: 'file-synthetic', format: { type: 'audio/pcm', sample_rate: 48_001 } },
    { type: 'input_audio', file_id: 'file-synthetic', format: { type: 'audio/pcm', sample_rate: 8000.5 } },
    { type: 'input_audio', file_id: 'file-synthetic', format: { type: 'audio/wav', sample_rate: 24_000 } },
    {
      type: 'input_audio',
      file_id: 'file-synthetic',
      format: { type: 'audio/pcm', sample_rate: 24_000, channels: 2 },
    },
    { ...pcmAudio(200), format: { type: 'audio/pcm', sample_rate: 8000, channels: 2 } },
    { type: 'input_audio', file_id: 'file-synthetic', format: { type: 'audio/wav', channels: 1 } },
    {
      type: 'input_audio',
      audio_url: 'data:audio/wav;base64,AAAA',
      format: { type: 'audio/wav', channels: 1 },
    },
    { type: 'input_audio', file_id: 'file-synthetic', format: { type: 'unsupported' } },
    { type: 'input_audio', file_id: 'file-synthetic', format: { type: 'audio/pcm', sample_rate: '24000' } },
  ].map((audio) => ({ replay: { role: 'user', content: [audio] }, accepted: false })),
  {
    // One sample over 20 minutes, still well below the data URL limit.
    replay: () => ({ role: 'user', content: [pcmAudio(2 * (8000 * 1200 + 1))] }),
    accepted: false,
  },
  {
    // Build the large value inside the test so it stays out of test names and reports.
    replay: () => ({
      role: 'user',
      content: [
        { type: 'input_audio', audio_url: 'data:audio/wav;base64,'.padEnd(50 * 1024 * 1024 + 1, 'A') },
      ],
    }),
    accepted: false,
  },
  { replay: { role: 'user', content: 'plain text' }, accepted: true },
  { replay: message, accepted: true },
  { replay: { role: 'assistant', content: [{ type: 'input_text', text: '' }] }, accepted: true },
  { replay: { role: 'assistant', content: 'old output', phase: 'unsupported' }, accepted: false },
  {
    replay: {
      type: 'message',
      role: 'assistant',
      content: [{ type: 'input_text', text: 'old output' }],
      phase: 'unsupported',
    },
    accepted: false,
  },
  { replay: { type: 'message', role: 'user', content: 'plain text', phase: 42 }, accepted: false },
  { replay: { role: 'assistant', content: 'old output', phase: null }, accepted: true },
  {
    replay: { type: 'message', role: 'assistant', content: 'old output', phase: 'commentary' },
    accepted: true,
  },
  {
    replay: { role: 'assistant', content: [{ type: 'input_text', text: '' }], phase: 'final_answer' },
    accepted: true,
  },
  { replay: { role: 'user', content: 'plain text', phase: null }, accepted: true },
  {
    replay: { role: 'system', content: [{ type: 'input_text', text: 'instruction' }], phase: 'extension' },
    accepted: true,
  },
  {
    replay: {
      type: 'message',
      role: 'developer',
      content: [{ type: 'input_text', text: 'instruction' }],
      phase: { opaque: true },
    },
    accepted: true,
  },
  { replay: { role: 'user', content: [{ type: 'input_text', text: 42 }] }, accepted: false },
  {
    replay: { role: 'user', content: [{ type: 'input_text', text: '', prompt_cache_breakpoint: null }] },
    accepted: true,
  },
  {
    replay: { role: 'user', content: [{ type: 'input_text', text: '', prompt_cache_breakpoint: {} }] },
    accepted: false,
  },
  {
    replay: {
      role: 'system',
      content: [
        {
          type: 'input_text',
          text: '',
          prompt_cache_breakpoint: { mode: 'explicit', extension: 'nested' },
          extension: 'retained',
        },
      ],
    },
    accepted: true,
  },
  {
    replay: { role: 'user', content: [{ type: 'input_image', detail: 'low', image_url: 42 }] },
    accepted: false,
  },
  {
    replay: { role: 'user', content: [{ type: 'input_image', detail: 'high', file_id: 42 }] },
    accepted: false,
  },
  { replay: { role: 'user', content: [{ type: 'input_image' }] }, accepted: true },
  { replay: { role: 'user', content: [{ type: 'input_image', detail: null }] }, accepted: true },
  { replay: { role: 'user', content: [{ type: 'input_image', detail: 'invalid' }] }, accepted: false },
  { replay: { role: 'user', content: [{ type: 'input_image', detail: 'auto' }] }, accepted: true },
  {
    replay: {
      role: 'user',
      content: [{ type: 'input_image', detail: 'low', prompt_cache_breakpoint: null }],
    },
    accepted: true,
  },
  {
    replay: {
      role: 'user',
      content: [{ type: 'input_image', detail: 'high', prompt_cache_breakpoint: { mode: 'automatic' } }],
    },
    accepted: false,
  },
  {
    replay: {
      role: 'user',
      content: [{ type: 'input_image', detail: 'low', image_url: null, file_id: null }],
    },
    accepted: true,
  },
  {
    replay: {
      role: 'developer',
      content: [
        {
          type: 'input_image',
          detail: 'original',
          image_url: '',
          file_id: '',
          prompt_cache_breakpoint: { mode: 'explicit' },
          extension: 'retained',
        },
      ],
    },
    accepted: true,
  },
];

test.each(replayCases.flatMap((entry) => ['fresh', 'resume'].map((mode) => ({ ...entry, mode }))))(
  'native $mode message inputs preserve their generated semantics: $replay',
  async ({ replay: entry, accepted, mode }) => {
    const replay = typeof entry === 'function' ? entry() : entry;
    const saved: ResponsesRunnerCheckpoint = {
      version: 1,
      run_id: 'input-run',
      revision: 1,
      phase: 'boundary',
      max_steps: 3,
      consumed_requests: 1,
      tools: [],
      output_override_names: [],
      history: [],
      attempted_call_ids: [],
      returned_call_ids: [],
      pending_items: [],
      returned_outputs: [],
      final_response: null,
    };
    Reflect.set(saved, 'history', [replay]);
    const requests: unknown[] = [];
    let saves = 0;
    const client = new OpenAI({
      apiKey: 'synthetic-test-key',
      maxRetries: 0,
      fetch: async (url, options) => {
        requests.push(await new Request(url, options).json());
        return Response.json({
          id: 'resp_fixture',
          object: 'response',
          status: 'completed',
          output: [{ ...message, id: 'msg_next_response' }],
        });
      },
    });
    const params = { model: '', input: 'current observation' };
    if (mode === 'fresh') {
      Reflect.set(params, 'input', [replay]);
    }
    const run = new ResponsesToolRunner({}).run(client, params, {
      ledger: {
        runId: 'input-run',
        save() {
          saves += 1;
        },
        ...(mode === 'resume' && { resumeFrom: saved }),
      },
    });
    if (accepted) {
      await expect(run).resolves.toMatchObject({ status: 'completed' });
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({ input: expect.arrayContaining([replay]) });
      expect(saves).toBeGreaterThan(0);
    } else {
      await expect(run).rejects.toThrow();
      expect(requests).toHaveLength(0);
      expect(saves).toBe(0);
    }
  },
);

const audioInputs = [
  { type: 'input_audio', file_id: 'file-synthetic' },
  { type: 'input_audio', audio_url: 'data:audio/x-wav;base64,AAAA', format: { type: 'audio/wav' } },
  // Exactly 12.5 ms at 8 kHz.
  pcmAudio(200),
  { type: 'input_audio', audio_url: 'data:audio/wav;base64,AAAA', format: { type: 'audio/wav' } },
  {
    type: 'input_audio',
    file_id: 'file-pcm',
    format: { type: 'audio/pcm', sample_rate: 24_000 },
    prompt_cache_breakpoint: null,
  },
];

test.each(audioInputs.flatMap((audio) => ['ledger', 'budget', 'resume'].map((mode) => ({ audio, mode }))))(
  'native audio reaches the public runner transport in $mode mode: $audio',
  async ({ audio, mode }) => {
    const requests: unknown[] = [];
    const client = new OpenAI({
      apiKey: 'synthetic-test-key',
      maxRetries: 0,
      fetch: async (url, options) => {
        requests.push(await new Request(url, options).json());
        return Response.json({
          id: 'resp_audio',
          object: 'response',
          status: 'completed',
          output: [message],
        });
      },
    });
    const saved: ResponsesRunnerCheckpoint = {
      version: 1,
      run_id: 'audio-run',
      revision: 1,
      phase: 'boundary',
      max_steps: 3,
      consumed_requests: 1,
      tools: [],
      output_override_names: [],
      history: [],
      attempted_call_ids: [],
      returned_call_ids: [],
      pending_items: [],
      returned_outputs: [],
      final_response: null,
    };
    const params = { model: '', input: 'placeholder' };
    const input = [{ role: 'user', content: [audio] }];
    Reflect.set(params, 'input', input);
    await expect(
      new ResponsesToolRunner({}).run(
        client,
        params,
        mode === 'budget'
          ? { contextBudget: { maxInputBytes: 10_000, maxInputImages: 0 } }
          : { ledger: { runId: 'audio-run', save() {}, ...(mode === 'resume' && { resumeFrom: saved }) } },
      ),
    ).resolves.toMatchObject({ status: 'completed' });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ input });
  },
);
