#!/usr/bin/env node

import OpenAI from 'openai';

const openai = new OpenAI();

async function main() {
  const runner = openai.chat.completions
    .stream({
      model: 'gpt-6.1-terra',
      reasoning_effort: 'none',
      messages: [{ role: 'user', content: 'Say this is a test' }],
    })
    .on('message', (msg) => console.log(msg))
    .on('content', (diff) => process.stdout.write(diff));

  for await (const chunk of runner) {
    console.log('chunk', chunk);
  }

  const result = await runner.finalChatCompletion();
  console.log(result);
}

main();
