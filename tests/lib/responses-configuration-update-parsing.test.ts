import OpenAI from 'openai';
import type { FinalRequestOptions } from 'openai/internal/request-options';
import { isObj } from 'openai/internal/utils/values';
import { standardTextFormat } from 'openai/helpers/standard-schema';
import { zodResponsesFunction, zodTextFormat } from 'openai/helpers/zod';
import {
  hasAutoParseableInput,
  makeParseableResponseTool,
  shouldParseToolCall,
} from 'openai/lib/ResponsesParser';
import { describe, expect, test, vi } from 'vitest';
import { z as z3 } from 'zod/v3';
import { z } from 'zod/v4';
import { compareType } from '../utils/typing';

const shortAnswer = zodTextFormat(z.object({ answer: z.string() }), 'short_answer');
const withEvidence = zodTextFormat(z.object({ evidence: z.array(z.string()) }), 'with_evidence');

function clientWithPreparation(
  prepare?: (options: FinalRequestOptions) => void,
  prepareRequest?: (request: RequestInit) => void,
): typeof OpenAI {
  return class extends OpenAI {
    protected override async prepareOptions(options: FinalRequestOptions) {
      await super.prepareOptions(options);
      prepare?.(options);
    }
    protected override async prepareRequest(
      request: RequestInit,
      context: { url: string; options: FinalRequestOptions },
    ) {
      await super.prepareRequest(request, context);
      prepareRequest?.(request);
    }
  };
}

function clientReturning(
  text: string,
  inspect?: (request: Request, body: unknown) => void,
  toolCall?: OpenAI.Responses.ResponseFunctionToolCall,
  Client: typeof OpenAI = OpenAI,
) {
  const response = {
    id: 'resp_test',
    object: 'response',
    status: 'completed',
    output: [
      {
        id: 'msg_test',
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text, annotations: [] }],
      },
      ...(toolCall ? [toolCall] : []),
    ],
  };
  return new Client({
    apiKey: 'test-key',
    maxRetries: 0,
    fetch: async (url, init) => {
      const request = new Request(url, init);
      const body: unknown = request.method === 'GET' ? undefined : await request.json();
      inspect?.(request, body);
      if (
        request.method !== 'GET' &&
        !(typeof body === 'object' && body !== null && 'stream' in body && body.stream)
      ) {
        return Response.json(response);
      }
      const events = [
        {
          type: 'response.created',
          sequence_number: 0,
          response: { ...response, status: 'in_progress', output: [] },
        },
        { type: 'response.completed', sequence_number: 1, response },
      ];
      return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
        headers: { 'content-type': 'text/event-stream' },
      });
    },
  });
}

test.each([
  ['Zod 4', withEvidence],
  ['Zod 3', zodTextFormat(z3.object({ evidence: z3.array(z3.string()) }), 'evidence_v3')],
  ['Standard Schema', standardTextFormat(z.object({ evidence: z.array(z.string()) }), 'evidence_standard')],
] as const)('%s uses the last format update for JSON and SSE', async (_name, format) => {
  const client = clientReturning('{"evidence":["source"]}');
  const input = [
    { type: 'configuration_update', text: { format: shortAnswer } },
    { type: 'configuration_update', text: { format } },
    { type: 'configuration_update', reasoning: { effort: 'low' } },
  ] satisfies OpenAI.Responses.ResponseInput;
  for (const response of [
    await client.responses.parse({ model: 'gpt-test', text: { format: shortAnswer }, input }),
    await client.responses
      .stream({ model: 'gpt-test', text: { format: shortAnswer }, input })
      .finalResponse(),
  ]) {
    expect(response.output_parsed).toEqual({ evidence: ['source'] });
    expect(response.output[0]).toMatchObject({ content: [{ parsed: response.output_parsed }] });
  }
});

test('an inline update infers its parser even when the top-level format differs', async () => {
  const client = clientReturning('{"evidence":[]}');
  const parsed = await client.responses.parse({
    text: { format: shortAnswer },
    input: [
      { type: 'configuration_update', text: { format: shortAnswer } },
      { type: 'configuration_update', text: { format: withEvidence } },
      { type: 'configuration_update', reasoning: { effort: 'low' } },
    ],
  });
  const streamed = await client.responses
    .stream({
      input: [{ type: 'configuration_update', text: { format: withEvidence } }],
    })
    .finalResponse();
  compareType<typeof parsed.output_parsed, { evidence: string[] } | null>(true);
  compareType<typeof streamed.output_parsed, { evidence: string[] } | null>(true);
  expect([parsed.output_parsed, streamed.output_parsed]).toEqual([{ evidence: [] }, { evidence: [] }]);
});

test('a raw schema parses JSON and a plain-text update turns parsing off', async () => {
  const format = { type: 'json_schema', name: 'raw', schema: { type: 'object' } } as const;
  const raw = await clientReturning('{"raw":42}').responses.parse({
    text: { format: shortAnswer },
    input: [{ type: 'configuration_update', text: { format } }],
  });
  compareType<typeof raw.output_parsed, unknown>(true);
  expect(raw.output_parsed).toEqual({ raw: 42 });

  const reset = await clientReturning('ordinary text')
    .responses.stream({
      text: { format: shortAnswer },
      input: [
        { type: 'configuration_update', text: { format: withEvidence } },
        { type: 'configuration_update', text: { format: { type: 'text' } } },
        { type: 'configuration_update', reasoning: { effort: 'low' } },
      ],
    })
    .finalResponse();
  compareType<typeof reset.output_parsed, null>(true);
  expect(reset.output_parsed).toBeNull();
  expect(reset.output_text).toBe('ordinary text');
});

test('a continuation can select a local parser without sending another format', async () => {
  const body = { previous_response_id: 'resp_previous', input: 'Explain further' };
  const options = { parseAs: withEvidence, headers: { 'X-Test-Parser': 'retained' } };
  const client = clientReturning('{"evidence":["source"]}', (request, wire) => {
    expect(request.headers.get('X-Test-Parser')).toBe('retained');
    expect(wire).toMatchObject(body);
    expect(wire).not.toHaveProperty('text');
    expect(wire).not.toHaveProperty('parseAs');
  });
  const parsed = await client.responses.parse(body, options);
  const streamed = await client.responses.stream(body, options).finalResponse();
  compareType<typeof parsed.output_parsed, { evidence: string[] } | null>(true);
  compareType<typeof streamed.output_parsed, { evidence: string[] } | null>(true);
  expect([parsed.output_parsed, streamed.output_parsed]).toEqual([
    { evidence: ['source'] },
    { evidence: ['source'] },
  ]);
  expect(options.parseAs).toBe(withEvidence);
});

