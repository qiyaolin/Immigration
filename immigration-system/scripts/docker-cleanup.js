#!/usr/bin/env node
/**
 * Docker环境清理工具
 * 智能清理Docker容器、网络和卷，防止资源冲突
 */

const { exec } = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);

class DockerCleanup {
  constructor() {
    this.projectPrefix = 'immigration-';
    this.environments = ['dev', 'test'];
  }

  /**
   * 获取项目相关容器
   */
  async getProjectContainers(environment = null) {
    try {
      const { stdout } = await execAsync('docker ps -a --format "{{.Names}}\\t{{.Status}}"');
      const containers = stdout.trim().split('\n')
        .filter(line => line.includes(this.projectPrefix))
        .filter(line => !environment || line.includes(`-${environment}`))
        .map(line => {
          const [name, status] = line.split('\t');
          return { name, status, running: status.includes('Up') };
        });
      
      return containers;
    } catch (error) {
      return [];
    }
  }

  /**
   * 获取项目相关网络
   */
  async getProjectNetworks() {
    try {
      const { stdout } = await execAsync('docker network ls --format "{{.Name}}"');
      return stdout.trim().split('\n')
        .filter(name => name.includes('immigration-'));
    } catch (error) {
      return [];
    }
  }

  /**
   * 获取项目相关卷
   */
  async getProjectVolumes() {
    try {
      const { stdout } = await execAsync('docker volume ls --format "{{.Name}}"');
      return stdout.trim().split('\n')
        .filter(name => name.includes('immigration') || name.includes('postgres') || name.includes('minio'));
    } catch (error) {
      return [];
    }
  }

  /**
   * 停止并删除容器
   */
  async removeContainers(environment = null) {
    const containers = await this.getProjectContainers(environment);
    
    if (containers.length === 0) {
      console.log('ℹ️ 没有找到项目容器');
      return true;
    }

    console.log(`🐳 处理 ${containers.length} 个容器...`);
    
    for (const container of containers) {
      try {
        if (container.running) {
          console.log(`  🛑 停止容器: ${container.name}`);
          await execAsync(`docker stop ${container.name}`);
        }
        
        console.log(`  🗑️ 删除容器: ${container.name}`);
        await execAsync(`docker rm ${container.name}`);
        console.log(`  ✅ ${container.name} 已清理`);
      } catch (error) {
        console.log(`  ⚠️ ${container.name} 清理失败: ${error.message}`);
      }
    }
    
    return true;
  }

  /**
   * 清理网络
   */
  async removeNetworks() {
    const networks = await this.getProjectNetworks();
    
    if (networks.length === 0) {
      console.log('ℹ️ 没有找到项目网络');
      return true;
    }

    console.log(`🌐 清理 ${networks.length} 个网络...`);
    
    for (const network of networks) {
      try {
        await execAsync(`docker network rm ${network}`);
        console.log(`  ✅ 网络 ${network} 已清理`);
      } catch (error) {
        console.log(`  ⚠️ 网络 ${network} 清理失败: ${error.message}`);
      }
    }
    
    return true;
  }

  /**
   * 清理数据卷（可选）
   */
  async removeVolumes(force = false) {
    const volumes = await this.getProjectVolumes();
    
    if (volumes.length === 0) {
      console.log('ℹ️ 没有找到项目数据卷');
      return true;
    }

    if (!force) {
      console.log(`⚠️ 发现 ${volumes.length} 个数据卷，使用 --force 参数强制清理`);
      volumes.forEach(vol => console.log(`  📦 ${vol}`));
      return true;
    }

    console.log(`📦 清理 ${volumes.length} 个数据卷...`);
    
    for (const volume of volumes) {
      try {
        await execAsync(`docker volume rm ${volume}`);
        console.log(`  ✅ 数据卷 ${volume} 已清理`);
      } catch (error) {
        console.log(`  ⚠️ 数据卷 ${volume} 清理失败: ${error.message}`);
      }
    }
    
    return true;
  }

  /**
   * 完整环境重置
   */
  async fullReset(environment, includeVolumes = false) {
    console.log(`🔄 完整重置 ${environment || '所有'} 环境...\n`);
    
    // 1. 停止并删除容器
    await this.removeContainers(environment);
    
    // 2. 清理网络
    if (!environment || environment === 'all') {
      await this.removeNetworks();
    }
    
    // 3. 清理数据卷（可选）
    if (includeVolumes) {
      await this.removeVolumes(true);
    }
    
    // 4. 清理悬空镜像
    console.log('🖼️ 清理悬空镜像...');
    try {
      await execAsync('docker image prune -f');
      console.log('  ✅ 悬空镜像已清理');
    } catch (error) {
      console.log('  ⚠️ 镜像清理失败:', error.message);
    }
    
    console.log('\n🎉 环境重置完成！');
  }

  /**
   * 智能环境状态检查
   */
  async environmentStatus() {
    console.log('📊 Docker环境状态报告\n');
    
    // 容器状态
    const containers = await this.getProjectContainers();
    console.log(`🐳 容器状态 (${containers.length} 个):`);
    containers.forEach(c => {
      const status = c.running ? '🟢 运行中' : '🔴 已停止';
      console.log(`  ${status} ${c.name}`);
    });
    
    // 网络状态
    const networks = await this.getProjectNetworks();
    console.log(`\n🌐 网络状态 (${networks.length} 个):`);
    networks.forEach(n => console.log(`  📡 ${n}`));
    
    // 数据卷状态
    const volumes = await this.getProjectVolumes();
    console.log(`\n📦 数据卷状态 (${volumes.length} 个):`);
    volumes.forEach(v => console.log(`  💾 ${v}`));
    
    // 运行状态建议
    console.log('\n💡 建议操作:');
    const runningContainers = containers.filter(c => c.running);
    if (runningContainers.length > 0) {
      console.log('  🛑 停止运行中的容器: npm run docker:stop');
      console.log('  🧹 完整清理环境: npm run docker:reset');
    } else {
      console.log('  🚀 启动开发环境: npm run dev:docker');
      console.log('  🧪 启动测试环境: npm run test:docker');
    }
  }
}

// CLI接口
async function main() {
  const [,, command, environment, ...flags] = process.argv;
  const cleanup = new DockerCleanup();
  
  switch (command) {
    case 'cleanup':
    case 'clean':
      if (!environment || !['dev', 'test', 'all'].includes(environment)) {
        console.error('用法: node docker-cleanup.js cleanup <dev|test|all>');
        process.exit(1);
      }
      await cleanup.removeContainers(environment === 'all' ? null : environment);
      break;
      
    case 'reset':
      const includeVolumes = flags.includes('--volumes');
      await cleanup.fullReset(environment, includeVolumes);
      break;
      
    case 'status':
      await cleanup.environmentStatus();
      break;
      
    default:
      console.log(`
Docker环境清理工具 - Immigration System

用法:
  node docker-cleanup.js cleanup <dev|test|all>  清理指定环境容器
  node docker-cleanup.js reset [env] [--volumes] 完整重置环境
  node docker-cleanup.js status                  查看环境状态

示例:
  node docker-cleanup.js cleanup dev            清理开发环境
  node docker-cleanup.js reset test --volumes   重置测试环境（包含数据）
  node docker-cleanup.js status                 查看状态
`);
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error('❌ 执行失败:', error.message);
    process.exit(1);
  });
}

module.exports = DockerCleanup;