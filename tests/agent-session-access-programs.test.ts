import OpenAI from 'openai';
import type { SessionUpdateParams } from 'openai/resources/beta/agents/sessions/sessions';
import { expect, test } from 'vitest';

const updates: [SessionUpdateParams, string | undefined][] = [
  [{ metadata: { purpose: 'test' } }, 'daybreak_blue'],
  [{ metadata: { purpose: 'test' }, access_programs: {} }, 'daybreak_blue'],
  [{ access_programs: null }, undefined],
  [{ access_programs: { cyber: null } }, undefined],
  [{ access_programs: { cyber: 'standard' } }, 'standard'],
];

test.each(updates)('session update sends %j and reads the returned selection', async (body, cyber) => {
  const client = new OpenAI({
    apiKey: 'test-key',
    baseURL: 'https://example.test/v1',
    maxRetries: 0,
    fetch: async (url, init) => {
      expect(String(url)).toBe('https://example.test/v1/agents/sessions/session_test');
      expect(init?.method).toBe('POST');
      expect(JSON.parse(String(init?.body))).toStrictEqual(body);
      return Response.json(cyber ? { access_programs: { cyber } } : {});
    },
  });

  const session = await client.beta.agents.sessions.update('session_test', body);
  expect(session.access_programs?.cyber).toBe(cyber);
});
