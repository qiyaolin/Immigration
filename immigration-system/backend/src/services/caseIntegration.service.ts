import { Repository, DataSource, EntityManager, In } from 'typeorm';
import { Case, CaseStatus } from '../models/Case';
import { Task, TaskStatus } from '../models/Task';
// import { Form, FormStatus } from '../models/Form'; // Temporarily disabled until forms table exists
import { Document, DocumentStatus } from '../models/Document';
import { AppDataSource } from '../config/database';
import { logger } from '../config/logging';

export interface CaseProgressSummary {
  case_id: string;
  case_number: string;
  overall_progress: number;
  tasks_progress: {
    total: number;
    completed: number;
    in_progress: number;
    pending: number;
    cancelled: number;
    completion_rate: number;
  };
  forms_progress: {
    total: number;
    completed: number;
    in_progress: number;
    draft: number;
    completion_rate: number;
  };
  documents_progress: {
    total: number;
    approved: number;
    under_review: number;
    uploaded: number;
    approval_rate: number;
  };
  status_sync: {
    is_synchronized: boolean;
    recommended_status: CaseStatus;
    current_status: CaseStatus;
    sync_issues: string[];
  };
}

export interface StatusSynchronizationRule {
  condition: {
    tasks_completion_rate?: number;
    forms_completion_rate?: number;
    documents_approval_rate?: number;
    has_pending_reviews?: boolean;
  };
  recommended_status: CaseStatus;
  priority: number;
}

export class CaseIntegrationService {
  private caseRepository: Repository<Case>;
  private taskRepository: Repository<Task>;
  // private formRepository: Repository<Form>; // Temporarily disabled
  private documentRepository: Repository<Document>;
  private dataSource: DataSource;

  // 状态同步规则配置
  private readonly statusSyncRules: StatusSynchronizationRule[] = [
    {
      condition: { 
        tasks_completion_rate: 0,
        forms_completion_rate: 0,
        documents_approval_rate: 0
      },
      recommended_status: 'consultation',
      priority: 1
    },
    {
      condition: {
        tasks_completion_rate: 30,
        forms_completion_rate: 20,
        has_pending_reviews: false
      },
      recommended_status: 'document_preparation',
      priority: 2
    },
    {
      condition: {
        tasks_completion_rate: 80,
        forms_completion_rate: 90,
        documents_approval_rate: 90
      },
      recommended_status: 'submitted',
      priority: 3
    },
    {
      condition: {
        tasks_completion_rate: 100,
        forms_completion_rate: 100,
        documents_approval_rate: 100
      },
      recommended_status: 'processing',
      priority: 4
    }
  ];

  constructor(dataSource?: DataSource) {
    this.dataSource = dataSource || AppDataSource.dataSource;
    this.caseRepository = this.dataSource.getRepository(Case);
    this.taskRepository = this.dataSource.getRepository(Task);
    // this.formRepository = this.dataSource.getRepository(Form); // Temporarily disabled
    this.documentRepository = this.dataSource.getRepository(Document);
  }

  /**
   * 获取案件的完整进度摘要
   */
  async getCaseProgressSummary(caseId: string): Promise<CaseProgressSummary> {
    try {
      logger.info(`Generating progress summary for case ${caseId}`);

      // 获取案件基本信息
      const caseEntity = await this.caseRepository.findOne({
        where: { id: caseId }
      });

      if (!caseEntity) {
        throw new Error(`Case ${caseId} not found`);
      }

      // 并行获取各类数据
      const [tasks, documents] = await Promise.all([
        this.taskRepository.find({ where: { case_id: caseId } }),
        this.documentRepository.find({ where: { case_id: caseId } })
      ]);

      // 计算任务进度
      const tasksProgress = this.calculateTasksProgress(tasks);
      
      // 计算表格进度（临时返回空值，直到forms表可用）
      const formsProgress = {
        total: 0,
        completed: 0,
        in_progress: 0,
        draft: 0,
        completion_rate: 0
      };
      
      // 计算文档进度
      const documentsProgress = this.calculateDocumentsProgress(documents);

      // 计算总体进度
      const overallProgress = this.calculateOverallProgress(
        tasksProgress, 
        formsProgress, 
        documentsProgress
      );

      // 执行状态同步检查
      const statusSync = this.evaluateStatusSynchronization(
        caseEntity,
        tasksProgress,
        formsProgress,
        documentsProgress
      );

      return {
        case_id: caseId,
        case_number: caseEntity.case_number,
        overall_progress: overallProgress,
        tasks_progress: tasksProgress,
        forms_progress: formsProgress,
        documents_progress: documentsProgress,
        status_sync: statusSync
      };

    } catch (error) {
      logger.error(`Failed to generate progress summary for case ${caseId}:`, error);
      throw error;
    }
  }

