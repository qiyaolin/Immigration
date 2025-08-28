import { QueryRunner } from 'typeorm';
import { testDb, withTransaction, createTestData, getTestDataSource } from './testDatabase';
import { AppDataSource } from '../config/database';
import { User } from '../models/User';
import { CustomerProfile } from '../models/CustomerProfile';
import { Case } from '../models/Case';

/**
 * Test Setup Utilities
 * Provides helper functions for individual test files
 */

// Helper function to get a clean test environment for each test
export const setupTestEnvironment = async (): Promise<void> => {
  // Initialize database if not already done (fallback for Jest issues)
  if (!testDb.isInitialized()) {
    await testDb.initialize();
    await testDb.setupSchema();
  }
  
  // Properly replace AppDataSource with test database for controllers
  const testDataSource = getTestDataSource();
  
  // Destroy existing AppDataSource connection if it exists
  if (AppDataSource.isInitialized) {
    try {
      await AppDataSource.destroy();
    } catch (error) {
      // Ignore errors when destroying non-initialized connections
    }
  }
  
  // Replace all properties of AppDataSource with testDataSource
  Object.keys(AppDataSource).forEach(key => {
    delete (AppDataSource as any)[key];
  });
  Object.assign(AppDataSource, testDataSource);
  
  // Clean existing data before each test
  await testDb.cleanup();
};

// Helper function to clean up after tests
export const cleanupTestEnvironment = async (): Promise<void> => {
  // Clean up test data but keep the database connection alive
  await testDb.cleanup();
};

// Export database utilities for backward compatibility
export { testDb, withTransaction, createTestData, getTestDataSource };

// Helper function to create a test user with proper transaction handling
export const createTestUser = async (
  userData: Partial<User>,
  queryRunner?: QueryRunner
): Promise<User> => {
  if (queryRunner) {
    const { User } = await import('../models/User');
    return await createTestData(User, userData, queryRunner);
  }
  
  // If no queryRunner provided, use a transaction
  return withTransaction(async (qr) => {
    const { User } = await import('../models/User');
    return await createTestData(User, userData, qr);
  });
};

// Helper function to create test customer profile
export const createTestCustomer = async (
  customerData: Partial<CustomerProfile>,
  queryRunner?: QueryRunner
): Promise<CustomerProfile> => {
  if (queryRunner) {
    const { CustomerProfile } = await import('../models/CustomerProfile');
    return await createTestData(CustomerProfile, customerData, queryRunner);
  }
  
  return withTransaction(async (qr) => {
    const { CustomerProfile } = await import('../models/CustomerProfile');
    return await createTestData(CustomerProfile, customerData, qr);
  });
};

// Helper function to create test case
export const createTestCase = async (
  caseData: Partial<Case>,
  queryRunner?: QueryRunner
): Promise<Case> => {
  if (queryRunner) {
    const { Case } = await import('../models/Case');
    return await createTestData(Case, caseData, queryRunner);
  }
  
  return withTransaction(async (qr) => {
    const { Case } = await import('../models/Case');
    return await createTestData(Case, caseData, qr);
  });
};