module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/?(*.)+(integration|spec|test).ts'],
  transform: {
    '^.+\\.ts$': 'ts-jest',
  },
  coverageDirectory: 'coverage-integration',
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
    '!src/tests/**',
  ],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  setupFilesAfterEnv: [],
  globalSetup: '<rootDir>/src/tests/globalSetup.ts',
  globalTeardown: '<rootDir>/src/tests/globalTeardown.ts',
  testTimeout: 60000, // 60 seconds timeout for integration tests
  maxWorkers: 1, // Run integration tests sequentially
  testEnvironmentOptions: {
    NODE_ENV: 'test',
  },
  verbose: true,
  forceExit: true,
  detectOpenHandles: true,
  // Retry failed tests to handle database timing issues
  jest: {
    retryTimes: 1,
  }
};