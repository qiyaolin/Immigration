#!/usr/bin/env node
/**
 * 智能启动脚本
 * 自动检测环境状态，处理冲突，安全启动服务
 */

const PortManager = require('./port-manager');
const DockerCleanup = require('./docker-cleanup');
const { exec, spawn } = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);

class SmartStarter {
  constructor() {
    this.portManager = new PortManager();
    this.dockerCleanup = new DockerCleanup();
  }

  /**
   * 智能环境检测
   */
  async detectEnvironmentState(environment) {
    console.log(`🔍 检测 ${environment} 环境状态...\n`);
    
    const state = {
      environment,
      portConflicts: [],
      runningContainers: [],
      orphanedContainers: [],
      networkConflicts: [],
      readyToStart: false
    };

    // 检查端口占用
    const envPorts = this.portManager.ports[environment];
    for (const [service, port] of Object.entries(envPorts)) {
      const processes = await this.portManager.checkPort(port);
      if (processes) {
        state.portConflicts.push({ service, port, processes });
      }
    }

    // 检查Docker容器
    const containers = await this.dockerCleanup.getProjectContainers(environment);
    state.runningContainers = containers.filter(c => c.running);
    state.orphanedContainers = containers.filter(c => !c.running);

    // 评估启动就绪状态
    state.readyToStart = (
      state.portConflicts.length === 0 && 
      state.runningContainers.length === 0
    );

    return state;
  }

  /**
   * 智能清理策略
   */
  async smartCleanup(state) {
    console.log('🧠 分析清理策略...\n');
    
    let cleanupActions = [];
    
    // 端口冲突处理策略
    if (state.portConflicts.length > 0) {
      console.log(`⚠️ 发现 ${state.portConflicts.length} 个端口冲突`);
      
      for (const conflict of state.portConflicts) {
        console.log(`  🚨 ${conflict.service}:${conflict.port} 被 ${conflict.processes.length} 个进程占用`);
        
        // 分析是否为项目进程
        let projectProcesses = 0;
        for (const process of conflict.processes) {
          const info = await this.portManager.getProcessInfo(process.pid);
          if (info && this.portManager.isProjectProcess(info.name)) {
            projectProcesses++;
          }
        }
        
        if (projectProcesses > 0) {
          cleanupActions.push({
            type: 'kill_processes',
            target: conflict.port,
            reason: `清理 ${conflict.service} 的 ${projectProcesses} 个项目进程`
          });
        } else {
          cleanupActions.push({
            type: 'port_change',
            target: conflict.port,
            reason: `${conflict.service} 被外部进程占用，建议更换端口`
          });
        }
      }
    }

    // Docker容器处理策略
    if (state.runningContainers.length > 0) {
      console.log(`🐳 发现 ${state.runningContainers.length} 个运行中的项目容器`);
      
      cleanupActions.push({
        type: 'stop_containers',
        target: state.runningContainers,
        reason: '停止现有容器避免冲突'
      });
    }

    if (state.orphanedContainers.length > 0) {
      console.log(`🗑️ 发现 ${state.orphanedContainers.length} 个孤儿容器`);
      
      cleanupActions.push({
        type: 'remove_orphans',
        target: state.orphanedContainers,
        reason: '清理孤儿容器释放资源'
      });
    }

    return cleanupActions;
  }

  /**
   * 执行清理操作
   */
  async executeCleanupActions(actions) {
    if (actions.length === 0) {
      console.log('✅ 无需清理，环境状态良好\n');
      return true;
    }

    console.log(`🔧 执行 ${actions.length} 个清理操作...\n`);
    
    for (const action of actions) {
      console.log(`📋 ${action.reason}`);
      
      try {
        switch (action.type) {
          case 'kill_processes':
            const processes = await this.portManager.checkPort(action.target);
            if (processes) {
              for (const process of processes) {
                await this.portManager.killProcess(process.pid);
              }
            }
            break;
            
          case 'stop_containers':
            for (const container of action.target) {
              await execAsync(`docker stop ${container.name}`);
            }
            break;
            
          case 'remove_orphans':
            for (const container of action.target) {
              await execAsync(`docker rm ${container.name}`);
            }
            break;
            
          case 'port_change':
            console.log(`  ⚠️ 建议手动更换端口 ${action.target}`);
            break;
        }
        
        console.log(`  ✅ 完成\n`);
        
      } catch (error) {
        console.log(`  ❌ 失败: ${error.message}\n`);
      }
    }
    
    return true;
  }

  /**
   * 等待服务就绪
   */
  async waitForServices(environment, timeout = 60000) {
    console.log('⏳ 等待服务启动...\n');
    
    const startTime = Date.now();
    const envPorts = this.portManager.ports[environment];
    
    while (Date.now() - startTime < timeout) {
      let allReady = true;
      
      for (const [service, port] of Object.entries(envPorts)) {
        const processes = await this.portManager.checkPort(port);
        if (!processes) {
          allReady = false;
          break;
        }
      }
      
      if (allReady) {
        console.log('✅ 所有服务已就绪\n');
        return true;
      }
      
      // 等待2秒后重试
      await new Promise(resolve => setTimeout(resolve, 2000));
      process.stdout.write('.');
    }
    
    console.log('\n⚠️ 等待超时，部分服务可能未就绪\n');
    return false;
  }

