import { DataSource, Repository, ObjectLiteral, QueryRunner, SelectQueryBuilder, EntityTarget } from 'typeorm';
import { getCurrentConfig } from './env';
import { User } from '../models/User';
import { CustomerProfile } from '../models/CustomerProfile';
import { Case } from '../models/Case';
import { Task } from '../models/Task';
import { Document } from '../models/Document';
import { Annotation } from '../models/Annotation';
import { ReviewTask } from '../models/ReviewTask';
import { Form } from '../models/Form';
import { AuditLog } from '../models/AuditLog';

// Create a lazy-initialized DataSource that uses current environment configuration
let _dataSource: DataSource | null = null;

// Define the type for our lazy DataSource wrapper
interface AppDataSourceType {
  readonly dataSource: DataSource;
  readonly isInitialized: boolean;
  initialize(): Promise<DataSource>;
  destroy(): Promise<void>;
  query(query: string, parameters?: unknown[]): Promise<unknown>;
  createQueryRunner(): QueryRunner;
  getRepository<Entity extends ObjectLiteral>(entity: new () => Entity): Repository<Entity>;
  createQueryBuilder<Entity extends ObjectLiteral>(entity: EntityTarget<Entity>, alias: string): SelectQueryBuilder<Entity>;
  transaction<T>(runInTransaction: (manager: any) => Promise<T>): Promise<T>;
  readonly manager: unknown;
}

export const AppDataSource: AppDataSourceType = {
  get dataSource(): DataSource {
    if (!_dataSource) {
      const config = getCurrentConfig();
      _dataSource = new DataSource({
        type: 'postgres',
        host: config.database.host,
        port: config.database.port,
        username: config.database.username,
        password: config.database.password,
        database: config.database.database,
        ssl: config.database.ssl,
        logging: config.database.logging,
        synchronize: config.database.synchronize,
        dropSchema: config.database.dropSchema,
        extra: config.database.extra,
        entities: [User, CustomerProfile, Case, Task, Document, Annotation, ReviewTask, Form, AuditLog],
        migrations: ['src/migrations/*.ts'],
        subscribers: ['src/subscribers/*.ts'],
      });
    }
    return _dataSource;
  },
  
  // Proxy all DataSource methods and properties
  get isInitialized() { return this.dataSource.isInitialized; },
  async initialize() { return this.dataSource.initialize(); },
  async destroy() { 
    const result = await this.dataSource.destroy(); 
    _dataSource = null; // Reset for next initialization
    return result;
  },
  async query(query: string, parameters?: unknown[]) { return this.dataSource.query(query, parameters); },
  createQueryRunner() { return this.dataSource.createQueryRunner(); },
  getRepository<Entity extends ObjectLiteral>(entity: new () => Entity): Repository<Entity> { 
    return this.dataSource.getRepository(entity);
  },
  createQueryBuilder<Entity extends ObjectLiteral>(entity: EntityTarget<Entity>, alias: string): SelectQueryBuilder<Entity> {
    return this.dataSource.createQueryBuilder(entity, alias);
  },
  async transaction<T>(runInTransaction: (manager: any) => Promise<T>): Promise<T> {
    return this.dataSource.transaction(runInTransaction);
  },
  get manager() {
    return new Proxy({} as any, {
      get: (target, prop) => {
        return (this.dataSource.manager as any)[prop];
      }
    });
  }
};

export const initializeDatabase = async (): Promise<void> => {
  try {
    await AppDataSource.initialize();
    console.log('Database connection initialized successfully');
    
    // 确保case_type_configs表存在并有数据
    await ensureCaseTypeConfigs();
  } catch (error) {
    console.error('Error during database initialization:', error);
    throw error;
  }
};

/**
 * 确保case_type_configs表存在并包含必要数据
 */
const ensureCaseTypeConfigs = async (): Promise<void> => {
  try {
    // 检查表是否存在
    const tableExists = await AppDataSource.query(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_name = 'case_type_configs'
      );
    `);

    if (!((tableExists as any)[0]).exists) {
      console.log('Creating case_type_configs table...');
      
      // 创建表和基础数据
      await AppDataSource.query(`
        CREATE TABLE case_type_configs (
          case_type VARCHAR(20) PRIMARY KEY,
          base_priority_weight DECIMAL(3,2) DEFAULT 1.0,
          estimated_total_hours INTEGER DEFAULT 40,
          requires_consultant BOOLEAN DEFAULT true,
          requires_processor BOOLEAN DEFAULT true,
          auto_create_tasks TEXT[],
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE INDEX idx_case_type_configs_case_type ON case_type_configs(case_type);
      `);
    }

    // 确保数据完整性
    const configCount = await AppDataSource.query(`
      SELECT COUNT(*) as count FROM case_type_configs
    `);

    if (((configCount as any)[0]).count === 0 || ((configCount as any)[0]).count < 6) {
      console.log('Inserting case type configurations...');
      
      await AppDataSource.query(`
        INSERT INTO case_type_configs (case_type, base_priority_weight, estimated_total_hours, auto_create_tasks) VALUES
        ('study_permit', 1.0, 30, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission', 'follow_up']),
        ('work_permit', 1.2, 25, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission']),
        ('pr_skilled', 2.0, 80, ARRAY['consultation', 'document_collection', 'document_review', 'form_preparation', 'form_review', 'application_submission', 'follow_up']),
        ('pr_experience', 1.8, 60, ARRAY['consultation', 'document_collection', 'form_preparation', 'form_review', 'application_submission', 'follow_up']),
        ('pr_family', 1.5, 50, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission', 'follow_up']),
        ('citizenship', 1.3, 40, ARRAY['consultation', 'document_collection', 'form_preparation', 'application_submission', 'follow_up'])
        ON CONFLICT (case_type) DO UPDATE SET
          base_priority_weight = EXCLUDED.base_priority_weight,
          estimated_total_hours = EXCLUDED.estimated_total_hours,
          auto_create_tasks = EXCLUDED.auto_create_tasks;
      `);
    }

    console.log('✅ case_type_configs table verified and initialized');
  } catch (error) {
    console.error('Error ensuring case_type_configs:', error);
    throw error;
  }
};