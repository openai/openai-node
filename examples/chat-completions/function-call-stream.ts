#!/usr/bin/env node

import OpenAI from 'openai';
import { question, tools } from './book-tools.ts';

const openai = new OpenAI();

const runner = openai.chat.completions
  .runTools({
    model: 'gpt-6.1-terra',
    reasoning_effort: 'none',
    messages: [{ role: 'user', content: question }],
    tools,
    stream: true,
  })
  .on('functionToolCall', (call) => console.log('Calling', call.name))
  .on('content', (delta) => process.stdout.write(delta));

await runner.done();
console.log();
