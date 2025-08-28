import { Router } from 'express';
import { AuditController } from '../controllers/audit.controller';
import { authenticate } from '../middlewares/auth';
import { requireRole } from '../middlewares/permission';
import { createAuditMiddleware } from '../middlewares/audit';

const router = Router();

// 所有审计路由都需要认证
router.use(authenticate);

/**
 * 审计日志查询路由
 */

// 查询审计日志 - 需要管理员或审计员权限
router.get('/logs',
  requireRole(['admin', 'auditor']),
  ...createAuditMiddleware('audit', 'query_logs'),
  AuditController.getAuditLogs
);

// 获取用户活动统计 - 管理员和审计员可以查看所有用户，普通用户只能查看自己的
router.get('/user-activity/:userId',
  ...createAuditMiddleware('audit', 'view_user_activity'),
  AuditController.getUserActivity
);

// 获取安全报告 - 仅管理员和审计员
router.get('/security-report',
  requireRole(['admin', 'auditor']),
  ...createAuditMiddleware('audit', 'view_security_report', { sensitive: true }),
  AuditController.getSecurityReport
);

/**
 * 审计完整性路由
 */

// 验证审计完整性 - 仅管理员和审计员
router.post('/verify-integrity',
  requireRole(['admin', 'auditor']),
  ...createAuditMiddleware('audit', 'verify_integrity', { highRisk: true }),
  AuditController.verifyIntegrity
);

// 生成完整性报告 - 仅管理员和审计员
router.get('/integrity-report',
  requireRole(['admin', 'auditor']),
  ...createAuditMiddleware('audit', 'generate_integrity_report'),
  AuditController.generateIntegrityReport
);

// 获取审计统计信息 - 管理员和审计员
router.get('/statistics',
  requireRole(['admin', 'auditor']),
  ...createAuditMiddleware('audit', 'view_statistics'),
  AuditController.getStatistics
);

/**
 * 版本控制路由
 */

// 获取版本历史 - 根据资源类型检查权限
router.get('/versions/:resourceType/:resourceId',
  ...createAuditMiddleware('version', 'view_history'),
  AuditController.getVersionHistory
);

// 获取版本快照 - 根据资源类型检查权限
router.get('/versions/:resourceType/:resourceId/:version',
  ...createAuditMiddleware('version', 'view_snapshot'),
  AuditController.getVersionSnapshot
);

// 比较版本差异 - 根据资源类型检查权限
router.post('/versions/compare',
  ...createAuditMiddleware('version', 'compare_versions'),
  AuditController.compareVersions
);

// 验证版本完整性 - 仅管理员和审计员
router.post('/versions/verify-integrity',
  requireRole(['admin', 'auditor']),
  ...createAuditMiddleware('version', 'verify_integrity', { highRisk: true }),
  AuditController.verifyVersionIntegrity
);

/**
 * 表操作日志路由
 */

// 获取表操作日志 - 仅管理员和审计员
router.get('/table-operations',
  requireRole(['admin', 'auditor']),
  ...createAuditMiddleware('table_operations', 'view_logs'),
  AuditController.getTableOperations
);

/**
 * 用户操作日志路由
 */

// 获取用户操作日志 - 管理员和审计员可以查看所有，用户只能查看自己的
router.get('/user-operations',
  ...createAuditMiddleware('user_operations', 'view_logs'),
  AuditController.getUserOperations
);

export default router;