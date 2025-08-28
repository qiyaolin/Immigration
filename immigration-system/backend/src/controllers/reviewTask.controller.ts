import { Request, Response } from 'express';
import { body, validationResult } from 'express-validator';
import { ReviewTaskService } from '../services/reviewTask.service';
import { ReviewAssignmentService } from '../services/reviewAssignmentService';
import { ReviewTaskType, ReviewTaskPriority } from '../models/ReviewTask';

/**
 * 扩展的Request接口，包含用户信息
 */
interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
  };
}

/**
 * 审核任务控制器
 * 处理所有审核任务相关的API请求
 */
export class ReviewTaskController {
  private reviewTaskService: ReviewTaskService;
  private assignmentService: ReviewAssignmentService;

  constructor() {
    this.reviewTaskService = new ReviewTaskService();
    this.assignmentService = new ReviewAssignmentService();
  }

  /**
   * 创建审核任务
   * POST /api/v1/review/tasks
   */
  async createTask(req: AuthenticatedRequest, res: Response) {
    try {
      // 验证请求参数
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: '参数验证失败',
          errors: errors.array()
        });
      }

      const {
        document_id,
        task_type,
        priority = 'normal',
        assigned_to,
        due_date
      } = req.body;

      const result = await this.reviewTaskService.createTask(
        document_id,
        task_type,
        priority,
        req.user?.id,
        assigned_to,
        due_date ? new Date(due_date) : undefined
      );

      if (!result.success) {
        return res.status(400).json(result);
      }

      res.status(201).json(result);

    } catch (error) {
      console.error('创建审核任务失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 获取任务列表
   * GET /api/v1/review/tasks
   */
  async getTasks(req: AuthenticatedRequest, res: Response) {
    try {
      const {
        assigned_to,
        status,
        task_type,
        priority,
        case_id,
        document_id,
        overdue,
        page = 1,
        limit = 20,
        sort_by = 'created_at',
        sort_order = 'DESC'
      } = req.query;

      const result = await this.reviewTaskService.getTasks({
        assignedTo: assigned_to as string,
        status: status as any,
        taskType: task_type as ReviewTaskType,
        priority: priority as ReviewTaskPriority,
        caseId: case_id as string,
        documentId: document_id as string,
        overdue: overdue === 'true',
        page: parseInt(page as string),
        limit: parseInt(limit as string),
        sortBy: sort_by as any,
        sortOrder: sort_order as 'ASC' | 'DESC'
      });

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('获取任务列表失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 获取任务详情
   * GET /api/v1/review/tasks/:id
   */
  async getTaskById(req: AuthenticatedRequest, res: Response) {
    try {
      const { id } = req.params;
      const task = await this.reviewTaskService.getTaskById(id);

      if (!task) {
        return res.status(404).json({
          success: false,
          message: '任务未找到'
        });
      }

      res.json({
        success: true,
        data: task
      });

    } catch (error) {
      console.error('获取任务详情失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 接受任务
   * POST /api/v1/review/tasks/:id/accept
   */
  async acceptTask(req: AuthenticatedRequest, res: Response) {
    try {
      const { id } = req.params;
      
      if (!req.user?.id) {
        return res.status(401).json({
          success: false,
          message: '用户未认证'
        });
      }

      const result = await this.reviewTaskService.acceptTask(id, req.user.id);

      if (!result.success) {
        return res.status(400).json(result);
      }

      res.json(result);

    } catch (error) {
      console.error('接受任务失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 拒绝任务
   * POST /api/v1/review/tasks/:id/reject
   */
  async rejectTask(req: AuthenticatedRequest, res: Response) {
    try {
      const { id } = req.params;
      const { reason } = req.body;
      
      if (!req.user?.id) {
        return res.status(401).json({
          success: false,
          message: '用户未认证'
        });
      }

      const result = await this.reviewTaskService.rejectTask(id, req.user.id, reason);

      if (!result.success) {
        return res.status(400).json(result);
      }

      res.json(result);

    } catch (error) {
      console.error('拒绝任务失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 完成任务
   * POST /api/v1/review/tasks/:id/complete
   */
  async completeTask(req: AuthenticatedRequest, res: Response) {
    try {
      // 验证请求参数
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: '参数验证失败',
          errors: errors.array()
        });
      }

      const { id } = req.params;
      const { review_result, comments } = req.body;
      
      if (!req.user?.id) {
        return res.status(401).json({
          success: false,
          message: '用户未认证'
        });
      }

      const result = await this.reviewTaskService.completeTask(
        id, 
        req.user.id, 
        review_result, 
        comments
      );

      if (!result.success) {
        return res.status(400).json(result);
      }

      res.json(result);

    } catch (error) {
      console.error('完成任务失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 更新任务
   * PUT /api/v1/review/tasks/:id
   */
  async updateTask(req: AuthenticatedRequest, res: Response) {
    try {
      const { id } = req.params;
      const { priority, due_date, review_comments } = req.body;
      
      if (!req.user?.id) {
        return res.status(401).json({
          success: false,
          message: '用户未认证'
        });
      }

      const updates: any = {};
      if (priority) updates.priority = priority;
      if (due_date) updates.due_date = new Date(due_date);
      if (review_comments) updates.review_comments = review_comments;

      const result = await this.reviewTaskService.updateTask(id, updates, req.user.id);

      if (!result.success) {
        return res.status(400).json(result);
      }

      res.json(result);

    } catch (error) {
      console.error('更新任务失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 取消任务
   * POST /api/v1/review/tasks/:id/cancel
   */
  async cancelTask(req: AuthenticatedRequest, res: Response) {
    try {
      const { id } = req.params;
      const { reason } = req.body;
      
      if (!req.user?.id) {
        return res.status(401).json({
          success: false,
          message: '用户未认证'
        });
      }

      const result = await this.reviewTaskService.cancelTask(id, req.user.id, reason);

      if (!result.success) {
        return res.status(400).json(result);
      }

      res.json(result);

    } catch (error) {
      console.error('取消任务失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 重新分配任务
   * POST /api/v1/review/tasks/:id/reassign
   */
  async reassignTask(req: AuthenticatedRequest, res: Response) {
    try {
      const { id } = req.params;
      const { assigned_to, reason } = req.body;

      const result = await this.assignmentService.reassignReviewTask(id, assigned_to, reason);

      if (!result.success) {
        return res.status(400).json(result);
      }

      res.json(result);

    } catch (error) {
      console.error('重新分配任务失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 批量分配任务
   * POST /api/v1/review/tasks/batch-assign
   */
  async batchAssignTasks(req: AuthenticatedRequest, res: Response) {
    try {
      // 验证请求参数
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: '参数验证失败',
          errors: errors.array()
        });
      }

      const { document_ids, task_type, priority = 'normal' } = req.body;

      const results = await this.assignmentService.batchAssignReviewTasks(
        document_ids,
        task_type,
        priority,
        req.user?.id
      );

      const successful = results.filter(r => r.success).length;
      const failed = results.filter(r => !r.success).length;

      res.json({
        success: true,
        message: `批量分配完成：成功 ${successful} 个，失败 ${failed} 个`,
        data: {
          successful,
          failed,
          results
        }
      });

    } catch (error) {
      console.error('批量分配任务失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 获取任务统计信息
   * GET /api/v1/review/tasks/statistics
   */
  async getTaskStatistics(req: AuthenticatedRequest, res: Response) {
    try {
      const { assigned_to, days = 30 } = req.query;

      const statistics = await this.reviewTaskService.getTaskStatistics(
        assigned_to as string,
        parseInt(days as string)
      );

      res.json({
        success: true,
        data: statistics
      });

    } catch (error) {
      console.error('获取任务统计失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 获取用户任务概览
   * GET /api/v1/review/tasks/overview
   */
  async getUserTaskOverview(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user?.id) {
        return res.status(401).json({
          success: false,
          message: '用户未认证'
        });
      }

      const overview = await this.reviewTaskService.getUserTaskOverview(req.user.id);

      res.json({
        success: true,
        data: overview
      });

    } catch (error) {
      console.error('获取用户任务概览失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 获取分配统计信息
   * GET /api/v1/review/assignment/statistics
   */
  async getAssignmentStatistics(req: AuthenticatedRequest, res: Response) {
    try {
      const statistics = await this.assignmentService.getAssignmentStatistics();

      res.json({
        success: true,
        data: statistics
      });

    } catch (error) {
      console.error('获取分配统计失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 获取审核员工作负载
   * GET /api/v1/review/reviewers/workload
   */
  async getReviewersWorkload(req: AuthenticatedRequest, res: Response) {
    try {
      const { reviewer_id } = req.query;

      if (reviewer_id) {
        // 获取特定审核员的工作负载
        const workload = await this.assignmentService.getReviewerWorkload(reviewer_id as string);
        if (!workload) {
          return res.status(404).json({
            success: false,
            message: '审核员未找到'
          });
        }
        
        res.json({
          success: true,
          data: workload
        });
      } else {
        // 获取所有审核员的工作负载
        const workloads = await this.assignmentService.getAllReviewersWorkload();
        
        res.json({
          success: true,
          data: workloads
        });
      }

    } catch (error) {
      console.error('获取审核员工作负载失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 智能分配任务
   * POST /api/v1/review/tasks/smart-assign
   */
  async smartAssignTask(req: AuthenticatedRequest, res: Response) {
    try {
      // 验证请求参数
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: '参数验证失败',
          errors: errors.array()
        });
      }

      const {
        document_id,
        task_type,
        priority = 'normal',
        strategy
      } = req.body;

      const result = await this.assignmentService.assignReviewTask(
        document_id,
        task_type,
        priority,
        req.user?.id,
        strategy
      );

      if (!result.success) {
        return res.status(400).json(result);
      }

      res.json(result);

    } catch (error) {
      console.error('智能分配任务失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }

  /**
   * 获取我的任务
   * GET /api/v1/review/tasks/my-tasks
   */
  async getMyTasks(req: AuthenticatedRequest, res: Response) {
    try {
      if (!req.user?.id) {
        return res.status(401).json({
          success: false,
          message: '用户未认证'
        });
      }

      const {
        status,
        priority,
        overdue,
        page = 1,
        limit = 20
      } = req.query;

      const result = await this.reviewTaskService.getTasks({
        assignedTo: req.user.id,
        status: status as any,
        priority: priority as ReviewTaskPriority,
        overdue: overdue === 'true',
        page: parseInt(page as string),
        limit: parseInt(limit as string),
        sortBy: 'urgency_score',
        sortOrder: 'DESC'
      });

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('获取我的任务失败:', error);
      res.status(500).json({
        success: false,
        message: '服务器内部错误'
      });
    }
  }
}

/**
 * 请求验证规则
 */
export const reviewTaskValidationRules = {
  createTask: [
    body('document_id').isUUID().withMessage('文档ID必须是有效的UUID'),
    body('task_type').isIn(['initial_review', 'quality_check', 'final_approval', 'revision_review'])
      .withMessage('任务类型无效'),
    body('priority').optional().isIn(['low', 'normal', 'high', 'urgent'])
      .withMessage('优先级无效'),
    body('assigned_to').optional().isUUID().withMessage('分配对象必须是有效的UUID'),
    body('due_date').optional().isISO8601().withMessage('截止日期格式无效')
  ],
  
  completeTask: [
    body('review_result').isIn(['approved', 'rejected', 'needs_revision', 'requires_clarification'])
      .withMessage('审核结果无效'),
    body('comments').optional().isString().withMessage('评论必须是字符串')
  ],

  batchAssignTasks: [
    body('document_ids').isArray({ min: 1 }).withMessage('文档ID数组不能为空'),
    body('document_ids.*').isUUID().withMessage('文档ID必须是有效的UUID'),
    body('task_type').isIn(['initial_review', 'quality_check', 'final_approval', 'revision_review'])
      .withMessage('任务类型无效'),
    body('priority').optional().isIn(['low', 'normal', 'high', 'urgent'])
      .withMessage('优先级无效')
  ],

  smartAssignTask: [
    body('document_id').isUUID().withMessage('文档ID必须是有效的UUID'),
    body('task_type').isIn(['initial_review', 'quality_check', 'final_approval', 'revision_review'])
      .withMessage('任务类型无效'),
    body('priority').optional().isIn(['low', 'normal', 'high', 'urgent'])
      .withMessage('优先级无效')
  ]
};

// 创建控制器实例
export const reviewTaskController = new ReviewTaskController();