#!/usr/bin/env node

import OpenAI from 'openai';
import type { ChatCompletionMessageParam } from 'openai/resources/chat';
import { question, toolReply, tools } from './book-tools.ts';

const openai = new OpenAI();
const messages: ChatCompletionMessageParam[] = [{ role: 'user', content: question }];

async function main() {
  for (let turn = 0; turn < 10; turn += 1) {
    const completion = await openai.chat.completions.create({
      model: 'gpt-6.1-terra',
      reasoning_effort: 'none',
      messages,
      tools,
    });

    const message = completion.choices[0]?.message;
    if (!message) {
      throw new Error('No assistant message');
    }
    if (!message.tool_calls?.length) {
      console.log(message.content);
      return;
    }

    // Include the assistant message before replying to each tool call by ID.
    messages.push(message, ...message.tool_calls.map(toolReply));
  }
  throw new Error('Too many tool turns');
}

await main();
