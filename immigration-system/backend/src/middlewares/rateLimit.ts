import { Request, Response, NextFunction } from 'express';
import { AuthRequest } from './auth';
import { AuditService } from '../services/audit.service';

interface RateLimitOptions {
  windowMs: number;      // 时间窗口（毫秒）
  maxRequests: number;   // 最大请求数
  keyGenerator?: (req: Request) => string; // 自定义key生成器
  skipSuccessfulRequests?: boolean; // 是否跳过成功的请求
  skipFailedRequests?: boolean;     // 是否跳过失败的请求
  message?: string;      // 限流时的错误消息
}

interface RateLimitRecord {
  count: number;
  resetTime: number;
  firstRequestTime: number;
}

class RateLimitStore {
  private store: Map<string, RateLimitRecord> = new Map();
  private cleanupInterval: NodeJS.Timeout;

  constructor() {
    // 每分钟清理一次过期记录
    this.cleanupInterval = setInterval(() => {
      this.cleanup();
    }, 60000);
  }

  get(key: string): RateLimitRecord | undefined {
    return this.store.get(key);
  }

  set(key: string, record: RateLimitRecord): void {
    this.store.set(key, record);
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [key, record] of this.store.entries()) {
      if (record.resetTime <= now) {
        this.store.delete(key);
      }
    }
  }

  destroy(): void {
    clearInterval(this.cleanupInterval);
    this.store.clear();
  }
}

const globalStore = new RateLimitStore();

/**
 * 通用限流中间件
 */
export function createRateLimit(options: RateLimitOptions) {
  const {
    windowMs,
    maxRequests,
    keyGenerator = (req) => req.ip || 'unknown',
    message = 'Too many requests, please try again later.'
  } = options;
  // const _skipSuccessfulRequests = false;
  // const _skipFailedRequests = false;

  return async (req: Request, res: Response, next: NextFunction) => {
    const key = keyGenerator(req);
    const now = Date.now();
    
    let record = globalStore.get(key);
    
    // 如果记录不存在或已过期，创建新记录
    if (!record || record.resetTime <= now) {
      record = {
        count: 1,
        resetTime: now + windowMs,
        firstRequestTime: now
      };
      globalStore.set(key, record);
      next();
      return;
    }

    // 增加计数
    record.count++;
    
    // 检查是否超过限制
    if (record.count > maxRequests) {
      const resetTime = new Date(record.resetTime);
      
      // 记录限流事件
      const authReq = req as AuthRequest;
      if (authReq.user) {
        await AuditService.logAction(
          authReq.user.id,
          authReq.user.role,
          'RATE_LIMIT_EXCEEDED',
          'api',
          req,
          {
            success: false,
            errorMessage: 'Rate limit exceeded',
            details: {
              key,
              count: record.count,
              maxRequests,
              windowMs,
              resetTime: resetTime.toISOString()
            }
          }
        );
      }

      return res.status(429).json({
        error: 'Rate limit exceeded',
        message,
        retryAfter: Math.ceil((record.resetTime - now) / 1000),
        limit: maxRequests,
        windowMs
      });
    }

    globalStore.set(key, record);

    // 设置响应头
    res.set({
      'X-RateLimit-Limit': maxRequests.toString(),
      'X-RateLimit-Remaining': Math.max(0, maxRequests - record.count).toString(),
      'X-RateLimit-Reset': new Date(record.resetTime).toISOString()
    });

    next();
  };
}

/**
 * 基于IP的通用限流
 */
export const ipRateLimit = createRateLimit({
  windowMs: 15 * 60 * 1000, // 15分钟
  maxRequests: 100,          // 每15分钟最多100个请求
  message: 'Too many requests from this IP, please try again later.'
});

/**
 * 基于用户的限流
 */
export const userRateLimit = createRateLimit({
  windowMs: 10 * 60 * 1000, // 10分钟
  maxRequests: 200,         // 每10分钟最多200个请求
  keyGenerator: (req) => {
    const authReq = req as AuthRequest;
    return authReq.user?.id || req.ip || 'anonymous';
  },
  message: 'Too many requests from this user, please try again later.'
});

/**
 * 登录限流（更严格）
 */
export const loginRateLimit = createRateLimit({
  windowMs: 15 * 60 * 1000, // 15分钟
  maxRequests: 5,           // 每15分钟最多5次登录尝试
  keyGenerator: (req) => `login:${req.ip}`,
  skipSuccessfulRequests: true, // 成功登录不计数
  message: 'Too many login attempts, please try again later.'
});

/**
 * API端点特定限流
 */
export const createEndpointRateLimit = (endpoint: string, maxRequests: number, windowMs: number = 60000) => {
  return createRateLimit({
    windowMs,
    maxRequests,
    keyGenerator: (req) => {
      const authReq = req as AuthRequest;
      return `${endpoint}:${authReq.user?.id || req.ip}`;
    },
    message: `Too many requests to ${endpoint}, please try again later.`
  });
};

/**
 * 基于角色的限流
 */
export const createRoleBasedRateLimit = (roleLimits: Record<string, { maxRequests: number; windowMs: number }>) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const authReq = req as AuthRequest;
    const userRole = authReq.user?.role || 'anonymous';
    
    const roleLimit = roleLimits[userRole] || roleLimits['default'];
    
    if (!roleLimit) {
      return next();
    }

    const rateLimitMiddleware = createRateLimit({
      windowMs: roleLimit.windowMs,
      maxRequests: roleLimit.maxRequests,
      keyGenerator: (req) => `role:${userRole}:${authReq.user?.id || req.ip}`,
      message: `Rate limit exceeded for role: ${userRole}`
    });

    return rateLimitMiddleware(req, res, next);
  };
};

/**
 * 敏感操作限流
 */
export const sensitiveOperationRateLimit = createRateLimit({
  windowMs: 60 * 60 * 1000, // 1小时
  maxRequests: 10,          // 每小时最多10次敏感操作
  keyGenerator: (req) => {
    const authReq = req as AuthRequest;
    return `sensitive:${authReq.user?.id || req.ip}`;
  },
  message: 'Too many sensitive operations, please try again later.'
});

/**
 * 文件上传限流
 */
export const fileUploadRateLimit = createRateLimit({
  windowMs: 10 * 60 * 1000, // 10分钟
  maxRequests: 20,          // 每10分钟最多20个文件上传
  keyGenerator: (req) => {
    const authReq = req as AuthRequest;
    return `upload:${authReq.user?.id || req.ip}`;
  },
  message: 'Too many file uploads, please try again later.'
});

/**
 * 预定义的角色限流配置
 */
export const roleBasedApiRateLimit = createRoleBasedRateLimit({
  admin: { maxRequests: 1000, windowMs: 15 * 60 * 1000 },
  manager: { maxRequests: 500, windowMs: 15 * 60 * 1000 },
  consultant: { maxRequests: 300, windowMs: 15 * 60 * 1000 },
  document_processor: { maxRequests: 200, windowMs: 15 * 60 * 1000 },
  customer: { maxRequests: 100, windowMs: 15 * 60 * 1000 },
  default: { maxRequests: 50, windowMs: 15 * 60 * 1000 }
});

/**
 * 获取限流统计信息
 */
export function getRateLimitStats(key?: string): any {
  if (key) {
    return globalStore.get(key);
  }
  
  // 返回全局统计（实际应用中应该更谨慎）
  return {
    totalKeys: (globalStore as any).store.size,
    timestamp: new Date().toISOString()
  };
}

// Alias for backward compatibility  
export const rateLimitMiddleware = ipRateLimit;
export const rateLimiter = createRateLimit;