test('a local opt-out preserves the wire format and a reset rejects a conflicting parser', async () => {
  const client = clientReturning('ordinary text', (_request, wire) => {
    expect(wire).toMatchObject({ text: { format: { type: 'json_schema', name: 'short_answer' } } });
    expect(wire).not.toHaveProperty('parseAs');
  });
  const skipped = await client.responses.parse({ text: { format: shortAnswer } }, { parseAs: null });
  compareType<typeof skipped.output_parsed, null>(true);
  expect(skipped.output_parsed).toBeNull();
  expect(skipped.output_text).toBe('ordinary text');
  const reset = {
    input: [{ type: 'configuration_update', text: { format: { type: 'text' } } }],
  } satisfies OpenAI.Responses.ResponseCreateParamsNonStreaming;
  expect(() => client.responses.parse(reset, { parseAs: withEvidence })).toThrow('plain-text format update');
  expect(() => client.responses.stream(reset, { parseAs: withEvidence })).toThrow('plain-text format update');
});

test('replayed streams accept a local parser without adding retrieval parameters', async () => {
  const client = clientReturning('{"evidence":[]}', (request) => {
    expect(request.method).toBe('GET');
    expect(new URL(request.url).searchParams.has('parseAs')).toBe(false);
  });
  const final = await client.responses
    .stream({ response_id: 'resp_test' }, { parseAs: withEvidence })
    .finalResponse();
  compareType<typeof final.output_parsed, { evidence: string[] } | null>(true);
  expect(final.output_parsed).toEqual({ evidence: [] });
});

test('optional parser settings and mutable update histories retain every possible output type', async () => {
  const client = clientReturning('{"answer":"yes"}');
  function parseWith(options: { parseAs?: typeof withEvidence | null }) {
    return client.responses.parse({ text: { format: shortAnswer } }, options);
  }
  const withOptions = await parseWith({});
  compareType<typeof withOptions.output_parsed, { answer: string } | { evidence: string[] } | null>(true);
  expect(withOptions.output_parsed).toEqual({ answer: 'yes' });
  const disabled = await parseWith({ parseAs: null });
  expect(disabled.output_parsed).toBeNull();

  const updates: { type: 'configuration_update'; text: { format: typeof withEvidence } }[] = [];
  const withUpdates = await client.responses.parse({ text: { format: shortAnswer }, input: updates });
  compareType<typeof withUpdates.output_parsed, { answer: string } | { evidence: string[] } | null>(true);
  expect(withUpdates.output_parsed).toEqual({ answer: 'yes' });
});

test.each(['parse', 'stream'] as const)(
  '%s retains the format that was sent when shared history changes after serialization',
  async (mode) => {
    const input: OpenAI.Responses.ResponseInput = [];
    const client = clientReturning('{"answer":"sent"}', (_request, wire) => {
      expect(wire).toMatchObject({
        input: [],
        text: { format: { type: 'json_schema', name: 'short_answer' } },
      });
      input.push({ type: 'configuration_update', text: { format: withEvidence } });
    });
    const body = { text: { format: shortAnswer }, input };
    const result =
      mode === 'parse'
        ? await client.responses.parse(body)
        : await client.responses.stream(body).finalResponse();
    expect(result.output_parsed).toEqual({ answer: 'sent' });
  },
);

test.each(['parse', 'stream'] as const)(
  '%s selects the parser after a format update removes its text during serialization',
  async (mode) => {
    let serializations = 0;
    const item: OpenAI.Responses.ResponseConfigurationUpdateItemParam & {
      toJSON: () => OpenAI.Responses.ResponseConfigurationUpdateItemParam;
    } = {
      type: 'configuration_update',
      reasoning: { effort: 'low' },
      text: { format: withEvidence },
      toJSON() {
        serializations += 1;
        delete this.text;
        return this;
      },
    };
    const client = clientReturning('{"answer":"sent"}', (_request, wire) => {
      expect(wire).toMatchObject({
        input: [{ type: 'configuration_update', reasoning: { effort: 'low' } }],
        text: { format: { type: 'json_schema', name: 'short_answer' } },
      });
      expect(wire).not.toHaveProperty('input.0.text');
    });
    const body = { text: { format: shortAnswer }, input: [item] };
    const result =
      mode === 'parse'
        ? await client.responses.parse(body)
        : await client.responses.stream(body).finalResponse();
    expect(serializations).toBe(1);
    expect(result.output_parsed).toEqual({ answer: 'sent' });
  },
);

test.each(['parse', 'stream'] as const)(
  '%s accepts an explicit parser when toJSON omits a locally visible format',
  async (mode) => {
    const item = {
      type: 'configuration_update' as const,
      reasoning: { effort: 'low' as const },
      text: { format: withEvidence },
      toJSON() {
        return { type: this.type, reasoning: this.reasoning };
      },
    };
    const client = clientReturning('{"answer":"sent"}', (_request, wire) => {
      expect(wire).toMatchObject({
        input: [{ type: 'configuration_update', reasoning: { effort: 'low' } }],
        text: { format: { type: 'json_schema', name: 'short_answer' } },
      });
      expect(wire).not.toHaveProperty('input.0.text');
      expect(wire).not.toHaveProperty('parseAs');
    });
    const body = { text: { format: shortAnswer }, input: [item] };
    const options = { parseAs: shortAnswer };
    const result =
      mode === 'parse'
        ? await client.responses.parse(body, options)
        : await client.responses.stream(body, options).finalResponse();
    expect(result.output_parsed).toEqual({ answer: 'sent' });
    expect(item.text.format).toBe(withEvidence);
  },
);

test.each(['parse', 'stream'] as const)(
  '%s captures the format selected by prepareOptions on the successful retry',
  async (mode) => {
    let attempts = 0;
    const PreparedClient = clientWithPreparation((options) => {
      attempts += 1;
      if (attempts === 2 && isObj(options.body)) {
        options.body = { ...options.body, text: { format: withEvidence } };
      }
    });
    const client = clientReturning(
      '{"evidence":["retried"]}',
      (_request, wire) => {
        if (attempts === 1) {
          expect(wire).toMatchObject({ text: { format: { name: 'short_answer' } } });
          throw new Error('synthetic transport retry');
        }
        expect(wire).toMatchObject({ text: { format: { name: 'with_evidence' } } });
      },
      undefined,
      PreparedClient,
    ).withOptions({ maxRetries: 1 });
    const body = { text: { format: shortAnswer } };
    const result =
      mode === 'parse'
        ? await client.responses.parse(body)
        : await client.responses.stream(body).finalResponse();
    expect(attempts).toBe(2);
    expect(result.output_parsed).toEqual({ evidence: ['retried'] });
  },
);

const lookupById = zodResponsesFunction({ name: 'lookup', parameters: z.object({ id: z.string() }) });
const lookupByQuery = zodResponsesFunction({
  name: 'lookup',
  parameters: z.object({ query: z.string().toUpperCase() }),
});
const lookupCall = {
  type: 'function_call',
  id: 'fc_test',
  call_id: 'call_test',
  name: 'lookup',
  arguments: '{"query":"books"}',
} satisfies OpenAI.Responses.ResponseFunctionToolCall;

