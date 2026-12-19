import OpenAI from 'openai';
import { ResponsesToolRunner } from 'openai/helpers/responses-tool-runner';
import type { ResponsesRunnerCheckpoint } from 'openai/helpers/responses-tool-runner';
import type { ResponseCreateParamsNonStreaming } from 'openai/resources/responses/responses';
import { expect, test, vi } from 'vitest';

const now = '2026-12-09T12:34:56.123456789Z';
const cutoff = '2026-12-10T12:34:56.123456789Z';
const timing = [
  { type: 'reasoning_deadline', id: 'rd_1', deadline: cutoff, reason: 'activated' },
  { type: 'current_time_reminder', id: 'ctr_1', current_time: now },
  { type: 'clock_call', id: 'cc_1', call_id: 'clock_1' },
  { type: 'clock_call_output', id: 'cco_1', call_id: 'clock_1', output: now },
] as const;
const local = {
  id: 'fc_1',
  type: 'function_call',
  call_id: 'local',
  name: 'act',
  status: 'completed',
  arguments: '{}',
};
const answer = {
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  status: 'completed',
  content: [{ type: 'output_text', text: 'done', annotations: [] }],
};
const params: ResponseCreateParamsNonStreaming = {
  input: 'fixture',
  tools: [{ type: 'clock' }],
  reasoning: { experimental: { persistent: { deadline: '24h' } } },
};

function fixture(first: object[]) {
  const requests: { input: unknown[]; tools: unknown[]; reasoning?: unknown; stream?: boolean }[] = [];
  const actions: string[] = [];
  const client = new OpenAI({
    apiKey: 'synthetic-test-key',
    maxRetries: 0,
    fetch: async (url, init) => {
      const body: (typeof requests)[number] = JSON.parse(await new Request(url, init).text());
      requests.push(body);
      const response = {
        id: `resp_${requests.length}`,
        object: 'response',
        status: 'completed',
        output: requests.length === 1 ? first : [answer],
      };
      if (!body.stream) {
        return Response.json(response);
      }
      const events = [
        { type: 'response.created', response: { ...response, status: 'in_progress', output: [] } },
        ...response.output.flatMap((item, output_index) => [
          { type: 'response.output_item.added', item, output_index },
          { type: 'response.output_item.done', item, output_index },
        ]),
        { type: 'response.completed', response },
      ];
      return new Response(
        events
          .map(
            (event, sequence_number) =>
              `event: ${event.type}\ndata: ${JSON.stringify({ ...event, sequence_number })}\n\n`,
          )
          .join(''),
        { headers: { 'Content-Type': 'text/event-stream' } },
      );
    },
  });
  const runner = new ResponsesToolRunner({
    functions: [
      {
        tool: { type: 'function', name: 'act', parameters: {}, strict: false },
        execute() {
          actions.push('act');
          return 'done';
        },
      },
    ],
  });
  return { client, runner, requests, actions };
}

test.each([false, true])(
  'clock history survives resume without executing a second time, stream=%s',
  async (stream) => {
    const { client, runner, requests, actions } = fixture([...timing, local]);
    const saved: ResponsesRunnerCheckpoint[] = [];
    const ledger = {
      runId: 'clock-test',
      save(checkpoint: ResponsesRunnerCheckpoint) {
        saved.push(structuredClone(checkpoint));
      },
    };
    const result = await runner.run(client, params, { ledger, stream, eager: stream });
    expect(result.id).toBe('resp_2');
    expect(requests[0]?.tools).toContainEqual({ type: 'clock' });
    expect(requests[0]?.reasoning).toEqual(params.reasoning);
    expect(requests[1]?.input.slice(1, 5)).toEqual(timing);
    const boundary = saved.find(
      (checkpoint) => checkpoint.phase === 'boundary' && checkpoint.returned_call_ids.includes('local'),
    );
    if (!boundary) {
      throw new Error('Missing checkpoint after local tool execution');
    }
    await runner.run(
      client,
      { ...params, input: 'Continue' },
      { ledger: { ...ledger, resumeFrom: boundary }, stream, eager: stream },
    );
    expect(requests[2]?.input).toEqual([
      ...(requests[1]?.input ?? []),
      { role: 'user', content: 'Continue' },
    ]);
    expect(actions).toEqual(['act']);
  },
);

