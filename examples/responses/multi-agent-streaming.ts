#!/usr/bin/env node

import OpenAI from 'openai';

const client = new OpenAI({ maxRetries: 0 });

const input = `Proposal Alpha: launch in 2 weeks for $40k using a managed vendor with a 99.9% SLA; data leaves our VPC.
Proposal Beta: launch in 6 weeks for $70k using a self-hosted system with a 99.5% target; data stays in our VPC.
Delegate each proposal to a separate agent, then compare speed, cost, reliability, and security and recommend one.`;

function isCoordinator(agent: { agent_name: string } | null | undefined) {
  return !agent || agent.agent_name === '/root';
}

async function main() {
  const stream = await client.beta.responses.create({
    model: 'gpt-6.2-sol',
    input,
    multi_agent: { enabled: true },
    stream: true,
    betas: ['responses_multi_agent=v1'],
  });

  const agents = new Map<string, string>();
  let currentItemID: string | undefined;
  let coordinatorCompleted = false;
  for await (const event of stream) {
    if (event.type === 'response.output_item.added' && event.item.type === 'message') {
      agents.set(event.item.id, event.item.agent?.agent_name ?? '/root');
    } else if (event.type === 'response.output_text.delta') {
      if (currentItemID !== event.item_id) {
        const separator = currentItemID === undefined ? '' : '\n\n';
        currentItemID = event.item_id;
        const name = agents.get(event.item_id) ?? '/root';
        const role = name === '/root' ? 'Coordinator' : 'Agent';
        process.stdout.write(`${separator}━━━ ${role}: ${name} ━━━\n\n`);
      }
      process.stdout.write(event.delta);
    } else if (event.type === 'response.completed' && isCoordinator(event.agent)) {
      const { status, error, incomplete_details: incomplete } = event.response;
      coordinatorCompleted = (status === undefined || status === 'completed') && !error && !incomplete;
    } else if (
      (event.type === 'response.failed' || event.type === 'response.incomplete') &&
      isCoordinator(event.agent)
    ) {
      throw new Error(`Response ended with ${event.type}.`);
    }
  }
  if (!coordinatorCompleted) {
    throw new Error('Stream ended before the coordinator response completed.');
  }
  process.stdout.write('\n');
}

main();