const replaceTool = (definition: OpenAI.Responses.FunctionTool) => ({
  type: 'configuration_update' as const,
  tools: { replace: [{ definition }] },
});

function replaceCatalog(...tools: OpenAI.Responses.FunctionTool[]): OpenAI.Responses.ResponseInputItem {
  const definition = { type: 'namespace' as const, name: 'catalog', description: 'Books', tools };
  return { type: 'configuration_update', tools: { replace: [{ definition }] } };
}

function guardedLookup() {
  return zodResponsesFunction({
    name: 'lookup',
    parameters: z.object({ query: z.string().refine((q) => q !== 'books', 'Reserved query') }),
  });
}

function cloneOptions(options: FinalRequestOptions) {
  options.body = structuredClone(options.body);
}

function parseLabel(this: { label: string }) {
  return this.label;
}

function labeledLookup(label: string) {
  const tool = makeParseableResponseTool(lookupByQuery, { parser: parseLabel, callback: undefined });
  return Object.defineProperty(tool, 'label', { value: label });
}

describe.each(['parse', 'stream'] as const)('%s function replay', (mode) => {
  async function run(
    body: Pick<OpenAI.Responses.ResponseCreateParamsNonStreaming, 'tools' | 'input'>,
    Client = OpenAI,
    call: OpenAI.Responses.ResponseFunctionToolCall = lookupCall,
  ) {
    const client = clientReturning('done', undefined, call, Client);
    const result =
      mode === 'parse'
        ? await client.responses.parse(body)
        : await client.responses.stream(body).finalResponse();
    return result.output[1];
  }

  const Clone = clientWithPreparation(cloneOptions);

  test('a message prepended to cloned input preserves inline validators', async () => {
    const Prepend = clientWithPreparation((options) => {
      cloneOptions(options);
      if (isObj(options.body) && Array.isArray(options.body['input'])) {
        options.body['input'].unshift({ role: 'developer', content: 'Search the catalog.' });
      }
    });
    const guarded = guardedLookup();
    await expect(run({ input: [replaceTool(guarded)] }, Prepend)).rejects.toThrow('Reserved query');
    const input: OpenAI.Responses.ResponseInput = [
      { type: 'additional_tools', role: 'developer', tools: [guarded] },
    ];
    await expect(run({ input }, Prepend)).rejects.toThrow('Reserved query');
  });

  test.each(['add', 'replace', 'additional_tools'] as const)(
    'inserting a definition or a whole update before %s preserves its validator',
    async (operation) => {
      const guarded = guardedLookup();
      const other = { ...lookupById, name: 'other' };
      function update(...tools: OpenAI.Responses.FunctionTool[]): OpenAI.Responses.ResponseInputItem {
        if (operation === 'additional_tools') {
          return { type: 'additional_tools', role: 'developer', tools };
        }
        const entries = tools.map((definition) => ({ definition }));
        return {
          type: 'configuration_update',
          tools: operation === 'add' ? { add: entries } : { replace: entries },
        };
      }
      const body = { input: [update(guarded)] };
      function insert(...input: OpenAI.Responses.ResponseInput) {
        const Insert = clientWithPreparation(cloneOptions, (request) => {
          request.body = JSON.stringify({ input, stream: mode === 'stream' });
        });
        return run(body, Insert);
      }
      await expect(insert(update(other, guarded))).rejects.toThrow('Reserved query');
      await expect(insert(update(other), update(guarded))).rejects.toThrow('Reserved query');
      await expect(insert(update(lookupById), update(guarded))).rejects.toThrow('Reserved query');
      const repeated = { input: [update(lookupByQuery), update(guarded)] };
      await expect(run(repeated)).rejects.toThrow('Reserved query');
      await expect(run(repeated, Clone)).rejects.toThrow('Ambiguous tool call');
      await expect(insert(update(guarded), update({ ...guarded }))).rejects.toThrow('Ambiguous tool call');
      expect(await insert(update(guarded), update({ ...guarded, description: 'Plain' }))).toMatchObject({
        parsed_arguments: { query: 'books' },
      });
    },
  );

  test.each(['function', 'namespace'])(
    'rejects an ambiguous %s call after a hook clones and reverses identical definitions',
    async (kind) => {
      const replace = kind === 'function' ? replaceTool : replaceCatalog;
      const call = kind === 'function' ? lookupCall : { ...lookupCall, namespace: 'catalog' };
      const input = [replace(guardedLookup()), replace(lookupByQuery)];
      const Reverse = clientWithPreparation((options) => {
        cloneOptions(options);
        if (isObj(options.body) && Array.isArray(options.body['input'])) {
          const [first, second] = options.body['input'];
          options.body['input'] = [second, first];
        }
      });
      await expect(run({ input }, Reverse, call)).rejects.toThrow('Ambiguous tool call');
      const parsed = { parsed_arguments: { query: 'BOOKS' } };
      expect(await run({ input }, OpenAI, call)).toMatchObject(parsed);
      const repeated = [replace(lookupByQuery), replace(lookupByQuery)];
      expect(await run({ input: repeated }, Clone, call)).toMatchObject(parsed);
    },
  );

  test('a plain replacement is only ambiguous when the hook loses its identity', async () => {
    const guarded = guardedLookup();
    const plain = { ...guarded };
    const input = [replaceTool(guarded), replaceTool(plain)];
    expect(await run({ input })).toMatchObject({ parsed_arguments: { query: 'books' } });
    await expect(run({ input }, Clone)).rejects.toThrow('Ambiguous tool call');
    const catalog = { type: 'namespace' as const, name: 'catalog', description: 'Books', tools: [plain] };
    const reuse = { type: 'additional_tools' as const, role: 'developer' as const, tools: [catalog] };
    expect(await run({ input: [...input, reuse] })).toMatchObject({ parsed_arguments: { query: 'books' } });
  });

  test('a late edit preserves a shared parser only when its receiver is the same', async () => {
    const second = labeledLookup('second');
    const input = [replaceTool(labeledLookup('first')), replaceTool(second)];
    const Edit = clientWithPreparation(undefined, (request) => {
      request.body = JSON.stringify({ input, tools: [{ type: 'web_search' }], stream: mode === 'stream' });
    });
    expect(await run({ input })).toMatchObject({ parsed_arguments: 'second' });
    await expect(run({ input }, Edit)).rejects.toThrow('Ambiguous tool call');
    const repeated = [replaceTool(second), replaceTool(second)];
    expect(await run({ input: repeated }, Edit)).toMatchObject({ parsed_arguments: 'second' });
  });

  test('a duplicated clone cannot silently drop validation from the active copy', async () => {
    const input = [replaceTool(guardedLookup())];
    const Duplicate = clientWithPreparation((options) => {
      if (isObj(options.body)) {
        options.body = { ...options.body, input: [...structuredClone(input), ...structuredClone(input)] };
      }
    });
    await expect(run({ input }, Duplicate)).rejects.toThrow('Ambiguous tool call');
  });

  test('ambiguous cloned definitions do not prevent parsing an unrelated call', async () => {
    const input = [
      replaceCatalog(guardedLookup()),
      replaceCatalog(lookupByQuery),
      replaceTool(lookupByQuery),
    ];
    expect(await run({ input }, Clone)).toMatchObject({
      parsed_arguments: { query: 'BOOKS' },
    });
  });

  test.each(['function', 'namespace'])(
    'reordering %s replacements keeps the final validator',
    async (kind) => {
      const guarded = Object.assign(guardedLookup(), { description: 'Restricted' });
      const plain = { ...guarded, description: 'Unrestricted' };
      const replace = kind === 'function' ? replaceTool : replaceCatalog;
      const call = kind === 'function' ? lookupCall : { ...lookupCall, namespace: 'catalog' };
      const input = [replace(guarded), replace(plain)];
      const reversed = [replace(plain), replace(guarded)];
      const Prepare = clientWithPreparation((options) => {
        if (isObj(options.body)) {
          options.body = { ...options.body, input: structuredClone(reversed) };
        }
      });
      const Sign = clientWithPreparation(undefined, (request) => {
        request.body = JSON.stringify({ input: reversed, stream: mode === 'stream' });
      });
      await expect(run({ input }, Prepare, call)).rejects.toThrow('Reserved query');
      await expect(run({ input }, Sign, call)).rejects.toThrow('Reserved query');
      expect(await run({ input }, Clone, call)).toMatchObject({ parsed_arguments: { query: 'books' } });
    },
  );

  test.each(['namespace description', 'namespace operation', 'function operation'] as const)(
    'keeps the validator when preparation changes only the %s',
    async (edit) => {
      const guarded = guardedLookup();
      const standalone = edit === 'function operation';
      const body = { input: [standalone ? replaceTool(guarded) : replaceCatalog(guarded)] };
      const call = standalone ? lookupCall : { ...lookupCall, namespace: 'catalog' };
      const operation = edit === 'namespace description' ? 'replace' : 'add';
      const description = edit === 'namespace description' ? 'Updated catalog' : 'Books';
      const definition = standalone
        ? guarded
        : { type: 'namespace', name: 'catalog', description, tools: [guarded] };
      const input = [{ type: 'configuration_update', tools: { [operation]: [{ definition }] } }];
      const Prepare = clientWithPreparation((options) => {
        if (isObj(options.body)) {
          options.body = { ...options.body, input: structuredClone(input) };
        }
      });
      const Sign = clientWithPreparation(undefined, (request) => {
        request.body = JSON.stringify({ input, stream: mode === 'stream' });
      });
      await expect(run(body, Prepare, call)).rejects.toThrow('Reserved query');
      await expect(run(body, Sign, call)).rejects.toThrow('Reserved query');
    },
  );

  test('editing a sibling in a repeated namespace preserves the unchanged function', async () => {
    const input = [replaceCatalog(lookupById), replaceCatalog(lookupByQuery)];
    const other = { ...lookupById, name: 'other' };
    const Insert = clientWithPreparation(cloneOptions, (request) => {
      request.body = JSON.stringify({
        input: [replaceCatalog(lookupById), replaceCatalog(other, lookupByQuery)],
        stream: mode === 'stream',
      });
    });
    expect(await run({ input }, Insert, { ...lookupCall, namespace: 'catalog' })).toMatchObject({
      parsed_arguments: { query: 'BOOKS' },
    });
  });

  test('a cloned function keeps the deferred flag sent with the request', async () => {
    const tool = zodResponsesFunction({
      name: 'lookup',
      defer_loading: true,
      parameters: z.object({ query: z.string().toUpperCase() }),
    });
    const call = { ...lookupCall, namespace: 'lookup' };
    const client = clientReturning(
      'done',
      (_request, wire) => {
        expect(wire).toMatchObject({ tools: [{ defer_loading: true }] });
        tool.defer_loading = false;
      },
      call,
      Clone,
    );
    const body = { tools: [tool] };
    const result =
      mode === 'parse'
        ? await client.responses.parse(body)
        : await client.responses.stream(body).finalResponse();
    expect(result.output[1]).toMatchObject({ parsed_arguments: { query: 'BOOKS' } });
  });

  test.each(['strict', 'parameters'] as const)(
    'cloned tools keep validation when %s is null',
    async (field) => {
      const guarded = guardedLookup();
      guarded[field] = null;
      await expect(run({ tools: [guarded] }, Clone)).rejects.toThrow('Reserved query');
      await expect(run({ input: [replaceTool(guarded)] }, Clone)).rejects.toThrow('Reserved query');
    },
  );

  test('copies of the same definition keep Zod validation', async () => {
    const guarded = guardedLookup();
    await expect(run({ tools: [guarded] }, Clone)).rejects.toThrow('Reserved query');
    await expect(run({ input: [replaceTool(guarded)] }, Clone)).rejects.toThrow('Reserved query');
    Object.assign(guarded, { toJSON: () => ({ ...guarded }) });
    await expect(run({ tools: [guarded] })).rejects.toThrow('Reserved query');
  });

  test('a custom builder keeps the validator when preparation clones input in place', async () => {
    const CloneInput = clientWithPreparation((options) => {
      if (isObj(options.body)) {
        options.body['input'] = structuredClone(options.body['input']);
      }
    });
    const client = clientReturning('done', undefined, lookupCall, CloneInput);
    vi.spyOn(client, 'buildRequest').mockImplementation(async (options) => ({
      req: {
        method: 'POST',
        headers: new Headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(options.body),
      },
      url: `${client.baseURL}/responses`,
      timeout: client.timeout,
    }));
    const body = { input: [replaceTool(guardedLookup())] };
    const result =
      mode === 'parse' ? client.responses.parse(body) : client.responses.stream(body).finalResponse();
    await expect(result).rejects.toThrow('Reserved query');
  });

  test.each(['changing toJSON', 'single-use getter', 'changed schema'])(
    'a late tool edit uses the nested schema sent on the wire (%s)',
    async (scenario) => {
      const tool = zodResponsesFunction({
        name: 'lookup',
        parameters: z.object({ query: z.string().toUpperCase() }),
      });
      let reads = 0;
      function readSchema() {
        reads += 1;
        if (scenario === 'single-use getter' && reads > 1) {
          throw new Error('Schema read twice');
        }
        return { type: reads === 1 ? 'string' : 'number' };
      }
      const properties =
        scenario === 'single-use getter'
          ? Object.defineProperty({}, 'query', { enumerable: true, get: readSchema })
          : { query: { toJSON: readSchema } };
      tool.parameters = { ...tool.parameters, properties };
      const Sign = clientWithPreparation(undefined, (request) => {
        if (typeof request.body === 'string') {
          request.body = JSON.stringify(JSON.parse(request.body), (key, value) => {
            if (key === 'tools' && Array.isArray(value)) {
              return [{ type: 'web_search' }, ...value];
            }
            return key === 'query' && scenario === 'changed schema' ? { type: 'number' } : value;
          });
        }
      });
      expect(await run({ tools: [tool] }, Sign)).toMatchObject({
        parsed_arguments: { query: scenario === 'changed schema' ? 'books' : 'BOOKS' },
      });
      expect(reads).toBe(1);
    },
  );

  test('reordering schema keys during signing preserves validation and ambiguity checks', async () => {
    const guarded = guardedLookup();
    const Sign = clientWithPreparation(undefined, (request) => {
      if (typeof request.body === 'string') {
        request.body = JSON.stringify(JSON.parse(request.body), (key, value) =>
          key === 'parameters' && isObj(value) ? { additionalProperties: false, ...value } : value,
        );
      }
    });
    const update = replaceTool(guarded);
    await expect(run({ input: [update] }, Sign)).rejects.toThrow('Reserved query');
    await expect(run({ input: [replaceTool(lookupById), update] }, Sign)).rejects.toThrow('Reserved query');
    await expect(run({ input: [replaceTool(lookupByQuery), update] }, Sign)).rejects.toThrow(
      'Ambiguous tool call',
    );
  });

  test('nested schema objects ignore key order but arrays keep their order', async () => {
    const guarded = zodResponsesFunction({
      name: 'lookup',
      parameters: z.object({
        query: z.enum(['books', 'music']).refine((q) => q !== 'books', 'Reserved query'),
      }),
    });
    function prepare(values: string[]) {
      const parameters = { ...guarded.parameters, properties: { query: { enum: values, type: 'string' } } };
      return clientWithPreparation((options) => {
        if (isObj(options.body)) {
          options.body = { ...options.body, tools: [{ ...guarded, parameters }] };
        }
      });
    }
    const body = { tools: [guarded] };
    await expect(run(body, prepare(['books', 'music']))).rejects.toThrow('Reserved query');
    expect(await run(body, prepare(['music', 'books']))).toMatchObject({
      parsed_arguments: { query: 'books' },
    });
  });

  test('a different schema with the same name never inherits the old parser', async () => {
    const Replace = clientWithPreparation((options) => {
      if (isObj(options.body)) {
        options.body = { ...options.body, tools: [{ ...lookupByQuery }] };
      }
    });
    expect(await run({ tools: [lookupById] }, Replace)).toMatchObject({
      parsed_arguments: { query: 'books' },
    });
  });

  test.each([
    ['string', (json: string) => json],
    ['bytes', (json: string) => new TextEncoder().encode(` ${json}`).subarray(1)],
    ['blob', (json: string) => new Blob([json])],
    ['stream', (json: string) => new Blob([json]).stream()],
  ] as const)('keeps strict and Zod parsers for a JSON %s', async (_encoding, encode) => {
    const Sign = clientWithPreparation((options) => {
      const json = JSON.stringify(options.body);
      options.headers = { 'Content-Type': 'application/json' };
      options.body = encode(json);
    });
    expect(await run({ tools: [lookupByQuery] }, Sign)).toMatchObject({
      parsed_arguments: { query: 'BOOKS' },
    });
    expect(await run({ tools: [{ ...lookupByQuery }] }, Sign)).toMatchObject({
      parsed_arguments: { query: 'books' },
    });
  });

  test.each(['prepareOptions', 'prepareRequest'])('ignores a replacement removed by %s', async (hook) => {
    const body = { tools: [lookupByQuery], input: [replaceTool(lookupById)] };
    const trimmed = new Blob([JSON.stringify({ tools: body.tools, stream: mode === 'stream' })]);
    const trim = (request: RequestInit | FinalRequestOptions) => {
      request.body = trimmed;
    };
    const Trim =
      hook === 'prepareOptions' ? clientWithPreparation(trim) : clientWithPreparation(undefined, trim);
    expect(await run(body, Trim)).toMatchObject({ parsed_arguments: { query: 'BOOKS' } });
  });

  test.each(['function', 'namespace'])(
    'moving a %s between top-level tools and an inline replacement preserves validation',
    async (kind) => {
      const guarded = guardedLookup();
      const catalog = { type: 'namespace' as const, name: 'catalog', description: 'Books', tools: [guarded] };
      const top = { tools: [kind === 'function' ? guarded : catalog] };
      const inline = { input: [kind === 'function' ? replaceTool(guarded) : replaceCatalog(guarded)] };
      const call = kind === 'function' ? lookupCall : { ...lookupCall, namespace: 'catalog' };
      const MoveInline = clientWithPreparation(undefined, (request) => {
        request.body = JSON.stringify({ ...inline, stream: mode === 'stream' });
      });
      const MoveToTop = clientWithPreparation((options) => {
        options.body = { ...structuredClone(top), stream: mode === 'stream' };
      });
      await expect(run(top, MoveInline, call)).rejects.toThrow('Reserved query');
      await expect(run(inline, MoveToTop, call)).rejects.toThrow('Reserved query');
      const other = kind === 'function' ? lookupById : { ...catalog, name: 'other' };
      expect(await run({ tools: [other] }, MoveInline, call)).toMatchObject({
        parsed_arguments: { query: 'books' },
      });
    },
  );

  test('a move cannot choose between indistinguishable top-level and inline parsers', async () => {
    const input = [replaceTool(lookupByQuery)];
    const MoveInline = clientWithPreparation(undefined, (request) => {
      request.body = JSON.stringify({ input, stream: mode === 'stream' });
    });
    await expect(run({ tools: [guardedLookup()], input }, MoveInline)).rejects.toThrow('Ambiguous tool call');
  });

  test('an intact plain function moved to the top level keeps its own parsing behavior', async () => {
    const guarded = guardedLookup();
    const plain = { ...guarded };
    const MoveToTop = clientWithPreparation((options) => {
      options.body = { tools: [plain], stream: mode === 'stream' };
    });
    const body = { tools: [guarded], input: [replaceTool(plain)] };
    expect(await run(body, MoveToTop)).toMatchObject({ parsed_arguments: { query: 'books' } });
  });

  test('inserting a tool before an unchanged function preserves its validator', async () => {
    const guarded = guardedLookup();
    const Insert = clientWithPreparation(undefined, (request) => {
      request.body = JSON.stringify({ tools: [{ type: 'web_search' }, guarded], stream: mode === 'stream' });
    });
    await expect(run({ tools: [guarded] }, Insert)).rejects.toThrow('Reserved query');
    const plain = { parsed_arguments: { query: 'books' } };
    expect(await run({ tools: [lookupById] }, Insert)).toMatchObject(plain);
    expect(await run({ tools: [guarded, guardedLookup()] }, Insert)).toMatchObject(plain);
  });

  test('inserting a tool before a namespace preserves its function parser', async () => {
    const catalog = {
      type: 'namespace' as const,
      name: 'catalog',
      description: 'Books',
      tools: [lookupByQuery],
    };
    const call = { ...lookupCall, namespace: catalog.name };
    const namesake = { ...lookupById, name: catalog.name };
    const Insert = clientWithPreparation(undefined, (request) => {
      request.body = JSON.stringify({
        tools: [{ type: 'web_search' }, catalog, namesake],
        stream: mode === 'stream',
      });
    });
    expect(await run({ tools: [catalog, namesake] }, Insert, call)).toMatchObject({
      parsed_arguments: { query: 'BOOKS' },
    });
    expect(await run({ tools: [catalog, catalog] }, Insert, call)).toMatchObject({
      parsed_arguments: { query: 'books' },
    });
  });

  test.each(['insert', 'reorder'])('%s inside a namespace preserves the validator', async (edit) => {
    const guarded = guardedLookup();
    const other = { ...lookupById, name: 'other' };
    const catalog = {
      type: 'namespace' as const,
      name: 'catalog',
      description: 'Books',
      tools: edit === 'insert' ? [guarded] : [guarded, other],
    };
    const call = { ...lookupCall, namespace: catalog.name };
    const tools = [{ ...catalog, tools: [other, guarded] }];
    const Prepare = clientWithPreparation((options) => {
      if (isObj(options.body)) {
        options.body = { ...options.body, tools: structuredClone(tools) };
      }
    });
    const Sign = clientWithPreparation(undefined, (request) => {
      request.body = JSON.stringify({ tools, stream: mode === 'stream' });
    });
    await expect(run({ tools: [catalog] }, Prepare, call)).rejects.toThrow('Reserved query');
    await expect(run({ tools: [catalog] }, Sign, call)).rejects.toThrow('Reserved query');
    const ambiguous = { ...catalog, tools: [guarded, guardedLookup()] };
    expect(await run({ tools: [ambiguous] }, Sign, call)).toMatchObject({
      parsed_arguments: { query: 'books' },
    });
  });

  test('an inline namespace reads its name only during serialization', async () => {
    const name = vi.fn(() => 'catalog');
    const definition = {
      type: 'namespace' as const,
      get name() {
        return name();
      },
      description: 'Books',
      tools: [lookupByQuery],
    };
    const input: OpenAI.Responses.ResponseInput = [
      { type: 'configuration_update', tools: { replace: [{ definition }] } },
    ];
    expect(await run({ input }, OpenAI, { ...lookupCall, namespace: 'catalog' })).toMatchObject({
      parsed_arguments: { query: 'BOOKS' },
    });
    expect(name).toHaveBeenCalledTimes(1);
  });

  test('unrelated message and configuration edits preserve the prepared validator', async () => {
    const Prepare = clientWithPreparation(
      (options) => {
        if (isObj(options.body)) {
          options.body = { ...options.body, input: [replaceTool(lookupByQuery)] };
        }
      },
      (request) => {
        const input = [
          { role: 'user', content: 'Find books' },
          { ...replaceTool(lookupByQuery), reasoning: { effort: 'low' } },
        ];
        request.body = JSON.stringify({ tools: [lookupById], input, stream: mode === 'stream' });
      },
    );
    expect(await run({ tools: [lookupById] }, Prepare)).toMatchObject({
      parsed_arguments: { query: 'BOOKS' },
    });
  });

  test('changing a different tool preserves the prepared validator', async () => {
    const other = { ...lookupById, name: 'other' };
    const update = (strict: boolean) => ({
      type: 'configuration_update' as const,
      tools: { replace: [{ definition: lookupByQuery }, { definition: { ...other, strict } }] },
    });
    const prepare = (options: FinalRequestOptions) => {
      if (isObj(options.body)) {
        options.body = { ...options.body, input: [update(true)] };
      }
    };
    const changeOther = (request: RequestInit) => {
      request.body = JSON.stringify({ input: [update(false)], stream: mode === 'stream' });
    };
    const parsed = { parsed_arguments: { query: 'BOOKS' } };
    expect(await run({}, clientWithPreparation(prepare, changeOther))).toMatchObject(parsed);
    const cloned = clientWithPreparation(cloneOptions, changeOther);
    expect(await run({ input: [update(true)] }, cloned)).toMatchObject(parsed);

    const replace = clientWithPreparation(prepare, (request) => {
      const input = [update(false), replaceTool({ ...lookupByQuery, description: 'Plain' })];
      request.body = JSON.stringify({ input, stream: mode === 'stream' });
    });
    expect(await run({}, replace)).toMatchObject({ parsed_arguments: { query: 'books' } });
  });

  test('a reference restores the latest developer declaration', async () => {
    const input: OpenAI.Responses.ResponseInput = [
      { type: 'additional_tools', role: 'developer', tools: [lookupByQuery] },
      {
        type: 'configuration_update',
        tools: { replace: [{ reference: { type: 'function', name: 'lookup' } }] },
      },
    ];
    expect(await run({ tools: [lookupById], input })).toMatchObject({ parsed_arguments: { query: 'BOOKS' } });
  });
});

