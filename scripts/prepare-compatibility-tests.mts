import fs from 'node:fs';

// Adapt historical tests to the current TypeScript lib and matcher names.
function rewrite(file: string, transform: (source: string) => string) {
  if (fs.existsSync(file)) {
    fs.writeFileSync(file, transform(fs.readFileSync(file, 'utf-8')));
  }
}

rewrite('tests/api-resources/embeddings.test.ts', (source) =>
  source
    .replaceAll('response.data?.at(0)?.embedding.at(0)', 'response.data?.[0]?.embedding[0]')
    .replaceAll('response.data?.at(0)?.embedding', 'response.data?.[0]?.embedding'),
);
for (const file of ['tests/index.test.ts', 'tests/api-resources/webhooks.test.ts']) {
  rewrite(file, (source) => source.replaceAll('jest.', 'vi.').replaceAll('.toThrowError(', '.toThrow('));
}
