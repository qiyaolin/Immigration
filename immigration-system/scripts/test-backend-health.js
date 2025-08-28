#!/usr/bin/env node
/**
 * Backend Health Check Script
 * Tests basic backend functionality and database connectivity
 */

const { spawn } = require('child_process');
const http = require('http');
const https = require('https');

const BACKEND_URL = 'http://localhost:3001';
const FRONTEND_URL = 'http://localhost:3000';

class HealthChecker {
  constructor() {
    this.results = {
      backend: false,
      database: false,
      frontend: false,
      apiEndpoints: []
    };
  }

  httpRequest(method, url, data = null) {
    return new Promise((resolve, reject) => {
      const urlObj = new URL(url);
      const options = {
        hostname: urlObj.hostname,
        port: urlObj.port,
        path: urlObj.pathname + urlObj.search,
        method: method,
        timeout: 5000,
        headers: {
          'Content-Type': 'application/json',
        }
      };

      if (data) {
        const postData = JSON.stringify(data);
        options.headers['Content-Length'] = Buffer.byteLength(postData);
      }

      const req = http.request(options, (res) => {
        let body = '';
        res.on('data', (chunk) => body += chunk);
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: body
          });
        });
      });

      req.on('error', reject);
      req.on('timeout', () => reject(new Error('Request timeout')));
      req.setTimeout(5000);

      if (data) {
        req.write(JSON.stringify(data));
      }
      req.end();
    });
  }

  async checkBackendHealth() {
    console.log('🏥 检查后端服务健康状态...');
    
    try {
      const response = await this.httpRequest('GET', `${BACKEND_URL}/health`);
      if (response.statusCode === 200) {
        console.log('✅ 后端服务运行正常');
        this.results.backend = true;
        return true;
      }
    } catch (error) {
      console.log('❌ 后端服务连接失败:', error.message);
      this.results.backend = false;
      return false;
    }
  }

  async checkDatabaseHealth() {
    console.log('🗄️ 检查数据库连接状态...');
    
    try {
      const response = await this.httpRequest('GET', `${BACKEND_URL}/health/database`);
      if (response.statusCode === 200) {
        console.log('✅ 数据库连接正常');
        this.results.database = true;
        return true;
      }
    } catch (error) {
      console.log('❌ 数据库连接失败:', error.message);
      this.results.database = false;
      return false;
    }
  }

  async checkFrontendHealth() {
    console.log('🌐 检查前端服务状态...');
    
    try {
      const response = await this.httpRequest('GET', `${FRONTEND_URL}`);
      if (response.statusCode === 200) {
        console.log('✅ 前端服务运行正常');
        this.results.frontend = true;
        return true;
      }
    } catch (error) {
      console.log('❌ 前端服务连接失败:', error.message);
      this.results.frontend = false;
      return false;
    }
  }

  async checkCriticalEndpoints() {
    console.log('🔌 检查关键API端点...');
    
    const endpoints = [
      { path: '/api/v1/auth/health', name: '认证服务' },
      { path: '/api/v1/cases/health', name: '案件服务' },
      { path: '/api/v1/forms/health', name: '表单服务' },
      { path: '/api/v1/users/health', name: '用户服务' }
    ];

    for (const endpoint of endpoints) {
      try {
        const response = await this.httpRequest('GET', `${BACKEND_URL}${endpoint.path}`);
        console.log(`✅ ${endpoint.name}: 正常`);
        this.results.apiEndpoints.push({ ...endpoint, status: 'ok' });
      } catch (error) {
        console.log(`❌ ${endpoint.name}: 失败 (${error.message})`);
        this.results.apiEndpoints.push({ ...endpoint, status: 'failed', error: error.message });
      }
    }
  }

  async runBasicAuthTest() {
    console.log('🔐 测试基本认证功能...');
    
    try {
      const loginResponse = await this.httpRequest('POST', `${BACKEND_URL}/api/v1/auth/login`, {
        email: 'test@example.com',
        password: 'password123'
      });

      if (loginResponse.statusCode === 200) {
        const data = JSON.parse(loginResponse.body);
        if (data.token) {
          console.log('✅ 认证功能正常');
          return true;
        }
      }
    } catch (error) {
      if (error.statusCode === 401) {
        console.log('✅ 认证功能正常 (返回预期的401错误)');
        return true;
      }
      console.log('❌ 认证功能测试失败:', error.message);
      return false;
    }
  }

  async generateHealthReport() {
    const report = {
      timestamp: new Date().toISOString(),
      overall: this.results.backend && this.results.database,
      services: this.results,
      recommendations: []
    };

    if (!this.results.backend) {
      report.recommendations.push('检查后端服务是否启动，端口3001是否可用');
    }
    
    if (!this.results.database) {
      report.recommendations.push('检查PostgreSQL数据库连接，确保测试数据库正在运行');
    }
    
    if (!this.results.frontend) {
      report.recommendations.push('检查前端开发服务器，端口3000是否可用');
    }

    console.log('\n📊 健康检查报告:');
    console.log('===================');
    console.log(`总体状态: ${report.overall ? '✅ 健康' : '❌ 异常'}`);
    console.log(`后端服务: ${this.results.backend ? '✅' : '❌'}`);
    console.log(`数据库: ${this.results.database ? '✅' : '❌'}`);
    console.log(`前端服务: ${this.results.frontend ? '✅' : '❌'}`);
    
    if (report.recommendations.length > 0) {
      console.log('\n💡 建议修复步骤:');
      report.recommendations.forEach((rec, index) => {
        console.log(`${index + 1}. ${rec}`);
      });
    }

    return report;
  }

  async run() {
    console.log('🚀 启动系统健康检查...\n');

    // 基础服务检查
    await this.checkBackendHealth();
    await this.checkDatabaseHealth();
    await this.checkFrontendHealth();
    
    // 详细功能检查
    if (this.results.backend) {
      await this.checkCriticalEndpoints();
      await this.runBasicAuthTest();
    }

    // 生成报告
    const report = await this.generateHealthReport();
    
    console.log('\n🏁 健康检查完成');
    
    // 返回适当的退出码
    process.exit(report.overall ? 0 : 1);
  }
}

// 如果直接运行此脚本
if (require.main === module) {
  const checker = new HealthChecker();
  checker.run().catch((error) => {
    console.error('❌ 健康检查脚本执行失败:', error);
    process.exit(1);
  });
}

module.exports = HealthChecker;