const renewal = {
  type: 'configuration_update',
  reasoning: { experimental: { persistent: { deadline: '24h' } } },
} as const;

const mcp = {
  definition: { type: 'mcp', server_label: 'demo', server_url: 'https://example.invalid/mcp' },
} as const;

test.each([
  { add: [mcp] },
  { replace: [mcp] },
  { remove: [{ type: 'function', name: 'act' }] },
  { replace: [] },
] satisfies OpenAI.Responses.ToolUpdate[])(
  'rejects tool updates before sending or saving %o',
  async (tools) => {
    const { client, runner, requests, actions } = fixture([local]);
    const request = { input: [{ ...renewal, tools }] };
    const ledger = { runId: 'tool-update', save: vi.fn() };
    await expect(runner.run(client, request)).rejects.toThrow(/tool updates/u);
    await expect(runner.run(client, request, { ledger })).rejects.toThrow(TypeError);
    expect(requests).toEqual([]);
    expect(ledger.save).not.toHaveBeenCalled();
    expect(actions).toEqual([]);
  },
);

test.each([false, true])(
  'compacted reasoning updates replay without running as tools, stream=%s',
  async (stream) => {
    const update = { type: 'configuration_update', id: 'cnfu_1', reasoning: { effort: 'low' } };
    const { client, runner, requests, actions } = fixture([update, local]);
    const save = vi.fn<(checkpoint: ResponsesRunnerCheckpoint) => void>();
    const result = await runner.run(
      client,
      { input: 'start', context_management: [{ type: 'compaction' }] },
      { ledger: { runId: 'compacted-reasoning', save }, stream, eager: stream },
    );
    expect(result.id).toBe('resp_2');
    expect(actions).toEqual(['act']);
    expect(requests[1]?.input.slice(1)).toEqual([
      update,
      local,
      expect.objectContaining({ type: 'function_call_output', call_id: 'local', output: 'done' }),
    ]);
    const boundary = save.mock.calls.find(
      ([checkpoint]) => checkpoint.phase === 'boundary' && checkpoint.returned_call_ids.includes('local'),
    );
    expect(boundary?.[0].history).toContainEqual(update);
  },
);

test.each([false, true])(
  'compacted tool updates never enter the ledger or run sibling calls, stream=%s',
  async (stream) => {
    const update = { type: 'configuration_update', id: 'cnfu_1', tools: { add: [mcp] } };
    const { client, runner, requests, actions } = fixture([update, local]);
    const saved: ResponsesRunnerCheckpoint[] = [];
    const ledger = {
      runId: 'compacted-update',
      save(checkpoint: ResponsesRunnerCheckpoint) {
        saved.push(checkpoint);
      },
    };
    const request: ResponseCreateParamsNonStreaming = {
      input: 'start',
      context_management: [{ type: 'compaction' }],
    };
    await expect(runner.run(client, request, { ledger, stream, eager: stream })).rejects.toThrow(
      /tool updates/u,
    );
    expect(requests).toHaveLength(1);
    expect(saved.flatMap((checkpoint) => checkpoint.pending_items)).toEqual([]);
    expect(actions).toEqual([]);
  },
);

test('resume rejects saved tool updates before saving or sending another request', async () => {
  const { runner, client, requests } = fixture([answer]);
  const save = vi.fn<(checkpoint: ResponsesRunnerCheckpoint) => void>();
  const ledger = { runId: 'resume-update', save };
  const request = { input: 'start' };
  await runner.run(client, request, { ledger });
  const boundary = save.mock.calls.find(([item]) => item.phase === 'boundary')?.[0];
  if (!boundary) {
    throw new Error('Missing initial boundary');
  }
  boundary.history.push({ type: 'configuration_update', tools: { replace: [] } });
  save.mockClear();
  await expect(runner.run(client, request, { ledger: { ...ledger, resumeFrom: boundary } })).rejects.toThrow(
    /configuration update/u,
  );
  expect(save).not.toHaveBeenCalled();
  expect(requests).toHaveLength(1);
});

