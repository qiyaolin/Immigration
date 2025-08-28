#!/usr/bin/env node

/**
 * 环境变量加载和验证工具
 * 根据NODE_ENV自动加载对应的环境变量文件
 */

const fs = require('fs');
const path = require('path');

class EnvironmentLoader {
  constructor() {
    this.requiredVars = [
      'NODE_ENV',
      'PORT',
      'DB_HOST',
      'DB_PORT',
      'DB_NAME',
      'DB_USER',
      'DB_PASSWORD',
      'JWT_SECRET',
      'ENCRYPTION_KEY'
    ];

    this.sensitiveVars = [
      'DB_PASSWORD',
      'JWT_SECRET',
      'ENCRYPTION_KEY',
      'CSRF_SECRET',
      'SESSION_SECRET',
      'SMTP_PASSWORD'
    ];
  }

  /**
   * 根据环境加载对应的配置文件
   */
  loadEnvironment(env = process.env.NODE_ENV || 'development') {
    const rootDir = path.resolve(__dirname, '..');
    const envFiles = [
      `.env.${env}`,
      '.env.local',
      '.env'
    ];

    console.log(`🔧 正在加载 ${env} 环境配置...`);

    // 按优先级加载环境变量文件
    envFiles.forEach(file => {
      const filePath = path.join(rootDir, file);
      if (fs.existsSync(filePath)) {
        console.log(`📄 加载配置文件: ${file}`);
        this.loadEnvFile(filePath);
      }
    });

    // 验证必需的环境变量
    this.validateEnvironment();
    console.log('✅ 环境配置加载完成');
  }

  /**
   * 加载单个环境变量文件
   */
  loadEnvFile(filePath) {
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split('\n');

      lines.forEach((line, index) => {
        line = line.trim();
        
        // 跳过注释和空行
        if (!line || line.startsWith('#')) {
          return;
        }

        const equalIndex = line.indexOf('=');
        if (equalIndex === -1) {
          console.warn(`⚠️  ${filePath}:${index + 1} - 无效的环境变量格式: ${line}`);
          return;
        }

        const key = line.slice(0, equalIndex).trim();
        let value = line.slice(equalIndex + 1).trim();

        // 处理引号包围的值
        if ((value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }

        // 只在环境变量未设置时才设置
        if (process.env[key] === undefined) {
          process.env[key] = value;
        }
      });
    } catch (error) {
      console.error(`❌ 加载配置文件失败 ${filePath}:`, error.message);
    }
  }

  /**
   * 验证必需的环境变量
   */
  validateEnvironment() {
    const missing = [];
    const warnings = [];

    this.requiredVars.forEach(varName => {
      const value = process.env[varName];
      
      if (!value) {
        missing.push(varName);
        return;
      }

      // 检查敏感变量的强度
      if (this.sensitiveVars.includes(varName)) {
        this.validateSensitiveVar(varName, value, warnings);
      }
    });

    // 报告缺失的变量
    if (missing.length > 0) {
      console.error('❌ 缺失必需的环境变量:');
      missing.forEach(varName => {
        console.error(`  - ${varName}`);
      });
      throw new Error('环境配置不完整');
    }

    // 报告警告
    if (warnings.length > 0 && process.env.NODE_ENV !== 'development') {
      console.warn('⚠️  安全配置警告:');
      warnings.forEach(warning => {
        console.warn(`  - ${warning}`);
      });
    }
  }

  /**
   * 验证敏感变量的安全性
   */
  validateSensitiveVar(varName, value, warnings) {
    const env = process.env.NODE_ENV;

    // 生产环境的安全检查更严格
    if (env === 'production') {
      if (value.length < 32) {
        warnings.push(`${varName} 长度不足32字符，建议使用更长的密钥`);
      }

      if (value.includes('dev') || value.includes('test') || value.includes('default')) {
        warnings.push(`${varName} 包含开发/测试关键词，生产环境应使用随机生成的密钥`);
      }
    }

    // 开发环境的基本检查
    if (value.length < 8) {
      warnings.push(`${varName} 长度过短，至少需要8个字符`);
    }
  }

  /**
   * 显示当前环境配置概览
   */
  showEnvironmentInfo() {
    console.log('\n📋 环境配置概览:');
    console.log('=================');
    console.log(`环境: ${process.env.NODE_ENV}`);
    console.log(`端口: ${process.env.PORT}`);
    console.log(`数据库: ${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`);
    console.log(`Redis: ${process.env.REDIS_HOST}:${process.env.REDIS_PORT}`);
    console.log(`存储: ${process.env.MINIO_ENDPOINT}:${process.env.MINIO_PORT}`);
    
    // 功能开关状态
    console.log('\n🔧 功能开关:');
    const features = [
      'ENABLE_EMAIL_VERIFICATION',
      'ENABLE_TWO_FACTOR_AUTH',
      'ENABLE_AUDIT_LOGGING',
      'ENABLE_CASE_AUTO_ASSIGNMENT',
      'ENABLE_WORKFLOW_AUTOMATION'
    ];

    features.forEach(feature => {
      const enabled = process.env[feature] === 'true';
      const status = enabled ? '✅' : '❌';
      const name = feature.replace('ENABLE_', '').toLowerCase().replace(/_/g, ' ');
      console.log(`  ${status} ${name}`);
    });

    console.log('\n');
  }

  /**
   * 生成环境变量文档
   */
  generateDocumentation() {
    const envVars = {};
    
    // 收集所有环境变量
    Object.keys(process.env).forEach(key => {
      if (key.startsWith('DB_') || key.startsWith('REDIS_') || 
          key.startsWith('MINIO_') || key.startsWith('JWT_') ||
          key.startsWith('ENABLE_') || ['NODE_ENV', 'PORT'].includes(key)) {
        
        let value = process.env[key];
        
        // 隐藏敏感信息
        if (this.sensitiveVars.some(sensitive => key.includes(sensitive.replace('_', '')))) {
          value = '***';
        }
        
        envVars[key] = value;
      }
    });

    console.log('\n📚 环境变量文档:');
    console.log('===============');
    
    Object.entries(envVars).sort().forEach(([key, value]) => {
      console.log(`${key}=${value}`);
    });
  }
}

// 命令行接口
async function main() {
  const command = process.argv[2];
  const env = process.argv[3] || process.env.NODE_ENV || 'development';
  
  const loader = new EnvironmentLoader();

  try {
    switch (command) {
      case 'load':
        loader.loadEnvironment(env);
        break;
      case 'info':
        loader.loadEnvironment(env);
        loader.showEnvironmentInfo();
        break;
      case 'docs':
        loader.loadEnvironment(env);
        loader.generateDocumentation();
        break;
      case 'validate':
        loader.loadEnvironment(env);
        console.log('✅ 环境变量验证通过');
        break;
      default:
        console.log(`
移民服务系统 - 环境变量管理工具
==============================

使用方法:
  node load-env.js <command> [environment]

可用命令:
  load      - 加载环境变量
  info      - 显示环境配置概览
  docs      - 生成环境变量文档
  validate  - 验证环境变量配置

环境选项:
  development  - 开发环境 (默认)
  test        - 测试环境
  production  - 生产环境

示例:
  node load-env.js load development
  node load-env.js info
  node load-env.js validate production
        `);
        break;
    }
  } catch (error) {
    console.error('❌ 执行失败:', error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = EnvironmentLoader;