// Pinned native TypeScript runtime, installed into offline guests before they boot.
import { constants, createWriteStream } from 'node:fs';
import { mkdir, open, stat } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { command, digest } from './runtime.ts';

const { join } = path;

export const nodeVersion = '24.23.0';
export const nodeMedia = {
  x64: { size: 32_290_768, digest: '2fc22187ff0f84142061112bb34fa8e1f5161172f0735b8aa98ba45917fa2369' },
  arm64: { size: 31_143_308, digest: '2887a787e600588c0bac69748f8544b5627aff1e6957634225e6f59940297d7b' },
};
export async function download(
  url: string,
  destination: string,
  size: number,
  hosts: ReadonlySet<string>,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  let target = new URL(url);
  for (let redirects = 0; redirects <= 10; redirects += 1) {
    if (
      target.protocol !== 'https:' ||
      !hosts.has(target.hostname) ||
      target.username ||
      target.password ||
      (target.port && target.port !== '443')
    ) {
      throw new Error('Download left the fixed official hosts.');
    }
    const stalled = new AbortController();
    let timer = setTimeout(() => stalled.abort(), 60_000);
    try {
      // oxlint-disable-next-line no-await-in-loop -- Validate every redirect before sending the next request.
      const response = await fetch(target, {
        redirect: 'manual',
        signal: signal ? AbortSignal.any([signal, stalled.signal]) : stalled.signal,
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        // oxlint-disable-next-line no-await-in-loop -- Follow only validated redirects and finish the current download before advancing.
        await response.body?.cancel();
        const location = response.headers.get('location');
        if (!location) {
          throw new Error('Download redirect has no location.');
        }
        target = new URL(location, target);
        continue;
      }
      if (!response.ok || !response.body) {
        throw new Error('Fixed input download failed.');
      }
      // oxlint-disable-next-line no-await-in-loop -- Follow only validated redirects and finish the current download before advancing.
      const output = await open(destination, 'wx', 0o600);
      let received = 0;
      try {
        // oxlint-disable-next-line no-await-in-loop -- Follow only validated redirects and finish the current download before advancing.
        for await (const chunk of response.body) {
          clearTimeout(timer);
          timer = setTimeout(() => stalled.abort(), 60_000);
          received += chunk.byteLength;
          if (received > size) {
            throw new Error('Unexpected download size.');
          }
          await output.writeFile(chunk);
        }
        if (received !== size) {
          throw new Error('Incomplete fixed input download.');
        }
      } finally {
        // oxlint-disable-next-line no-await-in-loop -- Follow only validated redirects and finish the current download before advancing.
        await output.close();
      }
      return;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Too many download redirects.');
}
export async function installNode(
  directory: string,
  destination: string,
  architecture: keyof typeof nodeMedia,
  source?: string,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  await mkdir(directory, { mode: 0o700, recursive: true });
  const name = `node-v${nodeVersion}-linux-${architecture}`;
  const archive = join(directory, `${name}.tar.xz`);
  const media = nodeMedia[architecture];
  if (source) {
    // oxlint-disable-next-line no-bitwise -- Open read-only without blocking if the media path becomes a FIFO.
    const input = await open(source, constants.O_RDONLY | constants.O_NONBLOCK);
    try {
      const info = await input.stat();
      if (!info.isFile() || info.size !== media.size) {
        throw new Error('Wrong Node runtime bytes.');
      }
      // Bound the copy even if the source grows. The inclusive end allows one extra byte for the size check.
      await pipeline(
        input.createReadStream({ end: media.size }),
        createWriteStream(archive, { flags: 'wx', mode: 0o600 }),
        { signal },
      );
    } finally {
      await input.close();
    }
  } else {
    await download(
      `https://nodejs.org/dist/v${nodeVersion}/${name}.tar.xz`,
      archive,
      media.size,
      new Set(['nodejs.org']),
      signal,
    );
  }
  const archiveInfo = await stat(archive);
  if (archiveInfo.size !== media.size || (await digest(archive)) !== media.digest) {
    throw new Error('Wrong Node runtime bytes.');
  }
  const output = await open(destination, 'wx', 0o700);
  try {
    await command('tar', ['-xJOf', archive, `${name}/bin/node`], { stdout: output.fd, signal });
  } finally {
    await output.close();
  }
}
