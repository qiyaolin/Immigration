import { Router } from 'express';
import { FormWorkflowController } from '../controllers/formWorkflow.controller';
import { authenticateToken } from '../middlewares/auth';
import { validateRequest } from '../middlewares/validation';
import { body, param } from 'express-validator';
import { AppDataSource } from '../config/database';

const router = Router();
const formWorkflowController = new FormWorkflowController(AppDataSource.dataSource);

// 所有路由都需要认证
router.use(authenticateToken);

/**
 * POST /api/v1/forms/:formId/workflow/trigger
 * 触发工作流状态转换
 */
router.post(
  '/:formId/workflow/trigger',
  [
    param('formId').isUUID().withMessage('Invalid form ID'),
    body('trigger')
      .notEmpty()
      .withMessage('Trigger is required')
      .isIn([
        'form_started', 'first_field_filled', 'form_completed', 
        'manual_submit_for_review', 'validation_completed', 
        'form_revised', 'correction_started', 'review_approved', 
        'manager_approval', 'review_completed', 'customer_approval_received'
      ])
      .withMessage('Invalid trigger type'),
    body('metadata').optional().isObject().withMessage('Metadata must be an object')
  ],
  validateRequest,
  formWorkflowController.triggerTransition.bind(formWorkflowController)
);

/**
 * GET /api/v1/forms/:formId/workflow/transitions
 * 获取可用的工作流转换
 */
router.get(
  '/:formId/workflow/transitions',
  [
    param('formId').isUUID().withMessage('Invalid form ID')
  ],
  validateRequest,
  formWorkflowController.getAvailableTransitions.bind(formWorkflowController)
);

/**
 * GET /api/v1/forms/:formId/workflow/history
 * 获取工作流历史记录
 */
router.get(
  '/:formId/workflow/history',
  [
    param('formId').isUUID().withMessage('Invalid form ID')
  ],
  validateRequest,
  formWorkflowController.getWorkflowHistory.bind(formWorkflowController)
);

/**
 * GET /api/v1/forms/:formId/workflow/status
 * 检查工作流状态
 */
router.get(
  '/:formId/workflow/status',
  [
    param('formId').isUUID().withMessage('Invalid form ID')
  ],
  validateRequest,
  formWorkflowController.checkWorkflowStatus.bind(formWorkflowController)
);

/**
 * POST /api/v1/forms/:formId/workflow/force
 * 强制状态转换（管理员功能）
 */
router.post(
  '/:formId/workflow/force',
  [
    param('formId').isUUID().withMessage('Invalid form ID'),
    body('newStatus')
      .notEmpty()
      .withMessage('New status is required')
      .isIn([
        'draft', 'in_progress', 'pending_validation', 'validation_failed',
        'validated', 'finalized', 'submitted', 'approved', 'rejected'
      ])
      .withMessage('Invalid status'),
    body('reason')
      .notEmpty()
      .withMessage('Reason is required')
      .isLength({ min: 10 })
      .withMessage('Reason must be at least 10 characters long')
  ],
  validateRequest,
  formWorkflowController.forceTransition.bind(formWorkflowController)
);

/**
 * GET /api/v1/workflow/definition
 * 获取工作流定义和流程图
 */
router.get(
  '/definition',
  formWorkflowController.getWorkflowDefinition.bind(formWorkflowController)
);

export default router;