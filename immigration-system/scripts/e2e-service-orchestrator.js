#!/usr/bin/env node

/**
 * E2E Service Orchestrator - 智能后端服务器初始化顺序管理
 * 解决E2E测试中的服务器初始化顺序问题
 */

const { execSync, spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');
const WebSocket = require('ws');

class E2EServiceOrchestrator {
  constructor(config = {}) {
    this.config = {
      // 服务配置
      services: {
        postgres: { port: 5433, healthPath: null, timeout: 60000 },
        redis: { port: 6380, healthPath: null, timeout: 30000 },
        minio: { port: 9002, healthPath: '/minio/health/live', timeout: 45000 },
        backend: { port: 3001, healthPath: '/api/v1/health', timeout: 90000 },
        frontend: { port: 3000, healthPath: '/health', timeout: 60000 },
        websocket: { port: 3001, healthPath: '/socket.io/', timeout: 30000 }
      },
      // 初始化阶段配置
      phases: {
        cleanup: { timeout: 30000 },
        infrastructure: { timeout: 120000 },
        database: { timeout: 90000 },
        application: { timeout: 180000 },
        verification: { timeout: 60000 }
      },
      // 重试配置
      retry: {
        maxAttempts: 3,
        backoffMs: 2000,
        healthCheckInterval: 2000
      },
      ...config
    };

    this.processes = new Map();
    this.healthCheckers = new Map();
    this.initializationState = {
      phase: 'idle',
      completedServices: new Set(),
      failedServices: new Set(),
      startTime: null
    };
  }

  async initialize() {
    try {
      console.log('🚀 启动E2E服务编排器...\n');
      this.initializationState.startTime = Date.now();

      // 阶段1: 环境清理
      await this.executePhase('cleanup', async () => {
        await this.cleanupEnvironment();
      });

      // 阶段2: 基础设施服务启动
      await this.executePhase('infrastructure', async () => {
        await this.startInfrastructureServices();
      });

      // 阶段3: 数据库初始化
      await this.executePhase('database', async () => {
        await this.initializeDatabase();
      });

      // 阶段4: 应用程序服务启动
      await this.executePhase('application', async () => {
        await this.startApplicationServices();
      });

      // 阶段5: 服务验证
      await this.executePhase('verification', async () => {
        await this.verifyAllServices();
      });

      const totalTime = Date.now() - this.initializationState.startTime;
      console.log(`✅ E2E服务编排完成! 总耗时: ${totalTime}ms\n`);
      
      return {
        success: true,
        services: Array.from(this.initializationState.completedServices),
        totalTime
      };

    } catch (error) {
      console.error('❌ E2E服务编排失败:', error.message);
      await this.emergencyCleanup();
      throw error;
    }
  }

  async executePhase(phaseName, phaseFunction) {
    console.log(`📋 执行阶段: ${phaseName}`);
    this.initializationState.phase = phaseName;
    
    const phaseTimeout = this.config.phases[phaseName].timeout;
    const phasePromise = phaseFunction();
    
    try {
      await Promise.race([
        phasePromise,
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error(`阶段 ${phaseName} 超时 (${phaseTimeout}ms)`)), phaseTimeout)
        )
      ]);
      
      console.log(`✅ 阶段 ${phaseName} 完成\n`);
    } catch (error) {
      console.error(`❌ 阶段 ${phaseName} 失败:`, error.message);
      throw error;
    }
  }

  async cleanupEnvironment() {
    console.log('🧹 清理现有环境...');
    
    // 停止现有容器和服务
    const cleanupCommands = [
      'docker-compose -f docker-compose.test.yml down --remove-orphans --volumes',
      'docker-compose -f deployment/docker/docker-compose.test.yml down --remove-orphans --volumes',
      'docker container prune -f',
      'docker volume prune -f'
    ];

    for (const cmd of cleanupCommands) {
      try {
        execSync(cmd, { 
          stdio: 'pipe', 
          cwd: path.join(__dirname, '..'),
          timeout: 15000 
        });
      } catch (error) {
        // 清理错误不阻断流程，只记录警告
        console.log(`⚠️ 清理命令失败 (非关键): ${cmd}`);
      }
    }
    
    // 清理端口占用
    await this.killPortProcesses([3000, 3001, 5433, 6380, 9002, 9003]);
    
    console.log('✅ 环境清理完成');
  }

  async startInfrastructureServices() {
    console.log('🏗️ 启动基础设施服务...');
    
    // 确定使用统一的Docker配置
    const dockerComposeFile = 'deployment/docker/docker-compose.test.yml';
    const dockerComposePath = path.join(__dirname, '..', dockerComposeFile);
    
    if (!fs.existsSync(dockerComposePath)) {
      throw new Error(`Docker配置文件不存在: ${dockerComposePath}`);
    }

    // 启动基础设施容器
    execSync(`docker-compose -f ${dockerComposeFile} up -d postgres-test redis-test minio-test`, {
      cwd: path.join(__dirname, '..'),
      stdio: 'pipe'
    });

    // 等待基础设施服务就绪
    await this.waitForServices(['postgres', 'redis', 'minio']);
    
    console.log('✅ 基础设施服务启动完成');
  }

  async initializeDatabase() {
    console.log('🗄️ 初始化数据库...');
    
    // 确保数据库连接就绪
    await this.retryOperation(async () => {
      const isReady = await this.checkDatabaseConnection();
      if (!isReady) {
        throw new Error('数据库连接未就绪');
      }
    }, '数据库连接验证');

    // 数据库初始化序列
    const dbInitCommands = [
      {
        name: '数据库重置',
        cmd: 'npm run db:reset',
        env: { NODE_ENV: 'test' },
        optional: true
      },
      {
        name: '运行数据库迁移',
        cmd: 'npm run db:migrate',
        env: { NODE_ENV: 'test' },
        required: true
      },
      {
        name: '初始化种子数据',
        cmd: 'npm run db:seed',
        env: { NODE_ENV: 'test' },
        required: true
      }
    ];

    const backendDir = path.join(__dirname, '..', 'backend');
    
    for (const dbCmd of dbInitCommands) {
      try {
        console.log(`  🔧 ${dbCmd.name}...`);
        execSync(dbCmd.cmd, {
          cwd: backendDir,
          stdio: 'pipe',
          env: { ...process.env, ...dbCmd.env },
          timeout: 45000
        });
        console.log(`  ✅ ${dbCmd.name}完成`);
      } catch (error) {
        if (dbCmd.required) {
          throw new Error(`${dbCmd.name}失败: ${error.message}`);
        } else {
          console.log(`  ⚠️ ${dbCmd.name}失败 (可选操作): ${error.message}`);
        }
      }
    }

    // 验证数据库状态
    await this.verifyDatabaseState();
    
    console.log('✅ 数据库初始化完成');
  }

  async startApplicationServices() {
    console.log('⚙️ 启动应用程序服务...');
    
    // 启动后端服务
    await this.startBackendService();
    
    // 等待后端完全就绪
    await this.waitForServices(['backend']);
    
    // 验证后端健康状态和API可用性  
    await this.verifyBackendReadiness();
    
    // 启动前端服务
    await this.startFrontendService();
    
    // 等待前端就绪
    await this.waitForServices(['frontend']);
    
    console.log('✅ 应用程序服务启动完成');
  }

  async startBackendService() {
    console.log('  🖥️ 启动后端服务...');
    
    const backendDir = path.join(__dirname, '..', 'backend');
    
    // 启动后端进程
    const backendProcess = spawn('npm', ['run', 'dev:test'], {
      cwd: backendDir,
      stdio: 'pipe',
      detached: false,
      env: { 
        ...process.env, 
        NODE_ENV: 'test',
        PORT: '3001'
      }
    });

    this.processes.set('backend', backendProcess);
    
    // 监听进程输出以便调试
    backendProcess.stdout.on('data', (data) => {
      const output = data.toString();
      if (output.includes('Server running on port') || output.includes('Database connected')) {
        console.log(`  📋 后端: ${output.trim()}`);
      }
    });

    backendProcess.stderr.on('data', (data) => {
      const error = data.toString();
      console.log(`  ⚠️ 后端错误: ${error.trim()}`);
    });

    backendProcess.on('exit', (code) => {
      if (code !== 0) {
        console.error(`❌ 后端进程异常退出, 代码: ${code}`);
      }
    });

    console.log('  ✅ 后端服务进程已启动');
  }

  async startFrontendService() {
    console.log('  🌐 启动前端服务...');
    
    const frontendDir = path.join(__dirname, '..', 'frontend');
    
    const frontendProcess = spawn('npm', ['run', 'dev'], {
      cwd: frontendDir,
      stdio: 'pipe',
      detached: false,
      env: {
        ...process.env,
        VITE_API_URL: 'http://localhost:3001/api/v1'
      }
    });

    this.processes.set('frontend', frontendProcess);
    
    frontendProcess.stdout.on('data', (data) => {
      const output = data.toString();
      if (output.includes('Local:') || output.includes('ready')) {
        console.log(`  📋 前端: ${output.trim()}`);
      }
    });

    frontendProcess.on('exit', (code) => {
      if (code !== 0) {
        console.error(`❌ 前端进程异常退出, 代码: ${code}`);
      }
    });

    console.log('  ✅ 前端服务进程已启动');
  }

  async waitForServices(serviceNames) {
    console.log(`⏳ 等待服务就绪: ${serviceNames.join(', ')}`);
    
    const promises = serviceNames.map(serviceName => 
      this.waitForSingleService(serviceName)
    );
    
    await Promise.all(promises);
    
    serviceNames.forEach(serviceName => {
      this.initializationState.completedServices.add(serviceName);
    });
  }

  async waitForSingleService(serviceName) {
    const serviceConfig = this.config.services[serviceName];
    if (!serviceConfig) {
      throw new Error(`未知服务: ${serviceName}`);
    }

    const maxAttempts = Math.ceil(serviceConfig.timeout / this.config.retry.healthCheckInterval);
    
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const isHealthy = await this.checkServiceHealth(serviceName, serviceConfig);
        if (isHealthy) {
          console.log(`  ✅ 服务 ${serviceName} 就绪 (${attempt}/${maxAttempts})`);
          return true;
        }
      } catch (error) {
        if (attempt === maxAttempts) {
          throw new Error(`服务 ${serviceName} 健康检查失败: ${error.message}`);
        }
      }
      
      console.log(`  ⏳ 服务 ${serviceName} 未就绪, 尝试 ${attempt}/${maxAttempts}`);
      await new Promise(resolve => setTimeout(resolve, this.config.retry.healthCheckInterval));
    }
    
    throw new Error(`服务 ${serviceName} 启动超时`);
  }

  async checkServiceHealth(serviceName, serviceConfig) {
    switch (serviceName) {
      case 'postgres':
        return await this.checkDatabaseConnection();
      
      case 'redis':
        return await this.checkRedisConnection(serviceConfig.port);
      
      case 'minio':
        return await this.checkHttpHealth('localhost', serviceConfig.port, serviceConfig.healthPath);
      
      case 'backend':
        return await this.checkBackendHealth();
      
      case 'frontend':
        return await this.checkHttpHealth('localhost', serviceConfig.port, serviceConfig.healthPath || '/');
      
      case 'websocket':
        return await this.checkWebSocketHealth(serviceConfig.port);
      
      default:
        return await this.checkPortOpen('localhost', serviceConfig.port);
    }
  }

  async checkDatabaseConnection() {
    try {
      const { Client } = require('pg');
      const client = new Client({
        host: 'localhost',
        port: 5433,
        database: 'immigration_test',
        user: 'test_user',
        password: 'test_password',
        connectionTimeoutMillis: 5000,
      });
      
      await client.connect();
      const result = await client.query('SELECT 1 as health, version() as version');
      await client.end();
      
      return result.rows && result.rows[0]?.health === 1;
    } catch (error) {
      return false;
    }
  }

  async checkRedisConnection(port) {
    try {
      const redis = require('redis');
      const client = redis.createClient({
        socket: {
          host: 'localhost',
          port: port,
          connectTimeout: 5000
        }
      });
      
      await client.connect();
      const result = await client.ping();
      await client.disconnect();
      
      return result === 'PONG';
    } catch (error) {
      return false;
    }
  }

  async checkBackendHealth() {
    try {
      // 检查基本连接
      const portOpen = await this.checkPortOpen('localhost', 3001);
      if (!portOpen) return false;
      
      // 检查健康端点
      const healthResponse = await this.makeHttpRequest('GET', 'http://localhost:3001/api/v1/health');
      if (healthResponse.status !== 200) return false;
      
      // 检查数据库连接状态
      const dbHealthResponse = await this.makeHttpRequest('GET', 'http://localhost:3001/api/v1/health/database');
      if (dbHealthResponse.status !== 200) return false;
      
      return true;
    } catch (error) {
      return false;
    }
  }

  async checkWebSocketHealth(port) {
    try {
      const ws = new WebSocket(`ws://localhost:${port}/socket.io/?EIO=4&transport=websocket`);
      
      return new Promise((resolve) => {
        const timeout = setTimeout(() => {
          ws.close();
          resolve(false);
        }, 5000);
        
        ws.on('open', () => {
          clearTimeout(timeout);
          ws.close();
          resolve(true);
        });
        
        ws.on('error', () => {
          clearTimeout(timeout);
          resolve(false);
        });
      });
    } catch (error) {
      return false;
    }
  }

  async checkHttpHealth(host, port, path) {
    try {
      const response = await this.makeHttpRequest('GET', `http://${host}:${port}${path}`);
      return response.status >= 200 && response.status < 400;
    } catch (error) {
      return false;
    }
  }

  async checkPortOpen(host, port) {
    return new Promise((resolve) => {
      const socket = require('net').createConnection({
        host,
        port,
        timeout: 3000
      });
      
      socket.on('connect', () => {
        socket.end();
        resolve(true);
      });
      
      socket.on('timeout', () => {
        socket.destroy();
        resolve(false);
      });
      
      socket.on('error', () => {
        resolve(false);
      });
    });
  }

  async makeHttpRequest(method, url) {
    return new Promise((resolve, reject) => {
      const options = {
        method,
        timeout: 5000
      };
      
      const req = http.request(url, options, (res) => {
        resolve({
          status: res.statusCode,
          headers: res.headers
        });
      });
      
      req.on('timeout', () => {
        req.abort();
        reject(new Error('HTTP request timeout'));
      });
      
      req.on('error', reject);
      req.end();
    });
  }

  async verifyAllServices() {
    console.log('🔍 验证所有服务状态...');
    
    const verifications = [
      { name: '数据库连接', check: () => this.checkDatabaseConnection() },
      { name: '后端API', check: () => this.verifyBackendAPI() },
      { name: '前端可访问性', check: () => this.checkHttpHealth('localhost', 3000, '/') },
      { name: 'WebSocket连接', check: () => this.checkWebSocketHealth(3001) }
    ];
    
    for (const verification of verifications) {
      const isHealthy = await verification.check();
      if (!isHealthy) {
        throw new Error(`验证失败: ${verification.name}`);
      }
      console.log(`  ✅ ${verification.name} 验证通过`);
    }
  }

  async verifyBackendReadiness() {
    console.log('  🔍 验证后端完全就绪状态...');
    
    // 检查关键API端点
    const criticalEndpoints = [
      '/api/v1/health',
      '/api/v1/health/database',
      '/api/v1/auth/status'
    ];
    
    for (const endpoint of criticalEndpoints) {
      try {
        const response = await this.makeHttpRequest('GET', `http://localhost:3001${endpoint}`);
        if (response.status !== 200) {
          throw new Error(`端点 ${endpoint} 返回状态 ${response.status}`);
        }
      } catch (error) {
        throw new Error(`关键端点验证失败 ${endpoint}: ${error.message}`);
      }
    }
    
    console.log('  ✅ 后端完全就绪状态验证通过');
  }

  async verifyBackendAPI() {
    try {
      // 验证健康端点
      const healthResponse = await this.makeHttpRequest('GET', 'http://localhost:3001/api/v1/health');
      if (healthResponse.status !== 200) return false;
      
      // 验证数据库连接
      const dbResponse = await this.makeHttpRequest('GET', 'http://localhost:3001/api/v1/health/database');
      if (dbResponse.status !== 200) return false;
      
      return true;
    } catch (error) {
      return false;
    }
  }

  async verifyDatabaseState() {
    console.log('  🔍 验证数据库状态...');
    
    try {
      const { Client } = require('pg');
      const client = new Client({
        host: 'localhost',
        port: 5433,
        database: 'immigration_test',
        user: 'test_user',
        password: 'test_password'
      });
      
      await client.connect();
      
      // 验证核心表存在
      const tableCheck = await client.query(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public' 
        AND table_name IN ('user', 'case', 'form', 'task')
      `);
      
      if (tableCheck.rows.length < 4) {
        throw new Error('核心数据库表未完全创建');
      }
      
      // 验证种子用户数据存在
      const userCheck = await client.query(`
        SELECT COUNT(*) as count 
        FROM "user" 
        WHERE email IN ('consultant@example.com', 'processor@example.com')
      `);
      
      if (parseInt(userCheck.rows[0].count) < 2) {
        throw new Error('测试用户账户未正确创建');
      }
      
      await client.end();
      console.log('  ✅ 数据库状态验证通过');
    } catch (error) {
      throw new Error(`数据库状态验证失败: ${error.message}`);
    }
  }

  async killPortProcesses(ports) {
    for (const port of ports) {
      try {
        if (process.platform === 'win32') {
          execSync(`netstat -ano | findstr :${port} | for /f "tokens=5" %a in ('more') do taskkill /PID %a /F`, 
            { stdio: 'pipe' });
        } else {
          execSync(`lsof -ti:${port} | xargs kill -9`, { stdio: 'pipe' });
        }
      } catch (error) {
        // 端口未占用时会出错，这是正常情况
      }
    }
  }

  async retryOperation(operation, operationName, maxAttempts = this.config.retry.maxAttempts) {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await operation();
        return;
      } catch (error) {
        if (attempt === maxAttempts) {
          throw new Error(`${operationName} 重试失败 (${maxAttempts}次): ${error.message}`);
        }
        
        console.log(`  ⚠️ ${operationName} 失败，第${attempt}次重试... (${error.message})`);
        await new Promise(resolve => 
          setTimeout(resolve, this.config.retry.backoffMs * attempt)
        );
      }
    }
  }

  async emergencyCleanup() {
    console.log('🚨 执行紧急清理...');
    
    // 终止所有启动的进程
    for (const [serviceName, process] of this.processes) {
      try {
        console.log(`  🛑 终止服务: ${serviceName}`);
        process.kill('SIGTERM');
        
        // 强制终止
        setTimeout(() => {
          if (!process.killed) {
            process.kill('SIGKILL');
          }
        }, 5000);
      } catch (error) {
        console.log(`  ⚠️ 终止服务 ${serviceName} 失败: ${error.message}`);
      }
    }
    
    // 清理Docker容器
    try {
      execSync('docker-compose -f deployment/docker/docker-compose.test.yml down --remove-orphans', {
        cwd: path.join(__dirname, '..'),
        stdio: 'pipe',
        timeout: 15000
      });
    } catch (error) {
      console.log('⚠️ Docker清理失败:', error.message);
    }
    
    console.log('✅ 紧急清理完成');
  }

  async shutdown() {
    console.log('🛑 正常关闭E2E服务编排器...');
    
    // 优雅关闭所有服务
    for (const [serviceName, process] of this.processes) {
      try {
        console.log(`  📴 关闭服务: ${serviceName}`);
        process.kill('SIGTERM');
        
        // 等待优雅关闭
        await new Promise(resolve => {
          const timeout = setTimeout(resolve, 10000);
          process.on('exit', () => {
            clearTimeout(timeout);
            resolve();
          });
        });
      } catch (error) {
        console.log(`  ⚠️ 关闭服务 ${serviceName} 失败: ${error.message}`);
      }
    }
    
    // 停止Docker容器
    execSync('docker-compose -f deployment/docker/docker-compose.test.yml down', {
      cwd: path.join(__dirname, '..'),
      stdio: 'pipe'
    });
    
    console.log('✅ E2E服务编排器已关闭');
  }
}

module.exports = E2EServiceOrchestrator;

// CLI接口
if (require.main === module) {
  const orchestrator = new E2EServiceOrchestrator();
  
  // 处理进程信号
  process.on('SIGINT', async () => {
    console.log('\n🛑 接收到中断信号...');
    await orchestrator.shutdown();
    process.exit(0);
  });
  
  process.on('SIGTERM', async () => {
    console.log('\n🛑 接收到终止信号...');
    await orchestrator.shutdown();
    process.exit(0);
  });
  
  // 启动编排器
  orchestrator.initialize()
    .then((result) => {
      console.log('🎉 E2E环境已就绪，可以运行测试！');
      console.log(`📊 启动的服务: ${result.services.join(', ')}`);
      console.log(`⏱️ 总耗时: ${result.totalTime}ms`);
      
      // 保持进程运行，等待测试完成
      console.log('\n💡 环境已就绪，按 Ctrl+C 停止服务');
    })
    .catch((error) => {
      console.error('💥 E2E环境启动失败:', error.message);
      process.exit(1);
    });
}