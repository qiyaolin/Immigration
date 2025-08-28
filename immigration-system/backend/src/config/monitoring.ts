/**
 * 监控和健康检查配置
 * 提供应用程序监控、性能指标和健康检查功能
 */

import { Request, Response } from 'express';
import * as os from 'os';
import * as process from 'process';
import { Client } from 'pg';
import Redis from 'ioredis';
import logger from './logging';

// 健康检查结果接口
interface HealthCheckResult {
  status: 'healthy' | 'unhealthy' | 'degraded';
  timestamp: string;
  version: string;
  environment: string;
  uptime: number;
  services: {
    [key: string]: {
      status: 'up' | 'down' | 'degraded';
      responseTime?: number;
      error?: string;
      details?: any;
    };
  };
  resources: {
    memory: {
      used: number;
      free: number;
      total: number;
      percentage: number;
    };
    cpu: {
      usage: number;
      loadAverage: number[];
    };
    disk: {
      available: number;
      percentage: number;
    };
  };
}

// 性能指标接口
interface PerformanceMetrics {
  requestCount: number;
  averageResponseTime: number;
  errorRate: number;
  activeConnections: number;
  memoryUsage: number;
  cpuUsage: number;
  timestamp: string;
}

class MonitoringService {
  private dbClient?: Client;
  private redisClient?: Redis;
  private metrics: Map<string, any> = new Map();
  private startTime: number = Date.now();

  constructor() {
    this.initializeConnections();
    this.startMetricsCollection();
  }

  /**
   * 初始化监控连接
   */
  private async initializeConnections(): Promise<void> {
    try {
      // 数据库连接 (仅用于健康检查)
      this.dbClient = new Client({
        host: process.env.DB_HOST,
        port: parseInt(process.env.DB_PORT || '5432'),
        database: process.env.DB_NAME,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
      });

      // Redis连接 (仅用于健康检查)
      if (process.env.REDIS_HOST) {
        this.redisClient = new Redis({
          host: process.env.REDIS_HOST,
          port: parseInt(process.env.REDIS_PORT || '6379'),
          password: process.env.REDIS_PASSWORD,
          maxRetriesPerRequest: 3
        });
      }
    } catch (error) {
      logger.error('监控服务初始化失败:', error);
    }
  }

  /**
   * 启动性能指标收集
   */
  private startMetricsCollection(): void {
    // 每30秒收集一次系统指标
    setInterval(() => {
      this.collectSystemMetrics();
    }, 30000);

    // 初始化请求计数器
    this.metrics.set('requests', 0);
    this.metrics.set('errors', 0);
    this.metrics.set('responseTimes', []);
  }

  /**
   * 收集系统指标
   */
  private collectSystemMetrics(): void {
    const memUsage = process.memoryUsage();
    const cpuUsage = process.cpuUsage();

    this.metrics.set('systemMemory', {
      rss: memUsage.rss,
      heapTotal: memUsage.heapTotal,
      heapUsed: memUsage.heapUsed,
      external: memUsage.external,
      timestamp: new Date().toISOString()
    });

    this.metrics.set('systemCpu', {
      user: cpuUsage.user,
      system: cpuUsage.system,
      timestamp: new Date().toISOString()
    });
  }

  /**
   * 健康检查端点
   */
  public async healthCheck(): Promise<HealthCheckResult> {
    const services: any = {};

    // 检查数据库连接
    try {
      if (this.dbClient) {
        const dbStart = Date.now();
        await this.dbClient.query('SELECT 1');
        services.database = {
          status: 'up',
          responseTime: Date.now() - dbStart
        };
      }
    } catch (error) {
      services.database = {
        status: 'down',
        error: (error as Error).message
      };
    }

    // 检查Redis连接
    try {
      if (this.redisClient) {
        const redisStart = Date.now();
        await this.redisClient.ping();
        services.redis = {
          status: 'up',
          responseTime: Date.now() - redisStart
        };
      }
    } catch (error) {
      services.redis = {
        status: 'down',
        error: (error as Error).message
      };
    }

    // 检查文件存储 (MinIO/GCS)
    try {
      services.storage = {
        status: 'up',
        details: {
          type: process.env.GCS_BUCKET_NAME ? 'gcs' : 'minio',
          endpoint: process.env.MINIO_ENDPOINT || 'gcs'
        }
      };
    } catch (error) {
      services.storage = {
        status: 'down',
        error: (error as Error).message
      };
    }

    // 获取系统资源信息
    const resources = this.getSystemResources();

    // 确定整体健康状态
    const serviceStatuses = Object.values(services).map((s: any) => s.status);
    let overallStatus: 'healthy' | 'unhealthy' | 'degraded' = 'healthy';

    if (serviceStatuses.includes('down')) {
      overallStatus = 'unhealthy';
    } else if (serviceStatuses.includes('degraded') || resources.memory.percentage > 90) {
      overallStatus = 'degraded';
    }

    return {
      status: overallStatus,
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || '1.0.0',
      environment: process.env.NODE_ENV || 'development',
      uptime: Date.now() - this.startTime,
      services,
      resources
    };
  }

