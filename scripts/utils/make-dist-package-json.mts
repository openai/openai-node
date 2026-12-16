import { createRequire } from 'node:module';

interface ExportMap {
  [key: string]: string | ExportMap | null;
}

interface PackageMetadata {
  exports: ExportMap;
  imports?: Record<string, ExportMap>;
  main?: string;
  types?: string;
  module?: string;
  devDependencies?: Record<string, string>;
  scripts: Record<string, string>;
}

const require = createRequire(import.meta.url);
const pkgJson: PackageMetadata = require(process.env['PKG_JSON_PATH'] || '../../package.json');

function processExportMap(m: ExportMap) {
  for (const [key, value] of Object.entries(m)) {
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- Package metadata permits string leaves and nested export conditions that require different rewriting.
    if (typeof value === 'string') {
      m[key] = value.replace(/^\.\/dist\//, './');
    } else if (value) {
      processExportMap(value);
    }
  }
}
processExportMap(pkgJson.exports);

if (pkgJson.imports?.['#x509-transport-state']) {
  const state = pkgJson.imports['#x509-transport-state'];
  for (const [condition, target] of Object.entries(state)) {
    if (condition === 'types') {
      continue;
    }
    if (condition === 'browser') {
      state[condition] = {
        import: './internal/auth/x509-transport-state.mjs',
        require: './internal/auth/x509-transport-state.js',
        default: './internal/auth/x509-transport-state.mjs',
      };
      continue;
    }
    if (condition === 'default') {
      state[condition] = './internal/auth/x509-transport-state.js';
      continue;
    }
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- Only path strings can be rewritten to the compiled module extension.
    if (typeof target !== 'string') {
      throw new TypeError('Expected a source path in the X.509 state import map');
    }
    state[condition] = target
      .replace(/^\.\/src\//, './')
      .replace(/\.cts$/, condition === 'node' ? '.js' : '.cjs')
      .replace(/\.ts$/, '.mjs');
  }
}

for (const key of ['types', 'main', 'module'] as const) {
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- Package metadata permits string leaves and nested export conditions that require different rewriting.
  if (typeof pkgJson[key] === 'string') {
    pkgJson[key] = pkgJson[key].replace(/^(\.\/)?dist\//, './');
  }
}

delete pkgJson.devDependencies;
delete pkgJson.scripts['bench'];
delete pkgJson.scripts['bench:json'];
delete pkgJson.scripts['prepack'];
delete pkgJson.scripts['prepublishOnly'];
delete pkgJson.scripts['prepare'];

console.log(JSON.stringify(pkgJson, null, 2));
