import OpenAI from 'openai';
import { expect, test } from 'vitest';

const agentID = 'agent_test';

function capturePosts(response: unknown = {}) {
  const posts: unknown[] = [];
  const client = new OpenAI({
    apiKey: 'fake-test-key',
    baseURL: 'https://example.test',
    maxRetries: 0,
    fetch: async (url, init) => {
      if (init?.method === 'POST') {
        posts.push(JSON.parse(String(init.body)));
      }
      const session = String(url).endsWith('/agents/sessions');
      return Response.json(session ? { id: 'session_test' } : response);
    },
  });
  return { agents: client.beta.agents, posts };
}

test('session creation distinguishes an omitted environment from an explicit none', async () => {
  const { agents, posts } = capturePosts();
  const inherit = { agent_id: agentID, input: 'Hello' };
  const override = {
    ...inherit,
    environment: { type: 'none' },
    agent: { multi_agent: { enabled: true, max_concurrent_subagents: 2 } },
  } satisfies OpenAI.Beta.Agents.SessionCreateParamsNonStreaming;

  const expected = structuredClone([inherit, override]);
  await agents.sessions.create(inherit);
  await agents.sessions.create(override);
  expect(posts).toStrictEqual(expected);
});

test.each(['none', 'openai_hosted'] as const)('creates an agent with a %s default', async (type) => {
  const { agents, posts } = capturePosts();
  await agents.create({ model: 'synthetic-model', default_environment: { type } });
  expect(posts).toStrictEqual([{ model: 'synthetic-model', default_environment: { type } }]);
});

test('an unrelated update omits the default and a clearing update sends null', async () => {
  const { agents, posts } = capturePosts({ default_environment: null });
  await agents.update(agentID, { name: 'Renamed' });
  const agent = await agents.update(agentID, { default_environment: null });
  expect(posts).toStrictEqual([{ name: 'Renamed' }, { default_environment: null }]);
  expect(agent.default_environment).toBeNull();
});

test('an older agent response can omit the default', async () => {
  const { agents } = capturePosts({ id: agentID, object: 'agent' });
  const agent = await agents.retrieve(agentID);
  expect(agent).not.toHaveProperty('default_environment');
});

test.each([{}, { skills: null }])('retrieves a nullable hosted environment with %j', async (skills) => {
  const hosted = {
    type: 'openai_hosted',
    packages: { python: [], npm: [], system: [] },
    container_size: null,
    desktop: null,
    network: null,
    setup_commands: null,
    ...skills,
  } satisfies NonNullable<OpenAI.Beta.Agent['default_environment']>;
  const { agents } = capturePosts({ id: agentID, default_environment: hosted });

  const agent = await agents.retrieve(agentID);

  expect(agent.default_environment).toStrictEqual(hosted);
});

test('replays a retrieved agent with its saved skill versions, working directories and null subagent limit', async () => {
  const saved = {
    id: agentID,
    object: 'agent',
    model: 'synthetic-model',
    name: null,
    instructions: null,
    created_at: 1,
    updated_at: 2,
    metadata: {},
    reasoning: { effort: null, summary: null },
    service_tier: 'default',
    text: { format: { type: 'text' }, verbosity: 'medium' },
    tools: [],
    default_environment: {
      type: 'openai_hosted',
      container_size: 'large',
      packages: { python: ['rich'], npm: [], system: [] },
      network: { access: 'restricted', allowed_domains: ['example.test'] },
      desktop: { enabled: false },
      setup_commands: [
        { command: 'pwd', cwd: '/workspace/reports' },
        { command: 'python --version', cwd: null },
      ],
      skills: [
        { type: 'skill_reference', skill_id: 'skill_report', version: '17' },
        { type: 'skill_reference', skill_id: 'skill_chart', version: null },
      ],
    },
    multi_agent: { enabled: false, max_concurrent_subagents: null },
  } satisfies OpenAI.Beta.Agent;
  const { agents, posts } = capturePosts(saved);
  const agent = await agents.retrieve(agentID);
  const environment = agent.default_environment;
  if (environment?.type !== 'openai_hosted') {
    throw new Error('Expected a hosted environment');
  }
  expect(environment).toStrictEqual(saved.default_environment);
  expect(environment.packages.python).toStrictEqual(['rich']);
  expect(environment.skills?.map((skill) => skill.version)).toStrictEqual(['17', null]);
  expect(environment.setup_commands?.map((setup) => setup.cwd)).toStrictEqual(['/workspace/reports', null]);

  await agents.sessions.create({ agent, input: 'Hello' });

  expect(posts).toStrictEqual([{ agent: saved, input: 'Hello' }]);
});
