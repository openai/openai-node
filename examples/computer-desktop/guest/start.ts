// Start the guest's fixed local browser/editor task; no host bindings or API client.
import { createServer as httpServer } from 'node:http';
import { createServer as socketServer } from 'node:net';
import { spawn, execFile } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { stat, mkdir, chown, readFile, appendFile, chmod, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import { inspectOutputs } from './action.ts';

const root = '/run/desktop';
const owner = '/run/desktop-owner';
const children: ChildProcess[] = [];
const writers: ChildProcess[] = [];
const finished = new Map<ChildProcess, Promise<unknown>>();
const gui = await stat(process.env['HOME'] ?? '/home/desktop');
let sealed = false;
let acceptEffects = true;
let stopping = false;
try {
  const directory = await stat(root);
  if (!directory.isDirectory() || directory.uid !== gui.uid || directory.gid !== gui.gid) {
    throw new Error('The guest output directory has the wrong owner.');
  }
} catch (error) {
  if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
    throw error;
  }
  await mkdir(root, { mode: 0o755 });
  await chown(root, gui.uid, gui.gid);
}
await mkdir(owner, { mode: 0o700, recursive: true });
const fixture = await readFile(new URL('fixture.html', import.meta.url));
// Serialize receipt appends so a final seal can join every accepted write.
let effects = Promise.resolve();
const server = httpServer(async (request, response) => {
  request.setTimeout(2000, () => request.destroy());
  try {
    if (request.method === 'GET' && request.url === '/') {
      response
        .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': fixture.length })
        .end(fixture);
      return;
    }
    if (request.method !== 'POST' || request.url !== '/effect' || !acceptEffects) {
      response.writeHead(404).end();
      return;
    }
    const length = request.headers['content-length'] ?? '';
    if (!/^\d+$/u.test(length) || Number(length) > 200) {
      response.writeHead(400).end();
      return;
    }
    let body = '';
    for await (const chunk of request) {
      body += chunk.toString();
      if (Buffer.byteLength(body) > 200) {
        throw new Error('Invalid fixture request.');
      }
    }
    const event: unknown = JSON.parse(body);
    if (
      !acceptEffects ||
      !event ||
      typeof event !== 'object' ||
      Object.keys(event).length !== 2 ||
      !('id' in event) ||
      event.id !== 'D-2201' ||
      !('action' in event) ||
      event.action !== 'route'
    ) {
      response.writeHead(400).end();
      return;
    }
    effects = effects.then(() =>
      appendFile(`${owner}/events.jsonl`, `${JSON.stringify({ id: 'D-2201', action: 'route' })}\n`),
    );
    await effects;
    response.writeHead(204).end();
  } catch {
    response.writeHead(400).end();
  }
});
server.listen(4311, '127.0.0.1');
await once(server, 'listening');
function alive(child: ChildProcess) {
  return child.exitCode === null && child.signalCode === null;
}
async function stop(code = 0) {
  if (stopping) {
    return;
  }
  stopping = true;
  for (const child of children.toReversed()) {
    if (alive(child)) {
      child.kill('SIGTERM');
    }
  }
  await Promise.race([Promise.all(finished.values()), delay(2500)]);
  for (const child of children) {
    if (alive(child)) {
      child.kill('SIGKILL');
    }
  }
  await Promise.all(finished.values());
  process.exit(code);
}
function launch(args: string[], writer = false) {
  // setpriv clears supplementary groups before dropping to the fixed GUI identity.
  const child = spawn(
    'setpriv',
    ['--reuid', String(gui.uid), '--regid', String(gui.gid), '--clear-groups', '--', ...args],
    {
      stdio: 'ignore',
      detached: writer,
    },
  );
  children.push(child);
  // oxlint-disable-next-line promise/avoid-new -- Reap on close even when spawning emits an error first.
  finished.set(
    child,
    // oxlint-disable-next-line promise/avoid-new -- Reap on close even when spawning emits an error first.
    new Promise<void>((resolve) => {
      child.once('close', () => resolve());
    }),
  );
  child.on('error', () => {
    void stop(1);
  });
  if (writer) {
    writers.push(child);
  }
  return child;
}
process.on('SIGTERM', () => {
  void stop();
});
process.on('SIGINT', () => {
  void stop();
});
let sealing: Promise<void> | undefined;
async function seal() {
  if (sealed) {
    return;
  }
  const deadline = performance.now() + 2000;
  while (performance.now() < deadline) {
    // oxlint-disable-next-line no-await-in-loop -- Poll readiness and position the owned applications in order.
    const proof = await inspectOutputs();
    if (proof.file_matches && proof.browser_matches) {
      break;
    }
    // oxlint-disable-next-line no-await-in-loop -- Poll readiness and position the owned applications in order.
    await delay(50);
  }
  // Stop each still-owned process group once. Do not signal a reaped leader's PID.
  for (const child of writers) {
    if (!alive(child) || !child.pid) {
      throw new Error('A fixture writer stopped before seal.');
    }
    process.kill(-child.pid, 'SIGKILL');
  }
  await Promise.all(writers.map((child) => finished.get(child)));
  acceptEffects = false;
  const closing = promisify(server.close.bind(server))();
  server.closeAllConnections();
  await closing;
  await effects;
  sealed = true;
}
const control = socketServer((connection) => {
  connection.setTimeout(8000, () => connection.destroy());
  let request = '';
  connection.on('data', (data) => {
    request += data.toString();
    if (request === 'seal\n') {
      sealing ??= seal();
      void sealing
        .then(() => connection.end('sealed\n'))
        .catch(() => {
          connection.destroy();
          void stop(1);
        });
    } else if (request.length >= 5) {
      connection.destroy();
    }
  });
  connection.on('error', () => {
    /* The action owner can stop before the seal acknowledgement. */
  });
});
control.listen(`${owner}/owner.sock`);
await once(control, 'listening');
await chmod(`${owner}/owner.sock`, 0o600);
try {
  const display = launch([
    'Xvfb',
    ':1',
    '-screen',
    '0',
    '1024x768x24',
    '-nolisten',
    'tcp',
    '-noreset',
    '-ac',
  ]);
  let ready = false;
  for (const deadline = performance.now() + 20_000; performance.now() < deadline;) {
    if (!alive(display)) {
      throw new Error('Private display failed.');
    }
    try {
      // oxlint-disable-next-line no-await-in-loop -- Poll readiness and position the owned applications in order.
      await promisify(execFile)('xdpyinfo', ['-display', ':1'], { timeout: 2000 });
      ready = true;
      break;
    } catch {
      // oxlint-disable-next-line no-await-in-loop -- Poll readiness and position the owned applications in order.
      await delay(100);
    }
  }
  if (!ready) {
    throw new Error('Private display timed out.');
  }
  launch(['dbus-run-session', '--', 'openbox']);
  launch(
    [
      'chromium',
      '--no-first-run',
      '--disable-sync',
      '--disable-background-networking',
      '--user-data-dir=/home/desktop/chromium',
      '--window-position=0,0',
      '--window-size=510,720',
      '--app=http://127.0.0.1:4311/',
    ],
    true,
  );
  launch(['mousepad', '--disable-server', '/run/desktop/result.txt'], true);
  ready = false;
  for (const deadline = performance.now() + 20_000; performance.now() < deadline;) {
    if (children.some((child) => !alive(child))) {
      throw new Error('A fixture application stopped.');
    }
    const windows: string[] = [];
    for (const app of ['chromium', 'mousepad']) {
      try {
        // oxlint-disable-next-line no-await-in-loop -- Poll readiness and position the owned applications in order.
        const result = await promisify(execFile)('xdotool', ['search', '--onlyvisible', '--class', app], {
          timeout: 2000,
        });
        const [first] = result.stdout.split('\n');
        if (first && /^\d+$/u.test(first)) {
          windows.push(first);
        }
      } catch {
        /* The application may still be creating its window. */
      }
    }
    if (windows.length === 2) {
      for (const [index, window] of windows.entries()) {
        // oxlint-disable-next-line no-await-in-loop -- Poll readiness and position the owned applications in order.
        await promisify(execFile)('xdotool', ['windowsize', '--sync', window, '508', '720'], {
          timeout: 2000,
        });
        // oxlint-disable-next-line no-await-in-loop -- Poll readiness and position the owned applications in order.
        await promisify(execFile)('xdotool', ['windowmove', '--sync', window, String(index * 512), '0'], {
          timeout: 2000,
        });
      }
      // oxlint-disable-next-line no-await-in-loop -- Poll readiness and position the owned applications in order.
      await writeFile(`${owner}/display-ready`, '', { flag: 'wx', mode: 0o600 });
      ready = true;
      break;
    }
    // oxlint-disable-next-line no-await-in-loop -- Poll readiness and position the owned applications in order.
    await delay(100);
  }
  if (!ready) {
    throw new Error('The browser and editor did not create visible windows.');
  }
  // Once sealing starts it owns writer validation, termination, and reaping.
  // Their expected exits must not race this watchdog while seal awaits pending writes.
  while (children.every((child) => (sealing !== undefined && writers.includes(child)) || alive(child))) {
    // oxlint-disable-next-line no-await-in-loop -- Poll readiness and position the owned applications in order.
    await delay(200);
  }
  throw new Error('A fixture application stopped.');
} catch {
  await stop(1);
}
