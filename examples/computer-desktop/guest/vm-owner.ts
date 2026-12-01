// Reap the one VM owned by this process when the SDK closes its liveness pipe.
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const args = process.argv.slice(2);
const terminal = args[0] === '--terminal';
if (terminal) {
  args.shift();
}
if (args[0] === '--') {
  args.shift();
}
const binary = args.shift();
if (!binary) {
  throw new Error('Usage: vm-owner.ts -- <vfkit executable> [arguments]');
}
const stopped = Promise.withResolvers<undefined>();
const stop = () => stopped.resolve(undefined);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('SIGHUP', stop);
// The installer reserves fd 3 for liveness; stdin remains the VM's PTY.
const liveness = terminal ? createReadStream('/dev/null', { fd: 3 }) : process.stdin;
liveness.on('end', stop);
liveness.on('error', stop);
liveness.resume();
const child = spawn(binary, args, { stdio: [terminal ? 'inherit' : 'ignore', 'inherit', 'inherit'] });
const closed = once(child, 'close');
try {
  const result = await Promise.race([closed, stopped.promise]);
  if (result) {
    process.exitCode = typeof result[0] === 'number' ? result[0] : 1;
  }
} finally {
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM');
    await Promise.race([closed, delay(4000, undefined, { ref: false })]);
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
    }
  }
  await closed;
  liveness.destroy();
  process.off('SIGINT', stop);
  process.off('SIGTERM', stop);
  process.off('SIGHUP', stop);
}
