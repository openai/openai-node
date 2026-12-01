// Serialize one container action using the same guest-wide lock as the VM service.
// The only input is the bounded action line; no network listener or API credentials.
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const child = spawn(
  'flock',
  [
    '--no-fork',
    '--exclusive',
    '/run/desktop-owner',
    '/opt/desktop/node',
    '/opt/desktop/action.ts',
    '--stdio',
  ],
  { stdio: ['pipe', 'pipe', 'ignore'] },
);
const closed = once(child, 'close');
const timer = setTimeout(() => child.kill('SIGKILL'), 14_000);
let size = 0;
const request: Buffer[] = [];
let sent = false;
process.stdin.on('data', (chunk: Buffer) => {
  if (sent) {
    return;
  }
  size += chunk.length;
  if (size > 16_384) {
    child.kill('SIGKILL');
    return;
  }
  request.push(chunk);
  if (chunk.includes(10)) {
    sent = true;
    child.stdin.end(Buffer.concat(request));
    process.stdin.pause();
  }
});
process.stdin.on('end', () => {
  if (!sent) {
    child.stdin.end(Buffer.concat(request));
  }
});
child.stdin.on('error', () => {
  /* The action may have refused the request and exited. */
});
let total = 0;
child.stdout.on('data', (data: Buffer) => {
  total += data.length;
  if (total > 6 * 1024 * 1024) {
    child.kill('SIGKILL');
  } else {
    process.stdout.write(data);
  }
});
try {
  const [code, signal] = await closed;
  if (code !== 0 || signal || total > 6 * 1024 * 1024) {
    throw new Error('Desktop action did not finish.');
  }
} finally {
  clearTimeout(timer);
}
