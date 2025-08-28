/**
 * Health Check Routes - API健康检查端点
 * 用于E2E测试服务编排器的健康状态验证
 */

import { Router, Request, Response } from 'express';
import { AppDataSource } from '../config/database';
import { getCurrentConfig } from '../config/env';

const router = Router();

/**
 * 基本健康检查
 */
router.get('/health', async (req: Request, res: Response) => {
  try {
    const startTime = Date.now();
    
    // 基础服务状态
    const healthStatus = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: process.env.NODE_ENV,
      version: process.env.npm_package_version || '1.0.0',
      responseTime: 0,
      services: {
        api: 'healthy',
        database: 'unknown',
        cache: 'unknown',
        storage: 'unknown'
      }
    };

    // 计算响应时间
    healthStatus.responseTime = Date.now() - startTime;
    
    res.status(200).json({
      success: true,
      data: healthStatus
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: 'Health check failed',
      message: error.message
    });
  }
});

/**
 * 数据库健康检查
 */
router.get('/health/database', async (req: Request, res: Response) => {
  try {
    const startTime = Date.now();
    
    if (!AppDataSource.isInitialized) {
      return res.status(503).json({
        success: false,
        error: 'Database not initialized'
      });
    }

    // 执行简单查询测试数据库连接
    const result = await AppDataSource.query('SELECT 1 as health, version() as version');
    const responseTime = Date.now() - startTime;
    
    // 检查连接池状态
    const driver = AppDataSource.driver as any;
    let poolInfo = null;
    
    if (driver.master && driver.master.pool) {
      const pool = driver.master.pool;
      poolInfo = {
        totalConnections: pool.totalCount || 0,
        idleConnections: pool.idleCount || 0,
        waitingClients: pool.waitingCount || 0
      };
    }

    const databaseHealth = {
      status: 'healthy',
      responseTime,
      connection: {
        isInitialized: AppDataSource.isInitialized,
        isConnected: true,
        database: AppDataSource.options.database,
        host: AppDataSource.options.host,
        port: AppDataSource.options.port
      },
      pool: poolInfo,
      version: result[0]?.version ? result[0].version.split(' ')[1] : 'unknown',
      timestamp: new Date().toISOString()
    };

    res.status(200).json({
      success: true,
      data: databaseHealth
    });
  } catch (error: any) {
    res.status(503).json({
      success: false,
      error: 'Database health check failed',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * 缓存健康检查 (Redis)
 */
router.get('/health/cache', async (req: Request, res: Response) => {
  try {
    const startTime = Date.now();
    
    // 这里应该添加Redis连接检查
    // 暂时返回基本状态
    const cacheHealth = {
      status: 'healthy', // 或 'unavailable' 如果Redis未配置
      responseTime: Date.now() - startTime,
      timestamp: new Date().toISOString()
    };

    res.status(200).json({
      success: true,
      data: cacheHealth
    });
  } catch (error: any) {
    res.status(503).json({
      success: false,
      error: 'Cache health check failed',
      message: error.message
    });
  }
});

/**
 * 综合系统健康检查
 */
router.get('/health/system', async (req: Request, res: Response) => {
  try {
    const checks = [];
    const startTime = Date.now();
    
    // 数据库检查
    try {
      await AppDataSource.query('SELECT 1');
      checks.push({ service: 'database', status: 'healthy', error: null });
    } catch (error: any) {
      checks.push({ service: 'database', status: 'unhealthy', error: error.message });
    }

    // API检查 (自检)
    checks.push({ service: 'api', status: 'healthy', error: null });
    
    // WebSocket检查
    try {
      // 这里可以添加WebSocket状态检查
      checks.push({ service: 'websocket', status: 'healthy', error: null });
    } catch (error: any) {
      checks.push({ service: 'websocket', status: 'unhealthy', error: error.message });
    }

    const overallStatus = checks.every(check => check.status === 'healthy') ? 'healthy' : 'degraded';
    const responseTime = Date.now() - startTime;

    const systemHealth = {
      status: overallStatus,
      responseTime,
      checks,
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV,
      uptime: process.uptime()
    };

    const statusCode = overallStatus === 'healthy' ? 200 : 503;
    
    res.status(statusCode).json({
      success: overallStatus === 'healthy',
      data: systemHealth
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: 'System health check failed',
      message: error.message
    });
  }
});

/**
 * 详细诊断信息 (仅在测试环境)
 */
router.get('/health/diagnostics', async (req: Request, res: Response) => {
  if (process.env.NODE_ENV !== 'test' && process.env.NODE_ENV !== 'development') {
    return res.status(403).json({
      success: false,
      error: 'Diagnostics only available in test/development environment'
    });
  }

  try {
    const config = getCurrentConfig();
    const startTime = Date.now();
    
    // 收集详细诊断信息
    const diagnostics = {
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV,
      nodeVersion: process.version,
      platform: process.platform,
      uptime: process.uptime(),
      memoryUsage: process.memoryUsage(),
      cpuUsage: process.cpuUsage(),
      
      database: {
        config: {
          host: config.database.host,
          port: config.database.port,
          database: config.database.database,
          username: config.database.username
        },
        isInitialized: AppDataSource.isInitialized
      },
      
      server: {
        port: config.server.port,
        environment: config.server.environment
      },
      
      responseTime: Date.now() - startTime
    };

    res.status(200).json({
      success: true,
      data: diagnostics
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: 'Diagnostics collection failed',
      message: error.message
    });
  }
});

/**
 * 就绪状态检查 (Kubernetes风格)
 */
router.get('/ready', async (req: Request, res: Response) => {
  try {
    // 检查所有关键依赖是否就绪
    const readyChecks = [];
    
    // 数据库就绪检查
    if (AppDataSource.isInitialized) {
      try {
        await AppDataSource.query('SELECT 1');
        readyChecks.push({ service: 'database', ready: true });
      } catch (error) {
        readyChecks.push({ service: 'database', ready: false });
      }
    } else {
      readyChecks.push({ service: 'database', ready: false });
    }
    
    const allReady = readyChecks.every(check => check.ready);
    
    const readyStatus = {
      ready: allReady,
      checks: readyChecks,
      timestamp: new Date().toISOString()
    };
    
    const statusCode = allReady ? 200 : 503;
    
    res.status(statusCode).json({
      success: allReady,
      data: readyStatus
    });
  } catch (error: any) {
    res.status(503).json({
      success: false,
      error: 'Readiness check failed',
      message: error.message
    });
  }
});

/**
 * 存活状态检查 (Kubernetes风格)
 */
router.get('/live', async (req: Request, res: Response) => {
  // 简单的存活检查，只要进程在运行就返回成功
  res.status(200).json({
    success: true,
    data: {
      alive: true,
      timestamp: new Date().toISOString(),
      uptime: process.uptime()
    }
  });
});

export default router;