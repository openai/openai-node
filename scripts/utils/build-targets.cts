// Older Node 22 releases cannot require the ESM-only argument parser in
// tsc-multi's CLI. Git installs always use the repository's default config.
import { build, loadConfig } from '../_vendor/tsc-multi/src/index';

async function main() {
  const config = await loadConfig({ path: 'tsc-multi.json' });
  process.exitCode = await build(config);
}

void main();
