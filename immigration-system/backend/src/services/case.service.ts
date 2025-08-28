import { Repository } from 'typeorm';
import { AppDataSource } from '../config/database';
import { Case, CaseType, CaseStatus, CasePriority } from '../models/Case';
import { Task, TaskType } from '../models/Task';
import { User } from '../models/User';

export interface CreateCaseDto {
  customer_id: string;
  case_type: CaseType;
  assigned_consultant?: string;
  assigned_processor?: string;
  priority?: CasePriority;
  deadline?: Date;
  notes?: string;
}

export interface UpdateCaseDto {
  case_type?: CaseType;
  assigned_consultant?: string;
  assigned_processor?: string;
  reviewer_processor?: string;
  priority?: CasePriority;
  deadline?: Date;
  notes?: string;
}

export interface CaseFilters {
  status?: CaseStatus;
  case_type?: CaseType;
  priority?: CasePriority;
  assigned_consultant?: string;
  assigned_processor?: string;
  customer_id?: string;
  created_after?: Date;
  created_before?: Date;
  deadline_after?: Date;
  deadline_before?: Date;
  overdue_only?: boolean;
}

export interface CasePaginationOptions {
  page?: number;
  limit?: number;
  sort_by?: string;
  sort_order?: 'ASC' | 'DESC';
}

export interface CaseStatistics {
  total: number;
  by_status: { [key in CaseStatus]: number };
  by_type: { [key in CaseType]: number };
  by_priority: { [key in CasePriority]: number };
  overdue_count: number;
  completed_this_month: number;
  avg_processing_time: number;
}

export class CaseService {
  private caseRepository: Repository<Case>;
  private taskRepository: Repository<Task>;
  private userRepository: Repository<User>;

  constructor() {
    this.caseRepository = AppDataSource.getRepository(Case);
    this.taskRepository = AppDataSource.getRepository(Task);
    this.userRepository = AppDataSource.getRepository(User);
  }

  /**
   * 创建新案件
   * 包含案件编号自动生成、初始任务创建、通知发送
   */
  async createCase(data: CreateCaseDto): Promise<Case> {
    return await AppDataSource.transaction(async manager => {
      try {
        // 验证客户存在
        const customer = await manager.findOne(User, {
          where: { id: data.customer_id, role: 'customer' }
        });
        if (!customer) {
          throw new Error('客户不存在或角色不正确');
        }

        // 验证顾问和处理员存在（如果指定了的话）
        if (data.assigned_consultant) {
          const consultant = await manager.findOne(User, {
            where: { id: data.assigned_consultant, role: 'consultant' }
          });
          if (!consultant) {
            throw new Error('指定的顾问不存在或角色不正确');
          }
        }

        if (data.assigned_processor) {
          const processor = await manager.findOne(User, {
            where: { id: data.assigned_processor, role: 'document_processor' }
          });
          if (!processor) {
            throw new Error('指定的处理员不存在或角色不正确');
          }
        }

        // 生成案件编号
        const caseNumber = await this.generateCaseNumber(data.case_type);

        // 创建案件
        const newCase = manager.create(Case, {
          ...data,
          case_number: caseNumber,
          status: 'consultation'
        });

        const savedCase = await manager.save(Case, newCase);

        // 创建初始任务
        await this.createInitialTasks(savedCase, manager);

        // 记录案件创建日志
        console.log(`案件创建成功: ${savedCase.case_number}, 客户: ${customer.email}`);

        return savedCase;
      } catch (error) {
        console.error('创建案件失败:', error);
        throw error;
      }
    });
  }

