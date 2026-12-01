import { randomBytes } from 'node:crypto';
import { ChatCompletionStream } from 'openai/lib/ChatCompletionStream';
import handler from './stream-to-client-next.ts';

// A command-line host for the same Web Request/Response route exported to Next.js.
async function main() {
  const token = randomBytes(32).toString('hex');
  process.env['OPENAI_EXAMPLE_AUTH_TOKEN'] = token;
  const response = await handler(
    new Request('http://127.0.0.1/api/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' },
      body: 'Reply with exactly: LIVE_NEXT_OK',
    }),
  );
  if (!response.ok || !response.body) {
    throw new Error('Streaming route failed');
  }
  const stream = ChatCompletionStream.fromReadableStream(response.body);
  for await (const chunk of stream) {
    process.stdout.write(chunk.choices[0]?.delta?.content ?? '');
  }
  await stream.finalChatCompletion();
  process.stdout.write('\n');
}

main().catch(() => {
  console.error('Streaming route example failed');
  process.exitCode = 1;
});
