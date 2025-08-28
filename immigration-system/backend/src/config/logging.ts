/**
 * 日志管理配置
 * 统一管理应用程序的日志输出和存储
 */

import * as winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import * as path from 'path';
import * as fs from 'fs';

// 日志配置接口
interface LoggingConfig {
  level: string;
  format: string;
  filePath: string;
  maxFileSize: string;
  maxFiles: string;
  enableConsole: boolean;
  enableFile: boolean;
  enableRotation: boolean;
}

// 环境变量获取日志配置
const getLoggingConfig = (): LoggingConfig => {
  return {
    level: process.env.LOG_LEVEL || 'info',
    format: process.env.LOG_FORMAT || 'combined',
    filePath: process.env.LOG_FILE_PATH || './logs',
    maxFileSize: process.env.LOG_MAX_FILE_SIZE || '10m',
    maxFiles: process.env.LOG_MAX_FILES || '14d',
    enableConsole: process.env.NODE_ENV !== 'test',
    enableFile: process.env.NODE_ENV !== 'test',
    enableRotation: process.env.NODE_ENV === 'production'
  };
};

class LoggingManager {
  private config: LoggingConfig;
  private logger: winston.Logger;

  constructor() {
    this.config = getLoggingConfig();
    this.ensureLogDirectory();
    this.logger = this.createLogger();
  }

  /**
   * 确保日志目录存在
   */
  private ensureLogDirectory(): void {
    if (!fs.existsSync(this.config.filePath)) {
      fs.mkdirSync(this.config.filePath, { recursive: true });
    }
  }

  /**
   * 创建日志格式化器
   */
  private createFormatter() {
    const { combine, timestamp, errors, json, printf, colorize } = winston.format;

    // 开发环境格式
    const devFormat = combine(
      colorize(),
      timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
      errors({ stack: true }),
      printf(({ timestamp, level, message, stack, ...meta }) => {
        let log = `${timestamp} [${level}]: ${message}`;
        
        // 添加错误堆栈
        if (stack) {
          log += `\n${stack}`;
        }
        
        // 添加元数据
        if (Object.keys(meta).length > 0) {
          log += `\n${JSON.stringify(meta, null, 2)}`;
        }
        
        return log;
      })
    );

    // 生产环境格式 (JSON)
    const prodFormat = combine(
      timestamp(),
      errors({ stack: true }),
      json(),
      winston.format((info) => {
        // 添加环境和服务信息
        info.service = 'immigration-system';
        info.environment = process.env.NODE_ENV;
        info.version = process.env.npm_package_version || '1.0.0';
        return info;
      })()
    );

    // 根据环境选择格式
    return this.config.format === 'dev' ? devFormat : prodFormat;
  }

  /**
   * 创建Winston Logger实例
   */
  private createLogger(): winston.Logger {
    const transports: winston.transport[] = [];

    // 控制台输出 - 测试环境使用静默模式
    if (this.config.enableConsole) {
      transports.push(new winston.transports.Console({
        level: this.config.level,
        format: this.createFormatter()
      }));
    } else if (process.env.NODE_ENV === 'test') {
      // 测试环境添加静默的console transport以避免警告
      transports.push(new winston.transports.Console({
        silent: true
      }));
    }

    // 文件输出
    if (this.config.enableFile) {
      // 错误日志
      transports.push(new winston.transports.File({
        level: 'error',
        filename: path.join(this.config.filePath, 'error.log'),
        format: this.createFormatter(),
        maxsize: this.parseFileSize(this.config.maxFileSize),
        maxFiles: 5
      }));

      // 组合日志 (所有级别)
      if (this.config.enableRotation) {
        // 生产环境使用日志轮转
        transports.push(new DailyRotateFile({
          level: this.config.level,
          filename: path.join(this.config.filePath, 'application-%DATE%.log'),
          datePattern: 'YYYY-MM-DD',
          format: this.createFormatter(),
          maxSize: this.config.maxFileSize,
          maxFiles: this.config.maxFiles,
          zippedArchive: true
        }));

        // 访问日志
        transports.push(new DailyRotateFile({
          level: 'http',
          filename: path.join(this.config.filePath, 'access-%DATE%.log'),
          datePattern: 'YYYY-MM-DD',
          format: this.createFormatter(),
          maxSize: this.config.maxFileSize,
          maxFiles: this.config.maxFiles,
          zippedArchive: true
        }));
      } else {
        // 开发环境使用普通文件
        transports.push(new winston.transports.File({
          level: this.config.level,
          filename: path.join(this.config.filePath, 'application.log'),
          format: this.createFormatter(),
          maxsize: this.parseFileSize(this.config.maxFileSize),
          maxFiles: 5
        }));
      }
    }

    return winston.createLogger({
      level: this.config.level,
      format: this.createFormatter(),
      transports,
      // 未捕获异常和拒绝的Promise处理
      exceptionHandlers: this.config.enableFile ? [
        new winston.transports.File({ 
          filename: path.join(this.config.filePath, 'exceptions.log') 
        })
      ] : [],
      rejectionHandlers: this.config.enableFile ? [
        new winston.transports.File({ 
          filename: path.join(this.config.filePath, 'rejections.log') 
        })
      ] : []
    });
  }