describe('resume applies nested tool serializers just like the original stream', () => {
  const disabled = { ...lookupByQuery, strict: false };
  const replacement = replaceTool(disabled).tools;
  const serialized = { ...lookupByQuery, toJSON: () => disabled };
  const entry = { definition: lookupByQuery, toJSON: () => ({ definition: disabled }) };
  test.each([
    { level: 'update', tools: { add: [], toJSON: () => replacement } },
    { level: 'entry', tools: { replace: [entry] } },
    { level: 'definition', tools: replaceTool(serialized).tools },
  ])('applies the $level serializer', async ({ tools }) => {
    const client = clientReturning('done', undefined, lookupCall);
    const input: OpenAI.Responses.ResponseInput = [{ type: 'configuration_update', tools }];
    const params = { tools: [lookupByQuery], input };
    const original = await client.responses.stream(params).finalResponse();
    const resumed = await client.responses.stream({ ...params, response_id: original.id }).finalResponse();
    expect(original.output[1]).toMatchObject({ parsed_arguments: null });
    expect(resumed.output[1]).toEqual(original.output[1]);
  });
});

test('resume reads the local history once for both text and function parsers', async () => {
  const type = vi.fn(() => 'configuration_update' as const);
  const tools = vi.fn(() => replaceTool(lookupByQuery).tools);
  const input = vi.fn(() => [
    {
      get type() {
        return type();
      },
      get tools() {
        return tools();
      },
      text: { format: shortAnswer },
    },
  ]);
  const client = clientReturning(
    '{"answer":"yes"}',
    (request) => {
      expect(request.method).toBe('GET');
      expect(request.body).toBeNull();
    },
    lookupCall,
  );
  const result = await client.responses
    .stream({
      response_id: 'resp_test',
      tools: [lookupById],
      get input() {
        return input();
      },
    })
    .finalResponse();
  expect(result.output_parsed).toEqual({ answer: 'yes' });
  expect(result.output[1]).toMatchObject({ parsed_arguments: { query: 'BOOKS' } });
  for (const read of [input, type, tools]) {
    expect(read).toHaveBeenCalledTimes(1);
  }
});

