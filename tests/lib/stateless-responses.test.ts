import OpenAI from 'openai';
import { toResponseInputItems } from 'openai/lib/responses/ResponseInputItems';
import type { ResponseInputItem } from 'openai/resources/responses/responses';

// Exercise serialization through the public client, not just the normalizer.
test.each(['synthetic-v1+/=', 'synthetic-v2:☃'])(
  'two stateless turns retain opaque state: %s',
  async (opaque) => {
    const bodies: unknown[] = [];
    const output = [
      {
        type: 'reasoning',
        id: 'rs_test',
        summary: [
          { type: 'summary_text', text: 'Synthetic summary' },
          { type: 'future_summary', data: opaque },
        ],
        content: [
          { type: 'reasoning_text', text: 'Synthetic reasoning' },
          { type: 'future_content', data: opaque },
        ],
        encrypted_content: opaque,
        future_crypto: { version: 2, opaque },
      },
      {
        type: 'message',
        id: 'msg_commentary',
        role: 'assistant',
        phase: 'commentary',
        status: 'completed',
        content: [{ type: 'output_text', text: 'Checking.', annotations: [] }],
      },
      {
        type: 'message',
        id: 'msg_test',
        role: 'assistant',
        phase: 'final_answer',
        status: 'completed',
        content: [
          {
            type: 'output_text',
            text: 'Remembered.',
            annotations: [
              { type: 'file_citation', file_id: 'file_test', filename: 'test.txt', index: 0 },
              { type: 'future_annotation', data: opaque },
            ],
          },
        ],
      },
    ];
    const removal = { type: 'reasoning', action: 'removed', id: 'rs_test', reason: 'turn_boundary' };
    const client = new OpenAI({
      apiKey: 'synthetic-key',
      logLevel: 'off',
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return Response.json({
          id: 'resp_test',
          object: 'response',
          status: 'completed',
          output,
          input_transformations: bodies.length === 2 ? [removal] : undefined,
        });
      },
    });
    const history: ResponseInputItem[] = [{ role: 'user', content: 'Remember 17.' }];
    const first = await client.responses.create({
      model: 'synthetic-model',
      input: history,
      store: false,
      include: ['reasoning.encrypted_content'],
    });
    // A persistence round trip must leave the opaque fields unchanged.
    const storedHistory = JSON.stringify(first.output);
    // oxlint-disable-next-line unicorn/prefer-structured-clone -- Exercise persisted JSON, not an in-memory clone.
    history.push(...toResponseInputItems(JSON.parse(storedHistory)), {
      role: 'user',
      content: 'Which number?',
    });
    const second = await client.responses.create({
      model: 'synthetic-model',
      input: history,
      store: false,
      include: ['reasoning.encrypted_content'],
    });
    expect(second.status).toBe('completed');
    expect(first.input_transformations).toBeUndefined();
    expect(second.input_transformations).toEqual([removal]);
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toHaveProperty('input', [
      { role: 'user', content: 'Remember 17.' },
      ...output,
      { role: 'user', content: 'Which number?' },
    ]);
    for (const body of bodies) {
      expect(body).toMatchObject({ store: false, include: ['reasoning.encrypted_content'] });
      expect(body).not.toHaveProperty('previous_response_id');
    }
  },
);
