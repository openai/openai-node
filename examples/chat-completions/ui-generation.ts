import OpenAI from 'openai';
import { z } from 'zod/v4'; // Also works for 'zod/v3'
import { zodResponseFormat } from 'openai/helpers/zod';

const openai = new OpenAI();

const Attributes = z.array(z.object({ name: z.string(), value: z.string() })).max(4);

// Only the form can have children, so controls can't nest indefinitely.
const Control = z.object({
  type: z.enum(['field', 'button']),
  label: z.string(),
  attributes: Attributes,
});

const Form = z.object({
  type: z.literal('form'),
  label: z.string(),
  children: z.array(Control).length(3),
  attributes: Attributes,
});

async function main() {
  const completion = await openai.chat.completions.parse({
    model: 'gpt-6.1-terra',
    reasoning_effort: 'none',
    max_completion_tokens: 2048,
    messages: [
      {
        role: 'system',
        content: 'You are a UI generator AI. Convert the user input into a UI.',
      },
      {
        role: 'user',
        content: 'Make a compact user profile form with a name field, an email field, and a submit button.',
      },
    ],
    response_format: zodResponseFormat(Form, 'ui'),
  });

  const message = completion.choices[0]!.message;
  const ui = message.parsed;
  console.dir(ui, { depth: 10 });
}

main();
