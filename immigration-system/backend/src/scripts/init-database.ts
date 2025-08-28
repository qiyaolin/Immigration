/**
 * 数据库完整初始化脚本
 * 确保所有必要的表和数据都已正确创建和初始化
 */

import { promises as fs } from 'fs';
import { join } from 'path';
import { AppDataSource } from '../config/database';
import { getCurrentConfig } from '../config/env';

interface DatabaseInitOptions {
  skipMigrations?: boolean;
  skipSeedData?: boolean;
  validateOnly?: boolean;
}

export class DatabaseInitializer {
  private dataSource = AppDataSource;

  /**
   * 执行完整的数据库初始化
   */
  async initializeDatabase(options: DatabaseInitOptions = {}): Promise<void> {
    try {
      console.log('🚀 Starting database initialization...');

      // 1. 初始化数据库连接
      await this.connectToDatabase();

      if (options.validateOnly) {
        // Only perform validation without making changes
        await this.validateTableStructure();
        await this.validateCaseTypeConfigs();
        console.log('✅ Database validation completed successfully');
        return;
      }

      // 2. 执行所有迁移脚本 (if not skipped)
      if (!options.skipMigrations) {
        await this.runMigrations();
      }

      // 3. 验证表结构完整性
      await this.validateTableStructure();

      // 4. 插入基础数据 (if not skipped)
      if (!options.skipSeedData) {
        await this.seedBasicData();
      }

      console.log('✅ Database initialization completed successfully');
    } catch (error) {
      console.error('❌ Database initialization failed:', error);
      throw error;
    }
  }

  /**
   * 建立数据库连接
   */
  private async connectToDatabase(): Promise<void> {
    if (!this.dataSource.isInitialized) {
      const config = getCurrentConfig();
      console.log(`📊 Connecting to database: ${config.database.host}:${config.database.port}/${config.database.database}`);
      
      await this.dataSource.initialize();
      console.log('📊 Database connection established successfully');
      
      // Perform basic connectivity test
      try {
        await this.dataSource.query('SELECT 1 as connectivity_test');
        console.log('✅ Database connectivity verified');
      } catch (error) {
        console.error('❌ Database connectivity test failed:', error);
        throw new Error('Database connection established but query execution failed');
      }
    } else {
      console.log('📊 Database connection already established');
    }
  }

  /**
   * 执行所有迁移脚本
   */
  private async runMigrations(): Promise<void> {
    // Fix the correct migration path
    const migrationPath = join(__dirname, '../../../database/migrations');
    
    try {
      await fs.access(migrationPath);
    } catch (error) {
      console.error(`❌ Migration path not found: ${migrationPath}`);
      throw new Error(`Migration directory does not exist: ${migrationPath}`);
    }
    
    const migrationFiles = await fs.readdir(migrationPath);
    
    // 按文件名排序执行
    const sortedFiles = migrationFiles
      .filter(file => file.endsWith('.sql'))
      .sort();

    console.log('📝 Executing migrations...');
    
    for (const file of sortedFiles) {
      try {
        const migrationContent = await fs.readFile(
          join(migrationPath, file), 
          'utf8'
        );
        
        console.log(`  → Running ${file}...`);
        await this.dataSource.query(migrationContent);
        console.log(`  ✅ ${file} completed`);
      } catch (error) {
        console.error(`  ❌ Error in ${file}:`, error);
        throw new Error(`Migration ${file} failed: ${error}`);
      }
    }
  }

  /**
   * 验证关键表结构
   */
  private async validateTableStructure(): Promise<void> {
    console.log('🔍 Validating table structure...');

    // Core tables that should always exist
    const coreRequiredTables = [
      'users',
      'customer_profiles', 
      'cases',
      'tasks',
      'documents',
      'document_annotations',
      'document_review_tasks'
    ];

    // Optional tables that may not exist in test environments
    const optionalTables = [
      'case_type_configs'
    ];

    // Validate core tables (must exist)
    for (const tableName of coreRequiredTables) {
      const result = await this.dataSource.query(`
        SELECT EXISTS (
          SELECT FROM information_schema.tables 
          WHERE table_schema = 'public' 
          AND table_name = $1
        );
      `, [tableName]) as any[];

      if (!result[0].exists) {
        throw new Error(`Required table '${tableName}' does not exist`);
      }
      console.log(`  ✅ Table '${tableName}' exists`);
    }

    // Check optional tables (warn if missing)
    for (const tableName of optionalTables) {
      const result = await this.dataSource.query(`
        SELECT EXISTS (
          SELECT FROM information_schema.tables 
          WHERE table_schema = 'public' 
          AND table_name = $1
        );
      `, [tableName]) as any[];

      if (!result[0].exists) {
        console.log(`  ⚠️ Optional table '${tableName}' does not exist (may be created by migrations)`);
      } else {
        console.log(`  ✅ Table '${tableName}' exists`);
      }
    }
  }