test('a ledger replays saved configuration updates and a fresh deadline renewal in order', async () => {
  const { client, runner, requests, actions } = fixture([local]);
  const saved: ResponsesRunnerCheckpoint[] = [];
  const ledger = {
    runId: 'renewal',
    save(checkpoint: ResponsesRunnerCheckpoint) {
      saved.push(structuredClone(checkpoint));
    },
  };
  const input: ResponseCreateParamsNonStreaming['input'] = [
    { ...renewal, id: 'cnfu_1', reasoning: { ...renewal.reasoning, effort: null } },
    { role: 'user', content: 'Start' },
  ];
  await runner.run(client, { ...params, input }, { ledger });
  expect(requests[0]?.input).toEqual(input);
  const boundary = saved.find(
    (checkpoint) => checkpoint.phase === 'boundary' && checkpoint.returned_call_ids.includes('local'),
  );
  if (!boundary) {
    throw new Error('Missing checkpoint after local tool execution');
  }
  expect(boundary.history.slice(0, input.length)).toEqual(input);
  const fresh: ResponseCreateParamsNonStreaming['input'] = [renewal, { role: 'user', content: 'Continue' }];
  await runner.run(client, { ...params, input: fresh }, { ledger: { ...ledger, resumeFrom: boundary } });
  expect(requests[2]?.input).toEqual([...boundary.history, ...fresh]);
  expect(actions).toEqual(['act']);
});

test('context budgets preserve reasoning and text configuration updates without a ledger', async () => {
  const { client, runner, requests } = fixture([answer]);
  const input: ResponseCreateParamsNonStreaming['input'] = [
    { type: 'configuration_update', reasoning: { effort: 'low' }, text: { format: { type: 'text' } } },
    {
      type: 'configuration_update',
      text: { format: { type: 'json_schema', name: 'result', schema: { type: 'object' }, strict: null } },
    },
    { role: 'user', content: 'Continue' },
  ];
  await runner.run(client, { input }, { contextBudget: { maxInputBytes: 4096, maxInputImages: 0 } });
  expect(requests[0]?.input).toEqual(input);
});

test.each([
  { type: 'configuration_update' },
  { ...renewal, reasoning: { ...renewal.reasoning, effort: 'high' } },
  { ...renewal, reasoning: { experimental: { persistent: { deadline: '1h' } } } },
  { ...renewal, reasoning: { effort: null } },
  { ...renewal, text: { format: { type: 'json_schema' } } },
  { ...renewal, tools: [{ type: 'web_search' }] },
])('invalid configuration updates fail before saving or sending: %o', async (item) => {
  const { client, runner, requests } = fixture([answer]);
  const request = { ...params };
  Reflect.set(request, 'input', [item]);
  const saved: ResponsesRunnerCheckpoint[] = [];
  const ledger = {
    runId: 'invalid-update',
    save(checkpoint: ResponsesRunnerCheckpoint) {
      saved.push(checkpoint);
    },
  };
  await expect(runner.run(client, request, { ledger })).rejects.toThrow(TypeError);
  expect(saved).toEqual([]);
  expect(requests).toEqual([]);
});

test.each([
  { ...timing[0], reason: 'other' },
  { ...timing[0], deadline: '24h' },
  { ...timing[1], current_time: null },
  { ...timing[2], call_id: '' },
  { ...timing[3], output: 'later' },
  { ...timing[3], output: 'laterZ' },
  { ...timing[3], output: '+00:00' },
  { ...timing[1], current_time: '2026-02-29T12:34:56Z' },
  { ...timing[0], deadline: '2026-12-10T24:00:00+00:00' },
])('invalid timing data blocks sibling effects for $type', async (item) => {
  const { client, runner, actions } = fixture([local, item]);
  await expect(runner.run(client, params, { stream: true, eager: true })).rejects.toThrow(/native|timing/u);
  expect(actions).toEqual([]);
});

