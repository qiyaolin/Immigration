import { DataSource, QueryRunner } from 'typeorm';
import { getCurrentConfig } from '../config/env';
import { User } from '../models/User';
import { CustomerProfile } from '../models/CustomerProfile';
import { Case } from '../models/Case';
import { Task } from '../models/Task';
import { Document } from '../models/Document';
import { Annotation } from '../models/Annotation';
import { ReviewTask } from '../models/ReviewTask';
import { Form } from '../models/Form';

// Global test database connection manager
class TestDatabaseManager {
  private static instance: TestDatabaseManager;
  private dataSource: DataSource | null = null;
  private isSetup = false;
  private queryRunners: Set<QueryRunner> = new Set();
  private queryRunnerMetadata: Map<QueryRunner, { createdAt: number; testName?: string }> = new Map();

  private constructor() {}

  static getInstance(): TestDatabaseManager {
    if (!TestDatabaseManager.instance) {
      TestDatabaseManager.instance = new TestDatabaseManager();
    }
    return TestDatabaseManager.instance;
  }

  async initialize(): Promise<DataSource> {
    if (this.dataSource && this.dataSource.isInitialized) {
      return this.dataSource;
    }

    const config = getCurrentConfig();
    
    // Debug logging to see actual configuration
    console.log('🔧 Test Database Configuration:', {
      host: config.database.host,
      port: config.database.port,
      username: config.database.username,
      database: config.database.database,
      environment: process.env.NODE_ENV,
      dockerEnv: process.env.DOCKER_ENV,
      containerEnv: process.env.CONTAINER_ENV
    });
    
    // Enhanced Docker environment detection and configuration
    const isDockerEnvironment = process.env.NODE_ENV === 'test' || 
                               process.env.DOCKER_ENV === 'true' || 
                               config.database.host !== 'localhost';
    
    // Create a new DataSource for testing with Docker-optimized settings
    this.dataSource = new DataSource({
      type: 'postgres',
      host: config.database.host,
      port: config.database.port,
      username: config.database.username,
      password: config.database.password,
      database: config.database.database,
      ssl: config.database.ssl,
      logging: false, // Disable logging for tests
      synchronize: true, // Enable auto-sync for tests to create tables
      dropSchema: false, // Don't drop schema automatically
      entities: [User, CustomerProfile, Case, Task, Document, Annotation, ReviewTask, Form],
      // Enhanced connection pool settings for Docker environment
      extra: {
        max: isDockerEnvironment ? 15 : 10, // Higher pool size for Docker
        min: 2,  // Minimum pool size
        acquireTimeoutMillis: isDockerEnvironment ? 120000 : 60000, // Extended timeout for Docker
        createTimeoutMillis: isDockerEnvironment ? 60000 : 30000,  // Extended timeout for Docker
        destroyTimeoutMillis: 10000,  // 10 seconds
        idleTimeoutMillis: 60000,    // 60 seconds for Docker stability
        reapIntervalMillis: 2000,    // 2 seconds
        createRetryIntervalMillis: 200, // 200ms
        // Docker-specific optimizations
        statement_timeout: isDockerEnvironment ? 30000 : 15000,
        query_timeout: isDockerEnvironment ? 15000 : 10000,
        connectionTimeoutMillis: isDockerEnvironment ? 30000 : 15000,
      }
    });

    try {
      await this.dataSource.initialize();
      console.log(`Test database connection initialized successfully (Docker: ${isDockerEnvironment})`);
      
      // Perform initial health check
      const isHealthy = await this.dbHealthCheck();
      if (!isHealthy) {
        throw new Error('Database health check failed after initialization');
      }
      
      return this.dataSource;
    } catch (error) {
      console.error('Failed to initialize test database:', error);
      throw error;
    }
  }

