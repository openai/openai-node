import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const files: [string, string][] = [];
function visit(directory: string, relative = '') {
  for (const name of fs.readdirSync(directory).toSorted()) {
    if (relative === '' && name === '.git') {
      if (!fs.lstatSync(path.join(directory, name)).isDirectory()) {
        throw new Error('Unexpected Git metadata entry');
      }
      continue;
    }
    const file = path.join(directory, name);
    const filename = relative ? `${relative}/${name}` : name;
    const stat = fs.lstatSync(file);
    if (stat.isDirectory()) {
      visit(file, filename);
    } else if (stat.isFile()) {
      files.push([filename, createHash('sha256').update(fs.readFileSync(file)).digest('hex')]);
    } else {
      throw new Error(`Unexpected source entry: ${filename}`);
    }
  }
}

const [directory] = process.argv.slice(2);
if (!directory) {
  throw new Error('Expected source directory');
}
visit(directory);
console.log(createHash('sha256').update(JSON.stringify(files)).digest('hex'));