test('replays an exact UTC offset and fractional seconds on leap day', async () => {
  const reminder = { ...timing[1], current_time: '2028-02-29T23:59:59.123456789+00:00' };
  const { client, runner, requests } = fixture([reminder, local]);
  await runner.run(client, params);
  expect(requests[1]?.input).toContainEqual(reminder);
});

test.each(
  [
    [timing[2], { ...timing[3], call_id: 'clock_2' }],
    [timing[3], timing[2]],
    [timing[2], timing[3], { ...timing[3], id: 'cco_2' }],
    [timing[2], { ...timing[2], id: 'cc_2' }, timing[3]],
    [
      { ...timing[2], call_id: local.call_id },
      { ...timing[3], call_id: local.call_id },
    ],
    [timing[2]],
  ].flatMap((items) => [false, true].map((stream) => ({ items, stream }))),
)(
  'checks clock call IDs before any sibling effect, stream=$stream, items=$items',
  async ({ items, stream }) => {
    const { client, runner, actions, requests } = fixture([local, ...items]);
    await expect(runner.run(client, params, { stream, eager: stream })).rejects.toThrow(/clock/u);
    expect(actions).toEqual([]);
    expect(requests).toHaveLength(1);
  },
);

test.each([false, true])(
  'an unmatched clock leaves the full server proposal pending, stream=%s',
  async (stream) => {
    const search = { type: 'file_search_call', id: 'files', status: 'completed', queries: ['fixture'] };
    const proposed = [search, timing[2], local];
    const { client, runner, requests, actions } = fixture(proposed);
    const request: ResponseCreateParamsNonStreaming = {
      ...params,
      tools: [{ type: 'file_search', vector_store_ids: ['vs_fixture'] }, { type: 'clock' }],
    };
    const saved: ResponsesRunnerCheckpoint[] = [];
    const ledger = {
      runId: 'unmatched-clock',
      save(checkpoint: ResponsesRunnerCheckpoint) {
        saved.push(checkpoint);
      },
    };
    await expect(runner.run(client, request, { ledger, stream })).rejects.toThrow(
      /unmatched or duplicate clock/u,
    );
    const [pending] = saved.slice(-1);
    if (!pending) {
      throw new Error('Missing failed proposal');
    }
    expect(pending).toMatchObject({ phase: 'pending', pending_items: proposed, attempted_call_ids: [] });
    await expect(
      runner.run(client, request, { ledger: { ...ledger, resumeFrom: pending }, stream }),
    ).rejects.toThrow(/unresolved ledger boundary/u);
    expect(actions).toEqual([]);
    expect(requests).toHaveLength(1);
  },
);

const priorFunction: ResponseCreateParamsNonStreaming['input'] = [
  { ...local, type: 'function_call', status: 'completed', id: 'fc_old', call_id: 'clock_1' },
  { type: 'function_call_output', call_id: 'clock_1', output: 'done' },
];
const priorClock = [timing[2], timing[3]];
const freshClock = [
  { ...timing[2], id: 'cc_2' },
  { ...timing[3], id: 'cco_2' },
];

test.each(
  [
    { input: priorClock, items: freshClock, reuse: 'clock to clock' },
    { input: priorFunction, items: freshClock, reuse: 'function to clock' },
    { input: priorClock, items: [{ ...local, id: 'fc_2', call_id: 'clock_1' }], reuse: 'clock to function' },
  ].flatMap((entry) => [false, true].map((stream) => ({ ...entry, stream }))),
)(
  'rejects call ID reuse before sibling effects, $reuse, stream=$stream',
  async ({ input, items, stream }) => {
    const { client, runner, actions, requests } = fixture([local, ...items]);
    const ledger = { runId: 'prior-call', save() {} };
    await expect(runner.run(client, { ...params, input }, { ledger, stream, eager: stream })).rejects.toThrow(
      /clock|duplicate/u,
    );
    expect(actions).toEqual([]);
    expect(requests).toHaveLength(1);
  },
);

