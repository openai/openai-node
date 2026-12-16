import path from 'node:path';
import { defineConfig } from 'vitest/config';
import generatedTestPatterns from './scripts/generated-test-patterns.json';

export default defineConfig({
  resolve: {
    alias: [
      { find: /^openai$/, replacement: path.resolve(__dirname, 'src/index.ts') },
      { find: /^openai\/(.*)$/, replacement: path.resolve(__dirname, 'src/$1') },
    ],
  },
  test: {
    environment: 'node',
    globalSetup: ['./scripts/setup-test-fixtures.ts'],
    globals: true,
    testTimeout: 30_000,
    include: ['tests/**/*.test.{ts,mts}'],
    exclude: [
      ...generatedTestPatterns.map((pattern) => (pattern.endsWith('.test.ts') ? pattern : `${pattern}/**`)),
      'tests/live/**',
    ],
    fileParallelism: true,
    maxWorkers: 4,
  },
});