test.each(['parse', 'stream'] as const)(
  '%s captures the tools selected by prepareOptions on the successful retry',
  async (mode) => {
    let attempts = 0;
    const replacement = { replace: [{ definition: lookupByQuery }] };
    const tools = {
      add: [{ definition: lookupById }],
      toJSON() {
        return replacement;
      },
    };
    const input: OpenAI.Responses.ResponseInput = [{ type: 'configuration_update', tools }];
    const PreparedClient = clientWithPreparation((options) => {
      attempts += 1;
      if (attempts === 2 && isObj(options.body)) {
        options.body = { ...options.body, input };
      }
    });
    const client = clientReturning(
      'done',
      (_request, wire) => {
        if (attempts === 1) {
          throw new Error('synthetic transport retry');
        }
        expect(wire).toMatchObject({ tools: [lookupById], input: [{ tools: replacement }] });
        input.length = 0;
      },
      lookupCall,
      PreparedClient,
    ).withOptions({ maxRetries: 1 });
    const body = { tools: [lookupById] };
    const result =
      mode === 'parse'
        ? await client.responses.parse(body)
        : await client.responses.stream(body).finalResponse();
    expect(attempts).toBe(2);
    expect(result.output).toContainEqual({ ...lookupCall, parsed_arguments: { query: 'BOOKS' } });
  },
);

