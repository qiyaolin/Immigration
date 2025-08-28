import { Request, Response, NextFunction } from 'express';
import { ValidationError } from '../services/task.service';
import { BusinessLogicError } from '../utils/validation';
import { logger } from '../config/logging';

// Enhanced error types for better error handling
export interface IErrorResponse {
  success: false;
  error: {
    message: string;
    code: string;
    type: string;
    details?: any;
    path?: string;
    timestamp: string;
    requestId?: string;
  };
}

// WebSocket specific error handler
export interface IWebSocketErrorResponse {
  code: string;
  message: string;
  timestamp: string;
  details?: any;
}

/**
 * 全局错误处理中间件
 */
export function globalErrorHandler(
  error: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const timestamp = new Date().toISOString();
  const requestId = req.headers['x-request-id'] as string || `req_${Date.now()}`;
  
  // Enhanced error logging with structured data
  const errorDetails = {
    message: error.message,
    name: error.name,
    stack: error.stack,
    url: req.url,
    method: req.method,
    headers: req.headers,
    body: req.body,
    query: req.query,
    params: req.params,
    userAgent: req.get('User-Agent'),
    ip: req.ip || req.connection.remoteAddress,
    timestamp,
    requestId
  };

  // Log error with appropriate level
  if (res.statusCode >= 500) {
    logger.error('Server error occurred', errorDetails);
  } else {
    logger.warn('Client error occurred', errorDetails);
  }
  
  // Create base error response
  const baseResponse: IErrorResponse = {
    success: false,
    error: {
      message: error.message,
      code: 'UNKNOWN_ERROR',
      type: 'unknown',
      timestamp,
      requestId,
      path: req.path
    }
  };

  // 验证错误
  if (error instanceof ValidationError) {
    res.status(error.statusCode).json({
      ...baseResponse,
      error: {
        ...baseResponse.error,
        message: error.message,
        code: error.code,
        type: 'validation',
        details: (error as any).details || null
      }
    });
    return;
  }
  
  // 业务逻辑错误
  if (error instanceof BusinessLogicError) {
    res.status(error.statusCode).json({
      ...baseResponse,
      error: {
        ...baseResponse.error,
        message: error.message,
        code: error.code,
        type: 'business_logic',
        details: (error as any).details || null
      }
    });
    return;
  }

  // TypeORM 数据库错误
  if (error.name === 'QueryFailedError') {
    res.status(400).json({
      ...baseResponse,
      error: {
        ...baseResponse.error,
        message: '数据库查询错误',
        code: 'DATABASE_ERROR',
        type: 'database',
        details: process.env.NODE_ENV === 'development' ? error.message : null
      }
    });
    return;
  }

  // EntityNotFoundError from TypeORM
  if (error.name === 'EntityNotFoundError') {
    res.status(404).json({
      ...baseResponse,
      error: {
        ...baseResponse.error,
        message: '请求的资源不存在',
        code: 'ENTITY_NOT_FOUND',
        type: 'not_found',
        details: process.env.NODE_ENV === 'development' ? error.message : null
      }
    });
    return;
  }

  // JWT 认证错误
  if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
    res.status(401).json({
      ...baseResponse,
      error: {
        ...baseResponse.error,
        message: error.name === 'TokenExpiredError' ? '令牌已过期' : '认证失败',
        code: error.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'AUTHENTICATION_FAILED',
        type: 'authentication',
        details: process.env.NODE_ENV === 'development' ? error.message : null
      }
    });
    return;
  }

  // 权限错误
  if (error.name === 'UnauthorizedError' || error.message.includes('权限')) {
    res.status(403).json({
      ...baseResponse,
      error: {
        ...baseResponse.error,
        message: '权限不足',
        code: 'PERMISSION_DENIED',
        type: 'authorization'
      }
    });
    return;
  }

  // 文件上传错误
  if (error.name === 'MulterError') {
    let message = '文件上传错误';
    let code = 'FILE_UPLOAD_ERROR';
    
    if (error.message.includes('File too large')) {
      message = '文件大小超出限制';
      code = 'FILE_TOO_LARGE';
    } else if (error.message.includes('Unexpected field')) {
      message = '上传字段不匹配';
      code = 'INVALID_FIELD';
    }

    res.status(400).json({
      ...baseResponse,
      error: {
        ...baseResponse.error,
        message,
        code,
        type: 'file_upload',
        details: process.env.NODE_ENV === 'development' ? error.message : null
      }
    });
    return;
  }

  // Rate limit errors
  if (error.name === 'RateLimitError' || error.message.includes('Too many requests')) {
    res.status(429).json({
      ...baseResponse,
      error: {
        ...baseResponse.error,
        message: '请求过于频繁，请稍后重试',
        code: 'RATE_LIMIT_EXCEEDED',
        type: 'rate_limit'
      }
    });
    return;
  }

  // WebSocket related errors
  if (error.message.includes('WebSocket') || error.message.includes('Socket')) {
    res.status(400).json({
      ...baseResponse,
      error: {
        ...baseResponse.error,
        message: 'WebSocket连接错误',
        code: 'WEBSOCKET_ERROR',
        type: 'websocket',
        details: process.env.NODE_ENV === 'development' ? error.message : null
      }
    });
    return;
  }

  // Network/timeout errors
  if (error.name === 'TimeoutError' || error.message.includes('timeout')) {
    res.status(408).json({
      ...baseResponse,
      error: {
        ...baseResponse.error,
        message: '请求超时',
        code: 'REQUEST_TIMEOUT',
        type: 'timeout'
      }
    });
    return;
  }
  
  // 默认错误处理
  const statusCode = (error as any).statusCode || (error as any).status || 500;
  res.status(statusCode).json({
    ...baseResponse,
    error: {
      ...baseResponse.error,
      message: statusCode >= 500 ? '服务器内部错误' : error.message,
      code: statusCode >= 500 ? 'INTERNAL_ERROR' : 'CLIENT_ERROR',
      type: statusCode >= 500 ? 'system' : 'client',
      details: process.env.NODE_ENV === 'development' && statusCode >= 500 ? error.stack : null
    }
  });
}

