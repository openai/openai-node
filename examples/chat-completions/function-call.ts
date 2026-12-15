#!/usr/bin/env node

import OpenAI from 'openai';
import { question, tools } from './book-tools.ts';

const openai = new OpenAI();

// The runner validates arguments, calls the book tools and sends their results back to the model.
const runner = openai.chat.completions.runTools({
  model: 'gpt-6.1-terra',
  reasoning_effort: 'none',
  messages: [{ role: 'user', content: question }],
  tools,
});

runner.on('functionToolCall', (call) => console.log('Calling', call.name));
console.log(await runner.finalContent());
