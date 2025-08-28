import { Router } from 'express';
import { authenticateToken } from '../middlewares/auth';
import {
  createCase,
  getCases,
  getCaseById,
  updateCase,
  updateCaseStatus,
  deleteCase,
  getCaseTimeline,
  getCaseStatistics,
  getCaseStats,
  getMyCases,
  exportCases,
  batchUpdateStatus,
  assignConsultant,
  assignProcessor,
  getCaseProgress,
  syncCaseStatus,
  associateTable,
  batchUpdateCaseEntities,
  getTableAssociations,
  enableAutoSync
} from '../controllers/case.controller';

const router = Router();

// 所有路由都需要认证
router.use(authenticateToken);

// 案件管理路由
router.post('/', createCase);                    // POST /api/v1/cases - 创建案件
router.get('/', getCases);                       // GET /api/v1/cases - 获取案件列表
router.get('/statistics', getCaseStatistics);   // GET /api/v1/cases/statistics - 获取案件统计
router.get('/stats', getCaseStats);             // GET /api/v1/cases/stats - 获取案件统计（前端兼容性别名）
router.get('/export', exportCases);             // GET /api/v1/cases/export - 导出案件数据
router.put('/batch/status', batchUpdateStatus);  // PUT /api/v1/cases/batch/status - 批量更新状态
router.get('/my', getMyCases);                   // GET /api/v1/cases/my - 获取我的案件
router.get('/:id', getCaseById);                 // GET /api/v1/cases/:id - 获取案件详情
router.put('/:id', updateCase);                  // PUT /api/v1/cases/:id - 更新案件
router.put('/:id/status', updateCaseStatus);     // PUT /api/v1/cases/:id/status - 更新案件状态
router.put('/:id/assign-consultant', assignConsultant); // PUT /api/v1/cases/:id/assign-consultant - 分配顾问
router.put('/:id/assign-processor', assignProcessor);   // PUT /api/v1/cases/:id/assign-processor - 分配处理员
router.delete('/:id', deleteCase);               // DELETE /api/v1/cases/:id - 删除案件
router.get('/:id/timeline', getCaseTimeline);    // GET /api/v1/cases/:id/timeline - 获取案件时间线

// 案件集成管理路由
router.get('/:id/progress', getCaseProgress);              // GET /api/v1/cases/:id/progress - 获取案件进度摘要
router.post('/:id/sync-status', syncCaseStatus);           // POST /api/v1/cases/:id/sync-status - 同步案件状态
router.post('/:id/associate-table', associateTable);       // POST /api/v1/cases/:id/associate-table - 关联表格
router.put('/:id/batch-update', batchUpdateCaseEntities);  // PUT /api/v1/cases/:id/batch-update - 批量更新实体
router.get('/:id/table-associations', getTableAssociations); // GET /api/v1/cases/:id/table-associations - 获取表格关联
router.post('/:id/enable-auto-sync', enableAutoSync);      // POST /api/v1/cases/:id/enable-auto-sync - 启用自动同步

export { router as caseRoutes };