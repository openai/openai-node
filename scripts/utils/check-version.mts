import fs from 'node:fs';
import path from 'node:path';
import pkg from '../../package.json' with { type: 'json' };

const main = () => {
  const version = pkg['version'];
  if (!version) {
    throw new Error('The version property is not set in the package.json file');
  }
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- Validate the actual package.json version value before comparing release metadata.
  if (typeof version !== 'string') {
    throw new TypeError(
      // oxlint-disable-next-line anti-slop/no-runtime-typeof -- Validate the actual package.json version value before comparing release metadata.
      `Unexpected type for the package.json version field; got ${typeof version}, expected string`,
    );
  }

  const versionFile = path.resolve(import.meta.dirname, '..', '..', 'src', 'version.ts');
  const contents = fs.readFileSync(versionFile, 'utf-8');
  const output = contents.replaceAll(/(export const VERSION = ')(.*)(')/g, `$1${version}$3`);
  fs.writeFileSync(versionFile, output);
};

main();
