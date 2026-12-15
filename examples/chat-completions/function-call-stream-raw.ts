#!/usr/bin/env node

import OpenAI from 'openai';
import type { ChatCompletionMessageParam } from 'openai/resources/chat';
import { question, toolReply, tools } from './book-tools.ts';

const openai = new OpenAI();
const messages: ChatCompletionMessageParam[] = [{ role: 'user', content: question }];

async function main() {
  for (let turn = 0; turn < 10; turn += 1) {
    const stream = openai.chat.completions.stream({
      model: 'gpt-6.1-terra',
      reasoning_effort: 'none',
      messages,
      tools,
    });

    // Inspect raw deltas, but wait for complete arguments before executing any tool.
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta;
      if (delta?.tool_calls) {
        console.log(delta.tool_calls);
      }
    }
    const message = await stream.finalMessage();
    if (!message.tool_calls?.length) {
      console.log(message.content);
      return;
    }
    messages.push(message, ...message.tool_calls.map(toolReply));
  }
  throw new Error('Too many tool turns');
}

await main();