  /**
   * 获取案件列表（支持分页、筛选、排序）
   */
  async getCases(
    filters: CaseFilters = {},
    pagination: CasePaginationOptions = {}
  ): Promise<{ cases: Case[]; total: number; page: number; limit: number }> {
    const {
      page = 1,
      limit = 20,
      sort_by = 'created_at',
      sort_order = 'DESC'
    } = pagination;

    const offset = (page - 1) * limit;

    let queryBuilder = this.caseRepository.createQueryBuilder('case')
      .leftJoinAndSelect('case.customer', 'customer')
      .leftJoinAndSelect('case.consultant', 'consultant')
      .leftJoinAndSelect('case.processor', 'processor')
      .leftJoinAndSelect('case.reviewer', 'reviewer');

    // 应用筛选条件
    if (filters.status) {
      queryBuilder = queryBuilder.andWhere('case.status = :status', { status: filters.status });
    }

    if (filters.case_type) {
      queryBuilder = queryBuilder.andWhere('case.case_type = :case_type', { case_type: filters.case_type });
    }

    if (filters.priority) {
      queryBuilder = queryBuilder.andWhere('case.priority = :priority', { priority: filters.priority });
    }

    if (filters.assigned_consultant) {
      queryBuilder = queryBuilder.andWhere('case.assigned_consultant = :consultant_id', {
        consultant_id: filters.assigned_consultant
      });
    }

    if (filters.assigned_processor) {
      queryBuilder = queryBuilder.andWhere('case.assigned_processor = :processor_id', {
        processor_id: filters.assigned_processor
      });
    }

    if (filters.customer_id) {
      queryBuilder = queryBuilder.andWhere('case.customer_id = :customer_id', {
        customer_id: filters.customer_id
      });
    }

    if (filters.created_after) {
      queryBuilder = queryBuilder.andWhere('case.created_at >= :created_after', {
        created_after: filters.created_after
      });
    }

    if (filters.created_before) {
      queryBuilder = queryBuilder.andWhere('case.created_at <= :created_before', {
        created_before: filters.created_before
      });
    }

    if (filters.deadline_after) {
      queryBuilder = queryBuilder.andWhere('case.deadline >= :deadline_after', {
        deadline_after: filters.deadline_after
      });
    }

    if (filters.deadline_before) {
      queryBuilder = queryBuilder.andWhere('case.deadline <= :deadline_before', {
        deadline_before: filters.deadline_before
      });
    }

    if (filters.overdue_only) {
      queryBuilder = queryBuilder.andWhere('case.deadline < CURRENT_DATE')
        .andWhere('case.status NOT IN (:...completed_statuses)', {
          completed_statuses: ['approved', 'rejected', 'closed']
        });
    }

    // 应用排序
    queryBuilder = queryBuilder.orderBy(`case.${sort_by}`, sort_order);

    // 执行查询
    const [cases, total] = await queryBuilder
      .skip(offset)
      .take(limit)
      .getManyAndCount();

    return {
      cases,
      total,
      page,
      limit
    };
  }

  /**
   * 根据ID获取案件详情（包含关联数据）
   */
  async getCaseById(id: string): Promise<Case | null> {
    const caseEntity = await this.caseRepository.findOne({
      where: { id },
      relations: [
        'customer',
        'customer.customerProfile',
        'consultant',
        'processor',
        'reviewer',
        'tasks',
        'tasks.assignee',
        'tasks.assigner'
      ]
    });

    if (!caseEntity) {
      return null;
    }

    return caseEntity;
  }

  /**
   * 更新案件信息
   */
  async updateCase(id: string, data: UpdateCaseDto): Promise<Case> {
    const existingCase = await this.caseRepository.findOne({ where: { id } });
    if (!existingCase) {
      throw new Error('案件不存在');
    }

    // 验证分配的用户角色
    if (data.assigned_consultant) {
      const consultant = await this.userRepository.findOne({
        where: { id: data.assigned_consultant, role: 'consultant' }
      });
      if (!consultant) {
        throw new Error('指定的顾问不存在或角色不正确');
      }
    }

    if (data.assigned_processor) {
      const processor = await this.userRepository.findOne({
        where: { id: data.assigned_processor, role: 'document_processor' }
      });
      if (!processor) {
        throw new Error('指定的处理员不存在或角色不正确');
      }
    }

    if (data.reviewer_processor) {
      const reviewer = await this.userRepository.findOne({
        where: { id: data.reviewer_processor, role: 'document_processor' }
      });
      if (!reviewer) {
        throw new Error('指定的复核员不存在或角色不正确');
      }
    }

    // 更新案件
    await this.caseRepository.update(id, data);
    
    // 返回更新后的案件
    const updatedCase = await this.getCaseById(id);
    if (!updatedCase) {
      throw new Error('更新后获取案件失败');
    }

    return updatedCase;
  }