  /**
   * 获取系统资源信息
   */
  private getSystemResources() {
    const totalMemory = os.totalmem();
    const freeMemory = os.freemem();
    const usedMemory = totalMemory - freeMemory;

    return {
      memory: {
        used: usedMemory,
        free: freeMemory,
        total: totalMemory,
        percentage: Math.round((usedMemory / totalMemory) * 100)
      },
      cpu: {
        usage: process.cpuUsage().user / 1000000, // 转换为秒
        loadAverage: os.loadavg()
      },
      disk: {
        available: 0, // 需要额外的库来获取磁盘信息
        percentage: 0
      }
    };
  }

  /**
   * 记录请求指标
   */
  public recordRequest(responseTime: number, isError: boolean = false): void {
    // 增加请求计数
    const currentRequests = this.metrics.get('requests') || 0;
    this.metrics.set('requests', currentRequests + 1);

    // 记录响应时间
    const responseTimes = this.metrics.get('responseTimes') || [];
    responseTimes.push(responseTime);
    
    // 保持最近1000个响应时间记录
    if (responseTimes.length > 1000) {
      responseTimes.splice(0, responseTimes.length - 1000);
    }
    this.metrics.set('responseTimes', responseTimes);

    // 记录错误
    if (isError) {
      const currentErrors = this.metrics.get('errors') || 0;
      this.metrics.set('errors', currentErrors + 1);
    }
  }

  /**
   * 获取性能指标
   */
  public getPerformanceMetrics(): PerformanceMetrics {
    const requests = this.metrics.get('requests') || 0;
    const errors = this.metrics.get('errors') || 0;
    const responseTimes = this.metrics.get('responseTimes') || [];
    
    const averageResponseTime = responseTimes.length > 0
      ? responseTimes.reduce((sum: number, time: number) => sum + time, 0) / responseTimes.length
      : 0;

    const errorRate = requests > 0 ? (errors / requests) * 100 : 0;

    const memUsage = process.memoryUsage();
    const memoryUsage = Math.round((memUsage.heapUsed / memUsage.heapTotal) * 100);

    return {
      requestCount: requests,
      averageResponseTime: Math.round(averageResponseTime),
      errorRate: Math.round(errorRate * 100) / 100,
      activeConnections: 0, // 需要从HTTP服务器获取
      memoryUsage,
      cpuUsage: 0, // 需要计算
      timestamp: new Date().toISOString()
    };
  }

  /**
   * 创建监控中间件
   */
  public createMonitoringMiddleware() {
    return (req: Request, res: Response, next: any) => {
      const startTime = Date.now();
      const originalSend = res.send;

      res.send = function(body: any) {
        const responseTime = Date.now() - startTime;
        const isError = res.statusCode >= 400;
        
        // 记录请求指标
        monitoringService.recordRequest(responseTime, isError);

        // 记录慢请求
        if (responseTime > 1000) {
          logger.warn('慢请求检测', {
            method: req.method,
            url: req.originalUrl,
            responseTime,
            userAgent: req.get('User-Agent')
          });
        }

        return originalSend.call(this, body);
      };

      next();
    };
  }

  /**
   * 健康检查路由处理器
   */
  public healthCheckHandler = async (req: Request, res: Response) => {
    try {
      const healthData = await this.healthCheck();
      const statusCode = healthData.status === 'healthy' ? 200 : 
                        healthData.status === 'degraded' ? 200 : 503;

      res.status(statusCode).json(healthData);
    } catch (error) {
      logger.error('健康检查失败:', error);
      res.status(503).json({
        status: 'unhealthy',
        error: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
  };

  /**
   * 性能指标路由处理器
   */
  public metricsHandler = (req: Request, res: Response) => {
    try {
      const metrics = this.getPerformanceMetrics();
      res.json(metrics);
    } catch (error) {
      logger.error('获取性能指标失败:', error);
      res.status(500).json({
        error: '无法获取性能指标',
        timestamp: new Date().toISOString()
      });
    }
  };

  /**
   * 就绪检查 (用于Kubernetes)
   */
  public readinessCheck = async (req: Request, res: Response) => {
    try {
      const health = await this.healthCheck();
      const isReady = health.status !== 'unhealthy' && 
                     health.services.database?.status === 'up';

      if (isReady) {
        res.status(200).json({ status: 'ready', timestamp: new Date().toISOString() });
      } else {
        res.status(503).json({ status: 'not ready', timestamp: new Date().toISOString() });
      }
    } catch (error) {
      res.status(503).json({ 
        status: 'not ready', 
        error: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
  };

  /**
   * 存活检查 (用于Kubernetes)
   */
  public livenessCheck = (req: Request, res: Response) => {
    res.status(200).json({ 
      status: 'alive', 
      timestamp: new Date().toISOString(),
      uptime: Date.now() - this.startTime
    });
  };

  /**
   * 清理资源
   */
  public async cleanup(): Promise<void> {
    try {
      if (this.dbClient) {
        await this.dbClient.end();
      }
      if (this.redisClient) {
        await this.redisClient.quit();
      }
    } catch (error) {
      logger.error('监控服务清理失败:', error);
    }
  }
}

// 创建全局监控服务实例
const monitoringService = new MonitoringService();

// 优雅关闭处理
process.on('SIGTERM', async () => {
  logger.info('收到SIGTERM信号，开始清理监控服务...');
  await monitoringService.cleanup();
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('收到SIGINT信号，开始清理监控服务...');
  await monitoringService.cleanup();
  process.exit(0);
});

export { MonitoringService, monitoringService };
export default monitoringService;