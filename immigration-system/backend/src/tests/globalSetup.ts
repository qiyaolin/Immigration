/**
 * Jest Global Setup
 * Initializes the test database once for the entire test suite
 */

import { testDb } from './testDatabase';

export default async (): Promise<void> => {
  console.log('🚀 Initializing test database...');
  
  // Set test environment and required environment variables
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_key_for_testing';
  
  // Smart Docker environment detection for test configuration
  // If running outside Docker containers, use localhost and exposed ports
  const isInsideDockerContainer = process.env.DOCKER_ENV === 'true' || 
                                  process.env.CONTAINER_ENV === 'true';
  
  process.env.DB_HOST = process.env.DB_HOST || (isInsideDockerContainer ? 'postgres-test' : 'localhost');
  process.env.DB_PORT = process.env.DB_PORT || (isInsideDockerContainer ? '5432' : '5433');
  process.env.DB_USER = process.env.DB_USER || 'test_user';
  process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'test_password';
  process.env.DB_NAME = process.env.DB_NAME || 'immigration_test';
  
  console.log(`🔧 Test database configuration: ${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`);
  
  try {
    // Initialize database connection
    await testDb.initialize();
    
    // Setup schema once for all tests
    await testDb.setupSchema();
    
    console.log('✅ Test database initialization completed successfully');
  } catch (error) {
    console.error('❌ Test database initialization failed:', error);
    throw error;
  }
};