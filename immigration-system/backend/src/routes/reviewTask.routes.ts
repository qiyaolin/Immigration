import { Router } from 'express';
import { reviewTaskController, reviewTaskValidationRules } from '../controllers/reviewTask.controller';
import { authMiddleware } from '../middlewares/auth';
import { } from '../middlewares/permission';
import { roleMiddleware } from '../middlewares/auth';

const router = Router();

/**
 * 审核任务管理路由
 * 所有路由都需要认证，部分需要特定权限
 */

// ================================
// 任务基本操作
// ================================

/**
 * 创建审核任务
 * POST /api/v1/review/tasks
 * 权限：document_processor, admin
 */
router.post('/tasks',
  authMiddleware,
  roleMiddleware('document_processor', 'admin'),
  reviewTaskValidationRules.createTask,
  reviewTaskController.createTask.bind(reviewTaskController)
);

/**
 * 获取任务列表
 * GET /api/v1/review/tasks
 * 权限：document_processor, admin, consultant
 */
router.get('/tasks',
  authMiddleware,
  roleMiddleware('document_processor', 'admin', 'consultant'),
  reviewTaskController.getTasks.bind(reviewTaskController)
);

/**
 * 获取任务详情
 * GET /api/v1/review/tasks/:id
 * 权限：document_processor, admin, consultant
 */
router.get('/tasks/:id',
  authMiddleware,
  roleMiddleware('document_processor', 'admin', 'consultant'),
  reviewTaskController.getTaskById.bind(reviewTaskController)
);

/**
 * 更新任务
 * PUT /api/v1/review/tasks/:id
 * 权限：document_processor, admin
 */
router.put('/tasks/:id',
  authMiddleware,
  roleMiddleware('document_processor', 'admin'),
  reviewTaskController.updateTask.bind(reviewTaskController)
);

// ================================
// 任务操作流程
// ================================

/**
 * 接受任务
 * POST /api/v1/review/tasks/:id/accept
 * 权限：document_processor
 */
router.post('/tasks/:id/accept',
  authMiddleware,
  roleMiddleware('document_processor'),
  reviewTaskController.acceptTask.bind(reviewTaskController)
);

/**
 * 拒绝任务
 * POST /api/v1/review/tasks/:id/reject
 * 权限：document_processor
 */
router.post('/tasks/:id/reject',
  authMiddleware,
  roleMiddleware('document_processor'),
  reviewTaskController.rejectTask.bind(reviewTaskController)
);

/**
 * 完成任务
 * POST /api/v1/review/tasks/:id/complete
 * 权限：document_processor
 */
router.post('/tasks/:id/complete',
  authMiddleware,
  roleMiddleware('document_processor'),
  reviewTaskValidationRules.completeTask,
  reviewTaskController.completeTask.bind(reviewTaskController)
);

/**
 * 取消任务
 * POST /api/v1/review/tasks/:id/cancel
 * 权限：admin, consultant (分配者)
 */
router.post('/tasks/:id/cancel',
  authMiddleware,
  roleMiddleware('admin', 'consultant'),
  reviewTaskController.cancelTask.bind(reviewTaskController)
);

// ================================
// 任务分配管理
// ================================

/**
 * 重新分配任务
 * POST /api/v1/review/tasks/:id/reassign
 * 权限：admin, consultant
 */
router.post('/tasks/:id/reassign',
  authMiddleware,
  roleMiddleware('admin', 'consultant'),
  reviewTaskController.reassignTask.bind(reviewTaskController)
);

/**
 * 智能分配任务
 * POST /api/v1/review/tasks/smart-assign
 * 权限：admin, consultant
 */
router.post('/tasks/smart-assign',
  authMiddleware,
  roleMiddleware('admin', 'consultant'),
  reviewTaskValidationRules.smartAssignTask,
  reviewTaskController.smartAssignTask.bind(reviewTaskController)
);

/**
 * 批量分配任务
 * POST /api/v1/review/tasks/batch-assign
 * 权限：admin, consultant
 */
router.post('/tasks/batch-assign',
  authMiddleware,
  roleMiddleware('admin', 'consultant'),
  reviewTaskValidationRules.batchAssignTasks,
  reviewTaskController.batchAssignTasks.bind(reviewTaskController)
);

// ================================
// 个人任务管理
// ================================

/**
 * 获取我的任务
 * GET /api/v1/review/tasks/my-tasks
 * 权限：document_processor
 */
router.get('/tasks/my-tasks',
  authMiddleware,
  roleMiddleware('document_processor'),
  reviewTaskController.getMyTasks.bind(reviewTaskController)
);

/**
 * 获取用户任务概览
 * GET /api/v1/review/tasks/overview
 * 权限：document_processor, admin
 */
router.get('/tasks/overview',
  authMiddleware,
  roleMiddleware('document_processor', 'admin'),
  reviewTaskController.getUserTaskOverview.bind(reviewTaskController)
);

// ================================
// 统计和分析
// ================================

/**
 * 获取任务统计信息
 * GET /api/v1/review/tasks/statistics
 * 权限：admin, consultant
 */
router.get('/tasks/statistics',
  authMiddleware,
  roleMiddleware('admin', 'consultant'),
  reviewTaskController.getTaskStatistics.bind(reviewTaskController)
);

/**
 * 获取分配统计信息
 * GET /api/v1/review/assignment/statistics
 * 权限：admin
 */
router.get('/assignment/statistics',
  authMiddleware,
  roleMiddleware('admin'),
  reviewTaskController.getAssignmentStatistics.bind(reviewTaskController)
);

/**
 * 获取审核员工作负载
 * GET /api/v1/review/reviewers/workload
 * 权限：admin, consultant
 */
router.get('/reviewers/workload',
  authMiddleware,
  roleMiddleware('admin', 'consultant'),
  reviewTaskController.getReviewersWorkload.bind(reviewTaskController)
);

// ================================
// 兼容性路由（与现有系统集成）
// ================================

/**
 * 文档上传后自动创建审核任务的webhook
 * POST /api/v1/review/hooks/document-uploaded
 * 内部使用，系统间调用
 */
router.post('/hooks/document-uploaded',
  async (req, res) => {
    try {
      const { document_id, uploaded_by } = req.body;
      // const _case_id = req.body.case_id;

      if (!document_id) {
        return res.status(400).json({
          success: false,
          message: '缺少文档ID'
        });
      }

      // 自动创建初次审核任务
      const result = await reviewTaskController['reviewTaskService'].createTask(
        document_id,
        'initial_review',
        'normal',
        uploaded_by
      );

      res.json(result);

    } catch (error) {
      console.error('文档上传钩子失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }
);

/**
 * 案例状态变更时的任务调整钩子
 * POST /api/v1/review/hooks/case-status-changed
 * 内部使用，系统间调用
 */
router.post('/hooks/case-status-changed',
  async (req, res) => {
    try {
      const { new_status } = req.body;
      // const _case_id = req.body.case_id;
      // const _old_status = req.body.old_status;
      // const _changed_by = req.body.changed_by;

      // 根据案例状态变更调整审核任务优先级
      if (new_status === 'urgent' || new_status === 'deadline_approaching') {
        // 将该案例的所有待处理审核任务优先级提升为高或紧急
        // 这里可以实现相应的业务逻辑
      }

      res.json({
        success: true,
        message: '状态变更处理完成'
      });

    } catch (error) {
      console.error('案例状态变更钩子失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }
);

export { router as reviewTaskRoutes };