#!/usr/bin/env node
/**
 * 自动环境清理守护进程
 * 监控系统状态，自动清理僵尸进程和资源
 */

const PortManager = require('./port-manager');
const DockerCleanup = require('./docker-cleanup');
const { exec } = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);

class AutoCleanupDaemon {
  constructor() {
    this.portManager = new PortManager();
    this.dockerCleanup = new DockerCleanup();
    this.isRunning = false;
    this.checkInterval = 30000; // 30秒检查一次
    this.conflictThreshold = 3; // 连续3次冲突触发自动清理
    this.conflictCount = {};
  }

  /**
   * 检测系统状态
   */
  async checkSystemStatus() {
    const status = {
      timestamp: new Date().toISOString(),
      portConflicts: {},
      orphanedContainers: [],
      resourceUsage: {}
    };

    // 检查端口冲突
    for (const environment of ['development', 'test']) {
      status.portConflicts[environment] = {};
      
      for (const [service, port] of Object.entries(this.portManager.ports[environment])) {
        const processes = await this.portManager.checkPort(port);
        if (processes) {
          status.portConflicts[environment][service] = {
            port,
            processes: processes.length,
            details: processes
          };
        }
      }
    }

    // 检查孤儿容器
    const containers = await this.dockerCleanup.getProjectContainers();
    status.orphanedContainers = containers.filter(c => 
      !c.running && c.status.includes('Exited')
    );

    return status;
  }

  /**
   * 自动清理逻辑
   */
  async performAutoCleaning(status) {
    let cleanupPerformed = false;

    // 处理端口冲突
    for (const [environment, conflicts] of Object.entries(status.portConflicts)) {
      if (Object.keys(conflicts).length > 0) {
        // 增加冲突计数
        this.conflictCount[environment] = (this.conflictCount[environment] || 0) + 1;
        
        console.log(`⚠️ ${environment} 环境检测到 ${Object.keys(conflicts).length} 个端口冲突`);
        
        // 达到阈值自动清理
        if (this.conflictCount[environment] >= this.conflictThreshold) {
          console.log(`🧹 触发 ${environment} 环境自动清理...`);
          
          await this.portManager.cleanupPorts(environment);
          await this.dockerCleanup.removeContainers(environment);
          
          this.conflictCount[environment] = 0;
          cleanupPerformed = true;
        }
      } else {
        // 重置冲突计数
        this.conflictCount[environment] = 0;
      }
    }

    // 清理孤儿容器
    if (status.orphanedContainers.length > 0) {
      console.log(`🗑️ 清理 ${status.orphanedContainers.length} 个孤儿容器...`);
      
      for (const container of status.orphanedContainers) {
        try {
          await execAsync(`docker rm ${container.name}`);
          console.log(`  ✅ 已清理: ${container.name}`);
          cleanupPerformed = true;
        } catch (error) {
          console.log(`  ⚠️ 清理失败: ${container.name}`);
        }
      }
    }

    return cleanupPerformed;
  }

  /**
   * 生成状态报告
   */
  generateReport(status, cleanupPerformed) {
    const conflicts = Object.values(status.portConflicts)
      .reduce((total, env) => total + Object.keys(env).length, 0);
    
    const report = {
      timestamp: status.timestamp,
      summary: {
        totalConflicts: conflicts,
        orphanedContainers: status.orphanedContainers.length,
        cleanupPerformed
      },
      recommendations: []
    };

    // 生成建议
    if (conflicts > 0) {
      report.recommendations.push('考虑使用 npm run docker:reset 完全重置环境');
    }
    
    if (status.orphanedContainers.length > 5) {
      report.recommendations.push('系统中存在过多孤儿容器，建议定期清理');
    }

    return report;
  }

