import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import { CaseService, CreateCaseDto, UpdateCaseDto, CaseFilters, CasePaginationOptions } from '../services/case.service';
import { CaseStatus } from '../models/Case';
import { CaseIntegrationService } from '../services/caseIntegration.service';

export class CaseController {
  private caseService: CaseService;
  private caseIntegrationService: CaseIntegrationService;

  constructor() {
    this.caseService = new CaseService();
    this.caseIntegrationService = new CaseIntegrationService();
  }

  /**
   * POST /api/v1/cases - 创建案件
   */
  createCase = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const createData: CreateCaseDto = {
        customer_id: req.body.customer_id,
        case_type: req.body.case_type,
        assigned_consultant: req.body.assigned_consultant,
        assigned_processor: req.body.assigned_processor,
        priority: req.body.priority || 'normal',
        deadline: req.body.deadline ? new Date(req.body.deadline) : undefined,
        notes: req.body.notes
      };

      // 数据验证
      if (!createData.customer_id) {
        res.status(400).json({
          success: false,
          error: '客户ID不能为空'
        });
        return;
      }

      if (!createData.case_type) {
        res.status(400).json({
          success: false,
          error: '案件类型不能为空'
        });
        return;
      }

      const validCaseTypes = ['study_permit', 'work_permit', 'pr_skilled', 'pr_experience', 'pr_family', 'citizenship'];
      if (!validCaseTypes.includes(createData.case_type)) {
        res.status(400).json({
          success: false,
          error: '无效的案件类型'
        });
        return;
      }

      const newCase = await this.caseService.createCase(createData);
      