  /**
   * 更新案件状态（包含状态转换验证）
   */
  async updateCaseStatus(id: string, newStatus: CaseStatus, userId: string, reason?: string): Promise<Case> {
    return await AppDataSource.transaction(async manager => {
      const existingCase = await manager.findOne(Case, { where: { id } });
      if (!existingCase) {
        throw new Error('案件不存在');
      }

      // 验证状态转换是否有效
      if (!existingCase.canTransitionTo(newStatus)) {
        throw new Error(`案件状态不能从 ${existingCase.getStatusDescription()} 转换到 ${existingCase.getStatusDescription()}`);
      }

      const oldStatus = existingCase.status;

      // 更新案件状态
      await manager.update(Case, id, { status: newStatus });

      // 记录状态变更日志
      await manager.query(
        `INSERT INTO case_status_history (case_id, old_status, new_status, changed_by, change_reason) 
         VALUES ($1, $2, $3, $4, $5)`,
        [id, oldStatus, newStatus, userId, reason || '手动状态更新']
      );

      // 根据新状态触发相应的工作流
      await this.triggerWorkflow(id, newStatus, manager);

      // 返回更新后的案件
      const updatedCase = await manager.findOne(Case, {
        where: { id },
        relations: ['customer', 'consultant', 'processor', 'reviewer']
      });

      if (!updatedCase) {
        throw new Error('更新后获取案件失败');
      }

      console.log(`案件 ${updatedCase.case_number} 状态已从 ${oldStatus} 更新为 ${newStatus}`);
      
      return updatedCase;
    });
  }

  /**
   * 删除案件（软删除）
   */
  async deleteCase(id: string): Promise<boolean> {
    const existingCase = await this.caseRepository.findOne({ where: { id } });
    if (!existingCase) {
      throw new Error('案件不存在');
    }

    // 检查是否可以删除（只有consultation状态的案件可以删除）
    if (existingCase.status !== 'consultation') {
      throw new Error('只有咨询阶段的案件可以删除');
    }

    // 删除相关任务
    await this.taskRepository.delete({ case_id: id });

    // 删除案件
    await this.caseRepository.delete(id);

    console.log(`案件 ${existingCase.case_number} 已删除`);
    return true;
  }

  /**
   * 获取案件统计信息（前端兼容性别名）
   */
  async getCaseStats(filters?: CaseFilters): Promise<CaseStatistics> {
    return this.getCaseStatistics(filters);
  }

  /**
   * 获取案件统计信息
   */
  async getCaseStatistics(filters?: CaseFilters): Promise<CaseStatistics> {
    let queryBuilder = this.caseRepository.createQueryBuilder('case');

    // 应用基本筛选条件
    if (filters?.customer_id) {
      queryBuilder = queryBuilder.andWhere('case.customer_id = :customer_id', {
        customer_id: filters.customer_id
      });
    }

    if (filters?.assigned_consultant) {
      queryBuilder = queryBuilder.andWhere('case.assigned_consultant = :consultant_id', {
        consultant_id: filters.assigned_consultant
      });
    }

    if (filters?.created_after) {
      queryBuilder = queryBuilder.andWhere('case.created_at >= :created_after', {
        created_after: filters.created_after
      });
    }

    if (filters?.created_before) {
      queryBuilder = queryBuilder.andWhere('case.created_at <= :created_before', {
        created_before: filters.created_before
      });
    }

    const cases = await queryBuilder.getMany();

    // 计算各种统计数据
    const total = cases.length;

    const by_status = cases.reduce((acc, caseItem) => {
      acc[caseItem.status] = (acc[caseItem.status] || 0) + 1;
      return acc;
    }, {} as { [key in CaseStatus]: number });

    const by_type = cases.reduce((acc, caseItem) => {
      acc[caseItem.case_type] = (acc[caseItem.case_type] || 0) + 1;
      return acc;
    }, {} as { [key in CaseType]: number });

    const by_priority = cases.reduce((acc, caseItem) => {
      acc[caseItem.priority] = (acc[caseItem.priority] || 0) + 1;
      return acc;
    }, {} as { [key in CasePriority]: number });

    const overdue_count = cases.filter(caseItem => caseItem.isOverdue()).length;

    const completedCases = cases.filter(c => ['approved', 'closed'].includes(c.status));
    const avg_processing_time = completedCases.length > 0
      ? completedCases.reduce((sum, c) => {
          const days = (c.updated_at.getTime() - c.created_at.getTime()) / (1000 * 60 * 60 * 24);
          return sum + days;
        }, 0) / completedCases.length
      : 0;

    // 计算本月完成的案件数量
    const currentMonth = new Date();
    const firstDayOfMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
    const completed_this_month = completedCases.filter(c => 
      c.updated_at >= firstDayOfMonth
    ).length;

    return {
      total,
      by_status,
      by_type,
      by_priority,
      overdue_count,
      completed_this_month,
      avg_processing_time: Math.round(avg_processing_time * 100) / 100
    };
  }

