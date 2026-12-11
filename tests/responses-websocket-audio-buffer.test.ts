import { once } from 'node:events';
import OpenAI from 'openai';
import { ResponsesWS as StableResponsesWS } from 'openai/resources/responses/ws';
import { ResponsesWS as BetaResponsesWS } from 'openai/resources/beta/responses/ws';
import { WebSocketServer } from 'ws';

const append = { type: 'content_part_buffer.append', buffer_id: 'old-buffer', data: 'AA==' } as const;
const useBuffer = {
  type: 'response.create',
  input: [{ role: 'user', content: [{ type: 'content_part_buffer_reference', buffer_id: 'old-buffer' }] }],
} as const;

test.each([StableResponsesWS, BetaResponsesWS])(
  'keeps audio buffer traffic off the reconnect queue even if the callback changes the retry limit',
  async (ResponsesWS) => {
    const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Missing local WebSocket address');
    }
    const client = new OpenAI({ apiKey: 'synthetic-key', baseURL: `http://127.0.0.1:${address.port}/v1` });
    const initial = once(server, 'connection');
    class ReconnectPolicy {
      maxRetries = 1;
      initialDelay = 0;

      onReconnecting() {
        this.maxRetries = 0;
        connection.send(append);
        connection.sendRaw(Buffer.from(JSON.stringify(useBuffer)));
        this.maxRetries = 1;
        connection.send({ type: 'response.create', input: 'text queued during reconnect' });
      }
    }

    const connection = new ResponsesWS(client, { reconnect: new ReconnectPolicy() });
    const errors: Error[] = [];
    // SAFETY: Both resources expose the same transport error event.
    (connection as StableResponsesWS).on('error', (error) => errors.push(error));
    try {
      const [firstSocket] = await initial;
      await once(connection.socket.platformSocket, 'open');
      const initialMessage = once(firstSocket, 'message');
      connection.send(append);
      const [sent] = await initialMessage;
      expect(String(sent)).toBe(JSON.stringify(append));

      // oxlint-disable-next-line promise/avoid-new -- Attach the message listener as the replacement socket is accepted.
      const firstReplacementMessage = new Promise<string>((resolve) => {
        server.once('connection', (socket) => socket.once('message', (data) => resolve(String(data))));
      });
      firstSocket.close(1012);
      expect(JSON.parse(await firstReplacementMessage)).toEqual({
        type: 'response.create',
        input: 'text queued during reconnect',
      });
      expect(errors).toHaveLength(2);
      for (const error of errors) {
        expect(error).toMatchObject({
          cause: { message: 'Cannot queue WebSocket audio buffer traffic with automatic reconnect enabled.' },
        });
      }
    } finally {
      connection.close();
      for (const socket of server.clients) {
        socket.terminate();
      }
      const closed = once(server, 'close');
      server.close();
      await closed;
    }
  },
);
