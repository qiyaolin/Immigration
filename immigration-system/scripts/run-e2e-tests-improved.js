#!/usr/bin/env node

/**
 * 改进版IRCC E2E测试运行器
 * 使用智能服务编排器解决后端服务器初始化顺序问题
 */

const path = require('path');
const { execSync } = require('child_process');
const E2EServiceOrchestrator = require('./e2e-service-orchestrator');

class ImprovedE2ETestRunner {
  constructor() {
    this.orchestrator = null;
    this.testResults = null;
  }

  async run() {
    console.log('🚀 启动改进版IRCC E2E测试运行器...\n');
    
    try {
      // 第一阶段：初始化服务编排器
      console.log('📋 第一阶段：初始化服务编排器');
      this.orchestrator = new E2EServiceOrchestrator({
        // 自定义配置，针对E2E测试优化
        phases: {
          cleanup: { timeout: 30000 },
          infrastructure: { timeout: 120000 },
          database: { timeout: 90000 },
          application: { timeout: 240000 }, // 延长应用启动超时
          verification: { timeout: 90000 }
        },
        retry: {
          maxAttempts: 3,
          backoffMs: 3000,
          healthCheckInterval: 3000
        }
      });

      // 第二阶段：启动所有服务
      console.log('📋 第二阶段：启动E2E测试环境');
      const initResult = await this.orchestrator.initialize();
      
      if (!initResult.success) {
        throw new Error('服务编排器初始化失败');
      }

      console.log(`✅ 服务环境就绪，耗时: ${initResult.totalTime}ms`);
      console.log(`📊 已启动服务: ${initResult.services.join(', ')}\n`);

      // 第三阶段：等待服务完全稳定
      console.log('📋 第三阶段：等待服务稳定');
      await this.waitForServiceStability();

      // 第四阶段：运行E2E测试
      console.log('📋 第四阶段：执行E2E测试');
      await this.runE2ETests();

      console.log('\n🎉 E2E测试运行完成！');
      process.exit(0);

    } catch (error) {
      console.error('\n❌ E2E测试运行失败:', error.message);
      console.error('错误详情:', error.stack);
      
      if (this.orchestrator) {
        console.log('\n🧹 执行清理...');
        await this.orchestrator.emergencyCleanup();
      }
      
      process.exit(1);
    }
  }

  async waitForServiceStability() {
    console.log('⏳ 等待服务稳定 (30秒)...');
    
    // 等待服务稳定期，确保所有服务完全就绪
    await new Promise(resolve => setTimeout(resolve, 30000));
    
    // 执行最终健康检查
    console.log('🔍 执行最终健康检查...');
    
    const healthChecks = [
      { 
        name: '后端健康检查', 
        url: 'http://localhost:3001/api/v1/health',
        expected: 200
      },
      { 
        name: '数据库健康检查', 
        url: 'http://localhost:3001/api/v1/health/database',
        expected: 200
      },
      { 
        name: '系统健康检查', 
        url: 'http://localhost:3001/api/v1/health/system',
        expected: 200
      },
      { 
        name: '前端可用性检查', 
        url: 'http://localhost:3000/',
        expected: 200
      }
    ];

    for (const check of healthChecks) {
      try {
        const response = await this.makeHttpRequest(check.url);
        if (response.statusCode === check.expected) {
          console.log(`  ✅ ${check.name} 通过`);
        } else {
          throw new Error(`状态码: ${response.statusCode}`);
        }
      } catch (error) {
        console.error(`  ❌ ${check.name} 失败: ${error.message}`);
        throw new Error(`健康检查失败: ${check.name}`);
      }
    }

    console.log('✅ 所有服务稳定性检查通过\n');
  }

  async runE2ETests() {
    console.log('🧪 开始执行IRCC表单工作流E2E测试...\n');
    
    const frontendDir = path.join(__dirname, '..', 'frontend');
    
    // E2E测试执行配置
    const testConfig = {
      // 使用headless模式进行CI/CD兼容
      headless: process.env.CI === 'true' || process.env.E2E_HEADLESS === 'true',
      // 设置基础URL
      baseUrl: 'http://localhost:3000',
      // 设置API URL
      apiUrl: 'http://localhost:3001/api/v1',
      // 测试超时时间
      timeout: 120000,
      // 重试次数
      retries: 2
    };

    console.log('📋 测试配置:');
    console.log(`  - 基础URL: ${testConfig.baseUrl}`);
    console.log(`  - API URL: ${testConfig.apiUrl}`);
    console.log(`  - Headless模式: ${testConfig.headless}`);
    console.log(`  - 超时时间: ${testConfig.timeout}ms`);
    console.log(`  - 重试次数: ${testConfig.retries}\n`);

    try {
      // 运行Cypress E2E测试
      const testCommand = testConfig.headless 
        ? 'npm run test:e2e:headless' 
        : 'npm run test:e2e:ircc';

      console.log(`🔨 执行测试命令: ${testCommand}`);
      
      const testResult = execSync(testCommand, {
        cwd: frontendDir,
        stdio: 'inherit',
        env: {
          ...process.env,
          CYPRESS_baseUrl: testConfig.baseUrl,
          CYPRESS_apiUrl: testConfig.apiUrl,
          CYPRESS_defaultCommandTimeout: testConfig.timeout.toString(),
          CYPRESS_requestTimeout: testConfig.timeout.toString(),
          CYPRESS_responseTimeout: testConfig.timeout.toString(),
          CYPRESS_pageLoadTimeout: (testConfig.timeout * 1.5).toString()
        },
        timeout: 600000 // 10分钟测试超时
      });

      console.log('\n✅ E2E测试执行成功！');
      
      // 收集测试结果
      this.collectTestResults(frontendDir);
      
    } catch (error) {
      console.error('\n❌ E2E测试执行失败');
      console.error('测试错误:', error.message);
      
      // 尝试收集失败信息
      this.collectFailureInfo(frontendDir);
      
      throw new Error('E2E测试失败');
    }
  }

