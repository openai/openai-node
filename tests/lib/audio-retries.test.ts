import { once } from 'node:events';
import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import OpenAI, { APIConnectionError } from 'openai';
import type { CallFinishedEvent, RetryEvent } from 'openai';

const marker = 'synthetic-private';
const audio = Uint8Array.of(0, 128, 255);
const speech = {
  model: 'fixture',
  input: marker,
  voice: 'ash',
  response_format: 'wav',
  stream_format: 'audio',
} as const;

async function checkPost(req: IncomingMessage, body: Buffer, route: string, attempt: number, callId: string) {
  expect(req.complete).toBe(true);
  expect(req.method).toBe('POST');
  expect(req.url).toBe(`/v1/audio/${route}`);
  expect(req.headers['x-stainless-retry-count']).toBe(String(attempt));
  expect(req.rawHeaders.some((value) => value.includes(callId)) || body.includes(callId)).toBe(false);
  if (route === 'speech') {
    expect(JSON.parse(body.toString())).toEqual(speech);
    return;
  }

  const headers = { 'content-type': req.headers['content-type'] ?? '' };
  const form = await new Response(new Uint8Array(body), { headers }).formData();
  expect(form.get('stream')).toBe('false');
  expect(form.getAll('timestamp_granularities[]')).toEqual(['word', 'segment']);
  const file = form.get('file');
  if (!(file instanceof File)) {
    throw new Error('Missing uploaded file');
  }
  expect(new Uint8Array(await file.arrayBuffer())).toEqual(audio);
}

const lost = { status: null, requestId: null, outcome: 'error', stopReason: 'retries_exhausted' };
const stop = { status: 504, requestId: 'req_stop', outcome: 'error', stopReason: 'non_retryable' };
const handoff = { status: 200, requestId: 'req_audio', outcome: 'success', stopReason: 'success' };

test.concurrent.each([
  ['speech', 'lost headers', 3, lost],
  ['speech', 'no retries', 1, lost],
  ['speech', 'stop', 1, stop],
  ['speech', 'partial audio', 1, handoff],
  ['transcriptions', 'lost headers', 3, lost],
  ['transcriptions', 'no retries', 1, lost],
  ['transcriptions', 'stop', 1, stop],
] as const)('%s with %s delivers %i complete POSTs', async (route, scenario, count, expected) => {
  const retries: RetryEvent[] = [];
  const finished: CallFinishedEvent[] = [];
  const posts: { req: IncomingMessage; body: Buffer }[] = [];
  let disconnect: (() => void) | undefined;
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      // Drop the connection only after the receiver has consumed the entire POST.
      posts.push({ req, body: Buffer.concat(chunks) });
      if (scenario === 'stop') {
        res.writeHead(504, {
          'x-should-retry': 'false',
          'x-request-id': 'req_stop',
          'content-type': 'application/json',
        });
        res.end(JSON.stringify({ error: { code: 'fixture', message: marker } }));
      } else if (scenario === 'partial audio') {
        disconnect = () => res.destroy();
        res.writeHead(200, { 'x-request-id': 'req_audio', 'content-type': 'audio/wav' });
        res.write('R');
      } else {
        res.destroy();
      }
    });
  });

  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Expected a TCP socket');
    }
    const client = new OpenAI({
      baseURL: `http://127.0.0.1:${address.port}/v1`,
      apiKey: marker,
      organization: null,
      project: null,
      logLevel: 'off',
      onRetry(event) {
        retries.push(event);
      },
      onCallFinished(event) {
        finished.push(event);
      },
    });
    const options = scenario === 'no retries' ? { maxRetries: 0 } : {};
    if (scenario === 'partial audio') {
      const response = await client.audio.speech.create(speech);
      expect(finished).toMatchObject([handoff]);
      const reader = response.body?.getReader();
      if (!reader || !disconnect) {
        throw new Error('Missing audio body');
      }
      expect(await reader.read()).toEqual({ done: false, value: Uint8Array.of(82) });
      disconnect();
      await expect(reader.read()).rejects.toThrow();
      reader.releaseLock();
    } else {
      const call =
        route === 'speech'
          ? client.audio.speech.create(speech, options)
          : client.audio.transcriptions.create(
              {
                file: new File([audio], `${marker}.wav`, { type: 'audio/wav' }),
                model: 'fixture',
                stream: false,
                response_format: 'verbose_json',
                timestamp_granularities: ['word', 'segment'],
              },
              options,
            );
      await (scenario === 'stop'
        ? expect(call).rejects.toMatchObject({ status: 504, code: 'fixture', requestID: 'req_stop' })
        : expect(call).rejects.toBeInstanceOf(APIConnectionError));
    }

    expect(finished).toMatchObject([{ ...expected, attemptsSent: count, retriesSent: count - 1 }]);
    const callId = finished[0]?.callId;
    if (!callId) {
      throw new Error('Missing call ID');
    }
    expect(retries).toHaveLength(count - 1);
    for (const [index, event] of retries.entries()) {
      expect(event).toMatchObject({
        callId,
        attempt: index + 1,
        nextAttempt: index + 2,
        reason: 'connection',
        status: null,
        requestId: null,
      });
    }
    expect(JSON.stringify([...retries, ...finished])).not.toContain(marker);

    expect(posts).toHaveLength(count);
    await Promise.all(posts.map(({ req, body }, i) => checkPost(req, body, route, i, callId)));
  } finally {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
  }
});
