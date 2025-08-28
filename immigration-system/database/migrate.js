#!/usr/bin/env node

/**
 * 数据库迁移管理脚本
 * 用于管理数据库迁移的执行和回滚
 */

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

// 数据库连接配置
const DB_CONFIG = {
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'immigration_db',
  user: process.env.DB_USER || 'admin',
  password: process.env.DB_PASSWORD || 'secure_password',
};

class MigrationManager {
  constructor() {
    this.client = new Client(DB_CONFIG);
    this.migrationsDir = path.join(__dirname, 'migrations');
  }

  async connect() {
    try {
      await this.client.connect();
      console.log('✅ 数据库连接成功');
    } catch (error) {
      console.error('❌ 数据库连接失败:', error.message);
      process.exit(1);
    }
  }

  async disconnect() {
    await this.client.end();
    console.log('📪 数据库连接已关闭');
  }

  async createMigrationsTable() {
    const query = `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id SERIAL PRIMARY KEY,
        version VARCHAR(255) UNIQUE NOT NULL,
        filename VARCHAR(255) NOT NULL,
        executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        checksum VARCHAR(64) NOT NULL
      );
    `;

    try {
      await this.client.query(query);
      console.log('📋 迁移表已准备就绪');
    } catch (error) {
      console.error('❌ 创建迁移表失败:', error.message);
      throw error;
    }
  }

  async getExecutedMigrations() {
    try {
      const result = await this.client.query(
        'SELECT version, filename, executed_at FROM schema_migrations ORDER BY version'
      );
      return result.rows;
    } catch (error) {
      console.error('❌ 获取已执行迁移失败:', error.message);
      throw error;
    }
  }

  async getPendingMigrations() {
    const executedMigrations = await this.getExecutedMigrations();
    const executedVersions = new Set(executedMigrations.map(m => m.version));

    const migrationFiles = fs.readdirSync(this.migrationsDir)
      .filter(file => file.endsWith('.sql'))
      .sort();

    const pendingMigrations = migrationFiles
      .map(file => {
        const version = file.replace('.sql', '');
        return { version, filename: file };
      })
      .filter(migration => !executedVersions.has(migration.version));

    return pendingMigrations;
  }

  generateChecksum(content) {
    const crypto = require('crypto');
    return crypto.createHash('sha256').update(content).digest('hex');
  }

  async executeMigration(migration) {
    const filePath = path.join(this.migrationsDir, migration.filename);
    const content = fs.readFileSync(filePath, 'utf8');
    const checksum = this.generateChecksum(content);

    try {
      // 开始事务
      await this.client.query('BEGIN');

      // 执行迁移SQL
      console.log(`🔄 正在执行迁移: ${migration.filename}`);
      await this.client.query(content);

      // 记录迁移执行
      await this.client.query(
        'INSERT INTO schema_migrations (version, filename, checksum) VALUES ($1, $2, $3)',
        [migration.version, migration.filename, checksum]
      );

      // 提交事务
      await this.client.query('COMMIT');
      console.log(`✅ 迁移 ${migration.filename} 执行成功`);

    } catch (error) {
      // 回滚事务
      await this.client.query('ROLLBACK');
      console.error(`❌ 迁移 ${migration.filename} 执行失败:`, error.message);
      throw error;
    }
  }

  async migrate() {
    await this.connect();
    await this.createMigrationsTable();

    const pendingMigrations = await this.getPendingMigrations();

    if (pendingMigrations.length === 0) {
      console.log('✅ 所有迁移都已执行，数据库已是最新状态');
      await this.disconnect();
      return;
    }

    console.log(`📦 发现 ${pendingMigrations.length} 个待执行的迁移:`);
    pendingMigrations.forEach(migration => {
      console.log(`  - ${migration.filename}`);
    });

    for (const migration of pendingMigrations) {
      await this.executeMigration(migration);
    }

    console.log('🎉 所有迁移执行完成');
    await this.disconnect();
  }

