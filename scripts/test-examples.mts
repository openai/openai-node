/// <reference lib="es2023.array" />
import { fileURLToPath } from 'node:url';
import { readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const examples = new URL('../examples/', import.meta.url);
async function findSuites(directory: URL, relative = ''): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const own = entries.some((entry) => entry.name === 'live.test.ts') ? [relative] : [];
  const children = entries.filter(
    (entry) => entry.isDirectory() && !['node_modules', '__pycache__'].includes(entry.name),
  );
  const nested = await Promise.all(
    children.map((entry) =>
      findSuites(new URL(`${entry.name}/`, directory), relative ? `${relative}/${entry.name}` : entry.name),
    ),
  );
  return [...own, ...nested.flat()];
}
async function main() {
  const suites = await findSuites(examples);
  // These providers remain executable locally while their protected CI setup is deferred.
  const deferredProviders = new Set(['azure', 'bedrock', 'mtls']);
  const deferProviders = process.argv.includes('--exclude-deferred-providers');
  const directories = suites
    .filter((directory) => !deferProviders || !deferredProviders.has(directory.split('/')[0] ?? ''))
    .toSorted();
  if (directories.length === 0) {
    throw new Error('No live example suites found');
  }
  if (process.argv.includes('--list')) {
    console.log(JSON.stringify(directories));
  } else {
    if (deferProviders) {
      console.log('Deferred live CI providers: Azure (including Realtime), Bedrock, mTLS/X.509');
    }
    const pending = directories.values();
    const worker = async () => {
      for (const directory of pending) {
        const started = performance.now();
        const child = spawn(
          'pnpm',
          ['--dir', fileURLToPath(new URL(`${directory}/`, examples)), 'test:live'],
          {
            stdio: 'inherit',
          },
        );
        // oxlint-disable-next-line no-await-in-loop -- Each worker runs one package at a time.
        await once(child, 'close').catch(() => null);
        const status = child.exitCode ?? 1;
        console.log(
          `${status === 0 ? 'PASS' : 'FAIL'} ${directory} (${((performance.now() - started) / 1000).toFixed(1)}s)`,
        );
        if (status !== 0) {
          process.exitCode = 1;
        }
      }
    };
    await Promise.all(Array.from({ length: 4 }, () => worker()));
  }
}
main().catch(() => {
  console.error('Could not discover live example suites');
  process.exitCode = 1;
});