  /**
   * 智能启动流程
   */
  async smartStart(environment, options = {}) {
    const { 
      force = false, 
      skipCleanup = false, 
      verbose = false,
      detached = false 
    } = options;
    
    console.log(`🚀 智能启动 ${environment} 环境\n`);
    
    try {
      // 1. 环境状态检测
      const state = await this.detectEnvironmentState(environment);
      
      if (verbose) {
        console.log('📊 环境状态:', JSON.stringify(state, null, 2));
      }
      
      // 2. 如果环境已就绪且未强制重启
      if (state.readyToStart && state.runningContainers.length > 0 && !force) {
        console.log('✅ 环境已运行，无需重启');
        console.log('💡 使用 --force 强制重启\n');
        return true;
      }
      
      // 3. 智能清理
      if (!skipCleanup) {
        const actions = await this.smartCleanup(state);
        await this.executeCleanupActions(actions);
        
        // 等待清理完成
        await new Promise(resolve => setTimeout(resolve, 3000));
      }
      
      // 4. 启动Docker Compose
      console.log('🐳 启动Docker服务...');
      
      const composeFile = environment === 'development' ? 
        'deployment/docker/docker-compose.dev.yml' :
        'deployment/docker/docker-compose.test.yml';
      
      const command = `docker-compose -f ${composeFile} up ${detached ? '-d' : ''}`;
      
      if (detached) {
        await execAsync(command);
        console.log('✅ 服务已在后台启动\n');
        
        // 等待服务就绪
        const ready = await this.waitForServices(environment);
        if (ready) {
          await this.portManager.healthCheck(environment);
        }
      } else {
        console.log('📺 前台运行模式，按 Ctrl+C 停止...\n');
        
        // 前台运行
        const child = spawn('docker-compose', ['-f', composeFile, 'up'], {
          stdio: 'inherit',
          cwd: process.cwd()
        });
        
        // 等待子进程结束
        await new Promise((resolve, reject) => {
          child.on('close', resolve);
          child.on('error', reject);
        });
      }
      
      return true;
      
    } catch (error) {
      console.error('❌ 启动失败:', error.message);
      return false;
    }
  }

  /**
   * 优雅停止
   */
  async gracefulStop(environment) {
    console.log(`🛑 优雅停止 ${environment} 环境...\n`);
    
    const composeFile = environment === 'development' ? 
      'deployment/docker/docker-compose.dev.yml' :
      'deployment/docker/docker-compose.test.yml';
    
    try {
      // 1. 停止服务
      console.log('🛑 停止Docker服务...');
      await execAsync(`docker-compose -f ${composeFile} down`);
      
      // 2. 等待完全停止
      console.log('⏳ 等待服务停止...');
      await new Promise(resolve => setTimeout(resolve, 5000));
      
      // 3. 验证清理
      const state = await this.detectEnvironmentState(environment);
      if (state.readyToStart && state.runningContainers.length === 0) {
        console.log('✅ 环境已完全停止\n');
      } else {
        console.log('⚠️ 部分资源未完全释放\n');
        
        // 强制清理剩余资源
        await this.portManager.cleanupPorts(environment);
        await this.dockerCleanup.removeContainers(environment);
      }
      
      return true;
      
    } catch (error) {
      console.error('❌ 停止失败:', error.message);
      return false;
    }
  }
}

// CLI命令处理
if (require.main === module) {
  const [,, command, environment, ...flags] = process.argv;
  const starter = new SmartStarter();
  
  (async () => {
    switch (command) {
      case 'start':
        if (!environment || !['dev', 'test'].includes(environment)) {
          console.error('用法: node smart-start.js start <dev|test> [--force] [--detached] [--verbose]');
          process.exit(1);
        }
        
        const options = {
          force: flags.includes('--force'),
          detached: flags.includes('--detached'),
          verbose: flags.includes('--verbose'),
          skipCleanup: flags.includes('--skip-cleanup')
        };
        
        const success = await starter.smartStart(
          environment === 'dev' ? 'development' : 'test', 
          options
        );
        process.exit(success ? 0 : 1);
        break;
        
      case 'stop':
        if (!environment || !['dev', 'test'].includes(environment)) {
          console.error('用法: node smart-start.js stop <dev|test>');
          process.exit(1);
        }
        
        const stopped = await starter.gracefulStop(
          environment === 'dev' ? 'development' : 'test'
        );
        process.exit(stopped ? 0 : 1);
        break;
        
      case 'daemon':
        await starter.startDaemon();
        break;
        
      case 'check':
        await starter.oneTimeCleanup();
        break;
        
      default:
        console.log(`
智能启动管理器 - Immigration System

用法:
  node smart-start.js start <dev|test> [选项]   智能启动环境
  node smart-start.js stop <dev|test>          优雅停止环境
  node smart-start.js daemon                   启动监控守护进程
  node smart-start.js check                    系统状态检查

启动选项:
  --force          强制重启（即使环境已运行）
  --detached       后台模式启动
  --verbose        详细输出模式
  --skip-cleanup   跳过自动清理

示例:
  node smart-start.js start dev --detached     后台启动开发环境
  node smart-start.js start test --force       强制重启测试环境
  node smart-start.js stop dev                 停止开发环境
`);
    }
  })().catch(error => {
    console.error('❌ 执行失败:', error.message);
    process.exit(1);
  });
}

module.exports = SmartStarter;