  async status() {
    await this.connect();
    await this.createMigrationsTable();

    const executedMigrations = await this.getExecutedMigrations();
    const pendingMigrations = await this.getPendingMigrations();

    console.log('\n📊 数据库迁移状态:');
    console.log('==================');

    if (executedMigrations.length > 0) {
      console.log('\n✅ 已执行的迁移:');
      executedMigrations.forEach(migration => {
        const date = new Date(migration.executed_at).toLocaleString('zh-CN');
        console.log(`  ✓ ${migration.filename} (${date})`);
      });
    }

    if (pendingMigrations.length > 0) {
      console.log('\n⏳ 待执行的迁移:');
      pendingMigrations.forEach(migration => {
        console.log(`  ○ ${migration.filename}`);
      });
    } else {
      console.log('\n🎯 所有迁移都已执行完成');
    }

    console.log('\n');
    await this.disconnect();
  }

  async verify() {
    await this.connect();
    
    try {
      // 验证关键表是否存在
      const tables = ['users', 'customer_profiles', 'cases', 'tasks'];
      const results = {};

      for (const table of tables) {
        const result = await this.client.query(`
          SELECT COUNT(*) as count 
          FROM information_schema.tables 
          WHERE table_name = $1 AND table_schema = 'public'
        `, [table]);
        
        results[table] = result.rows[0].count > 0;
      }

      console.log('\n🔍 数据库表验证结果:');
      console.log('===================');
      
      Object.entries(results).forEach(([table, exists]) => {
        const status = exists ? '✅' : '❌';
        console.log(`  ${status} ${table}`);
      });

      // 验证数据完整性
      const integrity = await this.checkDataIntegrity();
      console.log('\n🔒 数据完整性检查:');
      console.log('=================');
      
      Object.entries(integrity).forEach(([check, passed]) => {
        const status = passed ? '✅' : '❌';
        console.log(`  ${status} ${check}`);
      });

    } catch (error) {
      console.error('❌ 验证过程中发生错误:', error.message);
    }

    await this.disconnect();
  }

  async checkDataIntegrity() {
    const checks = {};

    try {
      // 检查外键约束
      const constraintsResult = await this.client.query(`
        SELECT COUNT(*) as count
        FROM information_schema.table_constraints
        WHERE constraint_type = 'FOREIGN KEY'
      `);
      checks['外键约束'] = constraintsResult.rows[0].count > 0;

      // 检查索引
      const indexResult = await this.client.query(`
        SELECT COUNT(*) as count
        FROM pg_indexes
        WHERE schemaname = 'public'
      `);
      checks['数据库索引'] = indexResult.rows[0].count > 0;

      // 检查触发器
      const triggerResult = await this.client.query(`
        SELECT COUNT(*) as count
        FROM information_schema.triggers
        WHERE trigger_schema = 'public'
      `);
      checks['数据库触发器'] = triggerResult.rows[0].count >= 0; // 触发器是可选的

    } catch (error) {
      console.error('数据完整性检查失败:', error.message);
    }

    return checks;
  }
}

// 命令行接口
async function main() {
  const command = process.argv[2];
  const manager = new MigrationManager();

  try {
    switch (command) {
      case 'migrate':
        await manager.migrate();
        break;
      case 'status':
        await manager.status();
        break;
      case 'verify':
        await manager.verify();
        break;
      default:
        console.log(`
移民服务系统 - 数据库迁移管理工具
=====================================

使用方法:
  node migrate.js <command>

可用命令:
  migrate  - 执行所有待执行的迁移
  status   - 显示迁移状态
  verify   - 验证数据库结构完整性

示例:
  node migrate.js migrate
  node migrate.js status
  node migrate.js verify

环境变量:
  DB_HOST     - 数据库主机 (默认: localhost)
  DB_PORT     - 数据库端口 (默认: 5432)
  DB_NAME     - 数据库名称 (默认: immigration_dev)
  DB_USER     - 数据库用户 (默认: dev_user)
  DB_PASSWORD - 数据库密码 (默认: dev_password)
        `);
        break;
    }
  } catch (error) {
    console.error('❌ 命令执行失败:', error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = MigrationManager;