import assert from 'node:assert/strict';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SourceTextModule } from 'node:vm';

const root = process.env['BROWSER_PACKAGE_ROOT'];
assert.ok(root, 'Set BROWSER_PACKAGE_ROOT to the unpacked release artifact');
const packageRoot = await realpath(root);
const modules = new Map<string, SourceTextModule>();

async function load(url: URL) {
  let module = modules.get(url.href);
  if (!module) {
    const file = await realpath(fileURLToPath(url));
    assert.ok(file.startsWith(`${packageRoot}${path.sep}`), `Module escapes packed artifact: ${file}`);
    module = new SourceTextModule(await readFile(file, 'utf-8'), { identifier: url.href });
    modules.set(url.href, module);
  }
  return module;
}

const entrypoint = await load(pathToFileURL(path.join(packageRoot, 'index.mjs')));
await entrypoint.link((specifier, parent) => {
  assert.ok(
    specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('/'),
    `Native browsers cannot resolve module specifier ${JSON.stringify(specifier)} from ${parent.identifier}`,
  );
  return load(new URL(specifier, parent.identifier));
});

console.log(`Native-browser entrypoint linked ${modules.size} packed modules.`);