/**
 * 404 错误处理中间件
 */
export function notFoundHandler(
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const timestamp = new Date().toISOString();
  const requestId = req.headers['x-request-id'] as string || `req_${Date.now()}`;
  
  logger.warn('Resource not found', {
    url: req.url,
    method: req.method,
    ip: req.ip || req.connection.remoteAddress,
    userAgent: req.get('User-Agent'),
    timestamp,
    requestId
  });

  const response: IErrorResponse = {
    success: false,
    error: {
      message: '请求的资源不存在',
      code: 'NOT_FOUND',
      type: 'not_found',
      path: req.path,
      timestamp,
      requestId
    }
  };
  
  res.status(404).json(response);
}

/**
 * WebSocket错误处理工具
 */
export function createWebSocketErrorResponse(
  code: string,
  message: string,
  details?: any
): IWebSocketErrorResponse {
  return {
    code,
    message,
    timestamp: new Date().toISOString(),
    details: process.env.NODE_ENV === 'development' ? details : undefined
  };
}

/**
 * WebSocket错误日志记录
 */
export function logWebSocketError(
  error: Error,
  context: {
    userId?: string;
    socketId?: string;
    event?: string;
    data?: any;
  }
): void {
  logger.error('WebSocket error occurred', {
    message: error.message,
    name: error.name,
    stack: error.stack,
    context,
    timestamp: new Date().toISOString()
  });
}

/**
 * 异步错误处理包装器
 */
export function asyncHandler<T extends Request = Request, U extends Response = Response>(
  fn: (req: T, res: U, next: NextFunction) => Promise<any>
) {
  return (req: T, res: U, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * 请求ID中间件 - 为每个请求生成唯一ID
 */
export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const requestId = req.headers['x-request-id'] as string || `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  req.headers['x-request-id'] = requestId;
  res.set('X-Request-ID', requestId);
  next();
}

/**
 * 错误监控中间件 - 记录和统计错误
 */
export function errorMonitoringMiddleware(
  error: Error,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  // 错误统计逻辑可以在这里添加
  // 比如发送到监控系统、更新错误计数器等
  
  // 继续传递给下一个错误处理中间件
  next(error);
}