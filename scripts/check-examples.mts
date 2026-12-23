// Enforce the example directory contract: a README, a private package with a live-test
// command, TypeScript program sources, shared static-check configuration, and
// only live.test.ts test suites. HTML and shell boot fixtures are support assets.
import assert from 'node:assert/strict';
import { readdir, readFile, access } from 'node:fs/promises';
import { warnAboutRetirements } from './example-retirements.mts';

const root = new URL('../examples/', import.meta.url);
async function check(directory: URL): Promise<void> {
  await access(new URL('README.md', directory));
  const manifest = JSON.parse(await readFile(new URL('package.json', directory), 'utf-8'));
  assert.equal(manifest.private, true, `${directory.pathname} must be private`);
  assert.ok(manifest.scripts?.['test:live'], `${directory.pathname} needs a live test command`);
  const entries = await readdir(directory, { withFileTypes: true });
  const children = [];
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '__pycache__') {
      continue;
    }
    if (entry.isDirectory()) {
      children.push(check(new URL(`${entry.name}/`, directory)));
      continue;
    }
    assert.ok(
      !/^(?:tsconfig.*\.json|(?:oxlint|oxfmt|eslint|prettier).*config.*)$/u.test(entry.name) ||
        directory.href === root.href,
      `${directory.pathname} must use shared static-check configuration`,
    );
    assert.ok(
      !/\.(?:[cm]?js|py)$/u.test(entry.name),
      `${directory.pathname}${entry.name} must be written in TypeScript`,
    );
    if (entry.name.endsWith('.ts') && entry.name !== 'live.test.ts') {
      const file = new URL(entry.name, directory);
      children.push(readFile(file, 'utf-8').then((code) => warnAboutRetirements(file.pathname, code)));
    }
    if (entry.name.includes('.test.')) {
      assert.equal(entry.name, 'live.test.ts', `${directory.pathname} supports live example tests only`);
    }
  }
  await Promise.all(children);
}
async function main() {
  try {
    await check(root);
    console.log('Example directory policy passed');
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}
void main();
