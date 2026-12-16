import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkPackage, createPackageFromTarballData } from '@arethetypeswrong/core';

function packDist() {
  const directory = mkdtempSync(path.join(tmpdir(), 'openai-attw-'));
  try {
    const filename = execFileSync(
      'npm',
      ['pack', '--ignore-scripts', '--silent', '--pack-destination', directory],
      {
        cwd: 'dist',
        encoding: 'utf-8',
      },
    ).trim();
    return createPackageFromTarballData(readFileSync(path.join(directory, filename)));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const analysis = await checkPackage(packDist());
if (!analysis.types) {
  throw new Error('The packed SDK is missing TypeScript declarations.');
}

const problems = analysis.problems.filter(
  (problem) =>
    !(
      // Explicit .mjs requests always resolve to ESM.
      (problem.kind === 'CJSResolvesToESM' && problem.entrypoint.endsWith('.mjs')) ||
      // The CommonJS index preserves the legacy constructor export.
      (problem.kind === 'MissingExportEquals' && problem.implementationFileName.endsWith('/index.js')) ||
      // Optional runtime types are probed in parent node_modules without triggering automatic type acquisition.
      (problem.kind === 'InternalResolutionError' && problem.moduleSpecifier.includes('node_modules'))
    ),
);

if (problems.length) {
  process.stdout.write(`The types are wrong!\n${JSON.stringify(problems, null, 2)}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('Types ok!\n');
}
