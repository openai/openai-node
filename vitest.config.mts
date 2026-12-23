import path from 'node:path';
import { defineConfig } from 'vitest/config';
import generatedTestPatterns from './scripts/generated-test-patterns.json';

const generatedTests = generatedTestPatterns.map((pattern) =>
  pattern.endsWith('.test.ts') ? pattern : `${pattern}/**/*.test.ts`,
);

const suites = {
  unit: {
    include: ['tests/**/*.test.{ts,mts}'],
    exclude: [...generatedTests, 'tests/live/**'],
    globalSetup: ['./scripts/setup-test-fixtures.ts'],
    maxWorkers: 4,
    testTimeout: 30_000,
  },
  generated: {
    include: generatedTests,
    // Keep a separate context per file while reusing the worker across the many small suites.
    pool: 'vmThreads' as const,
    setupFiles: ['./scripts/generated-test-setup.ts'],
    // Concurrent multipart requests can overwhelm the local Steady server.
    maxWorkers: process.env['TEST_API_BASE_URL'] ? 4 : 1,
  },
  live: {
    include: ['tests/live/**/*.live.test.ts'],
    maxWorkers: 1,
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
};

const suite = process.env['OPENAI_TEST_SUITE'] ?? 'unit';
if (suite !== 'unit' && suite !== 'generated' && suite !== 'live') {
  throw new Error(`Unknown test suite: ${suite}`);
}

export default defineConfig({
  resolve: {
    alias: [
      { find: /^openai$/, replacement: path.resolve(__dirname, 'src/index.ts') },
      { find: /^openai\/(.*)$/, replacement: path.resolve(__dirname, 'src/$1') },
    ],
  },
  test: {
    environment: 'node',
    globals: true,
    ...suites[suite],
  },
});
