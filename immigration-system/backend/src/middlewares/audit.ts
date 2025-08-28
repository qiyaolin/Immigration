import { Response, NextFunction } from 'express';
import { AuditService } from '../services/audit.service';
import { AuthRequest } from './auth';

// 扩展Request类型以包含审计信息
interface AuditRequest extends AuthRequest {
  auditInfo?: {
    resource: string;
    action: string;
    resourceId?: string;
  };
}

/**
 * 设置审计信息的中间件
 */
export const setAuditInfo = (resource: string, action: string) => {
  return (req: AuditRequest, res: Response, next: NextFunction) => {
    req.auditInfo = {
      resource,
      action,
      resourceId: req.params.id || req.params.caseId || req.params.taskId
    };
    next();
  };
};

/**
 * 记录API访问审计日志的中间件
 */
export const auditApiAccess = async (req: AuditRequest, res: Response, next: NextFunction) => {
  if (!req.user || !req.auditInfo) {
    return next();
  }

  // 设置审计上下文（用于数据库触发器）
  await AuditService.setAuditContext(
    req.user.id,
    req.sessionID || req.headers['x-session-id'] as string,
    AuditService['getClientIP'](req)
  );

  const originalSend = res.send;
  const originalJson = res.json;
  const startTime = Date.now();

  // 拦截响应以记录审计日志
  res.send = function(data: any) {
    const duration = Date.now() - startTime;
    logAuditEntry(req, res, data, duration);
    return originalSend.call(this, data);
  };

  res.json = function(data: any) {
    const duration = Date.now() - startTime;
    logAuditEntry(req, res, data, duration);
    return originalJson.call(this, data);
  };

  next();
};

/**
 * 记录敏感数据访问的中间件
 */
export const auditSensitiveAccess = (sensitiveFields: string[] = []) => {
  return async (req: AuditRequest, res: Response, next: NextFunction) => {
    if (req.user && req.auditInfo && sensitiveFields.length > 0) {
      await AuditService.logSensitiveDataAccess(
        req.user.id,
        req.user.role,
        req.auditInfo.resource,
        req.auditInfo.resourceId || 'unknown',
        sensitiveFields,
        req
      );
    }
    next();
  };
};

/**
 * 记录权限检查失败的中间件
 */
export const auditPermissionFailure = (requiredPermission: string) => {
  return async (req: AuditRequest, res: Response, _next: NextFunction) => {
    // 这个中间件通常在权限检查失败后调用
    if (req.user && req.auditInfo) {
      await AuditService.logPermissionDenied(
        req.user.id,
        req.user.role,
        req.auditInfo.action,
        req.auditInfo.resource,
        req,
        requiredPermission
      );
    }
    
    res.status(403).json({
      message: 'Insufficient permissions',
      required: requiredPermission,
      userRole: req.user?.role
    });
  };
};

/**
 * 高风险操作审计中间件
 */
export const auditHighRiskOperation = (operationType: string) => {
  return async (req: AuditRequest, res: Response, next: NextFunction) => {
    if (req.user && req.auditInfo) {
      await AuditService.logAction(
        req.user.id,
        req.user.role,
        `HIGH_RISK_${operationType}`,
        req.auditInfo.resource,
        req,
        {
          resourceId: req.auditInfo.resourceId,
          details: {
            operationType,
            requestBody: req.body,
            timestamp: new Date().toISOString()
          }
        }
      );
    }
    next();
  };
};

/**
 * 记录审计日志条目
 */
async function logAuditEntry(req: AuditRequest, res: Response, responseData: any, duration?: number): Promise<void> {
  if (!req.user || !req.auditInfo) {
    return;
  }

  const success = res.statusCode >= 200 && res.statusCode < 400;
  let errorMessage: string | undefined;
  
  if (!success && responseData) {
    if (typeof responseData === 'string') {
      try {
        const parsed = JSON.parse(responseData);
        errorMessage = parsed.message || parsed.error;
      } catch {
        errorMessage = responseData;
      }
    } else if (responseData.message) {
      errorMessage = responseData.message;
    }
  }

  // 记录API访问日志
  await AuditService.logDataAccess(
    req.user.id,
    req.user.role,
    req.auditInfo.resource,
    req.auditInfo.resourceId || 'batch',
    req.auditInfo.action as any,
    req,
    {
      success,
      errorMessage,
      details: {
        statusCode: res.statusCode,
        method: req.method,
        path: req.path,
        query: req.query,
        responseSize: JSON.stringify(responseData).length,
        duration: duration
      }
    }
  );

  // 记录用户操作日志（高级操作跟踪）
  const operationCategory = getOperationCategory(req.auditInfo.resource, req.auditInfo.action);
  const riskLevel = determineRiskLevel(req.auditInfo.action, req.auditInfo.resource, success);
  
  await AuditService.logUserOperation(
    req.user.id,
    operationCategory,
    `${req.auditInfo.action}_${req.auditInfo.resource}`,
    {
      endpoint: req.path,
      method: req.method,
      resourceId: req.auditInfo.resourceId,
      statusCode: res.statusCode
    },
    {
      headers: {
        'user-agent': req.headers['user-agent'],
        'x-forwarded-for': req.headers['x-forwarded-for']
      },
      query: req.query,
      body: req.method !== 'GET' ? req.body : undefined
    },
    riskLevel,
    req,
    {
      durationMs: duration,
      success,
      errorMessage
    }
  );
}

