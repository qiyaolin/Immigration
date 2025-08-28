#!/usr/bin/env node
/**
 * 环境配置验证脚本
 * 用于验证开发和测试环境配置的一致性和完整性
 */

const fs = require('fs');
const path = require('path');

const ENV_FILES = {
  development: '.env.docker-dev',
  test: '.env.docker-test',
  example: '.env.example'
};

const REQUIRED_VARS = {
  common: [
    'NODE_ENV', 'PORT',
    'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD',
    'REDIS_HOST', 'REDIS_PORT', 'REDIS_DB',
    'MINIO_ENDPOINT', 'MINIO_PORT', 'MINIO_ACCESS_KEY', 'MINIO_SECRET_KEY',
    'JWT_SECRET', 'ENCRYPTION_KEY'
  ],
  development: ['DEBUG_MODE', 'CORS_ORIGINS'],
  test: ['RATE_LIMIT_MAX_REQUESTS']
};

function parseEnvFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const vars = {};
  
  content.split('\n').forEach(line => {
    line = line.trim();
    if (line && !line.startsWith('#')) {
      const [key, ...value] = line.split('=');
      if (key && value.length > 0) {
        vars[key] = value.join('=');
      }
    }
  });
  
  return vars;
}

function validateEnvironment() {
  console.log('🔍 验证环境配置...\n');
  
  const results = {};
  
  // 解析所有环境文件
  for (const [env, file] of Object.entries(ENV_FILES)) {
    const filePath = path.join(__dirname, '..', file);
    
    if (!fs.existsSync(filePath)) {
      console.error(`❌ 缺少环境文件: ${file}`);
      continue;
    }
    
    try {
      results[env] = parseEnvFile(filePath);
      console.log(`✅ 解析 ${file}`);
    } catch (error) {
      console.error(`❌ 解析 ${file} 失败:`, error.message);
    }
  }
  
  // 验证必需变量
  console.log('\n📋 检查必需变量:');
  
  for (const [env, vars] of Object.entries(results)) {
    if (env === 'example') continue;
    
    console.log(`\n  ${env.toUpperCase()} 环境:`);
    
    const required = [...REQUIRED_VARS.common, ...(REQUIRED_VARS[env] || [])];
    let missing = 0;
    
    required.forEach(varName => {
      if (!vars[varName] || vars[varName].trim() === '') {
        console.log(`    ❌ 缺少: ${varName}`);
        missing++;
      } else {
        console.log(`    ✅ ${varName}`);
      }
    });
    
    if (missing === 0) {
      console.log(`    🎉 ${env} 环境配置完整`);
    } else {
      console.log(`    ⚠️ ${env} 环境缺少 ${missing} 个变量`);
    }
  }
  
  // 验证端口配置
  console.log('\n🚢 验证端口配置:');
  
  const expectedPorts = {
    development: {
      DB_PORT: '5432',
      REDIS_PORT: '6379', 
      MINIO_PORT: '9000'
    },
    test: {
      DB_PORT: '5433',
      REDIS_PORT: '6380',
      MINIO_PORT: '9002'
    }
  };
  
  for (const [env, expectedPort] of Object.entries(expectedPorts)) {
    if (!results[env]) continue;
    
    console.log(`\n  ${env.toUpperCase()} 环境端口:`);
    
    for (const [port, expected] of Object.entries(expectedPort)) {
      const actual = results[env][port];
      if (actual === expected) {
        console.log(`    ✅ ${port}: ${actual}`);
      } else {
        console.log(`    ❌ ${port}: 期望 ${expected}, 实际 ${actual}`);
      }
    }
  }
  
  // 验证Docker服务名称
  console.log('\n🐳 验证Docker服务配置:');
  
  const expectedHosts = {
    development: {
      DB_HOST: 'postgres-dev',
      REDIS_HOST: 'redis-dev',
      MINIO_ENDPOINT: 'minio-dev'
    },
    test: {
      DB_HOST: 'postgres-test', 
      REDIS_HOST: 'redis-test',
      MINIO_ENDPOINT: 'minio-test'
    }
  };
  
  for (const [env, expectedHost] of Object.entries(expectedHosts)) {
    if (!results[env]) continue;
    
    console.log(`\n  ${env.toUpperCase()} 环境服务:`);
    
    for (const [host, expected] of Object.entries(expectedHost)) {
      const actual = results[env][host];
      if (actual === expected) {
        console.log(`    ✅ ${host}: ${actual}`);
      } else {
        console.log(`    ❌ ${host}: 期望 ${expected}, 实际 ${actual}`);
      }
    }
  }
  
  console.log('\n🎯 验证完成！');
}

if (require.main === module) {
  validateEnvironment();
}

module.exports = { validateEnvironment };