  /**
   * 生成案件编号
   * 格式: {CaseType前缀}{年份}{6位序号}
   */
  private async generateCaseNumber(caseType: CaseType): Promise<string> {
    const year = new Date().getFullYear();
    const prefixMap: Record<CaseType, string> = {
      'study_permit': 'SP',
      'work_permit': 'WP',
      'pr_skilled': 'PRS',
      'pr_experience': 'PRE',
      'pr_family': 'PRF',
      'citizenship': 'CIT'
    };
    const prefix = prefixMap[caseType];
    
    // Get the latest case number for this type and year
    const latestCase = await AppDataSource.createQueryBuilder(Case, 'case')
      .where('case.case_number LIKE :pattern', { pattern: `${prefix}${year}%` })
      .orderBy('case.case_number', 'DESC')
      .limit(1)
      .getOne();
    
    let sequence = 1;
    if (latestCase) {
      // Extract sequence number from the latest case number
      const sequenceStr = latestCase.case_number.slice(-6);
      sequence = parseInt(sequenceStr, 10) + 1;
    }
    
    // Format sequence as 6-digit string
    const sequenceFormatted = sequence.toString().padStart(6, '0');
    return `${prefix}${year}${sequenceFormatted}`;
  }

  /**
   * 创建初始任务
   */
  private async createInitialTasks(caseEntity: Case, manager: any): Promise<void> {
    try {
      // 获取案件类型配置
      const configResult = await manager.query(
        'SELECT auto_create_tasks FROM case_type_configs WHERE case_type = $1',
        [caseEntity.case_type]
      );

      if (configResult.length === 0) {
        console.log(`案件类型 ${caseEntity.case_type} 未找到配置，跳过自动任务创建`);
        return;
      }

      const autoCreateTasks: TaskType[] = JSON.parse(configResult[0].auto_create_tasks);

      // 为每个任务类型创建任务
      for (const taskType of autoCreateTasks) {
        const task = manager.create(Task, {
          case_id: caseEntity.id,
          task_type: taskType,
          title: this.getDefaultTaskTitle(taskType, caseEntity.case_type),
          description: this.getDefaultTaskDescription(taskType, caseEntity.case_type),
          status: 'pending',
          priority: caseEntity.priority,
          assigned_by: caseEntity.assigned_consultant || null,
          // 根据任务类型自动分配给顾问或处理员
          assigned_to: this.getDefaultAssignee(taskType, caseEntity)
        });

        await manager.save(Task, task);
      }

      console.log(`为案件 ${caseEntity.case_number} 创建了 ${autoCreateTasks.length} 个初始任务`);
    } catch (error) {
      console.error('创建初始任务失败:', error);
      // 不影响案件创建，只记录错误
    }
  }

  /**
   * 获取任务默认标题
   */
  private getDefaultTaskTitle(taskType: TaskType, caseType: CaseType): string {
    const taskTitles: { [key in TaskType]: string } = {
      'consultation': `${this.getCaseTypeDescription(caseType)} - 初始咨询`,
      'document_collection': `${this.getCaseTypeDescription(caseType)} - 文档收集`,
      'document_review': `${this.getCaseTypeDescription(caseType)} - 文档审核`,
      'form_preparation': `${this.getCaseTypeDescription(caseType)} - 表格准备`,
      'form_review': `${this.getCaseTypeDescription(caseType)} - 表格审核`,
      'application_submission': `${this.getCaseTypeDescription(caseType)} - 申请提交`,
      'follow_up': `${this.getCaseTypeDescription(caseType)} - 后续跟进`,
      'client_communication': `${this.getCaseTypeDescription(caseType)} - 客户沟通`,
      'quality_check': `${this.getCaseTypeDescription(caseType)} - 质量检查`,
      'final_review': `${this.getCaseTypeDescription(caseType)} - 最终审核`
    };

    return taskTitles[taskType];
  }

