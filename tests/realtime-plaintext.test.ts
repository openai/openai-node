import { once } from 'node:events';
import OpenAI from 'openai';
import { OpenAIRealtimeWS } from 'openai/realtime/ws';
import { WebSocketServer } from 'ws';

test('connects to an explicitly configured plaintext endpoint', async () => {
  const peers = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  let realtime: OpenAIRealtimeWS | undefined;
  try {
    await once(peers, 'listening');
    const address = peers.address();
    if (!address || typeof address === 'string') {
      throw new Error('Missing loopback address');
    }
    const incoming = once(peers, 'connection');
    realtime = await OpenAIRealtimeWS.create(new OpenAI({ apiKey: 'synthetic-key' }), {
      model: 'synthetic-model',
      buildRealtimeURL: () => new URL(`ws://127.0.0.1:${address.port}/realtime?model=synthetic-model`),
    });
    await once(realtime.socket, 'open');
    const [peer, request] = await incoming;
    expect(request.url).toBe('/realtime?model=synthetic-model');
    expect(request.headers.authorization).toBe('Bearer synthetic-key');

    const received = realtime.emitted('event');
    peer.send(JSON.stringify({ type: 'session.created', event_id: 'synthetic-event' }));
    expect(await received).toMatchObject({ type: 'session.created', event_id: 'synthetic-event' });
  } finally {
    if (realtime) {
      const closed = once(realtime.socket, 'close');
      realtime.close();
      await closed;
    }
    const stopped = once(peers, 'close');
    peers.close();
    await stopped;
  }
});
