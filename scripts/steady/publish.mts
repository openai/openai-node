import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

// The caller must authenticate the published directory before using it.
export function publish(source: string, destination: string) {
  try {
    fs.renameSync(source, destination);
  } catch (error) {
    if (
      !(error instanceof Error && 'code' in error) ||
      !['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].some((code) => code === error.code)
    ) {
      throw error;
    }
    let winner;
    try {
      winner = fs.lstatSync(destination);
    } catch {
      throw error;
    }
    if (!winner.isDirectory() || winner.isSymbolicLink()) {
      throw error;
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [source, destination] = process.argv.slice(2);
  if (!source || !destination) {
    throw new Error('Expected source and destination');
  }
  publish(source, destination);
}
