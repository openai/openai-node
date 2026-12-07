import { once } from 'node:events';
import { vi } from 'vitest';
import { createServer } from 'node:https';
import type { IncomingHttpHeaders } from 'node:http';
import { WebSocketServer } from 'ws';
import type { ClientOptions, WebSocket } from 'ws';
import OpenAI from 'openai';
import { VERSION } from 'openai/version';
import { ResponsesWS } from 'openai/resources/responses/ws';
import { ResponsesWS as BetaResponsesWS } from 'openai/resources/beta/responses/ws';
import { OpenAIRealtimeWS } from 'openai/realtime/ws';
import { OpenAIRealtimeWS as BetaRealtimeWS } from 'openai/beta/realtime/ws';
import { OpenAIRealtimeTranslationWS } from 'openai/realtime/translations/ws';
import { createX509TestLab } from './utils/x509-test-lab';

const lab = createX509TestLab();
const recovery = { maxRetries: 1, initialDelay: 0, maxDelay: 0, onReconnecting() {} };
interface Connection {
  socket: WebSocket;
  close: () => void;
  reconnected?: () => Promise<void>;
}
interface Surface {
  name: string;
  refreshesKey?: boolean;
  open: (client: OpenAI, options: ClientOptions) => Connection | Promise<Connection>;
}
const surfaces: Surface[] = [
  ...[ResponsesWS, BetaResponsesWS].map((Responses, index) => ({
    name: index === 0 ? 'Responses' : 'beta Responses',
    refreshesKey: true,
    open(client: OpenAI, options: ClientOptions): Connection {
      // SAFETY: Only the shared lifecycle API is used on the stable and beta helpers.
      const connection = new Responses(client, { ...options, reconnect: recovery }) as ResponsesWS;
      return {
        socket: connection.socket.platformSocket,
        close: () => connection.close(),
        reconnected: async () => {
          await connection.emitted('reconnected');
        },
      };
    },
  })),
  ...[false, true].flatMap((minimal) => [
    {
      name: `Realtime (${minimal ? 'minimal' : 'full'} client)`,
      open(client: OpenAI, options: ClientOptions): Connection {
        const connection = new OpenAIRealtimeWS(
          {
            model: 'synthetic-model',
            options,
            reconnect: true,
            maxReconnectAttempts: 1,
            reconnectInitialDelay: 0,
            reconnectMaxDelay: 0,
          },
          minimal ? { apiKey: client.apiKey, baseURL: client.baseURL } : client,
        );
        return {
          socket: connection.socket,
          close: () => connection.close(),
          reconnected: async () => {
            await connection.emitted('reconnected');
          },
        };
      },
    },
    {
      name: `beta Realtime (${minimal ? 'minimal' : 'full'} client)`,
      open(client: OpenAI, options: ClientOptions): Connection {
        const connection = new BetaRealtimeWS(
          { model: 'synthetic-model', options },
          minimal ? { apiKey: client.apiKey, baseURL: client.baseURL } : client,
        );
        return { socket: connection.socket, close: () => connection.close() };
      },
    },
  ]),
  {
    name: 'Realtime Translation',
    async open(client, options) {
      const connection = await OpenAIRealtimeTranslationWS.create(client, {
        model: 'synthetic-model',
        options,
      });
      return { socket: connection.socket.platformSocket, close: () => connection.close() };
    },
  },
];

describe.each(surfaces)('$name platform telemetry', ({ open, refreshesKey }) => {
  test.each(['defaults', 'override', 'remove', 'undefined'] as const)(
    '%s survive the handshake and supported reconnect',
    async (mode) => {
      const https = createServer({ cert: lab.server.certificate, key: lab.server.privateKey });
      const server = new WebSocketServer({ server: https });
      const listening = once(https, 'listening');
      https.listen(0, '127.0.0.1');
      await listening;
      const address = https.address();
      if (!address || typeof address === 'string') {
        throw new Error('Missing local server');
      }
      const requests: IncomingHttpHeaders[] = [];
      server.on('connection', (_peer, request) => requests.push(request.headers));
      const apiKey = vi.fn(async () => `synthetic-key-${apiKey.mock.calls.length}`);
      const client = new OpenAI({
        apiKey: refreshesKey ? apiKey : 'synthetic-key',
        baseURL: `https://127.0.0.1:${address.port}/v1`,
        ...(mode === 'override'
          ? { defaultHeaders: { 'X-STAINLESS-PACKAGE-VERSION': 'client-version' } }
          : {}),
      });
      if (refreshesKey) {
        await client._callApiKey();
      }
      const value = { defaults: undefined, override: 'socket-version', remove: null, undefined }[mode];
      const options: ClientOptions = {
        ca: lab.certificateAuthority,
        // @ts-expect-error Exercise supported runtime null removals without widening ws's published types.
        headers: mode === 'defaults' ? {} : { 'x-Stainless-Package-Version': value },
      };
      let connection: Connection | undefined;
      try {
        const incoming = once(server, 'connection');
        connection = await open(client, options);
        await once(connection.socket, 'open');
        const [peer] = await incoming;
        if (connection.reconnected) {
          const reconnected = connection.reconnected();
          peer.close(1012);
          await reconnected;
        }
        expect(requests).toHaveLength(connection.reconnected ? 2 : 1);
        for (const [index, headers] of requests.entries()) {
          expect(headers['x-stainless-lang']).toBe('js');
          expect(headers['x-stainless-runtime']).toBe('node');
          expect(headers['x-stainless-runtime-version']).toBe(process.version);
          expect(headers['x-stainless-package-version']).toBe(
            { defaults: VERSION, override: 'socket-version', remove: undefined, undefined: VERSION }[mode],
          );
          expect(headers['x-stainless-os']).toBeTruthy();
          expect(headers['x-stainless-arch']).toBeTruthy();
          expect(headers.authorization).toBe(
            refreshesKey ? `Bearer synthetic-key-${index + 1}` : 'Bearer synthetic-key',
          );
        }
        if (refreshesKey) {
          expect(apiKey).toHaveBeenCalledTimes(2);
        }
      } finally {
        connection?.close();
        for (const peer of server.clients) {
          peer.terminate();
        }
        const closed = once(server, 'close');
        server.close();
        await closed;
        const stopped = once(https, 'close');
        https.close();
        await stopped;
      }
    },
  );
});