  /**
   * 解析文件大小字符串
   */
  private parseFileSize(sizeStr: string): number {
    const units = { k: 1024, m: 1024 * 1024, g: 1024 * 1024 * 1024 };
    const match = sizeStr.toLowerCase().match(/^(\d+)([kmg]?)$/);
    
    if (!match) return 10 * 1024 * 1024; // 默认10MB
    
    const [, size, unit] = match;
    const multiplier = units[unit as keyof typeof units] || 1;
    
    return parseInt(size) * multiplier;
  }

  /**
   * 获取Logger实例
   */
  public getLogger(): winston.Logger {
    return this.logger;
  }

  /**
   * 创建子Logger（用于模块化日志）
   */
  public createChildLogger(label: string): winston.Logger {
    return this.logger.child({ module: label });
  }

  /**
   * 创建HTTP请求日志中间件
   */
  public createHttpLogger() {
    return (req: any, res: any, next: any) => {
      const start = Date.now();
      const originalSend = res.send;

      // 重写response.send方法以记录响应时间
      res.send = function(body: any) {
        const duration = Date.now() - start;
        const logData = {
          method: req.method,
          url: req.originalUrl,
          status: res.statusCode,
          duration: `${duration}ms`,
          userAgent: req.get('User-Agent'),
          ip: req.ip,
          userId: req.user?.id,
          contentLength: res.get('Content-Length')
        };

        // 根据状态码选择日志级别
        if (res.statusCode >= 500) {
          logger.error('HTTP Request Error', logData);
        } else if (res.statusCode >= 400) {
          logger.warn('HTTP Request Warning', logData);
        } else {
          logger.http('HTTP Request', logData);
        }

        return originalSend.call(this, body);
      };

      next();
    };
  }

  /**
   * 审计日志记录
   */
  public auditLog(action: string, userId: string, details: any = {}) {
    this.logger.info('Audit Log', {
      type: 'audit',
      action,
      userId,
      timestamp: new Date().toISOString(),
      details
    });
  }

  /**
   * 安全事件日志
   */
  public securityLog(event: string, details: any = {}) {
    this.logger.warn('Security Event', {
      type: 'security',
      event,
      timestamp: new Date().toISOString(),
      details
    });
  }

  /**
   * 性能监控日志
   */
  public performanceLog(operation: string, duration: number, details: any = {}) {
    this.logger.info('Performance Log', {
      type: 'performance',
      operation,
      duration,
      timestamp: new Date().toISOString(),
      details
    });
  }

  /**
   * 获取日志统计信息
   */
  public async getLogStats(): Promise<any> {
    return new Promise((resolve) => {
      // 这里可以实现日志统计逻辑
      // 例如读取日志文件，统计错误数量、请求数量等
      resolve({
        totalLogs: 0,
        errorCount: 0,
        warningCount: 0,
        infoCount: 0,
        lastError: null,
        period: '24h'
      });
    });
  }
}

// 创建全局日志实例
const loggingManager = new LoggingManager();
const logger = loggingManager.getLogger();

export { LoggingManager, logger, loggingManager };
export default logger;