import type { Config } from 'jest';
import generatedTestPatterns from './scripts/generated-test-patterns.json';

const config: Config = {
  extensionsToTreatAsEsm: ['.ts', '.tsx', '.mts'],
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/scripts/jest-setup.ts'],
  testMatch: generatedTestPatterns.map(
    (pattern) => `<rootDir>/${pattern}${pattern.endsWith('.test.ts') ? '' : '/**/*.test.ts'}`,
  ),
  transform: {
    '^.+\\.(?:[jt]sx?|[cm]ts)$': ['@swc/jest', { sourceMaps: 'inline' }],
  },
  moduleNameMapper: {
    '^#x509-transport-state$': '<rootDir>/src/internal/auth/x509-transport-state.cts',
    '^openai$': '<rootDir>/src/index.ts',
    '^openai/(.*)$': '<rootDir>/src/$1',
  },
  modulePathIgnorePatterns: [
    '<rootDir>/ecosystem-tests/',
    '<rootDir>/dist/',
    '<rootDir>/deno/',
    '<rootDir>/deno_tests/',
    '<rootDir>/packages/',
  ],
  testPathIgnorePatterns: ['scripts', '<rootDir>/tests/live/'],
};

export default config;
