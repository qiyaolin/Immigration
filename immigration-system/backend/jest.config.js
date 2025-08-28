module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.ts', '**/?(*.)+(spec|test).ts'],
  transform: {
    '^.+\\.ts$': 'ts-jest',
  },
  coverageDirectory: 'coverage',
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
    '!src/tests/**',
  ],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  // Remove setupFilesAfterEnv to prevent conflicts
  setupFilesAfterEnv: [],
  // Add proper global setup and teardown
  globalSetup: '<rootDir>/src/tests/globalSetup.ts',
  globalTeardown: '<rootDir>/src/tests/globalTeardown.ts',
  // Configure test environment for better database handling
  testTimeout: 30000, // 30 seconds timeout for database operations
  maxWorkers: 1, // Run tests sequentially to prevent database conflicts
  // Add Jest environment configuration
  testEnvironmentOptions: {
    NODE_ENV: 'test',
  },
  // Configure test execution
  verbose: true,
  forceExit: true, // Force Jest to exit after tests complete
  detectOpenHandles: true, // Detect handles that prevent Jest from exiting
};