test('initial ledger history cannot share a clock ID with a local call', async () => {
  const { client, runner, requests } = fixture([answer]);
  const input = [...priorClock, ...priorFunction];
  const ledger = { runId: 'ambiguous-history', save() {} };
  await expect(runner.run(client, { ...params, input }, { ledger })).rejects.toThrow(/clock/u);
  expect(requests).toEqual([]);
});

test('a restored clock result must match its call before the next save or request', async () => {
  const { client, runner, requests } = fixture([...timing, local]);
  const saved: ResponsesRunnerCheckpoint[] = [];
  const ledger = {
    runId: 'restored-clock',
    save(checkpoint: ResponsesRunnerCheckpoint) {
      saved.push(structuredClone(checkpoint));
    },
  };
  await runner.run(client, params, { ledger });
  const boundary = saved.find(
    (checkpoint) => checkpoint.phase === 'boundary' && checkpoint.returned_call_ids.includes('local'),
  );
  if (!boundary) {
    throw new Error('Missing clock checkpoint');
  }
  boundary.history = boundary.history.map((item) =>
    item.type === 'clock_call_output' ? { ...item, call_id: 'clock_2' } : item,
  );
  saved.length = 0;
  const before = requests.length;
  await expect(runner.run(client, params, { ledger: { ...ledger, resumeFrom: boundary } })).rejects.toThrow(
    /clock/u,
  );
  expect(saved).toEqual([]);
  expect(requests).toHaveLength(before);
});

test('overlapping clock calls may finish out of order', async () => {
  const pair = [
    timing[2],
    { ...timing[2], id: 'cc_2', call_id: 'clock_2' },
    { ...timing[3], id: 'cco_2', call_id: 'clock_2' },
    timing[3],
  ];
  const { client, runner } = fixture(pair);
  const result = await runner.run(client, params);
  expect(result.output).toEqual(pair);
});

test('clock output requires a declaration and a reminder is not an answer', async () => {
  const clock = fixture(timing.slice(2));
  await expect(clock.runner.run(clock.client, { input: 'fixture' })).rejects.toThrow(/declared/u);
  const reminders = fixture(timing.slice(0, 2));
  await expect(reminders.runner.run(reminders.client, params)).rejects.toThrow(/no completed final message/u);
});

test.each([false, true])('hosted clock needs no local reply, stream=%s', async (stream) => {
  const { client, runner, requests, actions } = fixture([...timing, answer]);
  const result = await runner.run(client, params, { stream, eager: stream });
  expect(result.id).toBe('resp_1');
  expect(result.output.slice(0, 4)).toEqual(timing);
  expect(requests).toHaveLength(1);
  expect(actions).toEqual([]);

  const call = fixture(timing.slice(2, 3));
  await expect(call.runner.run(call.client, params, { stream })).rejects.toThrow(
    /unmatched or duplicate clock/u,
  );
});

test.each([false, true])('a completed clock result can end the run, stream=%s', async (stream) => {
  const pair = timing.slice(2);
  const { client, runner, requests, actions } = fixture(pair);
  const result = await runner.run(client, params, { stream, eager: stream });
  expect(result.id).toBe('resp_1');
  expect(result.output).toEqual(pair);
  expect(requests).toHaveLength(1);
  expect(actions).toEqual([]);
});

test.each([false, true])('a clock result leaves a pending local call runnable, stream=%s', async (stream) => {
  const { client, runner, requests, actions } = fixture([local, ...timing.slice(2)]);
  const result = await runner.run(client, params, { stream, eager: stream });
  expect(result.id).toBe('resp_2');
  expect(requests).toHaveLength(2);
  expect(actions).toEqual(['act']);
});
