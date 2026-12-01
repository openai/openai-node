// Shared host-side filesystem and child-process operations for the fixed desktop recipe.
import { constants, createReadStream } from 'node:fs';
import { lstat, stat, realpath, open, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import pathUtils from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const { delimiter, dirname, basename, isAbsolute, resolve: resolvePath } = pathUtils;

export { isDeepStrictEqual as equal };
export function uid() {
  if (!process.getuid) {
    throw new Error('The desktop requires a POSIX host.');
  }
  return process.getuid();
}
export function isMissing(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
export function record(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new TypeError('Expected an object.');
  }
  return value;
}
export function text(value: unknown): string {
  if (typeof value !== 'string') {
    throw new TypeError('Expected a string.');
  }
  return value;
}
export async function digest(path: string, algorithm = 'sha256') {
  const hash = createHash(algorithm);
  for await (const block of createReadStream(path)) {
    hash.update(block);
  }
  return hash.digest('hex');
}
export async function owned(path: string, mode: number, directory = false) {
  const info = await lstat(path);
  // oxlint-disable-next-line no-bitwise -- Compare native POSIX permission bits.
  if (
    !(directory ? info.isDirectory() : info.isFile()) ||
    info.uid !== uid() ||
    // oxlint-disable-next-line no-bitwise -- Compare native POSIX permission bits.
    (info.mode & 0o777) !== mode
  ) {
    throw new Error(`Expected a private owned path: ${path}`);
  }
  return info;
}
export async function writeNew(path: string, value: unknown) {
  const file = await open(path, 'wx', 0o600);
  try {
    await file.writeFile(`${JSON.stringify(value)}\n`);
    await file.sync();
  } finally {
    await file.close();
  }
}
export async function identity(path: string) {
  const info = await owned(path, 0o700, true);
  return { path: await realpath(path), device: info.dev, inode: info.ino };
}
export async function checkedRoot(path: string) {
  if (!isAbsolute(path)) {
    throw new Error('Use an absolute runtime directory.');
  }
  // Resolve the target too, preserving reuse through a trusted symlink. For a new
  // runtime only its parent exists; mkdir later must still create the target exclusively.
  let root: string;
  try {
    root = await realpath(path);
  } catch (error) {
    if (!isMissing(error)) {
      throw error;
    }
    root = resolvePath(await realpath(dirname(path)), basename(path));
  }
  for (let ancestor = dirname(root); ; ancestor = dirname(ancestor)) {
    // oxlint-disable-next-line no-await-in-loop -- Validate each filesystem ancestor.
    const info = await stat(ancestor);
    // oxlint-disable-next-line no-bitwise -- Sticky shared temp roots are allowed; other writable ancestors are not.
    if (![0, uid()].includes(info.uid) || (info.mode & 0o022 && !(info.mode & 0o1000))) {
      throw new Error('Runtime ancestors must be trusted and not writable by other users.');
    }
    if (ancestor === dirname(ancestor)) {
      break;
    }
  }
  return root;
}
export async function executable(name: string, supplied?: string, search = process.env['PATH'] ?? '') {
  const paths = supplied
    ? [resolvePath(supplied)]
    : search.split(delimiter).map((part) => resolvePath(part, name));
  for (const path of paths) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- Search PATH in order.
      await access(path, constants.X_OK);
      // oxlint-disable-next-line no-await-in-loop -- Require a regular executable.
      const info = await stat(path);
      if (info.isFile()) {
        return path;
      }
    } catch {
      /* Try the next PATH entry. */
    }
  }
  throw new Error(`Missing executable: ${name}`);
}
export interface CommandOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  input?: string | Buffer;
  timeout?: number;
  limit?: number;
  signal?: AbortSignal | undefined;
  onDispatch?: () => void;
  stdout?: number;
  detached?: boolean;
}
export async function command(binary: string, args: string[], options: CommandOptions = {}): Promise<Buffer> {
  options.signal?.throwIfAborted();
  options.onDispatch?.();
  const child = spawn(binary, args, {
    ...(options.cwd ? { cwd: options.cwd } : {}),
    ...(options.env ? { env: options.env } : {}),
    stdio: ['pipe', options.stdout ?? 'pipe', 'pipe'],
    detached: options.detached ?? false,
  });
  let failure: Error | undefined;
  const chunks: Buffer[] = [];
  let size = 0;
  let errors = 0;
  const kill = () => {
    if (options.detached && child.pid) {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) {
          throw error;
        }
      }
    } else {
      child.kill('SIGKILL');
    }
  };
  const stop = () => {
    failure ??= new Error('Command cancelled.');
    kill();
  };
  const timer = setTimeout(() => {
    failure = new Error('Command deadline exceeded.');
    kill();
  }, options.timeout ?? 300_000);
  options.signal?.addEventListener('abort', stop, { once: true });
  child.stdout?.on('data', (data: Buffer) => {
    size += data.length;
    if (size > (options.limit ?? 65_536)) {
      failure = new Error('Command output exceeded its bound.');
      kill();
    } else {
      chunks.push(data);
    }
  });
  child.stderr?.on('data', (data: Buffer) => {
    errors += data.length;
    if (errors > 1024 * 1024) {
      failure = new Error('Command diagnostics exceeded their bound.');
      kill();
    }
  });
  child.stdin?.on('error', () => {
    /* Closing a failed command's stdin must not hide its exit status. */
  });
  child.stdin?.end(options.input);
  child.once('error', () => {
    failure = new Error(`Could not launch ${binary}.`);
  });
  try {
    // oxlint-disable-next-line promise/avoid-new -- Reap the child on close, including spawn errors.
    const code = await new Promise<number | null>((resolve) => {
      child.once('close', resolve);
    });
    if (failure) {
      throw failure;
    }
    options.signal?.throwIfAborted();
    if (code !== 0) {
      throw new Error(`Command failed: ${binary}`);
    }
    return Buffer.concat(chunks);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', stop);
  }
}
