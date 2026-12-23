import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import manifest from './manifest.json' with { type: 'json' };

const [revision] = process.argv.slice(2);
if (!revision || !/^[a-f0-9]{40}$/u.test(revision)) {
  throw new Error('Usage: node scripts/steady/update.mts <full-commit-sha>');
}

const manifestPath = path.join(import.meta.dirname, 'manifest.json');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'steady-update-'));
try {
  execFileSync('git', ['init', '--quiet', temporary], { stdio: 'inherit' });
  execFileSync(
    'git',
    ['-C', temporary, 'fetch', '--quiet', '--no-tags', '--', manifest.steady.repository, revision],
    { stdio: 'inherit' },
  );
  execFileSync(
    'git',
    [
      '-C',
      temporary,
      '-c',
      'advice.detachedHead=false',
      '-c',
      'core.autocrlf=false',
      '-c',
      'core.eol=lf',
      'checkout',
      '--quiet',
      '--detach',
      revision,
    ],
    { stdio: 'inherit' },
  );
  const digest = execFileSync(
    process.execPath,
    [path.join(import.meta.dirname, 'source-sha256.mts'), temporary],
    {
      encoding: 'utf-8',
    },
  ).trim();
  manifest.steady.revision = revision;
  manifest.steady.sha256 = digest;
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(
    `Updated Steady to ${revision}. Run ./scripts/steady/install and node scripts/steady/test.mts to verify it.`,
  );
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
