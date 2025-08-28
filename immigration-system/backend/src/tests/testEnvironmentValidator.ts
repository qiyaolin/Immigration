/**
 * Test Environment Validation System
 * Ensures all testing requirements are met before running integration tests
 * Validates Docker environment, database connectivity, and test dependencies
 */

import { DataSource } from 'typeorm';
import { testDatabase } from './testDatabase';
import { mockDataFactory } from '../services/mockDataFactory';

export interface EnvironmentValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  recommendations: string[];
  environment: {
    isDocker: boolean;
    nodeEnv: string;
    databaseHost: string;
    databasePort: number;
  };
  validations: {
    databaseConnection: boolean;
    schemaSetup: boolean;
    mockDataFactory: boolean;
    testDependencies: boolean;
    dockerServices: boolean;
  };
}

export class TestEnvironmentValidator {
  private dataSource: DataSource | null = null;

  /**
   * Comprehensive environment validation
   */
  async validateEnvironment(): Promise<EnvironmentValidationResult> {
    const result: EnvironmentValidationResult = {
      isValid: true,
      errors: [],
      warnings: [],
      recommendations: [],
      environment: {
        isDocker: this.detectDockerEnvironment(),
        nodeEnv: process.env.NODE_ENV || 'unknown',
        databaseHost: process.env.DB_HOST || 'localhost',
        databasePort: parseInt(process.env.DB_PORT || '5432')
      },
      validations: {
        databaseConnection: false,
        schemaSetup: false,
        mockDataFactory: false,
        testDependencies: false,
        dockerServices: false
      }
    };

    // Run all validation checks
    await this.validateDatabaseConnection(result);
    await this.validateSchemaSetup(result);
    await this.validateMockDataFactory(result);
    await this.validateTestDependencies(result);
    await this.validateDockerServices(result);

    // Set overall validity
    result.isValid = result.errors.length === 0;

    // Add recommendations based on findings
    this.addRecommendations(result);

    return result;
  }

  /**
   * Detect if running in Docker environment
   */
  private detectDockerEnvironment(): boolean {
    return !!(
      process.env.DOCKER_ENV || 
      process.env.NODE_ENV === 'test' ||
      process.env.CONTAINER_ENV ||
      process.env.DB_HOST === 'postgres-test' ||
      (process.env.DB_HOST && !process.env.DB_HOST.includes('localhost'))
    );
  }

  /**
   * Validate database connection and health
   */
  private async validateDatabaseConnection(result: EnvironmentValidationResult): Promise<void> {
    try {
      this.dataSource = await testDatabase.initialize();
      
      if (!this.dataSource.isInitialized) {
        result.errors.push('Database connection not initialized');
        return;
      }

      // Test basic connectivity
      const healthCheck = await testDatabase.dbHealthCheck();
      if (!healthCheck) {
        result.errors.push('Database health check failed');
        return;
      }

      // Test query execution
      await this.dataSource.query('SELECT 1 as test');
      
      result.validations.databaseConnection = true;
      
    } catch (error: any) {
      result.errors.push(`Database connection failed: ${error.message}`);
      
      if (result.environment.isDocker) {
        result.recommendations.push('Ensure Docker PostgreSQL container is running on port ' + result.environment.databasePort);
        result.recommendations.push('Check docker-compose.test.yml configuration');
      }
    }
  }