  /**
   * 自动同步案件状态
   */
  async synchronizeCaseStatus(caseId: string, userId: string): Promise<{
    synchronized: boolean;
    oldStatus: CaseStatus;
    newStatus: CaseStatus;
    reason: string;
  }> {
    return await this.dataSource.transaction(async (manager: EntityManager) => {
      try {
        const progressSummary = await this.getCaseProgressSummary(caseId);
        
        if (progressSummary.status_sync.is_synchronized) {
          return {
            synchronized: false,
            oldStatus: progressSummary.status_sync.current_status,
            newStatus: progressSummary.status_sync.current_status,
            reason: 'Status already synchronized'
          };
        }

        const oldStatus = progressSummary.status_sync.current_status;
        const newStatus = progressSummary.status_sync.recommended_status;

        // 验证状态转换是否有效
        const caseEntity = await manager.findOne(Case, { where: { id: caseId } });
        if (!caseEntity || !caseEntity.canTransitionTo(newStatus)) {
          return {
            synchronized: false,
            oldStatus,
            newStatus,
            reason: 'Invalid status transition'
          };
        }

        // 更新案件状态
        await manager.update(Case, caseId, { status: newStatus });

        // 记录状态变更历史
        await manager.query(
          `INSERT INTO case_status_history (case_id, old_status, new_status, changed_by, change_reason, sync_data) 
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            caseId,
            oldStatus,
            newStatus,
            userId,
            'Automatic status synchronization',
            JSON.stringify({
              tasks_completion: progressSummary.tasks_progress.completion_rate,
              forms_completion: progressSummary.forms_progress.completion_rate,
              documents_approval: progressSummary.documents_progress.approval_rate,
              overall_progress: progressSummary.overall_progress
            })
          ]
        );

        logger.info(`Case ${caseEntity.case_number} status synchronized: ${oldStatus} → ${newStatus}`);

        return {
          synchronized: true,
          oldStatus,
          newStatus,
          reason: 'Status synchronized based on progress'
        };

      } catch (error) {
        logger.error(`Failed to synchronize case ${caseId} status:`, error);
        throw error;
      }
    });
  }

  /**
   * 为案件关联任务（简化版本，不依赖forms表）
   */
  async associateTaskWithCase(
    caseId: string,
    taskType: string,
    userId?: string
  ): Promise<{
    task: Task;
    association_id: string;
  }> {
    return await this.dataSource.transaction(async (manager: EntityManager) => {
      try {
        // 验证案件存在
        const caseEntity = await manager.findOne(Case, { where: { id: caseId } });
        if (!caseEntity) {
          throw new Error(`Case ${caseId} not found`);
        }

        // 创建关联任务
        const task = manager.create(Task, {
          case_id: caseId,
          assigned_to: caseEntity.assigned_processor,
          assigned_by: userId || caseEntity.assigned_consultant || '',
          task_type: taskType as any,
          title: `处理任务: ${taskType} - ${caseEntity.case_number}`,
          description: `处理案件 ${caseEntity.case_number} 的 ${taskType} 任务`,
          status: 'pending',
          priority: caseEntity.priority
        });

        const savedTask = await manager.save(Task, task);

        // 记录任务关联
        await manager.query(
          `INSERT INTO task_associations (case_id, task_id, association_type)
           VALUES ($1, $2, $3)`,
          [caseId, savedTask.id, 'case_task']
        );

        // 生成关联ID
        const associationId = `${caseId}_${savedTask.id}`;

        // 记录关联日志
        logger.info(`Task-Case association created:`, {
          case_id: caseId,
          task_id: savedTask.id,
          association_id: associationId
        });

        return {
          task: savedTask,
          association_id: associationId
        };

      } catch (error) {
        logger.error(`Failed to associate task with case ${caseId}:`, error);
        throw error;
      }
    });
  }

  /**
   * 批量更新案件相关实体的状态
   */
  async batchUpdateCaseEntities(
    caseId: string,
    updates: {
      tasks?: { ids: string[]; status: TaskStatus }[];
      forms?: { ids: string[]; status: string }[];
      documents?: { ids: string[]; status: DocumentStatus }[];
      case_status?: CaseStatus;
    },
    userId: string
  ): Promise<{
    updated_tasks: number;
    updated_forms: number;
    updated_documents: number;
    case_status_updated: boolean;
    final_progress: CaseProgressSummary;
  }> {
    return await this.dataSource.transaction(async (manager: EntityManager) => {
      try {
        let updatedTasks = 0;
        const updatedForms = 0;
        let updatedDocuments = 0;

        // 批量更新任务状态
        if (updates.tasks) {
          for (const taskUpdate of updates.tasks) {
            await manager.update(Task, { case_id: caseId, id: In(taskUpdate.ids) }, {
              status: taskUpdate.status,
              ...(taskUpdate.status === 'completed' ? { completed_at: new Date() } : {})
            });
            updatedTasks += taskUpdate.ids.length;
          }
        }

        // 批量更新表格状态（暂时禁用，直到forms表可用）
        // if (updates.forms) {
        //   for (const formUpdate of updates.forms) {
        //     await manager.update(Form, { case_id: caseId, id: formUpdate.ids }, {
        //       status: formUpdate.status,
        //       ...(formUpdate.status === 'submitted' ? { submitted_at: new Date(), submitted_by: userId } : {}),
        //       ...(formUpdate.status === 'finalized' ? { finalized_at: new Date(), finalized_by: userId } : {})
        //     });
        //     updatedForms += formUpdate.ids.length;
        //   }
        // }

        // 批量更新文档状态
        if (updates.documents) {
          for (const docUpdate of updates.documents) {
            await manager.update(Document, { case_id: caseId, id: docUpdate.ids }, {
              status: docUpdate.status,
              ...(docUpdate.status === 'approved' ? { reviewed_at: new Date(), reviewed_by: userId } : {})
            });
            updatedDocuments += docUpdate.ids.length;
          }
        }

        // 更新案件状态（如果指定）
        let caseStatusUpdated = false;
        if (updates.case_status) {
          await manager.update(Case, caseId, { status: updates.case_status });
          caseStatusUpdated = true;
        }

        // 获取更新后的进度摘要
        const finalProgress = await this.getCaseProgressSummary(caseId);

        logger.info(`Batch update completed for case ${caseId}:`, {
          updated_tasks: updatedTasks,
          updated_forms: updatedForms,
          updated_documents: updatedDocuments,
          case_status_updated: caseStatusUpdated
        });

        return {
          updated_tasks: updatedTasks,
          updated_forms: updatedForms,
          updated_documents: updatedDocuments,
          case_status_updated: caseStatusUpdated,
          final_progress: finalProgress
        };

      } catch (error) {
        logger.error(`Batch update failed for case ${caseId}:`, error);
        throw error;
      }
    });
  }

  /**
   * 监听案件相关实体状态变化并自动同步
   */
  async enableAutoStatusSync(caseId: string): Promise<boolean> {
    try {
      // 检查是否已启用自动同步
      const autoSyncEnabled = await this.dataSource.query(
        'SELECT auto_sync_enabled FROM case_sync_settings WHERE case_id = $1',
        [caseId]
      );

      if (autoSyncEnabled.length === 0) {
        // 创建自动同步设置
        await this.dataSource.query(
          `INSERT INTO case_sync_settings 
           (case_id, auto_sync_enabled, sync_interval_minutes, last_sync_at) 
           VALUES ($1, $2, $3, $4)`,
          [caseId, true, 5, new Date()]
        );
      } else {
        // 启用自动同步
        await this.dataSource.query(
          'UPDATE case_sync_settings SET auto_sync_enabled = $1 WHERE case_id = $2',
          [true, caseId]
        );
      }

      logger.info(`Auto status sync enabled for case ${caseId}`);
      return true;
    } catch (error) {
      logger.error(`Failed to enable auto sync for case ${caseId}:`, error);
      return false;
    }
  }

  /**
   * 获取案件相关的任务关联（简化版本）
   */
  async getCaseTaskAssociations(caseId: string): Promise<{
    tasks: Array<{
      id: string;
      task_type: string;
      title: string;
      status: string;
      last_updated: Date;
    }>;
    total_associations: number;
    active_associations: number;
  }> {
    try {
      const tasks = await this.taskRepository.createQueryBuilder('task')
        .leftJoin('task_associations', 'ta', 'ta.task_id = task.id')
        .where('task.case_id = :caseId', { caseId })
        .orderBy('task.created_at', 'ASC')
        .getMany();

      const taskAssociations = tasks.map(task => ({
        id: task.id,
        task_type: task.task_type,
        title: task.title,
        status: task.status,
        last_updated: task.updated_at
      }));

      const activeAssociations = tasks.filter(
        task => !['completed', 'cancelled'].includes(task.status)
      ).length;

      return {
        tasks: taskAssociations,
        total_associations: tasks.length,
        active_associations: activeAssociations
      };
    } catch (error) {
      logger.error(`Failed to get task associations for case ${caseId}:`, error);
      throw error;
    }
  }

  /**
   * 计算任务进度统计
   */
  private calculateTasksProgress(tasks: Task[]): CaseProgressSummary['tasks_progress'] {
    const total = tasks.length;
    const completed = tasks.filter(t => t.status === 'completed').length;
    const inProgress = tasks.filter(t => t.status === 'in_progress').length;
    const pending = tasks.filter(t => t.status === 'pending').length;
    const cancelled = tasks.filter(t => t.status === 'cancelled').length;
    
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    return {
      total,
      completed,
      in_progress: inProgress,
      pending,
      cancelled,
      completion_rate: completionRate
    };
  }

  /**
   * 计算表格进度统计
   */
  private calculateFormsProgress(forms: any[]): CaseProgressSummary['forms_progress'] {
    const total = forms.length;
    const completed = forms.filter(f => ['submitted', 'approved'].includes(f.status)).length;
    const inProgress = forms.filter(f => ['in_progress', 'pending_validation', 'validated'].includes(f.status)).length;
    const draft = forms.filter(f => f.status === 'draft').length;
    
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    return {
      total,
      completed,
      in_progress: inProgress,
      draft,
      completion_rate: completionRate
    };
  }

  /**
   * 计算文档进度统计
   */
  private calculateDocumentsProgress(documents: Document[]): CaseProgressSummary['documents_progress'] {
    const total = documents.length;
    const approved = documents.filter(d => d.status === 'approved').length;
    const underReview = documents.filter(d => d.status === 'under_review').length;
    const uploaded = documents.filter(d => d.status === 'uploaded').length;
    
    const approvalRate = total > 0 ? Math.round((approved / total) * 100) : 0;

    return {
      total,
      approved,
      under_review: underReview,
      uploaded,
      approval_rate: approvalRate
    };
  }

  /**
   * 计算总体进度
   */
  private calculateOverallProgress(
    tasksProgress: CaseProgressSummary['tasks_progress'],
    formsProgress: CaseProgressSummary['forms_progress'],
    documentsProgress: CaseProgressSummary['documents_progress']
  ): number {
    // 权重配置：任务40%，表格35%，文档25%
    const taskWeight = 0.4;
    const formWeight = 0.35;
    const documentWeight = 0.25;

    const weightedProgress = 
      (tasksProgress.completion_rate * taskWeight) +
      (formsProgress.completion_rate * formWeight) +
      (documentsProgress.approval_rate * documentWeight);

    return Math.round(weightedProgress);
  }

  /**
   * 评估状态同步情况
   */
  private evaluateStatusSynchronization(
    caseEntity: Case,
    tasksProgress: CaseProgressSummary['tasks_progress'],
    formsProgress: CaseProgressSummary['forms_progress'],
    documentsProgress: CaseProgressSummary['documents_progress']
  ): CaseProgressSummary['status_sync'] {
    const currentStatus = caseEntity.status;
    const syncIssues: string[] = [];

    // 应用状态同步规则
    let recommendedStatus = currentStatus;
    let highestPriority = 0;

    for (const rule of this.statusSyncRules) {
      const meetsCondition = this.evaluateRuleCondition(
        rule.condition,
        tasksProgress,
        formsProgress,
        documentsProgress
      );

      if (meetsCondition && rule.priority > highestPriority) {
        recommendedStatus = rule.recommended_status;
        highestPriority = rule.priority;
      }
    }

    // 检查特定同步问题
    if (tasksProgress.completion_rate === 100 && currentStatus === 'consultation') {
      syncIssues.push('All tasks completed but case still in consultation');
    }

    if (formsProgress.completion_rate === 100 && currentStatus === 'document_preparation') {
      syncIssues.push('All forms completed but case still in document preparation');
    }

    if (documentsProgress.approval_rate < 50 && currentStatus === 'submitted') {
      syncIssues.push('Less than 50% documents approved but case marked as submitted');
    }

    const isSynchronized = currentStatus === recommendedStatus && syncIssues.length === 0;

    return {
      is_synchronized: isSynchronized,
      recommended_status: recommendedStatus,
      current_status: currentStatus,
      sync_issues: syncIssues
    };
  }

  /**
   * 评估规则条件
   */
  private evaluateRuleCondition(
    condition: StatusSynchronizationRule['condition'],
    tasksProgress: CaseProgressSummary['tasks_progress'],
    formsProgress: CaseProgressSummary['forms_progress'],
    documentsProgress: CaseProgressSummary['documents_progress']
  ): boolean {
    if (condition.tasks_completion_rate !== undefined) {
      if (tasksProgress.completion_rate < condition.tasks_completion_rate) return false;
    }

    if (condition.forms_completion_rate !== undefined) {
      if (formsProgress.completion_rate < condition.forms_completion_rate) return false;
    }

    if (condition.documents_approval_rate !== undefined) {
      if (documentsProgress.approval_rate < condition.documents_approval_rate) return false;
    }

    if (condition.has_pending_reviews !== undefined) {
      const hasPendingReviews = documentsProgress.under_review > 0;
      if (condition.has_pending_reviews !== hasPendingReviews) return false;
    }

    return true;
  }

  /**
   * 获取默认模板配置
   */
  private getDefaultTemplateConfig(formType: string): Record<string, any> {
    const configs = {
      'IMM0008': {
        sections: ['personal_info', 'contact_info', 'background', 'declarations'],
        required_fields: ['first_name', 'last_name', 'date_of_birth', 'passport_number'],
        validation_rules: { min_completion: 95 }
      },
      'study_permit': {
        sections: ['applicant_info', 'education', 'finances', 'documents'],
        required_fields: ['student_id', 'institution', 'program', 'tuition_proof'],
        validation_rules: { min_completion: 90 }
      },
      'work_permit': {
        sections: ['applicant_info', 'employment', 'employer', 'documents'],
        required_fields: ['job_offer', 'employer_info', 'work_history'],
        validation_rules: { min_completion: 95 }
      }
    };

    return (configs as any)[formType] || {
      sections: ['basic_info'],
      required_fields: [],
      validation_rules: { min_completion: 80 }
    };
  }
}