      res.status(201).json({
        success: true,
        message: '案件创建成功',
        case: newCase
      });
    } catch (error: any) {
      console.error('创建案件失败:', error);
      res.status(400).json({
        success: false,
        error: error.message || '创建案件失败'
      });
    }
  };

  /**
   * GET /api/v1/cases - 获取案件列表（支持筛选和分页）
   */
  getCases = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      // 构建筛选条件
      const filters: CaseFilters = {};
      
      if (req.query.status) filters.status = req.query.status as CaseStatus;
      if (req.query.case_type) filters.case_type = req.query.case_type as any;
      if (req.query.priority) filters.priority = req.query.priority as any;
      if (req.query.assigned_consultant) filters.assigned_consultant = req.query.assigned_consultant as string;
      if (req.query.assigned_processor) filters.assigned_processor = req.query.assigned_processor as string;
      if (req.query.customer_id) filters.customer_id = req.query.customer_id as string;
      if (req.query.created_after) filters.created_after = new Date(req.query.created_after as string);
      if (req.query.created_before) filters.created_before = new Date(req.query.created_before as string);
      if (req.query.deadline_after) filters.deadline_after = new Date(req.query.deadline_after as string);
      if (req.query.deadline_before) filters.deadline_before = new Date(req.query.deadline_before as string);
      if (req.query.overdue_only === 'true') filters.overdue_only = true;

      // 构建分页选项
      const pagination: CasePaginationOptions = {
        page: parseInt(req.query.page as string) || 1,
        limit: parseInt(req.query.limit as string) || 20,
        sort_by: req.query.sort_by as string || 'created_at',
        sort_order: (req.query.sort_order as 'ASC' | 'DESC') || 'DESC'
      };

      // 限制每页数量
      if (pagination.limit && pagination.limit > 100) pagination.limit = 100;

      const result = await this.caseService.getCases(filters, pagination);
      
      res.json({
        success: true,
        cases: result.cases,
        total: result.total,
        page: result.page,
        limit: result.limit,
        total_pages: Math.ceil(result.total / result.limit)
      });
    } catch (error: any) {
      console.error('获取案件列表失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '获取案件列表失败'
      });
    }
  };

  /**
   * GET /api/v1/cases/:id - 获取案件详情
   */
  getCaseById = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const caseId = req.params.id;
      
      if (!caseId) {
        res.status(400).json({
          success: false,
          error: '案件ID不能为空'
        });
        return;
      }

      const caseEntity = await this.caseService.getCaseById(caseId);
      
      if (!caseEntity) {
        res.status(404).json({
          success: false,
          error: '案件不存在'
        });
        return;
      }

      res.json({
        success: true,
        case: caseEntity
      });
    } catch (error: any) {
      console.error('获取案件详情失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '获取案件详情失败'
      });
    }
  };

  /**
   * PUT /api/v1/cases/:id - 更新案件信息
   */
  updateCase = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const caseId = req.params.id;
      
      if (!caseId) {
        res.status(400).json({
          success: false,
          error: '案件ID不能为空'
        });
        return;
      }

      const updateData: UpdateCaseDto = {
        case_type: req.body.case_type,
        assigned_consultant: req.body.assigned_consultant,
        assigned_processor: req.body.assigned_processor,
        reviewer_processor: req.body.reviewer_processor,
        priority: req.body.priority,
        deadline: req.body.deadline ? new Date(req.body.deadline) : undefined,
        notes: req.body.notes
      };

      // 移除undefined字段
      Object.keys(updateData).forEach(key => {
        if (updateData[key as keyof UpdateCaseDto] === undefined) {
          delete updateData[key as keyof UpdateCaseDto];
        }
      });

      const updatedCase = await this.caseService.updateCase(caseId, updateData);
      
      res.json({
        success: true,
        message: '案件更新成功',
        case: updatedCase
      });
    } catch (error: any) {
      console.error('更新案件失败:', error);
      res.status(400).json({
        success: false,
        error: error.message || '更新案件失败'
      });
    }
  };

  /**
   * PUT /api/v1/cases/:id/status - 更新案件状态
   */
  updateCaseStatus = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const caseId = req.params.id;
      const { status, reason } = req.body;
      const userId = req.user?.id; // 从认证中间件获取

      if (!caseId) {
        res.status(400).json({
          success: false,
          error: '案件ID不能为空'
        });
        return;
      }

      if (!status) {
        res.status(400).json({
          success: false,
          error: '新状态不能为空'
        });
        return;
      }

      if (!userId) {
        res.status(401).json({
          success: false,
          error: '用户未认证'
        });
        return;
      }

      const validStatuses = ['consultation', 'document_preparation', 'submitted', 'processing', 'approved', 'rejected', 'closed'];
      if (!validStatuses.includes(status)) {
        res.status(400).json({
          success: false,
          error: '无效的案件状态'
        });
        return;
      }

      const updatedCase = await this.caseService.updateCaseStatus(caseId, status, userId, reason);
      
      res.json({
        success: true,
        message: '案件状态更新成功',
        case: updatedCase
      });
    } catch (error: any) {
      console.error('更新案件状态失败:', error);
      res.status(400).json({
        success: false,
        error: error.message || '更新案件状态失败'
      });
    }
  };

  /**
   * DELETE /api/v1/cases/:id - 删除案件
   */
  deleteCase = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const caseId = req.params.id;
      
      if (!caseId) {
        res.status(400).json({
          success: false,
          error: '案件ID不能为空'
        });
        return;
      }

      await this.caseService.deleteCase(caseId);
      
      res.json({
        success: true,
        message: '案件删除成功'
      });
    } catch (error: any) {
      console.error('删除案件失败:', error);
      res.status(400).json({
        success: false,
        error: error.message || '删除案件失败'
      });
    }
  };

  /**
   * GET /api/v1/cases/:id/timeline - 获取案件时间线
   */
  getCaseTimeline = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const caseId = req.params.id;
      
      if (!caseId) {
        res.status(400).json({
          success: false,
          error: '案件ID不能为空'
        });
        return;
      }

      // 获取案件详情
      const caseEntity = await this.caseService.getCaseById(caseId);
      if (!caseEntity) {
        res.status(404).json({
          success: false,
          error: '案件不存在'
        });
        return;
      }

      // 构建时间线事件
      const timeline = [];

      // 案件创建事件
      timeline.push({
        id: `case_created_${caseEntity.id}`,
        type: 'case_created',
        title: '案件创建',
        description: `${caseEntity.getCaseTypeDescription()}案件已创建`,
        timestamp: caseEntity.created_at,
        user: caseEntity.consultant?.email || '系统',
        metadata: {
          case_type: caseEntity.case_type,
          case_number: caseEntity.case_number
        }
      });

      // 获取状态变更历史
      const statusHistory = await this.getStatusHistory(caseId);
      for (const history of statusHistory) {
        timeline.push({
          id: `status_change_${history.id}`,
          type: 'status_change',
          title: '状态变更',
          description: `案件状态从"${history.old_status}"变更为"${history.new_status}"`,
          timestamp: history.created_at,
          user: history.changed_by || '系统',
          metadata: {
            old_status: history.old_status,
            new_status: history.new_status,
            reason: history.change_reason
          }
        });
      }

      // 添加任务相关事件
      if (caseEntity.tasks) {
        for (const task of caseEntity.tasks) {
          // 任务创建事件
          timeline.push({
            id: `task_created_${task.id}`,
            type: 'task_created',
            title: '任务创建',
            description: `创建任务: ${task.title}`,
            timestamp: task.created_at,
            user: task.assigner?.email || '系统',
            metadata: {
              task_id: task.id,
              task_type: task.task_type,
              assigned_to: task.assignee?.email
            }
          });

          // 任务完成事件
          if (task.status === 'completed' && task.completed_at) {
            timeline.push({
              id: `task_completed_${task.id}`,
              type: 'task_completed',
              title: '任务完成',
              description: `完成任务: ${task.title}`,
              timestamp: task.completed_at,
              user: task.assignee?.email || '未知',
              metadata: {
                task_id: task.id,
                task_type: task.task_type,
                completion_notes: task.completion_notes
              }
            });
          }
        }
      }

      // 按时间排序
      timeline.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      
      res.json({
        success: true,
        timeline: timeline,
        case_id: caseId,
        case_number: caseEntity.case_number
      });
    } catch (error: any) {
      console.error('获取案件时间线失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '获取案件时间线失败'
      });
    }
  };

  /**
   * GET /api/v1/cases/stats - 获取案件统计信息（前端兼容性别名）
   */
  getCaseStats = async (req: AuthRequest, res: Response): Promise<void> => {
    return this.getCaseStatistics(req, res);
  };

  /**
   * GET /api/v1/cases/statistics - 获取案件统计信息
   */
  getCaseStatistics = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      // 构建筛选条件
      const filters: CaseFilters = {};
      
      if (req.query.customer_id) filters.customer_id = req.query.customer_id as string;
      if (req.query.assigned_consultant) filters.assigned_consultant = req.query.assigned_consultant as string;
      if (req.query.created_after) filters.created_after = new Date(req.query.created_after as string);
      if (req.query.created_before) filters.created_before = new Date(req.query.created_before as string);

      const statistics = await this.caseService.getCaseStatistics(filters);
      
      res.json({
        success: true,
        stats: statistics
      });
    } catch (error: any) {
      console.error('获取案件统计失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '获取案件统计失败'
      });
    }
  };

  /**
   * GET /api/v1/cases/my - 获取当前用户相关的案件
   */
  getMyCases = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      const userRole = req.user?.role;

      if (!userId || !userRole) {
        res.status(401).json({
          success: false,
          error: '用户未认证'
        });
        return;
      }

      const filters: CaseFilters = {};

      // 根据用户角色筛选案件
      switch (userRole) {
        case 'customer':
          filters.customer_id = userId;
          break;
        case 'consultant':
          filters.assigned_consultant = userId;
          break;
        case 'document_processor':
          filters.assigned_processor = userId;
          break;
        case 'manager':
        case 'admin':
          // 管理员和经理可以看到所有案件，不添加筛选条件
          break;
        default:
          res.status(403).json({
            success: false,
            error: '权限不足'
          });
          return;
      }

      // 应用其他查询参数筛选条件
      if (req.query.status) filters.status = req.query.status as CaseStatus;
      if (req.query.case_type) filters.case_type = req.query.case_type as any;
      if (req.query.priority) filters.priority = req.query.priority as any;

      const pagination: CasePaginationOptions = {
        page: parseInt(req.query.page as string) || 1,
        limit: parseInt(req.query.limit as string) || 20,
        sort_by: req.query.sort_by as string || 'updated_at',
        sort_order: (req.query.sort_order as 'ASC' | 'DESC') || 'DESC'
      };

      const result = await this.caseService.getCases(filters, pagination);
      
      res.json({
        success: true,
        cases: result.cases,
        total: result.total,
        page: result.page,
        limit: result.limit,
        total_pages: Math.ceil(result.total / result.limit)
      });
    } catch (error: any) {
      console.error('获取我的案件失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '获取我的案件失败'
      });
    }
  };

  /**
   * PUT /api/v1/cases/batch/status - 批量更新案件状态
   */
  batchUpdateStatus = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const { case_ids, status } = req.body;
      const userId = req.user?.id;

      if (!Array.isArray(case_ids) || case_ids.length === 0) {
        res.status(400).json({
          success: false,
          error: '案件ID列表不能为空'
        });
        return;
      }

      if (!status) {
        res.status(400).json({
          success: false,
          error: '新状态不能为空'
        });
        return;
      }

      if (!userId) {
        res.status(401).json({
          success: false,
          error: '用户未认证'
        });
        return;
      }

      const validStatuses = ['consultation', 'document_preparation', 'submitted', 'processing', 'approved', 'rejected', 'closed'];
      if (!validStatuses.includes(status)) {
        res.status(400).json({
          success: false,
          error: '无效的案件状态'
        });
        return;
      }

      const results = [];
      for (const caseId of case_ids) {
        try {
          const updatedCase = await this.caseService.updateCaseStatus(caseId, status, userId, '批量状态更新');
          results.push({ id: caseId, success: true, case: updatedCase });
        } catch (error: any) {
          results.push({ id: caseId, success: false, error: error.message });
        }
      }
      
      res.json({
        success: true,
        message: '批量更新完成',
        results: results
      });
    } catch (error: any) {
      console.error('批量更新状态失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '批量更新状态失败'
      });
    }
  };

  /**
   * GET /api/v1/cases/export - 导出案件数据
   */
  exportCases = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      // 构建筛选条件
      const filters: CaseFilters = {};
      
      if (req.query.status) filters.status = req.query.status as CaseStatus;
      if (req.query.case_type) filters.case_type = req.query.case_type as any;
      if (req.query.priority) filters.priority = req.query.priority as any;
      if (req.query.assigned_consultant) filters.assigned_consultant = req.query.assigned_consultant as string;
      if (req.query.assigned_processor) filters.assigned_processor = req.query.assigned_processor as string;
      if (req.query.customer_id) filters.customer_id = req.query.customer_id as string;
      if (req.query.created_after) filters.created_after = new Date(req.query.created_after as string);
      if (req.query.created_before) filters.created_before = new Date(req.query.created_before as string);

      const result = await this.caseService.getCases(filters, { limit: 10000 });
      
      // 生成CSV内容
      const csvHeader = 'Case Number,Customer Email,Type,Status,Priority,Consultant,Processor,Created Date,Deadline\n';
      const csvRows = result.cases.map(caseItem => [
        caseItem.case_number,
        caseItem.customer?.email || '',
        caseItem.case_type,
        caseItem.status,
        caseItem.priority,
        caseItem.consultant?.email || '',
        caseItem.processor?.email || '',
        caseItem.created_at.toISOString().split('T')[0],
        caseItem.deadline ? caseItem.deadline.toISOString().split('T')[0] : ''
      ].map(field => `"${String(field).replace(/"/g, '""')}"`).join(',')).join('\n');
      
      const csvContent = csvHeader + csvRows;
      
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="cases_export_${new Date().toISOString().split('T')[0]}.csv"`);
      res.send(csvContent);
    } catch (error: any) {
      console.error('导出案件数据失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '导出案件数据失败'
      });
    }
  };

  /**
   * PUT /api/v1/cases/:id/assign-consultant - 分配案件顾问
   */
  assignConsultant = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const caseId = req.params.id;
      const { consultant_id } = req.body;
      
      if (!caseId) {
        res.status(400).json({
          success: false,
          error: '案件ID不能为空'
        });
        return;
      }

      if (!consultant_id) {
        res.status(400).json({
          success: false,
          error: '顾问ID不能为空'
        });
        return;
      }

      const updatedCase = await this.caseService.updateCase(caseId, { 
        assigned_consultant: consultant_id 
      });
      
      res.json({
        success: true,
        message: '顾问分配成功',
        case: updatedCase
      });
    } catch (error: any) {
      console.error('分配顾问失败:', error);
      res.status(400).json({
        success: false,
        error: error.message || '分配顾问失败'
      });
    }
  };

  /**
   * PUT /api/v1/cases/:id/assign-processor - 分配案件处理员
   */
  assignProcessor = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const caseId = req.params.id;
      const { processor_id } = req.body;
      
      if (!caseId) {
        res.status(400).json({
          success: false,
          error: '案件ID不能为空'
        });
        return;
      }

      if (!processor_id) {
        res.status(400).json({
          success: false,
          error: '处理员ID不能为空'
        });
        return;
      }

      const updatedCase = await this.caseService.updateCase(caseId, { 
        assigned_processor: processor_id 
      });
      
      res.json({
        success: true,
        message: '处理员分配成功',
        case: updatedCase
      });
    } catch (error: any) {
      console.error('分配处理员失败:', error);
      res.status(400).json({
        success: false,
        error: error.message || '分配处理员失败'
      });
    }
  };

  /**
   * GET /api/v1/cases/:id/progress - 获取案件进度摘要
   */
  getCaseProgress = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const caseId = req.params.id;
      
      if (!caseId) {
        res.status(400).json({
          success: false,
          error: '案件ID不能为空'
        });
        return;
      }

      const progressSummary = await this.caseIntegrationService.getCaseProgressSummary(caseId);
      
      res.json({
        success: true,
        progress: progressSummary
      });
    } catch (error: any) {
      console.error('获取案件进度失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '获取案件进度失败'
      });
    }
  };

  /**
   * POST /api/v1/cases/:id/sync-status - 同步案件状态
   */
  syncCaseStatus = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const caseId = req.params.id;
      const userId = req.user?.id;

      if (!caseId) {
        res.status(400).json({
          success: false,
          error: '案件ID不能为空'
        });
        return;
      }

      if (!userId) {
        res.status(401).json({
          success: false,
          error: '用户未认证'
        });
        return;
      }

      const syncResult = await this.caseIntegrationService.synchronizeCaseStatus(caseId, userId);
      
      res.json({
        success: true,
        message: syncResult.synchronized ? '状态同步成功' : '状态已同步或无法同步',
        sync_result: syncResult
      });
    } catch (error: any) {
      console.error('同步案件状态失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '同步案件状态失败'
      });
    }
  };

  /**
   * POST /api/v1/cases/:id/associate-table - 为案件关联表格
   */
  associateTable = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const caseId = req.params.id;
      const { form_type, task_type } = req.body;
      const userId = req.user?.id;

      if (!caseId) {
        res.status(400).json({
          success: false,
          error: '案件ID不能为空'
        });
        return;
      }

      if (!form_type) {
        res.status(400).json({
          success: false,
          error: '表格类型不能为空'
        });
        return;
      }

      const association = await this.caseIntegrationService.associateTaskWithCase(
        caseId,
        task_type,
        userId
      );
      
      res.status(201).json({
        success: true,
        message: '表格关联成功',
        association: association
      });
    } catch (error: any) {
      console.error('关联表格失败:', error);
      res.status(400).json({
        success: false,
        error: error.message || '关联表格失败'
      });
    }
  };

  /**
   * PUT /api/v1/cases/:id/batch-update - 批量更新案件相关实体
   */
  batchUpdateCaseEntities = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const caseId = req.params.id;
      const { updates } = req.body;
      const userId = req.user?.id;

      if (!caseId) {
        res.status(400).json({
          success: false,
          error: '案件ID不能为空'
        });
        return;
      }

      if (!userId) {
        res.status(401).json({
          success: false,
          error: '用户未认证'
        });
        return;
      }

      const batchResult = await this.caseIntegrationService.batchUpdateCaseEntities(
        caseId,
        updates,
        userId
      );
      
      res.json({
        success: true,
        message: '批量更新成功',
        result: batchResult
      });
    } catch (error: any) {
      console.error('批量更新失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '批量更新失败'
      });
    }
  };

  /**
   * GET /api/v1/cases/:id/table-associations - 获取案件表格关联
   */
  getTableAssociations = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const caseId = req.params.id;
      
      if (!caseId) {
        res.status(400).json({
          success: false,
          error: '案件ID不能为空'
        });
        return;
      }

      const associations = await this.caseIntegrationService.getCaseTaskAssociations(caseId);
      
      res.json({
        success: true,
        associations: associations
      });
    } catch (error: any) {
      console.error('获取表格关联失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '获取表格关联失败'
      });
    }
  };

  /**
   * POST /api/v1/cases/:id/enable-auto-sync - 启用自动状态同步
   */
  enableAutoSync = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const caseId = req.params.id;
      
      if (!caseId) {
        res.status(400).json({
          success: false,
          error: '案件ID不能为空'
        });
        return;
      }

      const enabled = await this.caseIntegrationService.enableAutoStatusSync(caseId);
      
      res.json({
        success: enabled,
        message: enabled ? '自动同步已启用' : '启用自动同步失败'
      });
    } catch (error: any) {
      console.error('启用自动同步失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '启用自动同步失败'
      });
    }
  };

  /**
   * 获取状态变更历史（私有方法）
   */
  private async getStatusHistory(caseId: string): Promise<any[]> {
    try {
      // 这里需要直接查询数据库的case_status_history表
      // 由于我们没有为此表创建实体，所以使用原生SQL查询
      const history = await this.caseService['caseRepository'].query(`
        SELECT h.*, u.email as changed_by_email
        FROM case_status_history h
        LEFT JOIN users u ON h.changed_by = u.id
        WHERE h.case_id = $1
        ORDER BY h.created_at DESC
      `, [caseId]);

      return history.map((h: any) => ({
        id: h.id,
        old_status: h.old_status,
        new_status: h.new_status,
        change_reason: h.change_reason,
        changed_by: h.changed_by_email,
        created_at: h.created_at
      }));
    } catch (error) {
      console.error('获取状态历史失败:', error);
      return [];
    }
  }
}

// 创建控制器实例并导出方法
const caseController = new CaseController();

export const {
  createCase,
  getCases,
  getCaseById,
  updateCase,
  updateCaseStatus,
  deleteCase,
  getCaseTimeline,
  getCaseStats,
  getCaseStatistics,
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
} = caseController;