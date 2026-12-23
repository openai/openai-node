import { once } from 'node:events';
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import type { ClientOptions } from 'ws';
import { OpenAIRealtimeWS } from 'openai/realtime/ws';
import { OpenAIRealtimeWS as BetaRealtimeWS } from 'openai/beta/realtime/ws';
import { getPlatformHeaders } from 'openai/internal/detect-platform';
import { protectWebSocketOptionsFromCredentialRedirects } from 'openai/internal/ws';

describe.each([
  { name: 'stable', Realtime: OpenAIRealtimeWS },
  { name: 'beta', Realtime: BetaRealtimeWS },
])('$name Realtime telemetry redirects', ({ Realtime }) => {
  test.each([undefined, 'Authorization', ...Object.keys(getPlatformHeaders())])(
    'preserves credential-free redirects but blocks custom %s',
    async (customHeader) => {
      const destination = new WebSocketServer({ host: '127.0.0.1', port: 0 });
      await once(destination, 'listening');
      const address = destination.address();
      if (!address || typeof address === 'string') {
        throw new Error('Missing destination address');
      }
      let arrivals = 0;
      destination.on('connection', (_peer, request) => {
        arrivals += 1;
        expect(request.headers.authorization).toBeUndefined();
        expect(request.headers['x-stainless-lang']).toBe('js');
      });
      const source = createServer((_request, response) => {
        response.writeHead(302, { location: `ws://127.0.0.1:${address.port}/realtime` });
        response.end();
      });
      await once(source.listen(0, '127.0.0.1'), 'listening');
      const sourceAddress = source.address();
      if (!sourceAddress || typeof sourceAddress === 'string') {
        throw new Error('Missing source address');
      }
      const options: ClientOptions = {
        followRedirects: true,
        handshakeTimeout: 2000,
        headers: {
          // @ts-expect-error Exercise the SDK's supported runtime auth removal.
          Authorization: null,
          ...(customHeader ? { [customHeader]: 'synthetic-private-value' } : {}),
        },
      };
      // SAFETY: Only shared socket, close, and error-listener APIs are used on stable and beta helpers.
      const connection = new Realtime(
        { model: 'synthetic-model', options },
        { apiKey: 'synthetic-key', baseURL: `ws://127.0.0.1:${sourceAddress.port}/v1` },
      ) as OpenAIRealtimeWS;
      connection.on('error', () => {});
      try {
        if (customHeader) {
          const [error] = await once(connection.socket, 'error');
          expect(error.message).toContain('302');
          expect(arrivals).toBe(0);
        } else {
          await once(connection.socket, 'open');
          expect(arrivals).toBe(1);
        }
      } finally {
        connection.close();
        for (const peer of destination.clients) {
          peer.terminate();
        }
        const destinationClosed = once(destination, 'close');
        destination.close();
        await destinationClosed;
        const sourceClosed = once(source, 'close');
        source.close();
        source.closeAllConnections();
        await sourceClosed;
      }
    },
  );
});

test('redirect checks do not trust telemetry accessors or repeated values', () => {
  expect(
    protectWebSocketOptionsFromCredentialRedirects({
      followRedirects: true,
      headers: {
        get 'X-Stainless-Lang'() {
          throw new Error('Must not evaluate a mutable header accessor');
        },
      },
    }).followRedirects,
  ).toBe(false);
  expect(
    protectWebSocketOptionsFromCredentialRedirects({
      followRedirects: true,
      headers: { 'X-Stainless-Lang': ['js', 'synthetic-private-value'] },
    }).followRedirects,
  ).toBe(false);
});
