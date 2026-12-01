#!/usr/bin/env node

import OpenAI from 'openai';

// gets API Key from environment variable OPENAI_API_KEY
const client = new OpenAI();

async function main() {
  // getting just raw Response:
  {
    const response = await client.chat.completions
      .create({
        messages: [{ role: 'user', content: 'Reply with exactly: This is a test' }],
        model: 'gpt-6.2-sol',
      })
      .asResponse();
    console.log(`response headers:`, Object.fromEntries(response.headers.entries()));
    console.log(`response json:`, await response.json());
  }

  // getting the usual return value plus raw Response:
  {
    const { data: completion, response } = await client.chat.completions
      .create({
        messages: [{ role: 'user', content: 'Reply with exactly: This is a test' }],
        model: 'gpt-6.2-sol',
      })
      .withResponse();
    console.log(`response headers:`, Object.fromEntries(response.headers.entries()));
    console.log(`completion:`, completion);
  }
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
