// This fixture is copied into the packed consumer to use actual public Node entrypoints.
const assert: typeof import('node:assert/strict') = require('node:assert/strict');
const { once }: typeof import('node:events') = require('node:events');
const { test }: typeof import('node:test') = require('node:test');
const { setImmediate }: typeof import('node:timers/promises') = require('node:timers/promises');
const { WebSocketServer }: typeof import('ws') = require('ws');
const CommonJSClient: typeof import('openai').default = require('openai');
const commonJSStable: typeof import('openai/resources/responses/ws') = require('openai/resources/responses/ws');
const commonJSBeta: typeof import('openai/resources/beta/responses/ws') = require('openai/resources/beta/responses/ws');

const commonJSResponses = {
  responses: commonJSStable,
  'beta/responses': commonJSBeta,
};

for (const surface of ['responses', 'beta/responses'] as const) {
  for (const clientFormat of ['require', 'import']) {
    for (const socketFormat of ['require', 'import']) {
      test(
        `${surface}: ${clientFormat} client + ${socketFormat} WS ignores canceled refresh`,
        { timeout: 5000 },
        async () => {
          const esmClient = await import('openai');
          const Client = clientFormat === 'require' ? CommonJSClient : esmClient.default;
          const moduleName = `openai/resources/${surface}/ws`;
          const { ResponsesWS }: typeof commonJSStable =
            socketFormat === 'require' ? commonJSResponses[surface] : await import(moduleName);
          const server = new WebSocketServer({ port: 0, host: '127.0.0.1' });
          await once(server, 'listening');
          const address = server.address();
          // oxlint-disable-next-line anti-slop/no-runtime-typeof -- A TCP socket must provide a port, not a named pipe.
          assert.ok(address && typeof address !== 'string');
          const { promise: providerResult, resolve: release } = Promise.withResolvers<string>();
          const { promise: providerEntered, resolve: entered } = Promise.withResolvers<undefined>();
          let calls = 0;
          const upgrades: (string | undefined)[] = [];
          const errors: unknown[] = [];
          server.on('connection', (_peer, request) => upgrades.push(request.headers.authorization));
          const client = new Client({
            baseURL: `http://127.0.0.1:${address.port}/v1`,
            apiKey: () => {
              calls += 1;
              if (calls === 1) {
                return Promise.resolve('synthetic-initial');
              }
              entered(undefined);
              return providerResult;
            },
          });
          await client._callApiKey();
          const initial = once(server, 'connection');
          // @ts-expect-error CJS and ESM clients have distinct private fields. Deliberately mix them here.
          const socketClient: ConstructorParameters<typeof ResponsesWS>[0] = client;
          const connect = (options?: ConstructorParameters<typeof ResponsesWS>[1]) =>
            new ResponsesWS(socketClient, options);
          const connection = connect({
            reconnect: { maxRetries: 1, initialDelay: 0, maxDelay: 0, onReconnecting: () => ({}) },
          });
          connection.on('error', (error) => errors.push(error));
          try {
            const [peer] = await initial;
            await once(connection.socket.platformSocket, 'open');
            const closed = connection.emitted('close');
            peer.close(1012);
            await providerEntered;
            connection.close({ code: 1000, reason: 'caller canceled refresh' });
            await closed;
            release('synthetic-canceled');
            await setImmediate();
            const incoming = once(server, 'connection');
            const successor = connect();
            try {
              await incoming;
              await once(successor.socket.platformSocket, 'open');
              assert.equal(calls, 2, 'synchronous WS should use cached credentials');
              assert.deepEqual(upgrades, ['Bearer synthetic-initial', 'Bearer synthetic-initial']);
              assert.deepEqual(errors, []);
            } finally {
              successor.close();
            }
          } finally {
            release('synthetic-canceled');
            connection.close();
            for (const peer of server.clients) {
              peer.terminate();
            }
            const closed = once(server, 'close');
            server.close();
            await closed;
          }
        },
      );
    }
  }
}
