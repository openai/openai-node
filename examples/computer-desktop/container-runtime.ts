// Own the fixed offline desktop through a verified local Docker daemon. Every
// mutation reconciles the immutable image, private receipt, and isolation settings.
import { constants } from 'node:fs';
import {
  lstat,
  stat,
  mkdir,
  mkdtemp,
  readFile,
  copyFile,
  chmod,
  rm,
  rmdir,
  rename,
  unlink,
  open,
  readdir,
} from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import pathUtils from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  owned,
  identity,
  checkedRoot,
  writeNew,
  digest,
  command,
  executable,
  isMissing,
  record,
  text,
  equal,
  uid,
} from './guest/runtime.ts';
import { installNode, nodeMedia, nodeVersion } from './guest/node-runtime.ts';

const { join } = pathUtils;

const here = fileURLToPath(new URL('guest/', import.meta.url));
const socket = '/var/run/docker.sock';
const image =
  'mcr.microsoft.com/playwright/python@sha256:72bd171a9ffc2b4b59532aaa6210e21014d07093120dc25528870c0b840da1f0';
const profile = 'bfa4a8eb1bcc25871ccbf720a7aab76c6f3d5eb31f097e7c42babe81a70f2d3a';
const label = 'org.openai.desktop.example';
const files = {
  Dockerfile: join(here, 'container/Dockerfile'),
  'bridge.ts': join(here, 'container/bridge.ts'),
  'seccomp.json': join(here, 'container/seccomp.json'),
  'action.ts': join(here, 'action.ts'),
  'start.ts': join(here, 'start.ts'),
  'fixture.html': join(here, 'fixture.html'),
};
const tmpfs = {
  '/tmp': 'rw,nosuid,nodev,size=256m,mode=1777',
  '/run/desktop': 'rw,nosuid,nodev,size=64m,uid=1000,gid=1000,mode=0755',
  '/run/desktop-owner': 'rw,nosuid,nodev,size=8m,uid=0,gid=0,mode=0700',
  '/home/desktop': 'rw,nosuid,nodev,size=768m,uid=1000,gid=1000,mode=0700',
};
async function recipe(): Promise<Record<string, string>> {
  const hashes = await Promise.all(
    Object.entries(files).map(async ([name, path]) => [name, await digest(path)]),
  );
  return { ...Object.fromEntries(hashes), node: nodeMedia.x64.digest };
}
async function localOnly() {
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error('The container example requires a local x86-64 Linux host.');
  }
  for (const name of [
    'DOCKER_CONTEXT',
    'DOCKER_CONFIG',
    'DOCKER_CERT_PATH',
    'DOCKER_TLS_VERIFY',
    'BUILDKIT_HOST',
    'BUILDX_BUILDER',
    'BUILDX_CONFIG',
  ]) {
    if (process.env[name]) {
      throw new Error(`Clear ${name}; only a verified local Unix daemon is supported.`);
    }
  }
  if (process.env['DOCKER_HOST'] && process.env['DOCKER_HOST'] !== `unix://${socket}`) {
    throw new Error('Remote Docker endpoints are not supported.');
  }
  const socketInfo = await stat(socket);
  if (!socketInfo.isSocket()) {
    throw new Error('A local Docker Unix socket is required.');
  }
  return executable('docker', undefined, '/usr/local/bin:/usr/bin:/bin');
}
interface DockerOptions {
  input?: Buffer | string;
  timeout?: number;
  limit?: number;
  signal?: AbortSignal | undefined;
  deadline?: number;
  onDispatch?: () => void;
}
async function docker(root: string, args: string[], options: DockerOptions = {}) {
  options.signal?.throwIfAborted();
  const timeout = Math.min(options.timeout ?? 30_000, (options.deadline ?? Infinity) - performance.now());
  if (timeout <= 0) {
    throw new Error('Docker deadline expired.');
  }
  const binary = await localOnly();
  await owned(root, 0o700, true);
  const config = await mkdtemp(join(root, '.docker-'));
  try {
    return await command(binary, ['--config', config, '--host', `unix://${socket}`, ...args], {
      ...options,
      timeout,
      cwd: config,
      env: { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: config, LANG: 'C', DOCKER_BUILDKIT: '0' },
    });
  } finally {
    await rm(config, { recursive: true });
  }
}
async function runtime(directory: string) {
  const root = await checkedRoot(directory);
  for (const path of [root, join(root, 'runs'), join(root, 'build'), join(root, 'build/context')]) {
    // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
    await owned(path, 0o700, true);
  }
  await owned(join(root, 'setup.json'), 0o600);
  const value = record(JSON.parse(await readFile(join(root, 'setup.json'), 'utf-8')));
  const current = await recipe();
  for (const name of Object.keys(files)) {
    // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
    await owned(join(root, 'build/context', name), 0o600);
    // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
    if ((await digest(join(root, 'build/context', name))) !== current[name]) {
      throw new Error('Staged container recipe changed.');
    }
  }
  await owned(join(root, 'build/context/node'), 0o700);
  const nodeDigest = await digest(join(root, 'build/context/node'));
  const imageID = text(value['image']);
  if (
    value['backend'] !== 'container' ||
    !equal(value['owner'], await identity(root)) ||
    value['base'] !== image ||
    !equal(value['recipe'], current) ||
    current['seccomp.json'] !== profile ||
    !/^sha256:[a-f0-9]{64}$/u.test(imageID) ||
    value['nodeBinary'] !== nodeDigest
  ) {
    throw new Error('Container runtime does not match this recipe. Use a new runtime directory.');
  }
  return { root, image: imageID };
}
async function checkImage(root: string, imageID: string, options: DockerOptions = {}) {
  const actual = await docker(root, ['image', 'inspect', '--format', '{{.Id}}', imageID], options);
  if (actual.toString().trim() !== imageID) {
    throw new Error('Recorded desktop image is absent or changed.');
  }
}
async function build(root: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  await localOnly();
  const initial = await recipe();
  if (initial['seccomp.json'] !== profile) {
    throw new Error('Desktop syscall profile changed.');
  }
  await mkdir(root, { mode: 0o700 });
  await owned(root, 0o700, true);
  for (const name of ['runs', 'build', 'build/context']) {
    // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
    await mkdir(join(root, name), { mode: 0o700 });
  }
  const context = join(root, 'build/context');
  for (const [name, path] of Object.entries(files)) {
    // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
    await copyFile(path, join(context, name));
    // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
    await chmod(join(context, name), 0o600);
    // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
    if ((await digest(join(context, name))) !== initial[name]) {
      throw new Error('Provisioning changed while taking its snapshot.');
    }
  }
  await installNode(join(root, 'build/downloads'), join(context, 'node'), 'x64', undefined, signal);
  const nodeBinary = await digest(join(context, 'node'));
  const imagePath = join(root, 'build/image-id');
  await docker(root, ['build', '--pull=false', '--iidfile', imagePath, context], {
    signal,
    timeout: 900_000,
    limit: 4 * 1024 * 1024,
  });
  const imageReceipt = await readFile(imagePath, 'utf-8');
  const imageID = imageReceipt.trim();
  if (!/^sha256:[a-f0-9]{64}$/u.test(imageID)) {
    throw new Error('Docker did not return an immutable image ID.');
  }
  if (!equal(await recipe(), initial)) {
    throw new Error('Provisioning changed during build; no receipt was published.');
  }
  for (const name of Object.keys(files)) {
    // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
    if ((await digest(join(context, name))) !== initial[name]) {
      throw new Error('Staged provisioning changed.');
    }
  }
  if ((await digest(join(context, 'node'))) !== nodeBinary) {
    throw new Error('Staged Node runtime changed.');
  }
  signal?.throwIfAborted();
  await writeNew(join(root, 'setup.json'), {
    backend: 'container',
    owner: await identity(root),
    image: imageID,
    recipe: initial,
    base: image,
    nodeBinary,
  });
  console.log(`Ready: ${root}. Run the live desktop example (Node ${nodeVersion}).`);
}
export async function setup(directory: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const root = await checkedRoot(directory);
  try {
    await lstat(root);
  } catch (setupError) {
    if (!isMissing(setupError)) {
      throw setupError;
    }
    return build(root, signal);
  }
  const value = await runtime(root);
  await checkImage(root, value.image, { signal });
  console.log(`Ready: ${root} (existing local container recipe validated)`);
}
async function runRecord(root: string, id: string) {
  if (!/^[a-f0-9]{12}$/u.test(id)) {
    throw new Error('Invalid owned run ID.');
  }
  const configured = await runtime(root);
  const directory = join(root, 'runs', id);
  await owned(directory, 0o700, true);
  await owned(join(directory, 'intent.json'), 0o600);
  const intent = record(JSON.parse(await readFile(join(directory, 'intent.json'), 'utf-8')));
  if (
    !equal(intent['owner'], await identity(directory)) ||
    intent['name'] !== `openai-desktop-${id}` ||
    intent['image'] !== configured.image
  ) {
    throw new Error('Run record no longer matches its runtime.');
  }
  return { directory, intent, configured };
}
// oxlint-disable-next-line complexity -- Keep the fixed guest validation and its ownership checks together at the effect boundary.
async function lookup(root: string, id: string, options: DockerOptions = {}) {
  const { directory, intent, configured } = await runRecord(root, id);
  const name = text(intent['name']);
  let captured: string | undefined;
  try {
    const path = join(directory, 'container-id');
    const info = await lstat(path);
    if (!info.isFile() || info.uid !== uid()) {
      throw new Error('Invalid container ID receipt; retaining run.');
    }
    const cidReceipt = await readFile(path, 'utf-8');
    captured = cidReceipt.trim();
    if (!/^[a-f0-9]{64}$/u.test(captured)) {
      throw new Error('Incomplete container ID receipt; retaining run.');
    }
  } catch (receiptError) {
    if (!isMissing(receiptError)) {
      throw receiptError;
    }
  }
  const selector = captured ? `id=${captured}` : `name=^/${name}$`;
  const listing = await docker(
    root,
    ['ps', '-a', '--no-trunc', '--filter', selector, '--format', '{{.ID}}'],
    options,
  );
  const found = listing.toString().trim().split('\n').filter(Boolean);
  if (!found.length) {
    if (captured) {
      return null;
    }
    throw new Error('Create outcome is indeterminate; retaining the run record.');
  }
  const [current] = found;
  if (
    found.length !== 1 ||
    !current ||
    !/^[a-f0-9]{64}$/u.test(current) ||
    (captured && captured !== current)
  ) {
    throw new Error('Owned container identity is ambiguous or changed.');
  }
  const inspection = await docker(root, ['inspect', current], options);
  const raw: unknown = JSON.parse(inspection.toString());
  if (!Array.isArray(raw) || raw.length !== 1) {
    throw new Error('Could not reconcile the owned container.');
  }
  const item = record(raw[0]);
  const config = record(item['Config']);
  const host = record(item['HostConfig']);
  const labels = record(config['Labels'] ?? {});
  const security: unknown = host['SecurityOpt'];
  if (!Array.isArray(security) || security.length !== 2 || !security.includes('no-new-privileges')) {
    throw new Error('Container security options changed.');
  }
  const seccomp = security.find(
    (entry: unknown) => typeof entry === 'string' && entry.startsWith('seccomp='),
  );
  if (
    typeof seccomp !== 'string' ||
    !equal(
      JSON.parse(seccomp.slice(8)),
      JSON.parse(await readFile(join(root, 'build/context/seccomp.json'), 'utf-8')),
    )
  ) {
    throw new Error('Container syscall profile changed.');
  }
  const caps: unknown = host['CapAdd'];
  const checks = [
    item['Id'] === current,
    item['Image'] === configured.image,
    captured !== undefined || item['Name'] === `/${name}`,
    labels[label] === intent['nonce'],
    config['User'] === '0:0',
    host['NetworkMode'] === 'none',
    host['IpcMode'] === 'private',
    host['ReadonlyRootfs'] === true,
    host['Privileged'] === false,
    equal(host['CapDrop'], ['ALL']),
    Array.isArray(caps) && equal(caps.toSorted(), ['CAP_KILL', 'CAP_SETGID', 'CAP_SETUID']),
    ...[
      'Binds',
      'Mounts',
      'Devices',
      'DeviceRequests',
      'PidMode',
      'UTSMode',
      'PortBindings',
      'PublishAllPorts',
    ].map((key) => !host[key] || equal(host[key], []) || equal(host[key], {})),
    !item['Mounts'] || equal(item['Mounts'], []),
    host['NanoCpus'] === 2_000_000_000,
    host['Memory'] === 2 * 1024 ** 3,
    host['MemorySwap'] === 2 * 1024 ** 3,
    host['ShmSize'] === 256 * 1024 ** 2,
    host['PidsLimit'] === 512,
    equal(host['Tmpfs'], tmpfs),
    equal(config['Cmd'], ['/opt/desktop/node', '/opt/desktop/start.ts']),
    !config['Entrypoint'] || equal(config['Entrypoint'], []),
  ];
  if (!checks.every(Boolean)) {
    throw new Error('Container no longer has the exact image, labels and isolation.');
  }
  return { id: current, running: record(item['State'])['Running'] === true };
}
// Walk through held directory descriptors, never through caller-replaceable path ancestors.
async function clearDirectory(file: FileHandle) {
  const anchored = `/proc/self/fd/${file.fd}`;
  for (const name of await readdir(anchored)) {
    const path = join(anchored, name);
    // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
    const info = await lstat(path);
    if (info.isDirectory()) {
      // oxlint-disable-next-line no-bitwise, no-await-in-loop -- Hold and reconcile each directory before descending; refuse symlink substitutions.
      const child = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
      try {
        // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
        await clearDirectory(child);
      } finally {
        // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
        await child.close();
      }
      // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
      const current = await lstat(path);
      if (current.dev !== info.dev || current.ino !== info.ino) {
        throw new Error('Cleanup directory changed.');
      }
      // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
      await rmdir(path);
    } else {
      // oxlint-disable-next-line no-await-in-loop -- Reconcile each owned filesystem stage before the next mutation.
      await unlink(path);
    }
  }
}
// oxlint-disable-next-line complexity -- Keep the fixed guest validation and its ownership checks together at the effect boundary.
async function remove(
  directoryPath: string,
  id: string,
  deadline = performance.now() + 30_000,
): Promise<void> {
  const root = await checkedRoot(directoryPath);
  if (!/^[a-f0-9]{12}$/u.test(id)) {
    throw new Error('Invalid owned run ID.');
  }
  const directory = join(root, 'runs', id);
  const cleanup = join(root, 'runs', `.cleanup-${id}`);
  const moved = join(cleanup, 'run');
  const marker = join(cleanup, 'owner.json');
  try {
    await owned(cleanup, 0o700, true);
  } catch (cleanupError) {
    if (!isMissing(cleanupError)) {
      throw cleanupError;
    }
    const { intent } = await runRecord(root, id);
    const current = await lookup(root, id, { deadline });
    if (current) {
      try {
        const file = await open(join(directory, 'container-id'), 'wx', 0o600);
        try {
          await file.writeFile(current.id);
          await file.sync();
        } finally {
          await file.close();
        }
      } catch (cidError) {
        if (!(cidError instanceof Error && 'code' in cidError && cidError.code === 'EEXIST')) {
          throw cidError;
        }
        const recorded = await lookup(root, id, { deadline });
        if (recorded?.id !== current.id) {
          throw new Error('Container changed while recording ownership.', { cause: cidError });
        }
      }
      await docker(root, ['rm', '-f', current.id], { deadline });
      if (await lookup(root, id, { deadline })) {
        throw new Error('Could not confirm stopped container.', { cause: cleanupError });
      }
    }
    await mkdir(cleanup, { mode: 0o700 });
    await writeNew(marker, intent['owner']);
  }
  await runtime(root);
  try {
    await owned(marker, 0o600);
  } catch (markerError) {
    if (!isMissing(markerError)) {
      throw markerError;
    }
    await rmdir(cleanup);
    try {
      await owned(directory, 0o700, true);
    } catch (directoryError) {
      if (isMissing(directoryError)) {
        return;
      }
      throw directoryError;
    }
    return remove(root, id, deadline);
  }
  let expected: Record<string, unknown>;
  try {
    expected = record(JSON.parse(await readFile(marker, 'utf-8')));
  } catch (parseError) {
    if (!(parseError instanceof SyntaxError)) {
      throw parseError;
    }
    await runRecord(root, id);
    if (!equal(await readdir(cleanup), ['owner.json'])) {
      throw parseError;
    }
    await unlink(marker);
    await rmdir(cleanup);
    return remove(root, id, deadline);
  }
  if (expected['path'] !== directory) {
    throw new Error('Run directory changed while reaping.');
  }
  let now;
  try {
    now = await owned(moved, 0o700, true);
  } catch (movedError) {
    if (!isMissing(movedError)) {
      throw movedError;
    }
    try {
      now = await owned(directory, 0o700, true);
    } catch (sourceError) {
      if (!isMissing(sourceError)) {
        throw sourceError;
      }
    }
    if (now) {
      if (now.dev !== expected['device'] || now.ino !== expected['inode']) {
        throw new Error('Run directory changed while reaping.', { cause: movedError });
      }
      await rename(directory, moved);
      now = await owned(moved, 0o700, true);
    }
  }
  if (now) {
    // oxlint-disable-next-line no-bitwise -- Anchor recursive cleanup to the verified directory inode.
    const file = await open(moved, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    try {
      const held = await file.stat();
      // oxlint-disable-next-line no-bitwise -- Compare native private-directory mode.
      if (
        held.dev !== expected['device'] ||
        held.ino !== expected['inode'] ||
        held.uid !== uid() ||
        // oxlint-disable-next-line no-bitwise -- Compare native POSIX permission bits.
        (held.mode & 0o777) !== 0o700
      ) {
        throw new Error('Run directory changed; retaining cleanup record.');
      }
      await clearDirectory(file);
      const current = await owned(moved, 0o700, true);
      if (current.dev !== held.dev || current.ino !== held.ino) {
        throw new Error('Cleanup directory changed.');
      }
      await rmdir(moved);
    } finally {
      await file.close();
    }
  }
  await unlink(marker);
  await rmdir(cleanup);
}
async function start(directoryPath: string, signal: AbortSignal) {
  const options = { signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]) };
  const value = await runtime(directoryPath);
  const { root } = value;
  await checkImage(root, value.image, options);
  options.signal.throwIfAborted();
  const id = randomBytes(6).toString('hex');
  const directory = join(root, 'runs', id);
  await mkdir(directory, { mode: 0o700 });
  const intent = {
    owner: await identity(directory),
    name: `openai-desktop-${id}`,
    nonce: randomBytes(24).toString('hex'),
    image: value.image,
  };
  const receipt = join(directory, 'intent.json');
  let dispatched = false;
  let created: Awaited<ReturnType<FileHandle['stat']>> | undefined;
  try {
    const file = await open(receipt, 'wx', 0o600);
    try {
      created = await file.stat();
      await file.writeFile(`${JSON.stringify(intent)}\n`);
      await file.sync();
    } finally {
      await file.close();
    }
    await docker(
      root,
      [
        'create',
        '--pull=never',
        '--name',
        intent.name,
        '--cidfile',
        join(directory, 'container-id'),
        '--label',
        `${label}=${intent.nonce}`,
        '--network=none',
        '--ipc=private',
        '--read-only',
        '--cap-drop=ALL',
        '--cap-add=SETUID',
        '--cap-add=SETGID',
        '--cap-add=KILL',
        '--security-opt',
        'no-new-privileges',
        '--security-opt',
        `seccomp=${join(root, 'build/context/seccomp.json')}`,
        '--pids-limit',
        '512',
        '--cpus',
        '2',
        '--memory',
        '2g',
        '--memory-swap',
        '2g',
        '--shm-size',
        '256m',
        ...Object.entries(tmpfs).flatMap(([path, settings]) => ['--tmpfs', `${path}:${settings}`]),
        value.image,
      ],
      {
        ...options,
        onDispatch: () => {
          dispatched = true;
        },
      },
    );
    const item = await lookup(root, id, options);
    if (!item) {
      throw new Error('New container could not be reconciled.');
    }
    await docker(root, ['start', item.id], options);
    options.signal.throwIfAborted();
    return id;
  } catch (startupError) {
    if (dispatched) {
      await remove(root, id);
    } else {
      if (!equal(await identity(directory), intent.owner)) {
        throw new Error('Pre-create directory changed; retaining run.', { cause: startupError });
      }
      if (created) {
        const current = await lstat(receipt);
        if (
          !current.isFile() ||
          current.dev !== created.dev ||
          current.ino !== created.ino ||
          current.uid !== created.uid
        ) {
          throw new Error('Pre-create receipt changed; retaining run.', { cause: startupError });
        }
        await unlink(receipt);
      }
      await rmdir(directory);
    }
    throw startupError;
  }
}
async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'runtime-dir': { type: 'string' },
      id: { type: 'string' },
      timeout: { type: 'string', default: '10' },
      limit: { type: 'string', default: '65536' },
    },
  });
  const [operation] = positionals;
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.on('SIGUSR1', stop);
  if (operation === 'start') {
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
  }
  const options = { signal: controller.signal, deadline: performance.now() + Number(values.timeout) * 1000 };
  if (operation === 'preflight' && !values['runtime-dir']) {
    await localOnly();
    console.log('ready');
    return;
  }
  const root = await checkedRoot(text(values['runtime-dir']));
  if (operation === 'preflight') {
    const value = await runtime(root);
    await checkImage(root, value.image);
    console.log('ready');
  } else if (operation === 'start') {
    console.log(await start(root, controller.signal));
  } else if (operation === 'remove') {
    await remove(root, text(values.id), options.deadline);
  } else if (operation === 'health' || operation === 'exchange') {
    const current = await lookup(root, text(values.id), options);
    if (operation === 'health') {
      console.log(current?.running ? 'ready' : 'stopped');
      return;
    }
    if (!current?.running) {
      throw new Error('Private container has stopped.');
    }
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of process.stdin) {
      bytes += chunk.length;
      if (bytes > 16_385) {
        throw new Error('Action size limit exceeded.');
      }
      chunks.push(Buffer.from(chunk));
    }
    const result = await docker(
      root,
      ['exec', '-i', current.id, '/opt/desktop/node', '/opt/desktop/bridge.ts'],
      { ...options, input: Buffer.concat(chunks), limit: Number(values.limit) },
    );
    process.stdout.write(result);
  } else {
    throw new Error('Unknown container operation.');
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch {
    console.error('Local desktop operation failed; recovery records were retained where necessary.');
    process.exitCode = 1;
  }
}