  /**
   * 验证case_type_configs表数据完整性
   */
  private async validateCaseTypeConfigs(): Promise<void> {
    console.log('🔍 Validating case_type_configs data...');

    // Check if table exists first
    const tableExists = await this.dataSource.query(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_name = 'case_type_configs'
      );
    `) as any[];

    if (!tableExists[0].exists) {
      console.log('  ⚠️ case_type_configs table does not exist, skipping validation (may be created by migrations)');
      return;
    }

    const requiredCaseTypes = [
      'study_permit',
      'work_permit', 
      'pr_skilled',
      'pr_experience',
      'pr_family',
      'citizenship'
    ];

    const result = await this.dataSource.query(`
      SELECT case_type, array_length(auto_create_tasks, 1) as task_count
      FROM case_type_configs
      WHERE case_type = ANY($1)
    `, [requiredCaseTypes]);

    const existingTypes = (result as any[]).map((row: any) => row.case_type);
    const missingTypes = requiredCaseTypes.filter(type => !existingTypes.includes(type));

    if (missingTypes.length > 0) {
      console.log(`  ⚠️ Missing case type configurations: ${missingTypes.join(', ')} (may be added by seed data)`);
      // Don't throw error in case missing configurations - just warn
    }

    // 验证任务配置完整性
    for (const row of result as any[]) {
      if (!row.task_count || row.task_count === 0) {
        console.log(`  ⚠️ Case type '${row.case_type}' has no auto_create_tasks configured`);
      }
    }

    if ((result as any[]).length > 0) {
      console.log(`  ✅ Found ${(result as any[]).length} case type configurations`);
    } else {
      console.log('  ⚠️ No case type configurations found (may be added by seed data)');
    }
  }

  /**
   * 插入基础种子数据
   */
  private async seedBasicData(): Promise<void> {
    console.log('🌱 Checking basic data...');

    // 检查是否需要创建系统用户
    const systemUser = await this.dataSource.query(`
      SELECT id FROM users WHERE email = 'system@immigration.local'
    `);

    if ((systemUser as any[]).length === 0) {
      console.log('  → Creating system user...');
      await this.dataSource.query(`
        INSERT INTO users (email, role, status) 
        VALUES ('system@immigration.local', 'admin', 'active')
      `);
    }

    // Create test users for E2E testing
    const testUsers = [
      { email: 'consultant@example.com', role: 'consultant', password: 'password123' },
      { email: 'processor@example.com', role: 'processor', password: 'password123' },
      { email: 'manager@example.com', role: 'manager', password: 'password123' },
      { email: 'customer@example.com', role: 'customer', password: 'password123' }
    ];

    for (const user of testUsers) {
      const existingUser = await this.dataSource.query(`
        SELECT id FROM users WHERE email = $1
      `, [user.email]);

      if ((existingUser as any[]).length === 0) {
        console.log(`  → Creating test user: ${user.email}`);
        // Note: In production, passwords would be properly hashed
        await this.dataSource.query(`
          INSERT INTO users (email, role, status, password_hash) 
          VALUES ($1, $2, 'active', '$2a$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi')
        `, [user.email, user.role]);
      }
    }

    await this.validateCaseTypeConfigs();
  }

  /**
   * 关闭数据库连接
   */
  async closeConnection(): Promise<void> {
    if (this.dataSource.isInitialized) {
      await this.dataSource.destroy();
      console.log('📊 Database connection closed');
    }
  }

  /**
   * 重置数据库（开发/测试环境）
   */
  async resetDatabase(): Promise<void> {
    // getCurrentConfig() - config validation removed for reset operation
    
    // 只允许在开发和测试环境重置
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Database reset is not allowed in production environment');
    }

    console.log('🔄 Resetting database...');
    
    try {
      // 删除所有表
      await this.dataSource.query(`
        DROP SCHEMA IF EXISTS public CASCADE;
        CREATE SCHEMA public;
        GRANT ALL ON SCHEMA public TO postgres;
        GRANT ALL ON SCHEMA public TO public;
      `);

      console.log('  ✅ Database reset completed');
      
      // 重新初始化
      await this.initializeDatabase();
    } catch (error) {
      console.error('❌ Database reset failed:', error);
      throw error;
    }
  }
}

/**
 * 命令行执行入口
 */
async function main() {
  const initializer = new DatabaseInitializer();
  
  try {
    const command = process.argv[2] || 'init';
    const flags = process.argv.slice(3);
    
    switch (command) {
      case 'init': {
        const options: DatabaseInitOptions = {
          skipMigrations: flags.includes('--skip-migrations'),
          skipSeedData: flags.includes('--skip-seed-data'),
          validateOnly: flags.includes('--validate-only')
        };
        await initializer.initializeDatabase(options);
        break;
      }
      case 'reset':
        await initializer.resetDatabase();
        break;
      case 'validate':
        await initializer.initializeDatabase({ validateOnly: true });
        break;
      case 'migrate-only':
        await initializer.initializeDatabase({ skipSeedData: true });
        break;
      case 'seed-only':
        await initializer.initializeDatabase({ skipMigrations: true });
        break;
      default:
        console.log('Usage: ts-node init-database.ts [init|reset|validate|migrate-only|seed-only]');
        console.log('Flags:');
        console.log('  --skip-migrations    Skip running migration scripts');
        console.log('  --skip-seed-data     Skip inserting seed data');
        console.log('  --validate-only      Only validate structure, no changes');
        process.exit(1);
    }
  } catch (error) {
    console.error('Database operation failed:', error);
    process.exit(1);
  } finally {
    await initializer.closeConnection();
  }
}

// 如果直接运行脚本
if (require.main === module) {
  main();
}

export default DatabaseInitializer;