import { once } from 'node:events';
import { createServer as createHTTPServer } from 'node:http';
import type { IncomingMessage, Server as HTTPServer, ServerResponse } from 'node:http';
import { createServer as createHTTPSServer } from 'node:https';
import type { Server as HTTPSServer } from 'node:https';
import { connect } from 'node:net';
import type { Duplex } from 'node:stream';
import type { TLSSocket } from 'node:tls';
import type { TestCertificate, X509TestLab } from './x509-certificates.mjs';

export { createX509TestLab } from './x509-certificates.mjs';
export type { TestCertificate, X509TestLab } from './x509-certificates.mjs';

export interface ObservedRequest {
  authority: string | undefined;
  authorization: string | undefined;
  certificateFingerprint: string | undefined;
  cookie: string | undefined;
  path: string | undefined;
  proxyAuthorization: string | undefined;
  serverName: string | undefined;
}

export interface ObservedServer {
  server: HTTPServer | HTTPSServer;
  requests: ObservedRequest[];
  connections: Set<Duplex>;
}

function observeRequest(request: IncomingMessage): ObservedRequest {
  // SAFETY: This lab accepts plain or TLS sockets; TLS-only fields are optional and are read only when present.
  const socket = request.socket as Partial<TLSSocket>;
  return {
    authority: request.headers.host,
    authorization: request.headers.authorization,
    certificateFingerprint: socket.getPeerCertificate?.().fingerprint256,
    cookie: request.headers.cookie,
    path: request.url,
    proxyAuthorization: request.headers['proxy-authorization'],
    serverName: typeof socket.servername === 'string' ? socket.servername : undefined,
  };
}

export function createMutualTLSServer(
  lab: X509TestLab,
  respond: (request: IncomingMessage, response: ServerResponse) => void,
  certificate: TestCertificate = lab.server,
): ObservedServer {
  const requests: ObservedRequest[] = [];
  const server = createHTTPSServer(
    {
      ca: lab.certificateAuthority,
      cert: certificate.certificate,
      key: certificate.privateKey,
      requestCert: true,
      rejectUnauthorized: true,
    },
    (request, response) => {
      requests.push(observeRequest(request));
      respond(request, response);
    },
  );

  return { server, requests, connections: new Set() };
}

export function createConnectProxy(
  lab: X509TestLab,
  encrypted: boolean,
  serverCertificate: TestCertificate = lab.proxyServer,
  routes?: ReadonlyMap<string, URL>,
  requireClientCertificate = encrypted,
): ObservedServer {
  const requests: ObservedRequest[] = [];
  const connections = new Set<Duplex>();
  const server = encrypted
    ? createHTTPSServer({
        ca: lab.proxyCertificateAuthority,
        cert: serverCertificate.certificate,
        key: serverCertificate.privateKey,
        requestCert: requireClientCertificate,
        rejectUnauthorized: requireClientCertificate,
      })
    : createHTTPServer();

  server.on('connect', (request, downstream, head) => {
    requests.push(observeRequest(request));
    const target = new URL(`https://${request.url}`);
    const destination = routes?.get(request.url ?? '') ?? target;
    if (destination.hostname !== '127.0.0.1') {
      downstream.destroy();
      return;
    }

    const upstream = connect({ host: destination.hostname, port: Number(destination.port) });
    connections.add(downstream);
    connections.add(upstream);
    downstream.once('close', () => connections.delete(downstream));
    upstream.once('close', () => connections.delete(upstream));
    downstream.once('error', () => upstream.destroy());
    upstream.once('error', () => downstream.destroy());
    upstream.once('connect', () => {
      downstream.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length > 0) {
        upstream.write(head);
      }
      downstream.pipe(upstream).pipe(downstream);
    });
  });

  return { server, requests, connections };
}

export async function listenLoopback(
  observed: ObservedServer,
  encrypted = true,
  host = '127.0.0.1',
): Promise<URL> {
  const listening = once(observed.server, 'listening');
  observed.server.listen(0, host);
  await listening;

  const address = observed.server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Expected a loopback TCP server address');
  }

  return new URL(`${encrypted ? 'https' : 'http'}://${host}:${address.port}`);
}

export async function closeObservedServers(...observedServers: ObservedServer[]): Promise<void> {
  await Promise.all(
    observedServers.map(async ({ server, connections }) => {
      for (const connection of connections) {
        connection.destroy();
      }
      if (!server.listening) {
        return;
      }

      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    }),
  );
}
