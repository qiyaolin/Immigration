import { Router } from 'express';
import { DataSource } from 'typeorm';
import { FormController } from '../controllers/form.controller';
import { authenticateToken } from '../middlewares/auth';
import { requirePermission } from '../middlewares/permission';
import { rateLimiter } from '../middlewares/rateLimit';
import { auditLogger } from '../middlewares/audit';
import formWorkflowRoutes from './formWorkflow.routes';

export function createFormRoutes(dataSource: DataSource): Router {
  const router = Router();
  const formController = new FormController(dataSource);

  // 应用全局中间件
  router.use(authenticateToken); // 所有路由都需要身份验证
  router.use(auditLogger); // 审计日志记录

  /**
   * POST /api/v1/forms/generate
   * 生成新表格
   * 权限要求：创建表格权限
   * 速率限制：每分钟最多10次请求
   */
  router.post('/generate', 
    rateLimiter({ windowMs: 60 * 1000, max: 10, message: 'Too many form generation requests' }),
    requirePermission('form:create'),
    formController.generateForm
  );

  /**
   * GET /api/v1/forms/templates
   * 获取表格模板列表
   * 权限要求：读取表格权限
   * 速率限制：每分钟最多30次请求
   */
  router.get('/templates',
    rateLimiter({ windowMs: 60 * 1000, max: 30, message: 'Too many template requests' }),
    requirePermission('form:read'),
    formController.getFormTemplates
  );

  /**
   * GET /api/v1/forms/templates/:formType
   * 获取特定类型的表格模板详情
   * 权限要求：读取表格权限
   * 速率限制：每分钟最多50次请求
   */
  router.get('/templates/:formType',
    rateLimiter({ windowMs: 60 * 1000, max: 50, message: 'Too many template detail requests' }),
    requirePermission('form:read'),
    formController.getFormTemplate
  );

  /**
   * GET /api/v1/forms/:formId
   * 获取表格数据
   * 权限要求：读取表格权限
   * 速率限制：每分钟最多100次请求
   */
  router.get('/:formId',
    rateLimiter({ windowMs: 60 * 1000, max: 100, message: 'Too many form fetch requests' }),
    requirePermission('form:read'),
    formController.getFormById
  );

  /**
   * PUT /api/v1/forms/:formId
   * 更新表格数据
   * 权限要求：编辑表格权限
   * 速率限制：每分钟最多20次请求
   */
  router.put('/:formId',
    rateLimiter({ windowMs: 60 * 1000, max: 20, message: 'Too many form update requests' }),
    requirePermission('form:update'),
    formController.updateForm
  );

  /**
   * POST /api/v1/forms/:formId/validate
   * 验证表格数据
   * 权限要求：验证表格权限
   * 速率限制：每分钟最多15次请求
   */
  router.post('/:formId/validate',
    rateLimiter({ windowMs: 60 * 1000, max: 15, message: 'Too many form validation requests' }),
    requirePermission('form:validate'),
    formController.validateForm
  );

  /**
   * POST /api/v1/forms/:formId/finalize
   * 最终确定表格
   * 权限要求：审批表格权限
   * 速率限制：每分钟最多5次请求
   */
  router.post('/:formId/finalize',
    rateLimiter({ windowMs: 60 * 1000, max: 5, message: 'Too many form finalization requests' }),
    requirePermission('form:finalize'),
    formController.finalizeForm
  );

  // ========= 草稿和缓存相关路由 =========

  /**
   * POST /api/v1/forms/:formId/draft/save
   * 保存表格草稿
   * 权限要求：编辑表格权限
   * 速率限制：每分钟最多60次请求（支持频繁自动保存）
   */
  router.post('/:formId/draft/save',
    rateLimiter({ windowMs: 60 * 1000, max: 60, message: 'Too many draft save requests' }),
    requirePermission('form:update'),
    formController.saveFormDraft
  );

  /**
   * GET /api/v1/forms/:formId/draft
   * 获取表格草稿
   * 权限要求：读取表格权限
   * 速率限制：每分钟最多100次请求
   */
  router.get('/:formId/draft',
    rateLimiter({ windowMs: 60 * 1000, max: 100, message: 'Too many draft fetch requests' }),
    requirePermission('form:read'),
    formController.getFormDraft
  );

  /**
   * DELETE /api/v1/forms/:formId/draft
   * 删除表格草稿
   * 权限要求：编辑表格权限
   * 速率限制：每分钟最多20次请求
   */
  router.delete('/:formId/draft',
    rateLimiter({ windowMs: 60 * 1000, max: 20, message: 'Too many draft delete requests' }),
    requirePermission('form:update'),
    formController.deleteFormDraft
  );

  /**
   * GET /api/v1/forms/drafts
   * 获取用户的所有草稿
   * 权限要求：读取表格权限
   * 速率限制：每分钟最多30次请求
   */
  router.get('/drafts',
    rateLimiter({ windowMs: 60 * 1000, max: 30, message: 'Too many user drafts requests' }),
    requirePermission('form:read'),
    formController.getUserDrafts
  );

  /**
   * GET /api/v1/forms/session
   * 获取用户当前会话信息
   * 权限要求：读取表格权限
   * 速率限制：每分钟最多100次请求
   */
  router.get('/session',
    rateLimiter({ windowMs: 60 * 1000, max: 100, message: 'Too many session requests' }),
    requirePermission('form:read'),
    formController.getUserSession
  );

  // ========= PDF生成相关路由 =========

  /**
   * POST /api/v1/forms/:formId/generate-pdf
   * 生成表格PDF
   * 权限要求：生成PDF权限
   * 速率限制：每分钟最多10次请求
   */
  router.post('/:formId/generate-pdf',
    rateLimiter({ windowMs: 60 * 1000, max: 10, message: 'Too many PDF generation requests' }),
    requirePermission('form:generate_pdf'),
    formController.generateFormPDF
  );

  /**
   * POST /api/v1/forms/:formId/generate-signed-pdf
   * 生成带数字签名的表格PDF
   * 权限要求：数字签名权限
   * 速率限制：每分钟最多5次请求
   */
  router.post('/:formId/generate-signed-pdf',
    rateLimiter({ windowMs: 60 * 1000, max: 5, message: 'Too many signed PDF generation requests' }),
    requirePermission('form:digital_signature'),
    formController.generateSignedFormPDF
  );

  /**
   * POST /api/v1/forms/:formId/validate-pdf
   * 验证PDF格式和内容
   * 权限要求：验证PDF权限
   * 速率限制：每分钟最多15次请求
   */
  router.post('/:formId/validate-pdf',
    rateLimiter({ windowMs: 60 * 1000, max: 15, message: 'Too many PDF validation requests' }),
    requirePermission('form:validate'),
    formController.validateFormPDF
  );

  // ========= 工作流相关路由 =========
  
  /**
   * 集成表格工作流管理路由
   * 包含状态转换、历史记录、强制转换等功能
   */
  router.use('/', formWorkflowRoutes);

  return router;
}

export default createFormRoutes;