test.each(['parse', 'stream'] as const)(
  '%s ignores a replacement omitted by toJSON and keeps the serialized parser',
  async (mode) => {
    let serializations = 0;
    const item = {
      type: 'configuration_update' as const,
      tools: { replace: [{ definition: lookupById }] },
      toJSON() {
        serializations += 1;
        return { type: this.type, reasoning: { effort: 'low' } };
      },
    };
    const client = clientReturning(
      'done',
      (_request, wire) => {
        if (_request.method === 'POST') {
          expect(wire).not.toHaveProperty('input.0.tools');
        }
      },
      lookupCall,
    );
    const body = { tools: [lookupByQuery], input: [item] };
    const result =
      mode === 'parse'
        ? await client.responses.parse(body)
        : await client.responses.stream(body).finalResponse();
    expect(serializations).toBe(1);
    expect(result.output).toContainEqual({ ...lookupCall, parsed_arguments: { query: 'BOOKS' } });
    const resumed = await client.responses.stream({ response_id: result.id, ...body }).finalResponse();
    expect(resumed.output[1]).toMatchObject({ parsed_arguments: { query: 'BOOKS' } });
  },
);

test.each(['parse', 'stream'] as const)(
  '%s uses the strict and deferred flags sent before the definition was mutated',
  async (mode) => {
    const definition = { type: 'function' as const, name: 'lookup', strict: true, defer_loading: true };
    const call = { ...lookupCall, namespace: 'lookup' };
    const client = clientReturning(
      'done',
      (_request, wire) => {
        expect(wire).toMatchObject({ input: [{ tools: { add: [{ definition }] } }] });
        definition.strict = false;
        definition.defer_loading = false;
      },
      call,
    );
    const input: OpenAI.Responses.ResponseInput = [
      { type: 'configuration_update', tools: { add: [{ definition }] } },
    ];
    const result =
      mode === 'parse'
        ? await client.responses.parse({ input })
        : await client.responses.stream({ input }).finalResponse();
    expect(result.output).toContainEqual({ ...call, parsed_arguments: { query: 'books' } });
  },
);

