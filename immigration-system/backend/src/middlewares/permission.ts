import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth';
import { hasPermission } from '../config/permissions';
import { AuditService } from '../services/audit.service';

/**
 * 权限验证中间件
 */
export const requirePermission = (permission: string) => {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    if (!hasPermission(req.user.role, permission)) {
      // 记录权限拒绝审计日志
      await AuditService.logPermissionDenied(
        req.user.id,
        req.user.role,
        req.method,
        req.path,
        req,
        permission
      );
      
      return res.status(403).json({ 
        message: 'Insufficient permissions',
        required: permission,
        userRole: req.user.role
      });
    }
    
    next();
  };
};

/**
 * 多权限验证中间件（需要所有权限）
 */
export const requireAllPermissions = (...permissions: string[]) => {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    const missingPermissions = permissions.filter(permission => 
      !hasPermission(req.user!.role, permission)
    );
    
    if (missingPermissions.length > 0) {
      await AuditService.logPermissionDenied(
        req.user.id,
        req.user.role,
        req.method,
        req.path,
        req,
        missingPermissions.join(', ')
      );
      
      return res.status(403).json({ 
        message: 'Insufficient permissions',
        required: permissions,
        missing: missingPermissions,
        userRole: req.user.role
      });
    }
    
    next();
  };
};

/**
 * 任意权限验证中间件（任何一个权限即可）
 */
export const requireAnyPermission = (...permissions: string[]) => {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    const hasAnyPermission = permissions.some(permission => 
      hasPermission(req.user!.role, permission)
    );
    
    if (!hasAnyPermission) {
      await AuditService.logPermissionDenied(
        req.user.id,
        req.user.role,
        req.method,
        req.path,
        req,
        permissions.join(' OR ')
      );
      
      return res.status(403).json({ 
        message: 'Insufficient permissions',
        required: permissions,
        userRole: req.user.role
      });
    }
    
    next();
  };
};

/**
 * 资源所有者验证中间件
 */
export const requireOwnership = (_resourceIdField: string = 'id') => {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    // const _resourceId = req.params[resourceIdField];
    // const _userId = req.user.id;
    
    // 管理员可以访问所有资源
    if (req.user.role === 'admin') {
      return next();
    }
    
    // TODO: 这里需要根据实际的资源类型来验证所有权
    // 这是一个示例实现，实际应用中需要根据具体的资源类型来查询数据库
    
    next();
  };
};

/**
 * 组合权限验证中间件
 */
export const createPermissionMiddleware = (options: {
  permissions?: string[];
  anyPermission?: boolean;
  requireOwnership?: boolean;
  resourceIdField?: string;
}) => {
  const middlewares: Array<(req: AuthRequest, res: Response, next: NextFunction) => Promise<void | Response> | void> = [];
  
  if (options.permissions && options.permissions.length > 0) {
    if (options.anyPermission) {
      middlewares.push(requireAnyPermission(...options.permissions));
    } else {
      middlewares.push(requireAllPermissions(...options.permissions));
    }
  }
  
  if (options.requireOwnership) {
    middlewares.push(requireOwnership(options.resourceIdField));
  }
  
  return middlewares;
};

// 预定义的权限中间件
export const PermissionMiddlewares = {
  // 案件管理权限
  caseRead: requirePermission('case:read'),
  caseCreate: requirePermission('case:create'),
  caseUpdate: requirePermission('case:update'),
  caseDelete: requirePermission('case:delete'),
  caseAssign: requirePermission('case:assign'),
  
  // 用户管理权限
  userRead: requirePermission('user:read'),
  userCreate: requirePermission('user:create'),
  userUpdate: requirePermission('user:update'),
  userDelete: requirePermission('user:delete'),
  
  // 客户管理权限
  customerRead: requirePermission('customer:read'),
  customerCreate: requirePermission('customer:create'),
  customerUpdate: requirePermission('customer:update'),
  customerDelete: requirePermission('customer:delete'),
  
  // 文档管理权限
  documentRead: requirePermission('document:read'),
  documentCreate: requirePermission('document:create'),
  documentUpdate: requirePermission('document:update'),
  documentDelete: requirePermission('document:delete'),
  documentDownload: requirePermission('document:download'),
  
  // 任务管理权限
  taskRead: requirePermission('task:read'),
  taskCreate: requirePermission('task:create'),
  taskUpdate: requirePermission('task:update'),
  taskDelete: requirePermission('task:delete'),
  taskAssign: requirePermission('task:assign'),
  
  // 系统权限
  systemConfig: requirePermission('system:config'),
  systemAudit: requirePermission('system:audit'),
  systemBackup: requirePermission('system:backup'),
  
  // 组合权限
  caseManager: requireAnyPermission('case:create', 'case:update', 'case:assign'),
  documentManager: requireAnyPermission('document:create', 'document:update', 'document:delete'),
  userManager: requireAllPermissions('user:read', 'user:create', 'user:update'),
  
  // 表格权限
  formRead: requirePermission('form:read'),
  formCreate: requirePermission('form:create'),
  formUpdate: requirePermission('form:update'),
  formDelete: requirePermission('form:delete'),
  formValidate: requirePermission('form:validate'),
  formFinalize: requirePermission('form:finalize'),
  
  // 表格编辑权限
  tableFieldEdit: requirePermission('table:field_edit'),
  tableBulkEdit: requirePermission('table:bulk_edit'),
  tableStructureEdit: requirePermission('table:structure_edit'),
  
  // 批注权限
  annotationCreate: requirePermission('annotation:create'),
  annotationRead: requirePermission('annotation:read'),
  annotationUpdate: requirePermission('annotation:update'),
  annotationDelete: requirePermission('annotation:delete'),
  annotationResolve: requirePermission('annotation:resolve'),
  annotationModerate: requirePermission('annotation:moderate'),
  annotationBulkResolve: requirePermission('annotation:bulk_resolve'),
  
  // 组合批注权限
  annotationManager: requireAnyPermission('annotation:resolve', 'annotation:moderate', 'annotation:assign')
};