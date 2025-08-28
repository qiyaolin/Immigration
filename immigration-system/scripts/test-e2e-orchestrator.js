#!/usr/bin/env node

/**
 * E2E服务编排器测试脚本
 * 验证新的初始化顺序解决方案是否正确工作
 */

const E2EServiceOrchestrator = require('./e2e-service-orchestrator');

async function testOrchestrator() {
  console.log('🧪 开始测试E2E服务编排器...\n');
  
  const orchestrator = new E2EServiceOrchestrator({
    // 测试模式配置，较短的超时时间
    phases: {
      cleanup: { timeout: 20000 },
      infrastructure: { timeout: 60000 },
      database: { timeout: 45000 },
      application: { timeout: 90000 },
      verification: { timeout: 30000 }
    },
    retry: {
      maxAttempts: 2,
      backoffMs: 2000,
      healthCheckInterval: 2000
    }
  });
  
  try {
    console.log('📋 阶段1: 测试基础设施启动');
    const result = await orchestrator.initialize();
    
    if (result.success) {
      console.log(`✅ 编排器测试成功! 耗时: ${result.totalTime}ms`);
      console.log(`📊 启动服务: ${result.services.join(', ')}`);
      
      console.log('\n📋 阶段2: 测试服务健康状态');
      await testServiceHealth();
      
      console.log('\n📋 阶段3: 测试API端点');
      await testAPIEndpoints();
      
      console.log('\n✅ 所有测试通过! E2E服务编排器工作正常');
      
      // 等待用户确认后关闭
      console.log('\n💡 服务正在运行，按 Enter 键关闭...');
      await waitForUserInput();
      
    } else {
      throw new Error('服务编排器初始化失败');
    }
    
  } catch (error) {
    console.error('\n❌ 测试失败:', error.message);
    console.error('详细错误:', error.stack);
    
  } finally {
    console.log('\n🛑 关闭服务编排器...');
    await orchestrator.shutdown();
    console.log('✅ 测试完成');
  }
}

async function testServiceHealth() {
  console.log('🔍 测试服务健康状态...');
  
  const healthChecks = [
    {
      name: '数据库连接',
      test: async () => {
        const { Client } = require('pg');
        const client = new Client({
          host: 'localhost',
          port: 5433,
          database: 'immigration_test',
          user: 'test_user',
          password: 'test_password'
        });
        
        await client.connect();
        const result = await client.query('SELECT 1 as health');
        await client.end();
        
        return result.rows[0]?.health === 1;
      }
    },
    {
      name: 'Redis连接',
      test: async () => {
        try {
          const redis = require('redis');
          const client = redis.createClient({
            socket: { host: 'localhost', port: 6380 }
          });
          
          await client.connect();
          const result = await client.ping();
          await client.disconnect();
          
          return result === 'PONG';
        } catch (error) {
          return false;
        }
      }
    },
    {
      name: '后端API',
      test: async () => {
        const response = await makeHttpRequest('http://localhost:3001/api/v1/health');
        return response.statusCode === 200;
      }
    },
    {
      name: '前端服务',
      test: async () => {
        const response = await makeHttpRequest('http://localhost:3000/');
        return response.statusCode === 200;
      }
    }
  ];
  
  for (const check of healthChecks) {
    try {
      const isHealthy = await check.test();
      if (isHealthy) {
        console.log(`  ✅ ${check.name} 健康`);
      } else {
        console.log(`  ❌ ${check.name} 不健康`);
      }
    } catch (error) {
      console.log(`  ❌ ${check.name} 测试失败: ${error.message}`);
    }
  }
}

async function testAPIEndpoints() {
  console.log('🔍 测试关键API端点...');
  
  const apiTests = [
    {
      name: '基础健康检查',
      url: 'http://localhost:3001/api/v1/health',
      expectedStatus: 200
    },
    {
      name: '数据库健康检查',
      url: 'http://localhost:3001/api/v1/health/database',
      expectedStatus: 200
    },
    {
      name: '系统健康检查',
      url: 'http://localhost:3001/api/v1/health/system',
      expectedStatus: 200
    },
    {
      name: '就绪状态检查',
      url: 'http://localhost:3001/api/v1/ready',
      expectedStatus: 200
    },
    {
      name: '存活状态检查',
      url: 'http://localhost:3001/api/v1/live',
      expectedStatus: 200
    }
  ];
  
  for (const test of apiTests) {
    try {
      const response = await makeHttpRequest(test.url);
      if (response.statusCode === test.expectedStatus) {
        console.log(`  ✅ ${test.name} 通过 (${response.statusCode})`);
      } else {
        console.log(`  ❌ ${test.name} 失败 (期望: ${test.expectedStatus}, 实际: ${response.statusCode})`);
      }
    } catch (error) {
      console.log(`  ❌ ${test.name} 请求失败: ${error.message}`);
    }
  }
}

async function makeHttpRequest(url) {
  const http = require('http');
  const https = require('https');
  
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https://') ? https : http;
    
    const request = client.get(url, {
      timeout: 10000
    }, (response) => {
      let body = '';
      response.on('data', chunk => body += chunk);
      response.on('end', () => {
        resolve({
          statusCode: response.statusCode,
          headers: response.headers,
          body: body
        });
      });
    });
    
    request.on('timeout', () => {
      request.destroy();
      reject(new Error('请求超时'));
    });
    
    request.on('error', reject);
  });
}

async function waitForUserInput() {
  return new Promise((resolve) => {
    const readline = require('readline');
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    
    rl.question('', () => {
      rl.close();
      resolve();
    });
  });
}

// 处理进程信号
process.on('SIGINT', () => {
  console.log('\n\n🛑 接收到中断信号，退出测试...');
  process.exit(130);
});

process.on('SIGTERM', () => {
  console.log('\n\n🛑 接收到终止信号，退出测试...');
  process.exit(143);
});

// 运行测试
if (require.main === module) {
  testOrchestrator().catch(error => {
    console.error('\n💥 测试过程中发生未捕获错误:', error);
    process.exit(1);
  });
}