  /**
   * 获取任务默认描述
   */
  private getDefaultTaskDescription(taskType: TaskType, caseType: CaseType): string {
    // 这里可以根据业务需要定制每种任务的详细描述
    return `${this.getCaseTypeDescription(caseType)}案件的${this.getTaskTypeDescription(taskType)}工作`;
  }

  /**
   * 获取任务默认分配人
   */
  private getDefaultAssignee(taskType: TaskType, caseEntity: Case): string | null {
    // 咨询类任务分配给顾问
    if (['consultation', 'client_communication'].includes(taskType)) {
      return caseEntity.assigned_consultant || null;
    }
    
    // 文档和表格处理任务分配给处理员
    if (['document_collection', 'document_review', 'form_preparation', 'form_review'].includes(taskType)) {
      return caseEntity.assigned_processor || null;
    }

    // 其他任务暂不自动分配
    return null;
  }

  /**
   * 获取案件类型描述
   */
  private getCaseTypeDescription(caseType: CaseType): string {
    const descriptions: Record<CaseType, string> = {
      'study_permit': '学习许可',
      'work_permit': '工作许可',
      'pr_skilled': '技术移民',
      'pr_experience': '经验类移民',
      'pr_family': '家庭团聚',
      'citizenship': '入籍申请'
    };
    return descriptions[caseType];
  }

  /**
   * 获取任务类型描述
   */
  private getTaskTypeDescription(taskType: TaskType): string {
    const descriptions: Record<TaskType, string> = {
      'consultation': '咨询沟通',
      'document_collection': '文档收集',
      'document_review': '文档审核',
      'form_preparation': '表格准备',
      'form_review': '表格审核',
      'application_submission': '申请提交',
      'follow_up': '后续跟进',
      'client_communication': '客户沟通',
      'quality_check': '质量检查',
      'final_review': '最终审核'
    };
    return descriptions[taskType];
  }

  /**
   * 触发工作流
   */
  private async triggerWorkflow(caseId: string, newStatus: CaseStatus, manager: any): Promise<void> {
    try {
      // 根据新状态执行相应的工作流逻辑
      switch (newStatus) {
        case 'document_preparation':
          // 创建文档收集任务
          await this.createWorkflowTask(caseId, 'document_collection', '开始文档收集', manager);
          break;
        
        case 'submitted':
          // 创建跟进任务
          await this.createWorkflowTask(caseId, 'follow_up', '申请已提交，开始跟进', manager);
          break;
        
        case 'approved':
          // 完成所有未完成的任务
          await manager.update(Task, 
            { case_id: caseId, status: 'pending' },
            { status: 'completed', completed_at: new Date(), completion_notes: '案件已批准，任务自动完成' }
          );
          break;
        
        case 'rejected':
          // 取消所有未完成的任务，创建重新准备任务
          await manager.update(Task,
            { case_id: caseId, status: 'pending' },
            { status: 'cancelled', completion_notes: '案件被拒绝，任务已取消' }
          );
          await this.createWorkflowTask(caseId, 'document_review', '案件被拒绝，需要重新审查', manager);
          break;
      }
    } catch (error) {
      console.error('触发工作流失败:', error);
      // 不影响状态更新，只记录错误
    }
  }

  /**
   * 创建工作流任务
   */
  private async createWorkflowTask(
    caseId: string,
    taskType: TaskType,
    title: string,
    manager: any
  ): Promise<void> {
    const caseEntity = await manager.findOne(Case, { where: { id: caseId } });
    if (!caseEntity) return;

    const task = manager.create(Task, {
      case_id: caseId,
      task_type: taskType,
      title: title,
      status: 'pending',
      priority: caseEntity.priority,
      assigned_to: this.getDefaultAssignee(taskType, caseEntity),
      assigned_by: null // 系统自动创建
    });

    await manager.save(Task, task);
  }
}