#!/usr/bin/env node

import OpenAI from 'openai';

const openai = new OpenAI({ maxRetries: 0 });

async function main() {
  const runner = openai.responses
    .stream({
      model: 'gpt-6.2-sol',
      input: 'solve 8x + 31 = 2',
    })
    .on('event', (event) => console.log(event))
    .on('response.output_text.delta', (diff) => process.stdout.write(diff.delta));

  let completed = false;
  for await (const event of runner) {
    if (event.type === 'response.completed') {
      completed = true;
    }
    console.log('event', event);
  }

  const result = await runner.finalResponse();
  const { status, error, incomplete_details: incomplete } = result;
  if (!completed || (status !== undefined && status !== 'completed') || error || incomplete) {
    console.error('The stream ended without a successful response.');
    process.exitCode = 1;
    return;
  }
  console.log(result);
}

main();