test.each(['parse', 'stream'] as const)('%s never walks a non-array tools object', async (mode) => {
  const tools = Object.defineProperty({}, 'length', {
    get() {
      throw new Error('read non-array length');
    },
  });
  const body = Object.defineProperty({ model: 'gpt-test' }, 'tools', { value: tools, enumerable: true });
  const client = clientReturning('done', undefined, lookupCall);
  const result =
    mode === 'parse'
      ? await client.responses.parse(body)
      : await client.responses.stream(body).finalResponse();
  expect(result.output).toContainEqual({ ...lookupCall, parsed_arguments: null });
});

test.each(['parse', 'stream'] as const)(
  '%s selects inline function tools in order without changing the request prefix',
  async (mode) => {
    const reference = { type: 'function', name: 'lookup' } satisfies OpenAI.Responses.ToolReference;

    async function run(tools: OpenAI.Responses.Tool[], ...updates: OpenAI.Responses.ToolUpdate[]) {
      const input: OpenAI.Responses.ResponseInput = updates.map((update) => ({
        type: 'configuration_update',
        tools: update,
      }));
      const body = { tools, input };
      const expected = structuredClone(body);
      const client = clientReturning(
        'done',
        (_request, wire) => {
          expect(wire).toEqual(mode === 'stream' ? { ...expected, stream: true } : expected);
        },
        lookupCall,
      );
      const result =
        mode === 'parse'
          ? await client.responses.parse(body)
          : await client.responses.stream(body).finalResponse();
      expect(body).toEqual(expected);
      return result.output[1];
    }

    const added = { add: [{ definition: { ...reference, strict: true } }] };
    const replaced = { replace: [{ definition: lookupByQuery }] };
    const removed = { remove: [reference] };
    const restored = { add: [{ reference }] };
    const parsed = { ...lookupCall, parsed_arguments: { query: 'BOOKS' } };
    const unparsed = { ...lookupCall, parsed_arguments: null };
    expect(await run([], added)).toEqual({ ...lookupCall, parsed_arguments: { query: 'books' } });
    const incremental = { ...added, replace: undefined };
    expect(await run([], incremental)).toEqual({ ...lookupCall, parsed_arguments: { query: 'books' } });
    const unrelated = { add: [{ definition: { ...reference, name: 'other' } }], replace: undefined };
    expect(await run([lookupByQuery], unrelated)).toEqual(parsed);
    const byReference = { definition: undefined, reference };
    expect(await run([lookupByQuery], { replace: [byReference] })).toEqual(parsed);
    expect(await run([lookupById], replaced)).toEqual(parsed);
    expect(await run([lookupById], added, removed)).toEqual(unparsed);
    expect(await run([lookupById], replaced, { replace: [] })).toEqual(unparsed);
    expect(await run([lookupById], replaced, removed, restored)).toEqual(parsed);
    expect(await run([lookupById], { add: [{ definition: reference }] })).toEqual(unparsed);
  },
);

