#!/usr/bin/env node
/**
 * 智能端口管理器
 * 自动检测端口占用，清理僵尸进程，确保环境启动无冲突
 */

const { exec, spawn } = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);

class PortManager {
  constructor() {
    // 项目使用的端口配置
    this.ports = {
      development: {
        backend: 3000,
        frontend: 3000,
        postgres: 5432,
        redis: 6379,
        minio_api: 9000,
        minio_console: 9001
      },
      test: {
        backend: 3001,
        postgres: 5433,
        redis: 6380,
        minio_api: 9002,
        minio_console: 9003
      }
    };
  }

  /**
   * 检查端口占用情况
   */
  async checkPort(port) {
    try {
      const { stdout } = await execAsync(`netstat -ano | findstr :${port}`);
      if (stdout.trim()) {
        const lines = stdout.trim().split('\n');
        const processes = [];
        
        for (const line of lines) {
          const parts = line.trim().split(/\s+/);
          if (parts.length >= 5) {
            const pid = parts[parts.length - 1];
            const state = parts[3];
            processes.push({ pid, state, line });
          }
        }
        
        return processes.length > 0 ? processes : null;
      }
      return null;
    } catch (error) {
      return null; // 端口未占用
    }
  }

  /**
   * 获取进程信息
   */
  async getProcessInfo(pid) {
    try {
      const { stdout } = await execAsync(`tasklist /FI "PID eq ${pid}" /FO CSV`);
      const lines = stdout.trim().split('\n');
      if (lines.length > 1) {
        const data = lines[1].split(',').map(s => s.replace(/"/g, ''));
        return {
          name: data[0],
          pid: data[1],
          memory: data[4]
        };
      }
      return null;
    } catch (error) {
      return null;
    }
  }

  /**
   * 强制终止进程
   */
  async killProcess(pid) {
    try {
      await execAsync(`taskkill /PID ${pid} /F`);
      return true;
    } catch (error) {
      console.error(`❌ 无法终止进程 ${pid}:`, error.message);
      return false;
    }
  }

  /**
   * 检查Docker容器占用端口
   */
  async getDockerContainers() {
    try {
      const { stdout } = await execAsync('docker ps --format "table {{.Names}}\\t{{.Ports}}"');
      return stdout.trim().split('\n').slice(1); // 跳过标题行
    } catch (error) {
      return [];
    }
  }

  /**
   * 停止相关Docker容器
   */
  async stopDockerContainers(environment = 'all') {
    try {
      const containers = await this.getDockerContainers();
      const targetContainers = containers.filter(line => 
        line.includes('immigration-') && 
        (environment === 'all' || line.includes(`-${environment}`))
      );

      if (targetContainers.length > 0) {
        console.log(`🐳 停止 ${targetContainers.length} 个Docker容器...`);
        
        for (const container of targetContainers) {
          const name = container.split('\t')[0];
          try {
            await execAsync(`docker stop ${name}`);
            console.log(`  ✅ 停止容器: ${name}`);
          } catch (error) {
            console.log(`  ⚠️ 容器 ${name} 可能已停止`);
          }
        }
      } else {
        console.log('ℹ️ 没有找到运行中的项目容器');
      }
    } catch (error) {
      console.log('ℹ️ Docker未运行或无权限访问');
    }
  }

  /**
   * 全面端口清理
   */
  async cleanupPorts(environment) {
    console.log(`🧹 清理 ${environment} 环境端口...\n`);
    
    const envPorts = this.ports[environment];
    if (!envPorts) {
      console.error(`❌ 未知环境: ${environment}`);
      return false;
    }

    let cleaned = 0;
    let conflicts = 0;

    // 检查每个端口
    for (const [service, port] of Object.entries(envPorts)) {
      console.log(`🔍 检查 ${service} 端口 ${port}...`);
      
      const processes = await this.checkPort(port);
      if (processes) {
        conflicts++;
        console.log(`  ⚠️ 端口 ${port} 被占用:`);
        
        for (const process of processes) {
          const info = await this.getProcessInfo(process.pid);
          if (info) {
            console.log(`    📋 ${info.name} (PID: ${info.pid})`);
            
            // 如果是项目相关进程，自动清理
            if (this.isProjectProcess(info.name)) {
              console.log(`    🔄 终止项目进程 ${info.pid}...`);
              const killed = await this.killProcess(info.pid);
              if (killed) {
                cleaned++;
                console.log(`    ✅ 已清理`);
              }
            } else {
              console.log(`    ⚠️ 外部进程，需要手动处理`);
            }
          }
        }
      } else {
        console.log(`  ✅ 端口 ${port} 可用`);
      }
    }

    // 停止Docker容器
    await this.stopDockerContainers(environment);

    console.log(`\n📊 清理结果:`);
    console.log(`  - 端口冲突: ${conflicts} 个`);
    console.log(`  - 已清理: ${cleaned} 个`);
    
    return conflicts === 0 || cleaned > 0;
  }

  /**
   * 判断是否为项目相关进程
   */
  isProjectProcess(processName) {
    const projectProcesses = [
      'node.exe',
      'npm.exe', 
      'postgres.exe',
      'redis-server.exe',
      'minio.exe'
    ];
    
    return projectProcesses.some(p => 
      processName.toLowerCase().includes(p.toLowerCase())
    );
  }

  /**
   * 启动前预检查
   */
  async preStartupCheck(environment) {
    console.log(`🚀 ${environment} 环境启动前检查...\n`);
    
    // 清理端口
    const cleaned = await this.cleanupPorts(environment);
    
    // 等待端口释放
    console.log('⏳ 等待端口释放...');
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // 二次验证
    console.log('🔄 二次验证端口状态...');
    const envPorts = this.ports[environment];
    let allClear = true;
    
    for (const [service, port] of Object.entries(envPorts)) {
      const processes = await this.checkPort(port);
      if (processes) {
        console.log(`❌ 端口 ${port} 仍被占用`);
        allClear = false;
      } else {
        console.log(`✅ 端口 ${port} 可用`);
      }
    }
    
    if (allClear) {
      console.log('\n🎉 环境清理完成，可以安全启动！');
    } else {
      console.log('\n⚠️ 仍有端口冲突，请手动处理剩余进程');
    }
    
    return allClear;
  }

  /**
   * 生成环境启动脚本
   */
  generateStartupScript(environment) {
    const scripts = {
      development: `
@echo off
echo 🚀 启动开发环境...
echo.

REM 预检查和清理
node scripts/port-manager.js cleanup dev
if errorlevel 1 goto error

REM 启动Docker服务
echo 🐳 启动Docker服务...
docker-compose -f deployment/docker/docker-compose.dev.yml up -d
if errorlevel 1 goto error

REM 等待服务就绪
echo ⏳ 等待服务启动...
timeout /t 30

REM 健康检查
echo 🏥 服务健康检查...
node scripts/port-manager.js health dev

echo.
echo ✅ 开发环境启动完成！
echo 🌐 前端: http://localhost:3000
echo 🔧 后端: http://localhost:3001
echo 📊 MinIO控制台: http://localhost:9001
goto end

:error
echo ❌ 启动失败，请检查错误信息
exit /b 1

:end
`,
      test: `
@echo off
echo 🧪 启动测试环境...
echo.

REM 预检查和清理
node scripts/port-manager.js cleanup test
if errorlevel 1 goto error

REM 启动测试Docker服务
echo 🐳 启动测试Docker服务...
docker-compose -f docker-compose.test.yml up -d
if errorlevel 1 goto error

REM 等待服务就绪
echo ⏳ 等待服务启动...
timeout /t 45

REM 健康检查
echo 🏥 服务健康检查...
node scripts/port-manager.js health test

echo.
echo ✅ 测试环境启动完成！
echo 🧪 测试API: http://localhost:3002
echo 📊 MinIO控制台: http://localhost:9003
goto end

:error
echo ❌ 启动失败，请检查错误信息
exit /b 1

:end
`
    };
    
    return scripts[environment];
  }

  /**
   * 服务健康检查
   */
  async healthCheck(environment) {
    console.log(`🏥 ${environment} 环境健康检查...\n`);
    
    const envPorts = this.ports[environment];
    const healthResults = {};
    
    for (const [service, port] of Object.entries(envPorts)) {
      console.log(`🔍 检查 ${service}:${port}...`);
      
      try {
        // 简单的端口连通性测试
        const isListening = await this.checkPort(port);
        if (isListening) {
          console.log(`  ✅ ${service} 运行正常`);
          healthResults[service] = 'healthy';
        } else {
          console.log(`  ❌ ${service} 未响应`);
          healthResults[service] = 'unhealthy';
        }
      } catch (error) {
        console.log(`  ⚠️ ${service} 检查失败: ${error.message}`);
        healthResults[service] = 'error';
      }
    }
    
    const healthy = Object.values(healthResults).filter(s => s === 'healthy').length;
    const total = Object.keys(healthResults).length;
    
    console.log(`\n📊 健康状态: ${healthy}/${total} 服务正常`);
    
    return healthy === total;
  }
}

// CLI接口
async function main() {
  const [,, command, environment] = process.argv;
  const manager = new PortManager();
  
  switch (command) {
    case 'cleanup':
      if (!environment) {
        console.error('用法: node port-manager.js cleanup <dev|test>');
        process.exit(1);
      }
      await manager.cleanupPorts(environment);
      break;
      
    case 'check':
      if (!environment) {
        console.error('用法: node port-manager.js check <dev|test>');
        process.exit(1);
      }
      await manager.preStartupCheck(environment);
      break;
      
    case 'health':
      if (!environment) {
        console.error('用法: node port-manager.js health <dev|test>');
        process.exit(1);
      }
      const healthy = await manager.healthCheck(environment);
      process.exit(healthy ? 0 : 1);
      break;
      
    case 'generate-scripts':
      const fs = require('fs');
      const devScript = manager.generateStartupScript('development');
      const testScript = manager.generateStartupScript('test');
      
      fs.writeFileSync('start-dev.bat', devScript);
      fs.writeFileSync('start-test.bat', testScript);
      console.log('✅ 生成启动脚本: start-dev.bat, start-test.bat');
      break;
      
    default:
      console.log(`
智能端口管理器 - Immigration System

用法:
  node port-manager.js cleanup <dev|test>    清理环境端口冲突
  node port-manager.js check <dev|test>      启动前检查
  node port-manager.js health <dev|test>     服务健康检查
  node port-manager.js generate-scripts      生成启动脚本

示例:
  node port-manager.js cleanup dev           清理开发环境
  node port-manager.js check test            测试环境预检查
  node port-manager.js health dev            开发环境健康检查
`);
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error('❌ 执行失败:', error.message);
    process.exit(1);
  });
}

module.exports = PortManager;