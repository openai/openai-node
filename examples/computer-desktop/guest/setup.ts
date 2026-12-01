// Build or verify the fixed offline guest. Receipts bind immutable media, staged
// provisioning files, the owned disk inode, and the copied vfkit executable.
import { mkdir, lstat, stat, statfs, readFile, copyFile, chmod, open, access } from 'node:fs/promises';
import { constants, createReadStream, createWriteStream } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createGzip, createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { setup as containerSetup } from '../container-runtime.ts';
import {
  checkedRoot,
  owned,
  digest,
  command,
  executable,
  isMissing,
  equal,
  writeNew,
  text,
} from './runtime.ts';
import { installNode, nodeVersion, download } from './node-runtime.ts';

const { join, dirname } = path;

const here = import.meta.dirname;
const guestFiles = [
  'preseed.cfg',
  'finish-guest.sh',
  'init-media.sh',
  'desktop.service',
  'desktop-action.socket',
  'desktop-action@.service',
  'action.ts',
  'start.ts',
  'fixture.html',
];
const inputs = [...guestFiles, 'install.ts', 'vm-owner.ts', 'runtime.ts', 'node-runtime.ts', 'setup.ts'];
const staged = {
  'bp22/preseed.cfg': 'preseed.cfg',
  'bp22/finish-guest.sh': 'finish-guest.sh',
  'bp22/desktop.service': 'desktop.service',
  'bp22/desktop-action.socket': 'desktop-action.socket',
  'bp22/desktop-action@.service': 'desktop-action@.service',
  'bp22/fixed/action.ts': 'action.ts',
  'bp22/fixed/start.ts': 'start.ts',
  'bp22/fixed/fixture.html': 'fixture.html',
  'initrd/preseed.cfg': 'preseed.cfg',
  'initrd/bp22-media-init': 'init-media.sh',
};
const dvdName = 'debian-12.13.0-arm64-DVD-1.iso';
const media = [
  {
    path: dvdName,
    url: `https://cdimage.debian.org/cdimage/archive/12.13.0/arm64/iso-dvd/${dvdName}`,
    size: 3_989_385_216,
    digest:
      '381716dd4e85795854f65277556bdfb1bf4f45e71f62faa53cbfdd657201d0744afc5d44b9fd184d3360ec6b510b3e00194c6cb554b92d033d1c5a7d9d0ce8cd',
    algorithm: 'sha512',
  },
  {
    path: 'extra/xdotool_3.20160805.1-5_arm64.deb',
    url: 'https://snapshot.debian.org/archive/debian/20260111T000000Z/pool/main/x/xdotool/xdotool_3.20160805.1-5_arm64.deb',
    size: 53_884,
    digest: '7c7ba0b27f05947c9f9aa61f633696719ba578a53d54e90c9b8f7992610c917a',
    algorithm: 'sha256',
  },
  {
    path: 'extra/xvfb_21.1.7-3+deb12u11_arm64.deb',
    url: 'https://snapshot.debian.org/archive/debian/20260111T000000Z/pool/main/x/xorg-server/xvfb_21.1.7-3%2Bdeb12u11_arm64.deb',
    size: 3_083_120,
    digest: '03802df143b8b0814d51ebfbe98e6bc746536139cad579d82582783a7a5a2283',
    algorithm: 'sha256',
  },
];
async function recipe(): Promise<Record<string, string>> {
  return Object.fromEntries(
    await Promise.all(inputs.map(async (name) => [name, await digest(join(here, name))])),
  );
}
async function diskIdentity(root: string) {
  await owned(join(root, 'build/desktop.raw'), 0o400);
  const disk = await lstat(join(root, 'build/desktop.raw'), { bigint: true });
  if (disk.size !== 16n * 1024n ** 3n) {
    throw new Error('Guest image has the wrong size.');
  }
  return [disk.dev, disk.ino, disk.size, disk.mtimeNs].map(String);
}
async function verify(directory: string) {
  const root = await checkedRoot(directory);
  for (const name of ['', 'runs', 'bin', 'build']) {
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    await owned(join(root, name), 0o700, true);
  }
  await owned(join(root, 'bin/vfkit'), 0o700);
  await owned(join(root, 'setup.json'), 0o600);
  const receipt: unknown = JSON.parse(await readFile(join(root, 'setup.json'), 'utf-8'));
  const expected = {
    version: 2,
    recipe: await recipe(),
    disk: await diskIdentity(root),
    vfkit: await digest(join(root, 'bin/vfkit')),
  };
  if (!equal(receipt, expected)) {
    throw new Error('Existing guest does not match this TypeScript recipe. Use a new runtime directory.');
  }
}
async function verifyStaged(build: string, expected: Record<string, string>) {
  for (const name of inputs) {
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    if ((await digest(join(build, 'inputs', name))) !== expected[name]) {
      throw new Error('Provisioning snapshot changed.');
    }
  }
  for (const [destination, name] of Object.entries(staged)) {
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    if ((await digest(join(build, destination))) !== expected[name]) {
      throw new Error('Staged provisioning changed.');
    }
  }
}
interface Options {
  media?: string;
  vfkit?: string;
  xorriso?: string;
}
// oxlint-disable-next-line complexity -- Keep the fixed guest validation and its ownership checks together at the effect boundary.
async function buildGuest(root: string, options: Options, signal: AbortSignal) {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') {
    throw new Error('The fixed VM requires an Apple-silicon Mac.');
  }
  const vfkit = await executable('vfkit', options.vfkit);
  const xorriso = await executable('xorriso', options.xorriso);
  for (const tool of ['/usr/bin/bsdtar', '/usr/bin/codesign']) {
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    await access(tool, constants.X_OK);
  }
  const space = await statfs(dirname(root));
  if (space.bavail * space.bsize < 12 * 1024 ** 3) {
    throw new Error('Allow at least 12 GiB free for the fixed guest build.');
  }
  const initial = await recipe();
  await mkdir(root, { mode: 0o700 });
  await owned(root, 0o700, true);
  for (const name of ['bin', 'build', 'runs', 'build/inputs']) {
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    await mkdir(join(root, name), { mode: 0o700 });
  }
  const build = join(root, 'build');
  for (const name of inputs) {
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    await copyFile(join(here, name), join(build, 'inputs', name));
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    await chmod(join(build, 'inputs', name), 0o600);
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    if ((await digest(join(build, 'inputs', name))) !== initial[name]) {
      throw new Error('Provisioning changed while taking its snapshot.');
    }
  }
  const copiedVfkit = join(root, 'bin/vfkit');
  await copyFile(vfkit, copiedVfkit);
  await chmod(copiedVfkit, 0o700);
  await command('/usr/bin/codesign', ['--verify', '--strict', copiedVfkit], { signal });
  const downloads = join(build, 'downloads');
  await mkdir(join(downloads, 'extra'), { recursive: true, mode: 0o700 });
  for (const item of media) {
    const target = join(downloads, item.path);
    if (options.media) {
      // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
      await copyFile(join(options.media, item.path), target);
    } else {
      console.log(`Fetching fixed input: ${item.path}`);
      // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
      await download(
        item.url,
        target,
        item.size,
        new Set(['cdimage.debian.org', 'chuangtzu.ftp.acc.umu.se', 'snapshot.debian.org']),
        signal,
      );
    }
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    const mediaInfo = await stat(target);
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    if (mediaInfo.size !== item.size || (await digest(target, item.algorithm)) !== item.digest) {
      throw new Error('Wrong Debian media bytes.');
    }
  }
  for (const name of ['bp22', 'bp22/fixed', 'bp22/extra', 'initrd']) {
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    await mkdir(join(build, name), { mode: name.startsWith('bp22') ? 0o755 : 0o700 });
  }
  for (const [destination, name] of Object.entries(staged)) {
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    await copyFile(join(build, 'inputs', name), join(build, destination));
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    await chmod(join(build, destination), destination.startsWith('bp22/') ? 0o644 : 0o600);
  }
  await chmod(join(build, 'initrd/bp22-media-init'), 0o755);
  // The same pinned native runtime is included in offline media; the guest never downloads it.
  await installNode(
    downloads,
    join(build, 'bp22/fixed/node'),
    'arm64',
    options.media ? join(options.media, `node-v${nodeVersion}-linux-arm64.tar.xz`) : undefined,
    signal,
  );
  const nodeDigest = await digest(join(build, 'bp22/fixed/node'));
  await verifyStaged(build, initial);
  for (const item of media.slice(1)) {
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    await copyFile(join(downloads, item.path), join(build, 'bp22', item.path));
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    await chmod(join(build, 'bp22', item.path), 0o644);
  }
  const dvd = join(downloads, dvdName);
  for (const [source, name] of [
    ['install.a64/vmlinuz', 'vmlinuz'],
    ['install.a64/initrd.gz', 'initrd.gz'],
  ]) {
    if (!source || !name) {
      throw new Error('Missing fixed media entry.');
    }
    // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
    const output = await open(join(build, name), 'wx', 0o600);
    try {
      // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
      await command('/usr/bin/bsdtar', ['-xOf', dvd, source], { stdout: output.fd, signal });
    } finally {
      // oxlint-disable-next-line no-await-in-loop -- Complete and verify each staged provisioning step before the next stage.
      await output.close();
    }
  }
  await command(
    '/usr/bin/bsdtar',
    [
      '--format=newc',
      '--uid',
      '0',
      '--gid',
      '0',
      '-cf',
      join(build, 'local.cpio'),
      '-C',
      join(build, 'initrd'),
      'preseed.cfg',
      'bp22-media-init',
    ],
    { signal },
  );
  async function* initrd() {
    yield* createReadStream(join(build, 'initrd.gz')).pipe(createGunzip());
    yield* createReadStream(join(build, 'local.cpio'));
  }
  await pipeline(
    initrd(),
    createGzip(),
    createWriteStream(join(build, 'initrd-local.gz'), { flags: 'wx', mode: 0o600 }),
    { signal },
  );
  console.log('Verified media. Installing the fixed no-network guest.');
  await command(
    xorriso,
    [
      '-no_rc',
      '-indev',
      dvd,
      '-outdev',
      join(build, 'installer.iso'),
      '-map',
      join(build, 'bp22'),
      '/bp22',
      '-boot_image',
      'any',
      'replay',
      '-compliance',
      'no_emul_toc',
      '-padding',
      'included',
    ],
    { signal },
  );
  const disk = await open(join(build, 'desktop.raw'), 'wx', 0o600);
  try {
    await disk.truncate(16 * 1024 ** 3);
  } finally {
    await disk.close();
  }
  await verifyStaged(build, initial);
  if ((await digest(join(build, 'bp22/fixed/node'))) !== nodeDigest) {
    throw new Error('Staged Node runtime changed.');
  }
  // Let the staged installer handle cancellation and reap its owned VM before exiting.
  const { spawn } = await import('node:child_process');
  const { once } = await import('node:events');
  const installer = spawn(process.execPath, [join(build, 'inputs/install.ts'), '--runtime-dir', root], {
    stdio: 'inherit',
  });
  const stopped = () => {
    installer.kill('SIGINT');
  };
  signal.addEventListener('abort', stopped, { once: true });
  try {
    if (signal.aborted) {
      stopped();
    }
    const [code] = await once(installer, 'close');
    if (code !== 0) {
      throw new Error('Guest installation failed.');
    }
    signal.throwIfAborted();
  } finally {
    signal.removeEventListener('abort', stopped);
  }
  await verifyStaged(build, initial);
  if (!equal(await recipe(), initial)) {
    throw new Error('Provisioning changed during installation; no receipt published.');
  }
  await writeNew(join(root, 'setup.json'), {
    version: 2,
    recipe: initial,
    disk: await diskIdentity(root),
    vfkit: await digest(copiedVfkit),
  });
  console.log(`Ready: ${root}. Run the live desktop example.`);
}
const { values } = parseArgs({
  options: {
    'runtime-dir': { type: 'string' },
    backend: { type: 'string', default: 'vm' },
    'verify-only': { type: 'boolean' },
    'media-dir': { type: 'string' },
    vfkit: { type: 'string' },
    xorriso: { type: 'string' },
  },
});
const controller = new AbortController();
const stop = () => controller.abort();
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
try {
  const root = await checkedRoot(text(values['runtime-dir']));
  if (values['verify-only']) {
    if (values.backend !== 'vm' || values['media-dir'] || values.vfkit || values.xorriso) {
      throw new Error('VM verification cannot be combined with provisioning options.');
    }
    await verify(root);
  } else if (values.backend === 'container') {
    if (values['media-dir'] || values.vfkit || values.xorriso) {
      throw new Error('VM options cannot be used with the container backend.');
    }
    await containerSetup(root, controller.signal);
  } else if (values.backend === 'vm') {
    const socket = join(root, 'runs/0123456789ab/a.sock');
    if (Buffer.byteLength(socket) >= 104 || /[% ,]/u.test(socket)) {
      throw new Error(
        'Runtime path must fit a 104-byte Unix socket without spaces, commas or percent signs.',
      );
    }
    let present = true;
    try {
      await lstat(root);
    } catch (error) {
      if (!isMissing(error)) {
        throw error;
      }
      present = false;
    }
    if (present) {
      await verify(root);
      console.log(`Ready: ${root} (existing guest validated)`);
    } else {
      await buildGuest(
        root,
        {
          ...(values['media-dir'] ? { media: values['media-dir'] } : {}),
          ...(values.vfkit ? { vfkit: values.vfkit } : {}),
          ...(values.xorriso ? { xorriso: values.xorriso } : {}),
        },
        controller.signal,
      );
    }
  } else {
    throw new Error('Backend must be vm or container.');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Guest setup failed.');
  console.error('Existing files were preserved; use a new path for an incomplete build.');
  process.exitCode = 1;
} finally {
  process.off('SIGINT', stop);
  process.off('SIGTERM', stop);
}