test('function and namespace references restore the last known definition in the correct scope', () => {
  const lookup = { type: 'function', name: 'lookup', strict: true } satisfies OpenAI.Responses.ToolDefinition;
  const namespace = { type: 'namespace', name: 'catalog' } satisfies OpenAI.Responses.ToolReference;
  const method = {
    type: 'function',
    name: 'lookup',
    namespace: 'catalog',
  } satisfies OpenAI.Responses.ToolReference;
  const call = {
    type: 'function_call',
    name: 'lookup',
    arguments: '{}',
    call_id: 'call_test',
  } satisfies OpenAI.Responses.ResponseFunctionToolCall;
  const input: OpenAI.Responses.ResponseInput = [
    {
      type: 'configuration_update',
      tools: { add: [{ definition: { ...namespace, description: 'Search', tools: [lookup] } }] },
    },
    { type: 'configuration_update', tools: { remove: [method] } },
  ];
  const scoped = { ...call, namespace: 'catalog' };
  expect(hasAutoParseableInput({ input })).toBe(false);
  input.push({ type: 'configuration_update', tools: { add: [{ reference: method }] } });
  expect(shouldParseToolCall({ input }, scoped)).toBe(true);
  expect(shouldParseToolCall({ input }, call)).toBe(false);
  input.push({ type: 'configuration_update', tools: { remove: [namespace] } });
  expect(shouldParseToolCall({ input }, scoped)).toBe(false);
  input.push({ type: 'configuration_update', tools: { replace: [{ reference: namespace }] } });
  expect(shouldParseToolCall({ input }, scoped)).toBe(true);
  input.push({ type: 'configuration_update', tools: { remove: [method] } });
  expect(shouldParseToolCall({ input }, scoped)).toBe(false);
  for (let i = 0; i < 1000; i += 1) {
    input.push(
      { type: 'configuration_update', tools: { remove: [method] } },
      { type: 'configuration_update', tools: { replace: [{ reference: namespace }] } },
    );
  }
  expect(shouldParseToolCall({ input }, scoped)).toBe(true);
  input.push({ type: 'configuration_update', tools: { remove: [method] } });
  expect(shouldParseToolCall({ input }, scoped)).toBe(false);
});

test('turning off text parsing still parses strict tool arguments in the stream', async () => {
  const call = {
    type: 'function_call',
    id: 'fc_test',
    call_id: 'call_test',
    name: 'record',
    arguments: '{"value":42}',
  } as const;
  const client = clientReturning('ordinary text', undefined, call);
  const final = await client.responses
    .stream(
      {
        text: { format: shortAnswer },
        input: [{ type: 'configuration_update', text: { format: { type: 'text' } } }],
        tools: [{ type: 'function', name: 'record', strict: true, parameters: { type: 'object' } }],
      },
      { parseAs: null },
    )
    .finalResponse();
  expect(final.output_parsed).toBeNull();
  expect(final.output).toContainEqual({ ...call, parsed_arguments: { value: 42 } });
});

test('a format change remains typed across a long literal message history', async () => {
  const note = { role: 'user', content: 'Explain the preceding answer.' } as const;
  const four = [note, note, note, note] as const;
  const sixteen = [...four, ...four, ...four, ...four] as const;
  const subsequent = [...sixteen, ...sixteen, ...sixteen, ...sixteen] as const;
  const client = clientReturning('{"evidence":[]}');
  const parsed = await client.responses.parse({
    text: { format: shortAnswer },
    input: [{ type: 'configuration_update', text: { format: withEvidence } }, ...subsequent, ...subsequent],
  });
  compareType<typeof parsed.output_parsed, { evidence: string[] } | null>(true);
  expect(parsed.output_parsed).toEqual({ evidence: [] });

  const block = [...subsequent, ...subsequent, ...subsequent, ...subsequent] as const;
  const large = await client.responses.parse({
    input: [
      { type: 'configuration_update', text: { format: withEvidence } },
      ...block,
      ...block,
      ...block,
      ...block,
    ],
  });
  compareType<typeof large.output_parsed, { evidence: string[] } | null>(true);
  expect(large.output_parsed).toEqual({ evidence: [] });
});

test('spreading ordinary create parameters preserves an explicitly selected Zod result type', async () => {
  const client = clientReturning('{"answer":"yes"}');
  function parse(body: OpenAI.Responses.ResponseCreateParamsNonStreaming) {
    return client.responses.parse({ ...body, text: { ...body.text, format: shortAnswer } });
  }
  const result = await parse({ input: 'Please answer' });
  compareType<typeof result.output_parsed, { answer: string } | null>(true);
  expect(result.output_parsed?.answer).toBe('yes');

  function withExplicitInput(input: OpenAI.Responses.ResponseInput) {
    return client.responses.parse({ input, text: { format: shortAnswer } });
  }
  const fromHistory = await withExplicitInput([]);
  compareType<typeof fromHistory.output_parsed, unknown>(true);
  expect(fromHistory.output_parsed).toEqual({ answer: 'yes' });
});

test.each(['nested format', 'replacement body', 'new update'] as const)(
  'parse and stream read a %s from the prepared request',
  async (change) => {
    const PreparedClient = clientWithPreparation((options) => {
      if (!isObj(options.body) || !isObj(options.body['text'])) {
        throw new Error('Missing text settings');
      }
      if (change === 'nested format') {
        options.body['text']['format'] = withEvidence;
      } else if (change === 'replacement body') {
        options.body = { ...options.body, text: { format: withEvidence } };
      } else {
        options.body = {
          ...options.body,
          input: [{ type: 'configuration_update', text: { format: withEvidence } }],
        };
      }
    });
    const client = clientReturning(
      '{"evidence":["prepared"]}',
      (_request, wire) => {
        if (change === 'new update') {
          expect(wire).toMatchObject({
            input: [{ type: 'configuration_update', text: { format: { name: 'with_evidence' } } }],
          });
        } else {
          expect(wire).toMatchObject({ text: { format: { name: 'with_evidence' } } });
        }
      },
      undefined,
      PreparedClient,
    );
    const parsed = await client.responses.parse({ text: { format: shortAnswer } });
    const streamed = await client.responses.stream({ text: { format: shortAnswer } }).finalResponse();
    expect([parsed.output_parsed, streamed.output_parsed]).toEqual([
      { evidence: ['prepared'] },
      { evidence: ['prepared'] },
    ]);
    const skipped = await client.responses.parse({ text: { format: shortAnswer } }, { parseAs: null });
    expect(skipped.output_parsed).toBeNull();
  },
);

test.each(['parse', 'stream'] as const)('%s rejects a prepared text reset before dispatch', async (mode) => {
  const ResetClient = clientWithPreparation((options) => {
    options.body = {
      stream: true,
      input: [{ type: 'configuration_update', text: { format: { type: 'text' } } }],
    };
  });
  let requests = 0;
  const client = new ResetClient({
    apiKey: 'test-key',
    maxRetries: 0,
    fetch: async () => {
      requests += 1;
      return new Response(null, { headers: { 'Content-Type': 'text/event-stream' } });
    },
  });
  const body = { input: 'Continue' };
  const result =
    mode === 'parse'
      ? client.responses.parse(body, { parseAs: withEvidence })
      : client.responses.stream(body, { parseAs: withEvidence }).finalResponse();
  await expect(result).rejects.toThrow('Cannot use parseAs with a plain-text format update.');
  expect(requests).toBe(0);
});
