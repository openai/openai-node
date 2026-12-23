import { writeFileSync } from 'node:fs';
import { createX509ClientFixture } from '../../tests/utils/x509-certificates.mts';

const [file] = process.argv.slice(2);
if (!file) {
  throw new Error('Expected an output path for the synthetic certificate');
}
writeFileSync(file, JSON.stringify(createX509ClientFixture()), { mode: 0o600 });
