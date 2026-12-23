// Run the staged offline Mac installer, bound its output/progress, and reap its VM.
import { spawn } from 'node:child_process';
import { lstat, readdir, chmod } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { owned, text } from './runtime.ts';

const { join } = path;

const { values } = parseArgs({ options: { 'runtime-dir': { type: 'string' } } });
const root = text(values['runtime-dir']);
await owned(root, 0o700, true);
const build = join(root, 'build');
const disk = join(build, 'desktop.raw');
const before = await lstat(disk, { bigint: true });
if (
  !before.isFile() ||
  before.uid !== BigInt(process.getuid?.() ?? -1) ||
  before.size !== 16n * 1024n ** 3n ||
  before.blocks !== 0n
) {
  throw new Error('The sole build disk must be a fresh blank 16 GiB sparse file.');
}
const runs = await readdir(join(root, 'runs'));
if (runs.length) {
  throw new Error('Refusing to install into an active runtime.');
}
// macOS script supplies the console PTY. A separate liveness pipe lets vm-owner
// stop and reap its exact VM child, including when this installer exits unexpectedly.
const child = spawn(
  '/usr/bin/script',
  [
    '-q',
    '/dev/null',
    process.execPath,
    join(build, 'inputs/vm-owner.ts'),
    '--terminal',
    '--',
    join(root, 'bin/vfkit'),
    '--cpus',
    '4',
    '--memory',
    '4096',
    '--restful-uri',
    'none://',
    '--bootloader',
    `linux,kernel=${join(build, 'vmlinuz')},initrd=${join(build, 'initrd-local.gz')},cmdline="auto=true priority=critical console=hvc0 rdinit=/bp22-media-init ---"`,
    '--device',
    `usb-mass-storage,path=${join(build, 'installer.iso')},readonly`,
    '--device',
    `virtio-blk,path=${disk},deviceId=bp22-root`,
    '--device',
    'virtio-serial,stdio',
  ],
  {
    cwd: build,
    env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'C', TMPDIR: build },
    stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
    detached: true,
  },
);
const closed = once(child, 'close');
const [input, consoleOutput, diagnosticOutput, liveness] = child.stdio;
let output = '';
let diagnostics = 0;
let failure: Error | undefined;
const kill = (signal: NodeJS.Signals) => {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) {
    return;
  }
  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) {
      throw error;
    }
  }
};
const stop = () => {
  failure = new Error('Installer interrupted.');
  liveness?.destroy();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
consoleOutput?.on('data', (data: Buffer) => {
  if (Buffer.byteLength(output) + data.length > 1_048_576) {
    failure = new Error('Installer output exceeded its bound.');
    liveness?.destroy();
  } else {
    output += data.toString();
  }
});
diagnosticOutput?.on('data', (data: Buffer) => {
  diagnostics += data.length;
  if (diagnostics > 65_536) {
    failure = new Error('Installer diagnostics exceeded their bound.');
    liveness?.destroy();
  }
});
let modified = before.mtimeNs;
const started = performance.now();
let lastChange = started;
try {
  while (child.exitCode === null && child.signalCode === null) {
    if (failure) {
      throw failure;
    }
    // oxlint-disable-next-line no-await-in-loop -- Observe one installer and its disk-progress deadline before polling again.
    const current = await lstat(disk, { bigint: true });
    if (current.ino !== before.ino || current.dev !== before.dev) {
      throw new Error('Owned build disk changed.');
    }
    if (current.mtimeNs !== modified) {
      modified = current.mtimeNs;
      lastChange = performance.now();
    }
    if (performance.now() - started > 900_000 || performance.now() - lastChange > 180_000) {
      throw new Error('Installer exceeded its total or disk-progress deadline.');
    }
    // oxlint-disable-next-line no-await-in-loop -- Observe one installer and its disk-progress deadline before polling again.
    await Promise.race([closed, delay(250)]);
  }
  const [code] = await closed;
  if (failure) {
    throw failure;
  }
  if (
    code !== 0 ||
    ![
      'BEGIN',
      'PACKAGES',
      'ACCOUNT-CHECKS-PASSED',
      'SERVICES',
      'READONLY-MOUNTS',
      'BLOCK-DRIVER',
      'EFI-PASSED',
      'COMPLETE',
    ].every((stage) => output.includes(`BP22-LATE-${stage}`))
  ) {
    throw new Error('Installer did not complete its fixed guest checks.');
  }
} finally {
  liveness?.destroy();
  await Promise.race([closed, delay(6000, undefined, { ref: false })]);
  kill('SIGKILL');
  await closed;
  input?.destroy();
  process.off('SIGINT', stop);
  process.off('SIGTERM', stop);
}
await chmod(disk, 0o400);
console.log('Installed fixed read-only guest. Run the SDK exercise to test readiness and actions.');