  /**
   * 启动监控守护进程
   */
  async startDaemon() {
    if (this.isRunning) {
      console.log('⚠️ 守护进程已在运行');
      return;
    }

    this.isRunning = true;
    console.log('🛡️ 启动自动清理守护进程...');
    console.log(`📊 监控间隔: ${this.checkInterval / 1000}秒`);
    console.log(`🚨 冲突阈值: ${this.conflictThreshold}次`);
    console.log('');

    while (this.isRunning) {
      try {
        // 检查系统状态
        const status = await this.checkSystemStatus();
        
        // 执行自动清理
        const cleaned = await this.performAutoCleaning(status);
        
        // 生成报告
        const report = this.generateReport(status, cleaned);
        
        // 输出状态（仅在有问题时）
        if (report.summary.totalConflicts > 0 || cleaned) {
          console.log(`📊 [${new Date().toLocaleTimeString()}] 状态检查:`);
          console.log(`  端口冲突: ${report.summary.totalConflicts}`);
          console.log(`  孤儿容器: ${report.summary.orphanedContainers}`);
          console.log(`  已清理: ${cleaned ? '是' : '否'}`);
          
          if (report.recommendations.length > 0) {
            console.log(`  建议: ${report.recommendations.join(', ')}`);
          }
          console.log('');
        }
        
        // 等待下次检查
        await new Promise(resolve => setTimeout(resolve, this.checkInterval));
        
      } catch (error) {
        console.error('❌ 监控循环错误:', error.message);
        
        // 短暂等待后继续
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }
  }

  /**
   * 停止守护进程
   */
  stopDaemon() {
    this.isRunning = false;
    console.log('🛑 停止自动清理守护进程');
  }

  /**
   * 一次性系统检查和清理
   */
  async oneTimeCleanup() {
    console.log('🔍 执行一次性系统清理...\n');
    
    const status = await this.checkSystemStatus();
    const cleaned = await this.performAutoCleaning(status);
    const report = this.generateReport(status, cleaned);
    
    console.log('📋 清理结果:');
    console.log(`  端口冲突: ${report.summary.totalConflicts}`);
    console.log(`  孤儿容器: ${report.summary.orphanedContainers}`);
    console.log(`  执行清理: ${cleaned ? '是' : '否'}`);
    
    if (report.recommendations.length > 0) {
      console.log('\n💡 建议:');
      report.recommendations.forEach(rec => console.log(`  - ${rec}`));
    }
    
    return cleaned;
  }

  /**
   * 创建系统服务脚本
   */
  generateServiceScript() {
    return `
@echo off
title Immigration System Auto Cleanup Daemon

echo 🛡️ 移民系统自动清理守护进程
echo 📊 监控端口冲突和资源泄露
echo ⚠️ 按 Ctrl+C 停止监控
echo.

cd /d "%~dp0"
node scripts/auto-cleanup.js daemon

pause
`;
  }
}

// CLI接口
async function main() {
  const [,, command, ...args] = process.argv;
  const daemon = new AutoCleanupDaemon();
  
  // 处理Ctrl+C信号
  process.on('SIGINT', () => {
    daemon.stopDaemon();
    process.exit(0);
  });
  
  switch (command) {
    case 'daemon':
      await daemon.startDaemon();
      break;
      
    case 'check':
      await daemon.oneTimeCleanup();
      break;
      
    case 'generate-service':
      const fs = require('fs');
      const script = daemon.generateServiceScript();
      fs.writeFileSync('auto-cleanup-daemon.bat', script);
      console.log('✅ 生成守护进程启动脚本: auto-cleanup-daemon.bat');
      break;
      
    default:
      console.log(`
自动环境清理守护进程 - Immigration System

用法:
  node auto-cleanup.js daemon           启动后台监控守护进程
  node auto-cleanup.js check            执行一次性检查和清理
  node auto-cleanup.js generate-service 生成Windows服务脚本

特性:
  🔍 自动检测端口冲突
  🧹 智能清理僵尸进程
  📊 监控Docker容器状态
  🚨 冲突阈值触发清理
  📋 生成清理报告

建议:
  开发期间运行守护进程以防止端口冲突问题
`);
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error('❌ 执行失败:', error.message);
    process.exit(1);
  });
}

module.exports = AutoCleanupDaemon;