  async setupSchema(): Promise<void> {
    if (this.isSetup || !this.dataSource) {
      return;
    }

    try {
      // Wait for Docker container to be ready
      await this.waitForDatabaseReady();
      
      // Drop and recreate schema only once for the entire test suite
      await this.dataSource.dropDatabase();
      await this.dataSource.synchronize(true);
      
      // Enhanced wait time for Docker environment schema synchronization
      const isDockerEnv = process.env.NODE_ENV === 'test' || 
                         process.env.DOCKER_ENV === 'true' || 
                         process.env.CONTAINER_ENV === 'true';
      
      const waitTime = isDockerEnv ? 4000 : 2000; // Extended wait for Docker
      console.log(`⏳ Waiting ${waitTime}ms for schema synchronization (Docker: ${isDockerEnv})...`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
      
      // Create indexes for better test performance (after synchronize)
      const queryRunner = this.dataSource.createQueryRunner();
      try {
        // Verify tables exist before creating indexes
        const userTableExists = await queryRunner.query(`
          SELECT EXISTS (
            SELECT FROM information_schema.tables 
            WHERE table_schema = 'public' 
            AND table_name IN ('user', 'users')
          );
        `);
        
        if (userTableExists[0]?.exists) {
          // Use regular CREATE INDEX (not CONCURRENTLY) for tests
          // Handle both singular and plural table names
          await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_user_email ON "user" (email);').catch(() => 
            queryRunner.query('CREATE INDEX IF NOT EXISTS idx_users_email ON "users" (email);'));
          await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_case_customer ON "case" (customer_id);').catch(() => 
            queryRunner.query('CREATE INDEX IF NOT EXISTS idx_cases_customer ON "cases" (customer_id);'));
          await queryRunner.query('CREATE INDEX IF NOT EXISTS idx_document_case ON document (case_id);').catch(() => 
            queryRunner.query('CREATE INDEX IF NOT EXISTS idx_documents_case ON documents (case_id);'));
          console.log('Test database indexes created successfully');
        } else {
          console.warn('User/Users table not found, skipping index creation');
        }
      } catch (indexError: any) {
        console.warn('Index creation failed (non-critical):', indexError.message);
      } finally {
        await queryRunner.release();
      }
      
      this.isSetup = true;
      console.log('Test database schema setup completed successfully');
    } catch (error) {
      console.error('Error setting up test schema:', error);
      throw error;
    }
  }

  async createTransaction(): Promise<QueryRunner> {
    if (!this.dataSource) {
      throw new Error('Database not initialized');
    }

    // Check for excessive concurrent transactions (prevent resource exhaustion)
    if (this.queryRunners.size >= 10) {
      console.warn(`High number of concurrent transactions: ${this.queryRunners.size}`);
      // Clean up any stale query runners
      await this.cleanupStaleQueryRunners();
    }

    const queryRunner = this.dataSource.createQueryRunner();
    
    try {
      const startTime = Date.now();
      await queryRunner.connect();
      
      // Check connection time
      const connectTime = Date.now() - startTime;
      if (connectTime > 5000) {
        console.warn(`Slow database connection: ${connectTime}ms`);
      }
      
      await queryRunner.startTransaction();
      
      // Track query runners for cleanup with timestamp
      this.queryRunners.add(queryRunner);
      this.queryRunnerMetadata.set(queryRunner, {
        createdAt: Date.now(),
        testName: process.env.JEST_CURRENT_TEST || 'unknown'
      });
      
      return queryRunner;
    } catch (error: any) {
      // Cleanup on failure
      try {
        await queryRunner.release();
      } catch (releaseError) {
        console.warn('Failed to release query runner after connection error');
      }
      throw new Error(`Failed to create transaction: ${error.message}`);
    }
  }

  async rollbackTransaction(queryRunner: QueryRunner): Promise<void> {
    try {
      // Enhanced error handling with transaction state check
      if (queryRunner.isTransactionActive) {
        const startTime = Date.now();
        await queryRunner.rollbackTransaction();
        const rollbackTime = Date.now() - startTime;
        
        // Log slow rollbacks (target: <500ms)
        if (rollbackTime > 500) {
          console.warn(`Slow transaction rollback detected: ${rollbackTime}ms`);
        }
      }
      
      // Check for potential deadlock or long-running transaction issues
      if (queryRunner.isReleased) {
        console.warn('Attempting to rollback already released query runner');
        return;
      }
      
    } catch (error: any) {
      // Enhanced error logging with context
      console.warn('Error rolling back transaction:', {
        message: error.message,
        code: error.code,
        isTransactionActive: queryRunner.isTransactionActive,
        isReleased: queryRunner.isReleased
      });
      
      // Try to force release if rollback failed
      try {
        if (!queryRunner.isReleased) {
          await queryRunner.release();
        }
      } catch (releaseError: any) {
        console.error('Failed to release query runner after rollback error:', releaseError.message);
      }
    } finally {
      this.queryRunners.delete(queryRunner);
      this.queryRunnerMetadata.delete(queryRunner);
    }
  }

  async cleanup(): Promise<void> {
    try {
      // Clean up all active query runners
      const queryRunnersArray = Array.from(this.queryRunners);
      for (const queryRunner of queryRunnersArray) {
        await this.rollbackTransaction(queryRunner);
      }
      this.queryRunners.clear();
      this.queryRunnerMetadata.clear();

      // Clear all data but keep schema
      if (this.dataSource && this.dataSource.isInitialized) {
        const entities = this.dataSource.entityMetadatas;
        
        // Disable foreign key constraints temporarily for fast cleanup
        await this.dataSource.query('SET session_replication_role = replica;');
        
        // Clear tables in reverse dependency order to handle foreign keys properly
        const tableNames = entities
          .sort((a, b) => {
            // Sort by dependency order - dependent tables first
            const dependentTables = ['review_task', 'annotation', 'document', 'task', 'case', 'customer_profile'];
            const aIndex = dependentTables.indexOf(a.tableName);
            const bIndex = dependentTables.indexOf(b.tableName);
            return aIndex - bIndex;
          })
          .map(entity => `"${entity.tableName}"`);
          
        if (tableNames.length > 0) {
          await this.dataSource.query(`TRUNCATE ${tableNames.join(', ')} RESTART IDENTITY CASCADE`);
        }
        
        // Re-enable foreign key constraints
        await this.dataSource.query('SET session_replication_role = DEFAULT;');
        
        console.log('Test database cleaned successfully');
      }
    } catch (error) {
      console.error('Error cleaning test database:', error);
      throw error;
    }
  }

  async destroy(): Promise<void> {
    try {
      // Clean up all query runners first
      const queryRunnersArray = Array.from(this.queryRunners);
      for (const queryRunner of queryRunnersArray) {
        await this.rollbackTransaction(queryRunner);
      }
      this.queryRunners.clear();
      this.queryRunnerMetadata.clear();

      if (this.dataSource && this.dataSource.isInitialized) {
        await this.dataSource.destroy();
        console.log('Test database connection destroyed');
      }
    } catch (error) {
      console.error('Error destroying test database:', error);
    } finally {
      this.dataSource = null;
      this.isSetup = false;
    }
  }

  getDataSource(): DataSource | null {
    return this.dataSource;
  }

  isInitialized(): boolean {
    return this.dataSource ? this.dataSource.isInitialized : false;
  }

  /**
   * Enhanced database connection health check for Docker environments
   * Checks connection pool status, query response time, and transaction lock status
   * Includes Docker-specific container health validation
   */
  async dbHealthCheck(): Promise<boolean> {
    try {
      if (!this.dataSource || !this.dataSource.isInitialized) {
        console.warn('Database health check failed: DataSource not initialized');
        return false;
      }

      const startTime = Date.now();
      
      // Enhanced Docker environment detection
      const isDockerEnv = process.env.NODE_ENV === 'test' || 
                         process.env.DOCKER_ENV === 'true' || 
                         process.env.CONTAINER_ENV === 'true';
      
      // Test basic connectivity with a simple query and Docker-aware error handling
      const result = await this.dataSource.query('SELECT 1 as health_check, version() as pg_version');
      const responseTime = Date.now() - startTime;
      
      // Docker environments have more lenient response time requirements
      const responseTimeLimit = isDockerEnv ? 2000 : 1000;
      
      if (responseTime > responseTimeLimit) {
        console.warn(`Database health check: Slow query response time: ${responseTime}ms (Docker: ${isDockerEnv}, Limit: ${responseTimeLimit}ms)`);
        if (isDockerEnv && responseTime < 5000) {
          // Allow slower responses in Docker but warn about performance
          console.warn('Docker environment detected - allowing slower response but monitoring performance');
        } else {
          return false;
        }
      }
      
      // Verify the query result
      if (!result || result.length === 0 || result[0].health_check !== 1) {
        console.warn('Database health check failed: Invalid query result');
        return false;
      }
      
      // Check connection pool status
      const driver = this.dataSource.driver as any;
      if (driver.master && driver.master.pool) {
        const pool = driver.master.pool;
        const poolInfo = {
          totalCount: pool.totalCount || 0,
          idleCount: pool.idleCount || 0,
          waitingCount: pool.waitingCount || 0
        };
        
        // Warn if pool is exhausted
        if (poolInfo.waitingCount > 5) {
          console.warn(`Database health check warning: High waiting connection count: ${poolInfo.waitingCount}`);
        }
        
        console.log('Database health check passed:', {
          responseTime: `${responseTime}ms`,
          dockerEnvironment: isDockerEnv,
          postgresVersion: result[0]?.pg_version ? result[0].pg_version.split(' ')[1] : 'unknown',
          poolStatus: poolInfo
        });
      }
      
      // Check for excessive active transactions
      const activeTransactions = this.queryRunners.size;
      if (activeTransactions > 5) {
        console.warn(`Database health check warning: High active transaction count: ${activeTransactions}`);
      }
      
      return true;
      
    } catch (error: any) {
      console.error('Database health check failed:', {
        message: error.message,
        code: error.code,
        detail: error.detail
      });
      return false;
    }
  }

  /**
   * Wait for database container to be ready (Enhanced for Docker environment)
   * Includes container startup detection and connection retry logic
   */
  private async waitForDatabaseReady(maxAttempts: number = 30): Promise<void> {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        if (this.dataSource?.isInitialized) {
          // Enhanced readiness check with container status validation
          const result = await this.dataSource.query('SELECT 1 as ready, pg_is_in_recovery() as in_recovery');
          if (result && result[0]?.ready === 1) {
            if (result[0]?.in_recovery === false) {
              console.log(`✅ Database ready after ${attempt} attempts - Primary database mode confirmed`);
              return;
            } else {
              console.log(`⚠️  Database in recovery mode, attempt ${attempt}/${maxAttempts} - waiting for primary mode`);
            }
          }
        }
      } catch (error) {
        console.log(`Database not ready, attempt ${attempt}/${maxAttempts}`);
      }
      
      if (attempt < maxAttempts) {
        // Progressive delay - longer waits for later attempts to handle slow Docker startup
        const delay = attempt <= 10 ? 2000 : 3000;
        console.log(`⏳ Waiting ${delay}ms before next attempt...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    
    throw new Error(`Database not ready after ${maxAttempts} attempts`);
  }

  /**
   * Clean up stale query runners that might be left hanging
   * Helps prevent connection pool exhaustion
   */
  private async cleanupStaleQueryRunners(): Promise<void> {
    const staleThreshold = 60000; // Increased to 60 seconds for Docker
    const currentTime = Date.now();
    const staleRunners: QueryRunner[] = [];
    
    // Identify stale query runners
    const queryRunnersArray = Array.from(this.queryRunners);
    for (const queryRunner of queryRunnersArray) {
      const metadata = this.queryRunnerMetadata.get(queryRunner);
      if (metadata && (currentTime - metadata.createdAt) > staleThreshold) {
        staleRunners.push(queryRunner);
      }
    }
    
    // Clean up stale runners
    for (const staleRunner of staleRunners) {
      try {
        console.warn('Cleaning up stale query runner');
        await this.rollbackTransaction(staleRunner);
      } catch (error) {
        console.error('Failed to cleanup stale query runner:', error);
      }
    }
  }
}

// Export singleton instance and helper functions
export const testDb = TestDatabaseManager.getInstance();

// Export with both names for backward compatibility during transition
// This resolves the import inconsistency issue mentioned in task 1.2.1
export const testDatabase = testDb;

// Legacy export aliases for existing code
export { testDb as default };

// Helper function for creating isolated test transactions with enhanced error handling
export const withTransaction = async <T>(
  testFn: (queryRunner: QueryRunner) => Promise<T>
): Promise<T> => {
  // Perform health check before creating transaction
  const isHealthy = await testDb.dbHealthCheck();
  if (!isHealthy) {
    throw new Error('Database health check failed. Cannot create transaction.');
  }

  const queryRunner = await testDb.createTransaction();
  const startTime = Date.now();
  
  try {
    const result = await testFn(queryRunner);
    const executionTime = Date.now() - startTime;
    
    // Log slow transactions
    if (executionTime > 5000) {
      console.warn(`Slow transaction detected: ${executionTime}ms`);
    }
    
    return result;
  } catch (error: any) {
    // Enhanced error context for debugging
    const executionTime = Date.now() - startTime;
    console.error('Transaction failed:', {
      error: error.message,
      executionTime: `${executionTime}ms`,
      testName: process.env.JEST_CURRENT_TEST || 'unknown'
    });
    throw error;
  } finally {
    await testDb.rollbackTransaction(queryRunner);
  }
};

// Helper function for creating test data within a transaction with validation
export const createTestData = async <T extends object>(
  entity: new () => T,
  data: Partial<T>,
  queryRunner: QueryRunner
): Promise<T> => {
  try {
    if (!queryRunner.isTransactionActive) {
      throw new Error('Cannot create test data: Transaction is not active');
    }
    
    const repository = queryRunner.manager.getRepository(entity);
    const instance = repository.create(data as any);
    
    // Enhanced validation and error handling
    if (!instance) {
      throw new Error(`Failed to create instance of ${entity.name}`);
    }
    
    const result = await repository.save(instance) as T;
    
    if (!result) {
      throw new Error(`Failed to save instance of ${entity.name}`);
    }
    
    return result;
  } catch (error: any) {
    console.error('Failed to create test data:', {
      entity: entity.name,
      error: error.message,
      code: error.code,
      isTransactionActive: queryRunner.isTransactionActive
    });
    throw error;
  }
};

// Export the DataSource for backward compatibility
export const getTestDataSource = (): DataSource => {
  const dataSource = testDb.getDataSource();
  if (!dataSource) {
    throw new Error('Test database not initialized. Call testDb.initialize() first.');
  }
  return dataSource;
};

/**
 * Wait for database container to be ready (Docker environment)
 */
const waitForDatabaseReady = async (maxAttempts: number = 30): Promise<void> => {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const dataSource = testDb.getDataSource();
      if (dataSource?.isInitialized) {
        const result = await dataSource.query('SELECT 1 as ready');
        if (result && result[0]?.ready === 1) {
          console.log(`Database ready after ${attempt} attempts`);
          return;
        }
      }
    } catch (error) {
      console.log(`Database not ready, attempt ${attempt}/${maxAttempts}`);
    }
    
    if (attempt < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, 2000)); // Wait 2 seconds
    }
  }
  
  throw new Error(`Database not ready after ${maxAttempts} attempts`);
};

/**
 * Database health check function - exported for standalone use
 * Checks connection pool status, query response time, and transaction lock status
 * @returns Promise<boolean> - true if database is healthy, false otherwise
 */
export const dbHealthCheck = async (): Promise<boolean> => {
  return await testDb.dbHealthCheck();
};

/**
 * Get current database connection statistics
 * @returns Object with connection pool and transaction statistics
 */
export const getConnectionStats = () => {
  const dataSource = testDb.getDataSource();
  if (!dataSource || !dataSource.isInitialized) {
    return {
      initialized: false,
      activeTransactions: 0,
      poolStatus: null
    };
  }

  const activeTransactions = (testDb as any).queryRunners?.size || 0;
  const driver = dataSource.driver as any;
  let poolStatus = null;
  
  if (driver.master && driver.master.pool) {
    const pool = driver.master.pool;
    poolStatus = {
      totalCount: pool.totalCount || 0,
      idleCount: pool.idleCount || 0,
      waitingCount: pool.waitingCount || 0
    };
  }

  return {
    initialized: true,
    activeTransactions,
    poolStatus
  };
};

// Helper functions for backward compatibility with AI tests
export const setupTestDatabase = async (): Promise<void> => {
  await testDb.initialize();
  await testDb.setupSchema();
};

export const cleanupTestDatabase = async (): Promise<void> => {
  await testDb.cleanup();
  await testDb.destroy();
};

export const createUser = async (userData: any): Promise<any> => {
  return await withTransaction(async (queryRunner) => {
    return await createTestData(User, userData, queryRunner);
  });
};

export const createCase = async (caseData: any): Promise<any> => {
  return await withTransaction(async (queryRunner) => {
    return await createTestData(Case, caseData, queryRunner);
  });
};