/**
 * 确定操作类别
 */
function getOperationCategory(resource: string, action: string): string {
  if (action.includes('LOGIN') || action.includes('LOGOUT') || action.includes('AUTH')) {
    return 'authentication';
  }
  
  if (resource === 'document' || action.includes('DOCUMENT') || action.includes('UPLOAD') || action.includes('DOWNLOAD')) {
    return 'file_operation';
  }
  
  if (action.includes('CONFIG') || action.includes('SYSTEM') || resource === 'system') {
    return 'system_config';
  }
  
  if (action.includes('PERMISSION') || action.includes('ROLE')) {
    return 'access_control';
  }
  
  return 'data_access';
}

/**
 * 确定风险等级
 */
function determineRiskLevel(action: string, resource: string, success: boolean): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
  // 失败的操作风险等级提升
  const baseLevelAdjustment = success ? 0 : 1;
  
  // 高风险操作
  const criticalActions = ['DELETE', 'TRUNCATE', 'DROP', 'ROLE_CHANGE', 'PERMISSION_GRANT', 'SYSTEM_CONFIG'];
  const highActions = ['UPDATE', 'PATCH', 'CREATE', 'POST'];
  const mediumActions = ['LOGIN_FAILURE', 'PERMISSION_DENIED', 'EXPORT'];
  
  if (criticalActions.some(ca => action.toUpperCase().includes(ca))) {
    return baseLevelAdjustment >= 1 ? 'CRITICAL' : 'HIGH';
  }
  
  if (highActions.some(ha => action.toUpperCase().includes(ha))) {
    return baseLevelAdjustment >= 1 ? 'HIGH' : 'MEDIUM';
  }
  
  if (mediumActions.some(ma => action.toUpperCase().includes(ma)) || !success) {
    return baseLevelAdjustment >= 1 ? 'HIGH' : 'MEDIUM';
  }
  
  return baseLevelAdjustment >= 1 ? 'MEDIUM' : 'LOW';
}

/**
 * 创建审计装饰器函数
 */
export function createAuditMiddleware(
  resource: string, 
  action: string, 
  options: {
    sensitive?: boolean;
    sensitiveFields?: string[];
    highRisk?: boolean;
  } = {}
) {
  const middlewares = [setAuditInfo(resource, action)];
  
  if (options.sensitive && options.sensitiveFields) {
    middlewares.push(auditSensitiveAccess(options.sensitiveFields));
  }
  
  if (options.highRisk) {
    middlewares.push(auditHighRiskOperation(action));
  }
  
  middlewares.push(auditApiAccess);
  
  return middlewares;
}

/**
 * 常用审计中间件预设
 */
export const AuditMiddlewares = {
  // 案件相关
  caseCreate: createAuditMiddleware('case', 'create', { highRisk: true }),
  caseRead: createAuditMiddleware('case', 'read'),
  caseUpdate: createAuditMiddleware('case', 'update', { highRisk: true }),
  caseDelete: createAuditMiddleware('case', 'delete', { highRisk: true }),
  
  // 用户相关
  userCreate: createAuditMiddleware('user', 'create', { highRisk: true }),
  userRead: createAuditMiddleware('user', 'read'),
  userUpdate: createAuditMiddleware('user', 'update', { highRisk: true }),
  userDelete: createAuditMiddleware('user', 'delete', { highRisk: true }),
  
  // 敏感客户数据
  customerSensitiveRead: createAuditMiddleware('customer', 'read', {
    sensitive: true,
    sensitiveFields: ['passport_number', 'phone', 'current_address', 'date_of_birth', 'wechat']
  }),
  
  // 任务相关
  taskAssign: createAuditMiddleware('task', 'assign', { highRisk: true }),
  taskComplete: createAuditMiddleware('task', 'complete'),
  
  // 系统配置
  systemConfig: createAuditMiddleware('system', 'config', { highRisk: true })
};

// Alias for backward compatibility
export const auditMiddleware = auditApiAccess;