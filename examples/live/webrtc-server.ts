import { stripTypeScriptTypes } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import OpenAI from 'openai';

const client = new OpenAI({ logLevel: 'off' });
const sdk = new URL('../../dist/', import.meta.url);
const page = `<!doctype html><html><body>
<button id="connect">Connect microphone</button><button id="stop">Stop</button>
<p id="status">Ready</p><pre id="transcript"></pre>
<script type="importmap">{"imports":{"openai/live/webrtc":"/sdk/live/webrtc.mjs","openai/helpers/live":"/sdk/helpers/live.mjs"}}</script>
<script type="module" src="/webrtc-page.ts"></script></body></html>`;
function port() {
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Server is not listening on TCP.');
  }
  return address.port;
}

const server = createServer(async (request, response) => {
  const origin = `http://127.0.0.1:${port()}`;
  try {
    if (request.headers.host !== new URL(origin).host) {
      response.writeHead(403).end();
      return;
    }
    const url = new URL(request.url ?? '/', origin);
    if (request.method === 'POST' && url.pathname === '/session/live') {
      if (request.headers.origin !== origin || request.headers['content-type'] !== 'application/sdp') {
        response.writeHead(403).end();
        return;
      }
      const interrupted = new AbortController();
      response.once('close', () => {
        if (!response.writableEnded) {
          interrupted.abort();
        }
      });
      const parts = [];
      for await (const chunk of request) {
        parts.push(chunk);
      }
      const result = await client.live.create(
        {
          transport: { type: 'webrtc', sdp: Buffer.concat(parts).toString('utf-8') },
          session: { model: process.env['OPENAI_LIVE_MODEL'] ?? 'gpt-live-1.1' },
        },
        { maxRetries: 0, signal: AbortSignal.any([interrupted.signal, AbortSignal.timeout(30_000)]) },
      );
      response.writeHead(200, { 'Content-Type': 'application/sdp' }).end(result.transport.sdp);
    } else if (request.method === 'GET' && url.pathname === '/') {
      response.writeHead(200, { 'Content-Type': 'text/html' }).end(page);
    } else if (request.method === 'GET' && ['/webrtc-browser.ts', '/webrtc-page.ts'].includes(url.pathname)) {
      const module = stripTypeScriptTypes(
        await readFile(new URL(url.pathname.slice(1), import.meta.url), 'utf-8'),
      );
      response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(module);
    } else if (
      request.method === 'GET' &&
      url.pathname.startsWith('/sdk/') &&
      url.pathname.endsWith('.mjs')
    ) {
      const file = new URL(url.pathname.slice('/sdk/'.length), sdk);
      if (!file.href.startsWith(sdk.href)) {
        response.writeHead(403).end();
        return;
      }
      const module = await readFile(file);
      response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(module);
    } else {
      response.writeHead(404).end();
    }
  } catch {
    if (!response.headersSent && !response.destroyed) {
      response.writeHead(500).end('Live browser example failed');
    } else {
      response.destroy();
    }
  }
});
server.listen(0, '127.0.0.1', () => console.log(`Live browser: http://127.0.0.1:${port()}`));
