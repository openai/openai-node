#!/usr/bin/env node

import OpenAI from 'openai';
import { bedrock } from 'openai/providers/bedrock/aws';

const client = new OpenAI({
  provider: bedrock({ region: 'us-east-1' }),
});

// For refreshed Bedrock bearer tokens, import from 'openai/providers/bedrock':
// const client = new OpenAI({
//   provider: bedrock({ region: 'us-east-1', tokenProvider: getBedrockToken }),
// });

async function main() {
  const response = await client.responses.create({
    model: 'openai.gpt-6-sol',
    input: 'Say hello!',
  });

  console.log(response.output_text);
}

async function run() {
  try {
    await main();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

void run();
