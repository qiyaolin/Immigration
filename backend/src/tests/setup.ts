// Jest test setup file
import dotenv from 'dotenv';

// Load test environment variables
dotenv.config({ path: '.env.test' });

// Set test environment
process.env.NODE_ENV = 'test';

// Mock console methods to reduce noise during tests
global.console = {
  ...console,
  // Keep these for debugging
  error: console.error,
  warn: console.warn,
  // Silence these during tests unless debugging
  log: jest.fn(),
  info: jest.fn(),
  debug: jest.fn(),
};

// Set default test timeout
jest.setTimeout(10000);

// Clean up after each test
afterEach(() => {
  jest.clearAllMocks();
});

// Global test utilities
export const mockRequest = (options: any = {}) => ({
  body: {},
  query: {},
  params: {},
  headers: {},
  ...options,
});

export const mockResponse = () => {
  const res: any = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  res.send = jest.fn().mockReturnValue(res);
  res.setHeader = jest.fn().mockReturnValue(res);
  return res;
};

export const mockNext = jest.fn();