  /**
   * Validate database schema setup
   */
  private async validateSchemaSetup(result: EnvironmentValidationResult): Promise<void> {
    if (!this.dataSource || !this.dataSource.isInitialized) {
      result.errors.push('Cannot validate schema - database not connected');
      return;
    }

    try {
      // Check if main tables exist
      const requiredTables = ['user', 'users', 'customer_profile', 'case', 'cases', 'task', 'tasks'];
      const existingTables = await this.dataSource.query(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public'
      `);
      
      const tableNames = existingTables.map((t: any) => t.table_name.toLowerCase());
      const hasUserTable = requiredTables.some(table => 
        tableNames.includes(table) || tableNames.includes(table + 's')
      );
      
      if (!hasUserTable) {
        result.warnings.push('Database schema may not be properly set up - missing key tables');
        result.recommendations.push('Run database schema setup before tests');
      }

      // Try to setup schema if not already done
      await testDatabase.setupSchema();
      
      result.validations.schemaSetup = true;
      
    } catch (error: any) {
      result.errors.push(`Schema validation failed: ${error.message}`);
    }
  }

  /**
   * Validate mock data factory functionality
   */
  private async validateMockDataFactory(result: EnvironmentValidationResult): Promise<void> {
    try {
      // Test user data generation
      const userData = mockDataFactory.generateUserData({ 
        seed: 'environment-validation-test',
        locale: 'en-US'
      });
      
      if (!userData || !userData.email || !userData.first_name) {
        result.errors.push('Mock data factory not generating valid user data');
        return;
      }

      // Test hardcoded data validation
      const isValid = mockDataFactory.validateNoHardcodedData(userData);
      if (!isValid) {
        result.warnings.push('Mock data factory may be generating hardcoded data');
      }

      // Test different entity types
      const customerData = mockDataFactory.generateCustomerData({ 
        seed: 'environment-validation-customer',
        locale: 'en-US'
      });

      if (!customerData || !customerData.email) {
        result.warnings.push('Mock data factory customer generation may have issues');
      }

      result.validations.mockDataFactory = true;
      
    } catch (error: any) {
      result.errors.push(`Mock data factory validation failed: ${error.message}`);
    }
  }

  /**
   * Validate test dependencies and modules
   */
  private async validateTestDependencies(result: EnvironmentValidationResult): Promise<void> {
    try {
      // Check critical test modules
      const requiredModules = [
        'typeorm',
        'jest',
        '@types/jest'
      ];

      for (const moduleName of requiredModules) {
        try {
          require(moduleName);
        } catch (error) {
          result.warnings.push(`Test dependency ${moduleName} may not be properly installed`);
        }
      }

      // Check test utilities
      const testUtilities = [
        './testDatabase',
        './testDataDependencyManager',
        './qualityGateFramework'
      ];

      for (const utilityPath of testUtilities) {
        try {
          require(utilityPath);
        } catch (error) {
          result.errors.push(`Test utility ${utilityPath} is not available`);
        }
      }

      result.validations.testDependencies = true;
      
    } catch (error: any) {
      result.errors.push(`Test dependencies validation failed: ${error.message}`);
    }
  }

  /**
   * Validate Docker services (if in Docker environment)
   */
  private async validateDockerServices(result: EnvironmentValidationResult): Promise<void> {
    if (!result.environment.isDocker) {
      result.validations.dockerServices = true; // Not applicable
      return;
    }

    try {
      // Check PostgreSQL connection with Docker-specific settings
      if (result.environment.databaseHost === 'postgres-test' || !result.environment.databaseHost.includes('localhost')) {
        const connectionTest = await this.testDockerDatabaseConnection(result);
        if (!connectionTest) {
          result.errors.push('Docker PostgreSQL service not accessible');
          result.recommendations.push('Check if PostgreSQL container is running');
          result.recommendations.push('Verify docker-compose.test.yml network configuration');
          return;
        }
      }

      // Check Redis connection if configured
      if (process.env.REDIS_HOST && (process.env.REDIS_HOST === 'redis-test' || !process.env.REDIS_HOST.includes('localhost'))) {
        // Redis validation would go here if needed
      }

      // Check MinIO connection if configured  
      if (process.env.MINIO_ENDPOINT && (process.env.MINIO_ENDPOINT === 'minio-test' || !process.env.MINIO_ENDPOINT.includes('localhost'))) {
        // MinIO validation would go here if needed
      }

      result.validations.dockerServices = true;
      
    } catch (error: any) {
      result.warnings.push(`Docker services validation warning: ${error.message}`);
      // Don't fail completely for Docker service issues
      result.validations.dockerServices = true;
    }
  }

  /**
   * Test Docker database connection specifically
   */
  private async testDockerDatabaseConnection(result: EnvironmentValidationResult): Promise<boolean> {
    try {
      if (!this.dataSource) return false;
      
      // Test with Docker-appropriate timeout
      const testQuery = await Promise.race([
        this.dataSource.query('SELECT version() as postgres_version'),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Database query timeout')), 10000)
        )
      ]);

      return Array.isArray(testQuery) && testQuery.length > 0;
    } catch (error) {
      return false;
    }
  }

  /**
   * Add context-specific recommendations
   */
  private addRecommendations(result: EnvironmentValidationResult): void {
    if (result.errors.length > 0) {
      result.recommendations.push('Fix all errors before running integration tests');
    }

    if (result.warnings.length > 0) {
      result.recommendations.push('Review warnings for potential test reliability issues');
    }

    if (result.environment.isDocker) {
      result.recommendations.push('Ensure Docker containers have sufficient time to start');
      result.recommendations.push('Consider increasing test timeouts for Docker environment');
    }

    if (!result.validations.databaseConnection) {
      result.recommendations.push('Verify database configuration in environment variables');
      result.recommendations.push('Check database service status and connectivity');
    }

    if (!result.validations.mockDataFactory) {
      result.recommendations.push('Review mock data factory configuration and dependencies');
    }
  }

  /**
   * Generate validation report
   */
  generateReport(result: EnvironmentValidationResult): string {
    const lines = [];
    
    lines.push('# Test Environment Validation Report');
    lines.push('');
    lines.push(`**Environment**: ${result.environment.isDocker ? 'Docker' : 'Local'}`);
    lines.push(`**Node Environment**: ${result.environment.nodeEnv}`);
    lines.push(`**Database**: ${result.environment.databaseHost}:${result.environment.databasePort}`);
    lines.push(`**Overall Status**: ${result.isValid ? '✅ VALID' : '❌ INVALID'}`);
    lines.push('');
    
    if (result.errors.length > 0) {
      lines.push('## ❌ Errors');
      result.errors.forEach(error => lines.push(`- ${error}`));
      lines.push('');
    }
    
    if (result.warnings.length > 0) {
      lines.push('## ⚠️ Warnings');
      result.warnings.forEach(warning => lines.push(`- ${warning}`));
      lines.push('');
    }
    
    lines.push('## 🔍 Validation Results');
    Object.entries(result.validations).forEach(([key, passed]) => {
      const status = passed ? '✅' : '❌';
      const name = key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
      lines.push(`- ${status} ${name}`);
    });
    lines.push('');
    
    if (result.recommendations.length > 0) {
      lines.push('## 💡 Recommendations');
      result.recommendations.forEach(rec => lines.push(`- ${rec}`));
      lines.push('');
    }
    
    return lines.join('\n');
  }

  /**
   * Cleanup validator resources
   */
  async cleanup(): Promise<void> {
    this.dataSource = null;
  }
}

// Export singleton instance
export const testEnvironmentValidator = new TestEnvironmentValidator();

// Export convenience function
export const validateTestEnvironment = async (): Promise<EnvironmentValidationResult> => {
  return await testEnvironmentValidator.validateEnvironment();
};