  async collectTestResults(frontendDir) {
    console.log('\n📊 收集测试结果...');
    
    try {
      // 检查测试结果文件
      const resultsPath = path.join(frontendDir, 'cypress', 'results');
      const screenshotsPath = path.join(frontendDir, 'cypress', 'screenshots');
      const videosPath = path.join(frontendDir, 'cypress', 'videos');
      
      const fs = require('fs');
      
      // 统计测试结果
      let testStats = {
        screenshots: 0,
        videos: 0,
        reports: 0
      };
      
      if (fs.existsSync(screenshotsPath)) {
        const screenshots = fs.readdirSync(screenshotsPath, { recursive: true });
        testStats.screenshots = screenshots.filter(file => file.endsWith('.png')).length;
      }
      
      if (fs.existsSync(videosPath)) {
        const videos = fs.readdirSync(videosPath, { recursive: true });
        testStats.videos = videos.filter(file => file.endsWith('.mp4')).length;
      }
      
      console.log('📋 测试结果统计:');
      console.log(`  - 截图文件: ${testStats.screenshots}`);
      console.log(`  - 视频文件: ${testStats.videos}`);
      console.log(`  - 报告文件: ${testStats.reports}`);
      
    } catch (error) {
      console.log('⚠️ 测试结果收集失败:', error.message);
    }
  }

  async collectFailureInfo(frontendDir) {
    console.log('\n🔍 收集失败信息...');
    
    try {
      const fs = require('fs');
      
      // 检查截图目录
      const screenshotsPath = path.join(frontendDir, 'cypress', 'screenshots');
      if (fs.existsSync(screenshotsPath)) {
        const screenshots = fs.readdirSync(screenshotsPath, { recursive: true });
        console.log(`📸 失败截图: ${screenshots.length} 个`);
      }
      
      // 检查视频目录
      const videosPath = path.join(frontendDir, 'cypress', 'videos');
      if (fs.existsSync(videosPath)) {
        const videos = fs.readdirSync(videosPath, { recursive: true });
        console.log(`🎥 测试视频: ${videos.length} 个`);
      }
      
      console.log('\n💡 调试建议:');
      console.log('  1. 查看失败截图以了解UI状态');
      console.log('  2. 观看测试视频了解完整流程');
      console.log('  3. 检查服务器日志获取后端错误信息');
      console.log('  4. 验证测试数据是否正确初始化');
      
    } catch (error) {
      console.log('⚠️ 失败信息收集出错:', error.message);
    }
  }

  async makeHttpRequest(url) {
    const http = require('http');
    const https = require('https');
    
    return new Promise((resolve, reject) => {
      const client = url.startsWith('https://') ? https : http;
      
      const request = client.get(url, {
        timeout: 10000
      }, (response) => {
        resolve({
          statusCode: response.statusCode,
          headers: response.headers
        });
      });
      
      request.on('timeout', () => {
        request.destroy();
        reject(new Error('请求超时'));
      });
      
      request.on('error', (error) => {
        reject(error);
      });
    });
  }
}

// CLI执行
if (require.main === module) {
  const runner = new ImprovedE2ETestRunner();
  
  // 处理进程信号
  process.on('SIGINT', async () => {
    console.log('\n\n🛑 接收到中断信号...');
    if (runner.orchestrator) {
      await runner.orchestrator.shutdown();
    }
    process.exit(130);
  });
  
  process.on('SIGTERM', async () => {
    console.log('\n\n🛑 接收到终止信号...');
    if (runner.orchestrator) {
      await runner.orchestrator.shutdown();
    }
    process.exit(143);
  });
  
  // 启动测试运行器
  runner.run().catch((error) => {
    console.error('\n💥 测试运行器发生未捕获错误:', error);
    process.exit(1);
  });
}