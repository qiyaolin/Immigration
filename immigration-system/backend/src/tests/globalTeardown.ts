/**
 * Jest Global Teardown
 * Cleans up the test database after all tests are complete
 */

import { testDb } from './testDatabase';

export default async (): Promise<void> => {
  console.log('🧹 Cleaning up test database...');
  
  try {
    // Clean up and destroy database connection
    await testDb.cleanup();
    await testDb.destroy();
    
    console.log('✅ Test database cleanup completed successfully');
  } catch (error) {
    console.error('❌ Test database cleanup failed:', error);
    // Don't throw error to prevent test suite from failing
  }
};