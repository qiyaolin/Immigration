#!/usr/bin/env node

/**
 * IRCC Form Workflow E2E Test Runner
 * 自动化运行IRCC表单工作流E2E测试的完整脚本
 */

const { execSync, spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

console.log('🚀 启动IRCC表单工作流E2E测试...\n');

const frontendDir = path.join(__dirname, '..', 'frontend');
const backendDir = path.join(__dirname, '..', 'backend');

function runCommand(command, cwd = process.cwd(), options = {}) {
  console.log(`📋 运行命令: ${command}`);
  console.log(`📁 目录: ${cwd}\n`);
  
  try {
    const result = execSync(command, { 
      cwd, 
      stdio: 'inherit',
      encoding: 'utf-8',
      ...options 
    });
    return { success: true, result };
  } catch (error) {
    console.error(`❌ 命令执行失败: ${command}`);
    console.error(`错误信息: ${error.message}\n`);
    return { success: false, error };
  }
}

async function waitForService(port, maxAttempts = 30) {
  console.log(`⏳ 等待端口 ${port} 服务启动...`);
  
  for (let i = 0; i < maxAttempts; i++) {
    try {
      execSync(`npx wait-port localhost:${port} -t 2000`, { stdio: 'pipe' });
      console.log(`✅ 端口 ${port} 服务已就绪\n`);
      return true;
    } catch (error) {
      if (i === maxAttempts - 1) {
        console.log(`❌ 端口 ${port} 服务启动超时\n`);
        return false;
      }
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
  return false;
}

async function main() {
  try {
    console.log('🏗️  第一阶段：环境准备\n');
    
    // 1. 清理旧环境和数据卷
    console.log('🧹 清理Docker环境...');
    runCommand('npm run docker:cleanup', frontendDir);
    runCommand('npm run test:db:down', frontendDir);
    
    // 强制清理匿名卷
    console.log('🗑️ 清理Docker数据卷...');
    try {
      runCommand('docker volume prune -f', frontendDir);
    } catch (error) {
      console.log('⚠️ 数据卷清理失败（可能没有卷需要清理）');
    }
    
    // 2. 启动测试数据库
    console.log('🗄️  启动测试数据库...');
    const dbResult = runCommand('npm run test:db:up', frontendDir);
    if (!dbResult.success) {
      throw new Error('测试数据库启动失败');
    }
    
    // 3. 等待数据库就绪
    const dbReady = await waitForService(5433);
    if (!dbReady) {
      throw new Error('测试数据库无法连接');
    }
    
    // 4. 重置并初始化测试数据库
    console.log('🔧 重置测试数据库...');
    const resetResult = runCommand('npm run db:reset', backendDir, { env: { ...process.env, NODE_ENV: 'test' } });
    if (!resetResult.success) {
      console.log('⚠️ 数据库重置失败，尝试直接迁移...');
      const dbResult1 = runCommand('npm run db:migrate', backendDir, { env: { ...process.env, NODE_ENV: 'test' } });
      if (!dbResult1.success) {
        throw new Error('数据库迁移失败');
      }
    }
    
    console.log('🌱 初始化种子数据...');
    const dbResult2 = runCommand('npm run db:seed', backendDir, { env: { ...process.env, NODE_ENV: 'test' } });
    if (!dbResult2.success) {
      throw new Error('数据库种子数据初始化失败');
    }
    
    console.log('✅ 第一阶段完成：环境准备就绪\n');
    
    console.log('🚀 第二阶段：应用服务启动\n');
    
    // 5. 启动后端服务
    console.log('⚙️  启动后端服务...');
    const backendProcess = spawn('npm', ['run', 'dev:test'], {
      cwd: backendDir,
      stdio: 'pipe',
      detached: false,
      env: { ...process.env, NODE_ENV: 'test' }
    });
    
    // 6. 等待后端就绪
    const backendReady = await waitForService(3001);
    if (!backendReady) {
      backendProcess.kill();
      throw new Error('后端服务启动失败');
    }
    
    // 7. 启动前端服务
    console.log('🖥️  启动前端服务...');
    const frontendProcess = spawn('npm', ['run', 'dev'], {
      cwd: frontendDir,
      stdio: 'pipe',
      detached: false
    });
    
    // 8. 等待前端就绪
    const frontendReady = await waitForService(3000);
    if (!frontendReady) {
      backendProcess.kill();
      frontendProcess.kill();
      throw new Error('前端服务启动失败');
    }
    
    console.log('✅ 第二阶段完成：应用服务就绪\n');
    
    console.log('🧪 第三阶段：执行E2E测试\n');
    
    // 9. 执行IRCC表单工作流E2E测试
    console.log('📝 运行IRCC表单工作流测试...');
    const testResult = runCommand('npm run test:e2e:ircc', frontendDir);
    
    // 10. 清理服务
    console.log('\n🧹 第四阶段：环境清理');
    
    console.log('🛑 停止应用服务...');
    if (backendProcess && !backendProcess.killed) {
      backendProcess.kill('SIGTERM');
    }
    if (frontendProcess && !frontendProcess.killed) {
      frontendProcess.kill('SIGTERM');
    }
    
    console.log('🗄️  停止测试数据库...');
    runCommand('npm run test:db:down', frontendDir);
    
    if (testResult.success) {
      console.log('\n🎉 IRCC表单工作流E2E测试执行成功！');
      console.log('✅ 所有关键用户路径测试通过');
      console.log('✅ 协作注释工作流验证完成');
      console.log('✅ 表单提交流程验证完成');
      process.exit(0);
    } else {
      console.log('\n❌ IRCC表单工作流E2E测试执行失败');
      process.exit(1);
    }
    
  } catch (error) {
    console.error('\n💥 测试运行过程中发生错误:');
    console.error(error.message);
    
    console.log('\n🧹 执行紧急清理...');
    
    // 紧急清理
    try {
      runCommand('npm run docker:cleanup', frontendDir);
      runCommand('npm run test:db:down', frontendDir);
    } catch (cleanupError) {
      console.error('清理过程中发生错误:', cleanupError.message);
    }
    
    process.exit(1);
  }
}

// 处理进程信号
process.on('SIGINT', () => {
  console.log('\n\n🛑 接收到中断信号，正在清理...');
  
  try {
    runCommand('npm run docker:cleanup', frontendDir);
    runCommand('npm run test:db:down', frontendDir);
  } catch (error) {
    console.error('清理过程中发生错误:', error.message);
  }
  
  process.exit(130);
});

process.on('SIGTERM', () => {
  console.log('\n\n🛑 接收到终止信号，正在清理...');
  
  try {
    runCommand('npm run docker:cleanup', frontendDir);
    runCommand('npm run test:db:down', frontendDir);
  } catch (error) {
    console.error('清理过程中发生错误:', error.message);
  }
  
  process.exit(143);
});

// 运行主函数
main().catch(error => {
  console.error('未捕获的错误:', error);
  process.exit(1);
});