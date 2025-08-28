import { Repository, EntityManager } from 'typeorm';
import { AppDataSource } from '../config/database';
import { Task, TaskType, TaskStatus, TaskPriority } from '../models/Task';
import { Case } from '../models/Case';
import { User, UserRole } from '../models/User';

/**
 * 自定义验证错误类
 */
export class ValidationError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  
  constructor(message: string, code: string, statusCode: number = 400) {
    super(message);
    this.name = 'ValidationError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface CreateTaskDto {
  case_id: string;
  task_type: TaskType;
  title: string;
  description?: string;
  priority?: TaskPriority;
  due_date?: Date;
  assigned_to?: string;
  assigned_by: string;
  estimated_hours?: number;
}

export interface UpdateTaskDto {
  title?: string;
  description?: string;
  priority?: TaskPriority;
  due_date?: Date;
  assigned_to?: string;
  estimated_hours?: number;
  completion_notes?: string;
  actual_hours?: number;
}

export interface TaskFilters {
  case_id?: string;
  assigned_to?: string;
  assigned_by?: string;
  task_type?: TaskType;
  status?: TaskStatus;
  priority?: TaskPriority;
  due_before?: Date;
  due_after?: Date;
  overdue_only?: boolean;
  created_after?: Date;
  created_before?: Date;
}

export interface TaskAssignmentOptions {
  preferred_assignee?: string;
  exclude_users?: string[];
  require_skills?: string[];
  max_workload?: number;
  consider_priority?: boolean;
}

export interface WorkloadInfo {
  user_id: string;
  email: string;
  role: UserRole;
  active_tasks: number;
  total_estimated_hours: number;
  avg_task_completion_time: number;
  skill_match_score: number;
  current_workload_score: number;
}

export interface TaskStatistics {
  total_tasks: number;
  by_status: { [key in TaskStatus]: number };
  by_type: { [key in TaskType]: number };
  by_priority: { [key in TaskPriority]: number };
  overdue_tasks: number;
  avg_completion_time: number;
  completion_rate: number;
}

export class TaskService {
  private taskRepository: Repository<Task>;
  private caseRepository: Repository<Case>;
  private userRepository: Repository<User>;

  constructor() {
    this.taskRepository = AppDataSource.getRepository(Task);
    this.caseRepository = AppDataSource.getRepository(Case);
    this.userRepository = AppDataSource.getRepository(User);
  }

  /**
   * 创建任务（支持手动和自动创建）
   */
  async createTask(data: CreateTaskDto): Promise<Task> {
    return await AppDataSource.transaction(async manager => {
      try {
        // 验证案件存在性和状态
        const caseEntity = await this.validateCaseExists(manager, data.case_id);
        
        if (caseEntity.status === 'closed') {
          throw new ValidationError('已关闭的案件无法创建新任务', 'CASE_CLOSED');
        }

        // 验证分配人和创建人
        if (data.assigned_to) {
          const assignee = await this.validateUserExists(manager, data.assigned_to);
          
          if (assignee.status !== 'active') {
            throw new ValidationError('指定的任务负责人无效', 'USER_INACTIVE');
          }
          
          // 验证角色匹配
          const isRoleCompatible = this.validateRoleTaskCompatibility(
            assignee.role, data.task_type
          );
          
          if (!isRoleCompatible) {
            throw new ValidationError('用户角色与任务类型不匹配', 'ROLE_MISMATCH');
          }
        }

        await this.validateUserExists(manager, data.assigned_by);

        // 如果未指定分配人，尝试自动分配
        let assigned_to = data.assigned_to;
        if (!assigned_to) {
          assigned_to = await this.autoAssignTask({
            task_type: data.task_type,
            case_id: data.case_id,
            priority: data.priority || 'normal'
          }) || undefined;
        }

        // 创建任务
        const newTask = manager.create(Task, {
          ...data,
          assigned_to,
          status: 'pending'
        });

        const savedTask = await manager.save(Task, newTask);

        console.log(`任务创建成功: ${savedTask.title}, 分配给: ${assigned_to || '未分配'}`);
        
        return savedTask;
      } catch (error) {
        console.error('创建任务失败:', error);
        throw error;
      }
    });
  }

  /**
   * 自动分配任务算法
   */
  async autoAssignTask(options: {
    task_type: TaskType;
    case_id: string;
    priority: TaskPriority;
    exclude_users?: string[];
  }): Promise<string | null> {
    try {
      // 获取案件信息
      const caseEntity = await this.caseRepository.findOne({
        where: { id: options.case_id },
        relations: ['consultant', 'processor']
      });

      if (!caseEntity) {
        throw new Error('案件不存在');
      }

      // 根据任务类型确定候选人角色
      const targetRoles = this.getTargetRolesForTaskType(options.task_type);
      
      // 获取当前工作负载信息
      const workloadInfo = await this.getWorkloadInfo(targetRoles, options.exclude_users);

      // 优先分配给已分配给该案件的相关人员
      let preferredAssignee: string | null = null;
      if (targetRoles.includes('consultant') && caseEntity.consultant) {
        preferredAssignee = caseEntity.consultant.id;
      } else if (targetRoles.includes('document_processor') && caseEntity.processor) {
        preferredAssignee = caseEntity.processor.id;
      }

      // 如果有优先分配人且其工作负载合理，直接分配
      if (preferredAssignee) {
        const preferredWorkload = workloadInfo.find(w => w.user_id === preferredAssignee);
        if (preferredWorkload && preferredWorkload.current_workload_score < 80) {
          return preferredAssignee;
        }
      }

      // 否则使用负载均衡算法选择最佳分配人
      return this.selectBestAssignee(workloadInfo, options.priority);
    } catch (error) {
      console.error('自动分配任务失败:', error);
      return null;
    }
  }

  /**
   * 手动分配/重新分配任务
   */
  async assignTask(taskId: string, assigneeId: string, assignerId: string): Promise<Task> {
    return await AppDataSource.transaction(async manager => {
      try {
        // 验证任务存在性
        const task = await manager.findOne(Task, { where: { id: taskId } });
        if (!task) {
          throw new ValidationError('任务不存在', 'TASK_NOT_FOUND');
        }

        // 验证分配人和操作人存在性
        const [assignee] = await Promise.all([
          this.validateUserExists(manager, assigneeId),
          this.validateUserExists(manager, assignerId)
        ]);

        // 验证分配人状态
        if (assignee.status !== 'active') {
          throw new ValidationError('指定的任务分配人无效', 'USER_INACTIVE');
        }

        // 验证分配人角色是否适合该任务类型
        const isRoleCompatible = this.validateRoleTaskCompatibility(assignee.role, task.task_type);
        if (!isRoleCompatible) {
          throw new ValidationError(`该任务类型不适合分配给 ${assignee.role} 角色的用户`, 'ROLE_MISMATCH');
        }

        // 检查任务状态是否允许重新分配
        if (task.status === 'completed' || task.status === 'cancelled') {
          throw new ValidationError('已完成或已取消的任务不能重新分配', 'INVALID_TASK_STATUS');
        }

        // 更新任务分配和状态
        const updateData: any = {
          assigned_to: assigneeId,
          assigned_by: assignerId
        };

        // 如果任务之前已经开始，重置为pending状态
        if (task.status === 'in_progress') {
          updateData.status = 'pending';
        }

        await manager.update(Task, taskId, updateData);

        console.log(`任务 ${task.title} 已重新分配给 ${assignee.email}`);

        // 返回更新后的任务
        const updatedTask = await manager.findOne(Task, {
          where: { id: taskId },
          relations: [
            'case',
            'case.customer',
            'case.customer.customerProfile',
            'assignee',
            'assigner'
          ]
        });

        if (!updatedTask) {
          throw new ValidationError('更新后获取任务失败', 'TASK_UPDATE_ERROR');
        }

        return updatedTask;
      } catch (error) {
        console.error('任务分配失败:', error);
        throw error;
      }
    });
  }

  /**
   * 更新任务状态
   */
  async updateTaskStatus(
    taskId: string, 
    newStatus: TaskStatus, 
    userId: string, 
    notes?: string,
    actualHours?: number
  ): Promise<Task> {
    return await AppDataSource.transaction(async manager => {
      try {
        // 验证任务存在性
        const task = await manager.findOne(Task, { where: { id: taskId } });
        if (!task) {
          throw new ValidationError('任务不存在', 'TASK_NOT_FOUND');
        }

        // 验证用户存在性
        const user = await this.validateUserExists(manager, userId);

        // 验证状态转换是否有效
        if (!task.canTransitionTo(newStatus)) {
          throw new ValidationError(
            `任务状态不能从 ${task.getStatusDescription()} 转换到 ${task.getStatusDescription()}`, 
            'INVALID_STATUS_TRANSITION'
          );
        }

        // 验证用户权限
        if (task.assigned_to && task.assigned_to !== userId) {
          // 只有任务分配人、管理员或案件相关人员可以更新状态
          const caseEntity = await manager.findOne(Case, {
            where: { id: task.case_id },
            relations: ['consultant', 'processor']
          });

          const isAuthorized = user.role === 'admin' || 
                              user.role === 'manager' ||
                              (caseEntity?.consultant?.id === userId) ||
                              (caseEntity?.processor?.id === userId);

          if (!isAuthorized) {
            throw new ValidationError('无权限更新此任务状态', 'UNAUTHORIZED');
          }
        }

        const updateData: any = { status: newStatus };

        // 如果是完成状态，记录完成时间和相关信息
        if (newStatus === 'completed') {
          updateData.completed_at = new Date();
          if (notes) updateData.completion_notes = notes;
          if (actualHours) updateData.actual_hours = actualHours;
        } else if (newStatus === 'in_progress') {
          // 开始进行时记录开始时间
          updateData.started_at = new Date();
        }

        // 更新任务
        await manager.update(Task, taskId, updateData);

        // 记录状态变更历史
        await manager.query(
          `INSERT INTO task_status_history (task_id, old_status, new_status, changed_by, change_notes) 
           VALUES ($1, $2, $3, $4, $5)`,
          [taskId, task.status, newStatus, userId, notes || '状态更新']
        );

        console.log(`任务 ${task.title} 状态已更新为 ${newStatus}`);

        // 返回更新后的任务
        const updatedTask = await manager.findOne(Task, {
          where: { id: taskId },
          relations: [
            'case',
            'case.customer',
            'case.customer.customerProfile',
            'assignee',
            'assigner'
          ]
        });

        if (!updatedTask) {
          throw new ValidationError('更新后获取任务失败', 'TASK_UPDATE_ERROR');
        }

        return updatedTask;
      } catch (error) {
        console.error('更新任务状态失败:', error);
        throw error;
      }
    });
  }

  /**
   * 完成任务
   */
  async completeTask(taskId: string, userId: string, notes?: string, actualHours?: number): Promise<Task> {
    return await this.updateTaskStatus(taskId, 'completed', userId, notes, actualHours);
  }

  /**
   * 获取任务列表
   */
  async getTasks(filters: TaskFilters = {}): Promise<Task[]> {
    let queryBuilder = this.taskRepository.createQueryBuilder('task')
      .leftJoinAndSelect('task.case', 'case')
      .leftJoinAndSelect('task.assignee', 'assignee')
      .leftJoinAndSelect('task.assigner', 'assigner')
      .leftJoinAndSelect('case.customer', 'customer');

    // 应用筛选条件
    if (filters.case_id) {
      queryBuilder = queryBuilder.andWhere('task.case_id = :case_id', { case_id: filters.case_id });
    }

    if (filters.assigned_to) {
      queryBuilder = queryBuilder.andWhere('task.assigned_to = :assigned_to', { assigned_to: filters.assigned_to });
    }

    if (filters.assigned_by) {
      queryBuilder = queryBuilder.andWhere('task.assigned_by = :assigned_by', { assigned_by: filters.assigned_by });
    }

    if (filters.task_type) {
      queryBuilder = queryBuilder.andWhere('task.task_type = :task_type', { task_type: filters.task_type });
    }

    if (filters.status) {
      queryBuilder = queryBuilder.andWhere('task.status = :status', { status: filters.status });
    }

    if (filters.priority) {
      queryBuilder = queryBuilder.andWhere('task.priority = :priority', { priority: filters.priority });
    }

    if (filters.due_before) {
      queryBuilder = queryBuilder.andWhere('task.due_date <= :due_before', { due_before: filters.due_before });
    }

    if (filters.due_after) {
      queryBuilder = queryBuilder.andWhere('task.due_date >= :due_after', { due_after: filters.due_after });
    }

    if (filters.overdue_only) {
      queryBuilder = queryBuilder.andWhere('task.due_date < CURRENT_TIMESTAMP')
        .andWhere('task.status NOT IN (:...completed_statuses)', {
          completed_statuses: ['completed', 'cancelled']
        });
    }

    if (filters.created_after) {
      queryBuilder = queryBuilder.andWhere('task.created_at >= :created_after', {
        created_after: filters.created_after
      });
    }

    if (filters.created_before) {
      queryBuilder = queryBuilder.andWhere('task.created_at <= :created_before', {
        created_before: filters.created_before
      });
    }

    // 按优先级和创建时间排序
    queryBuilder = queryBuilder.orderBy('task.priority', 'DESC')
      .addOrderBy('task.due_date', 'ASC')
      .addOrderBy('task.created_at', 'ASC');

    return await queryBuilder.getMany();
  }

  /**
   * 根据ID获取任务详情
   */
  async getTaskById(id: string): Promise<Task> {
    const task = await this.taskRepository.findOne({
      where: { id },
      relations: [
        'case',
        'case.customer',
        'case.customer.customerProfile',
        'assignee',
        'assigner'
      ]
    });

    if (!task) {
      throw new Error('任务不存在');
    }

    return task;
  }

  /**
   * 获取用户的任务列表
   */
  async getTasksByUser(userId: string, status?: TaskStatus): Promise<Task[]> {
    const filters: TaskFilters = { assigned_to: userId };
    if (status) {
      filters.status = status;
    }

    return await this.getTasks(filters);
  }

  /**
   * 获取用户工作负载信息
   */
  async getUserWorkload(userId: string): Promise<{
    active_tasks: number;
    overdue_tasks: number;
    total_estimated_hours: number;
    completed_tasks_this_month: number;
    avg_completion_time_hours: number;
  }> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new Error('用户不存在');
    }

    // 获取活跃任务数
    const activeTasks = await this.taskRepository.count({
      where: {
        assigned_to: userId,
        status: 'in_progress'
      }
    });

    // 获取逾期任务数
    const overdueTasks = await this.taskRepository.createQueryBuilder('task')
      .where('task.assigned_to = :userId', { userId })
      .andWhere('task.due_date < CURRENT_TIMESTAMP')
      .andWhere('task.status NOT IN (:...completed)', { completed: ['completed', 'cancelled'] })
      .getCount();

    // 获取总预估工作时间
    const result = await this.taskRepository.createQueryBuilder('task')
      .select('SUM(task.estimated_hours)', 'total_hours')
      .where('task.assigned_to = :userId', { userId })
      .andWhere('task.status IN (:...active)', { active: ['pending', 'in_progress'] })
      .getRawOne();

    const totalEstimatedHours = result?.total_hours || 0;

    // 获取本月完成的任务数
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const completedThisMonth = await this.taskRepository.count({
      where: {
        assigned_to: userId,
        status: 'completed',
        completed_at: {
          $gte: startOfMonth
        } as any
      }
    });

    // 计算平均完成时间
    const completedTasks = await this.taskRepository.createQueryBuilder('task')
      .select('AVG(EXTRACT(EPOCH FROM (task.completed_at - task.created_at)) / 3600)', 'avg_hours')
      .where('task.assigned_to = :userId', { userId })
      .andWhere('task.status = :status', { status: 'completed' })
      .andWhere('task.completed_at IS NOT NULL')
      .getRawOne();

    const avgCompletionTimeHours = parseFloat(completedTasks?.avg_hours || '0');

    return {
      active_tasks: activeTasks,
      overdue_tasks: overdueTasks,
      total_estimated_hours: parseInt(totalEstimatedHours),
      completed_tasks_this_month: completedThisMonth,
      avg_completion_time_hours: Math.round(avgCompletionTimeHours * 100) / 100
    };
  }

  /**
   * 获取任务统计信息
   */
  async getTaskStatistics(filters?: TaskFilters): Promise<TaskStatistics> {
    let queryBuilder = this.taskRepository.createQueryBuilder('task');

    // 应用筛选条件
    if (filters?.assigned_to) {
      queryBuilder = queryBuilder.andWhere('task.assigned_to = :assigned_to', {
        assigned_to: filters.assigned_to
      });
    }

    if (filters?.case_id) {
      queryBuilder = queryBuilder.andWhere('task.case_id = :case_id', {
        case_id: filters.case_id
      });
    }

    if (filters?.created_after) {
      queryBuilder = queryBuilder.andWhere('task.created_at >= :created_after', {
        created_after: filters.created_after
      });
    }

    if (filters?.created_before) {
      queryBuilder = queryBuilder.andWhere('task.created_at <= :created_before', {
        created_before: filters.created_before
      });
    }

    const tasks = await queryBuilder.getMany();

    // 计算统计数据
    const total_tasks = tasks.length;

    const by_status = tasks.reduce((acc, task) => {
      acc[task.status] = (acc[task.status] || 0) + 1;
      return acc;
    }, {} as { [key in TaskStatus]: number });

    const by_type = tasks.reduce((acc, task) => {
      acc[task.task_type] = (acc[task.task_type] || 0) + 1;
      return acc;
    }, {} as { [key in TaskType]: number });

    const by_priority = tasks.reduce((acc, task) => {
      acc[task.priority] = (acc[task.priority] || 0) + 1;
      return acc;
    }, {} as { [key in TaskPriority]: number });

    const overdue_tasks = tasks.filter(task => task.isOverdue()).length;

    const completedTasks = tasks.filter(t => t.status === 'completed' && t.completed_at);
    const avg_completion_time = completedTasks.length > 0
      ? completedTasks.reduce((sum, t) => {
          const hours = (t.completed_at!.getTime() - t.created_at.getTime()) / (1000 * 60 * 60);
          return sum + hours;
        }, 0) / completedTasks.length
      : 0;

    const completion_rate = total_tasks > 0
      ? (completedTasks.length / total_tasks) * 100
      : 0;

    return {
      total_tasks,
      by_status,
      by_type,
      by_priority,
      overdue_tasks,
      avg_completion_time: Math.round(avg_completion_time * 100) / 100,
      completion_rate: Math.round(completion_rate * 100) / 100
    };
  }

  /**
   * 获取工作负载信息（用于自动分配算法）
   */
  private async getWorkloadInfo(targetRoles: UserRole[], excludeUsers: string[] = []): Promise<WorkloadInfo[]> {
    let queryBuilder = this.userRepository.createQueryBuilder('user')
      .where('user.role IN (:...roles)', { roles: targetRoles })
      .andWhere('user.status = :status', { status: 'active' });

    if (excludeUsers.length > 0) {
      queryBuilder = queryBuilder.andWhere('user.id NOT IN (:...excludeUsers)', { excludeUsers });
    }

    const users = await queryBuilder.getMany();

    const workloadInfo: WorkloadInfo[] = [];

    for (const user of users) {
      // 获取活跃任务数
      const activeTasks = await this.taskRepository.count({
        where: {
          assigned_to: user.id,
          status: ['pending', 'in_progress'] as any
        }
      });

      // 获取总预估工作时间
      const totalHoursResult = await this.taskRepository.createQueryBuilder('task')
        .select('SUM(task.estimated_hours)', 'total')
        .where('task.assigned_to = :userId', { userId: user.id })
        .andWhere('task.status IN (:...statuses)', { statuses: ['pending', 'in_progress'] })
        .getRawOne();

      const totalEstimatedHours = parseInt(totalHoursResult?.total || '0');

      // 获取平均任务完成时间
      const avgTimeResult = await this.taskRepository.createQueryBuilder('task')
        .select('AVG(EXTRACT(EPOCH FROM (task.completed_at - task.created_at)) / 3600)', 'avg')
        .where('task.assigned_to = :userId', { userId: user.id })
        .andWhere('task.status = :status', { status: 'completed' })
        .andWhere('task.completed_at IS NOT NULL')
        .getRawOne();

      const avgTaskCompletionTime = parseFloat(avgTimeResult?.avg || '0');

      // 计算工作负载分数 (0-100)
      let workloadScore = 0;
      workloadScore += Math.min(activeTasks * 10, 50); // 任务数量权重
      workloadScore += Math.min(totalEstimatedHours * 2, 40); // 工作时间权重
      workloadScore += Math.max(0, 10 - avgTaskCompletionTime); // 效率加分

      workloadInfo.push({
        user_id: user.id,
        email: user.email,
        role: user.role,
        active_tasks: activeTasks,
        total_estimated_hours: totalEstimatedHours,
        avg_task_completion_time: avgTaskCompletionTime,
        skill_match_score: this.calculateSkillMatchScore(user.role, targetRoles),
        current_workload_score: Math.min(workloadScore, 100)
      });
    }

    return workloadInfo;
  }

  /**
   * 选择最佳任务分配人
   */
  private selectBestAssignee(workloadInfo: WorkloadInfo[], priority: TaskPriority): string | null {
    if (workloadInfo.length === 0) return null;

    // 计算综合分数 (分数越低越适合分配)
    const scoredUsers = workloadInfo.map(user => {
      let score = user.current_workload_score; // 基础工作负载分数
      
      // 技能匹配加分
      score -= user.skill_match_score * 10;
      
      // 效率加分（完成时间越短越好）
      if (user.avg_task_completion_time > 0) {
        score -= Math.max(0, 20 - user.avg_task_completion_time);
      }

      // 根据任务优先级调整权重
      const priorityWeights: { [key in TaskPriority]: number } = {
        'urgent': 0.5,    // 紧急任务优先分配给负载较轻的人
        'high': 0.7,
        'normal': 1.0,
        'low': 1.2       // 低优先级任务可以分配给负载较重的人
      };
      
      score *= priorityWeights[priority];

      return {
        ...user,
        final_score: Math.max(score, 0)
      };
    });

    // 选择分数最低的用户
    const bestUser = scoredUsers.reduce((best, current) => 
      current.final_score < best.final_score ? current : best
    );

    // 如果最佳用户的工作负载过高，返回null（不自动分配）
    if (bestUser.current_workload_score > 90) {
      console.log('所有候选用户工作负载过高，任务将不自动分配');
      return null;
    }

    return bestUser.user_id;
  }

  /**
   * 根据任务类型确定目标角色
   */
  private getTargetRolesForTaskType(taskType: TaskType): UserRole[] {
    const roleMapping: { [key in TaskType]: UserRole[] } = {
      'consultation': ['consultant'],
      'document_collection': ['consultant', 'document_processor'],
      'document_review': ['document_processor'],
      'form_preparation': ['document_processor'],
      'form_review': ['document_processor', 'manager'],
      'application_submission': ['document_processor'],
      'follow_up': ['consultant'],
      'client_communication': ['consultant'],
      'quality_check': ['manager'],
      'final_review': ['manager']
    };

    return roleMapping[taskType] || ['consultant', 'document_processor'];
  }

  /**
   * 计算技能匹配分数
   */
  private calculateSkillMatchScore(userRole: UserRole, targetRoles: UserRole[]): number {
    if (targetRoles.includes(userRole)) {
      // 如果用户角色正好匹配，给满分
      return 10;
    }
    
    // 根据角色兼容性给部分分数
    const compatibilityMatrix: { [key in UserRole]: { [key in UserRole]: number } } = {
      'consultant': { 'consultant': 10, 'document_processor': 5, 'manager': 8, 'admin': 6, 'customer': 0 },
      'document_processor': { 'consultant': 5, 'document_processor': 10, 'manager': 7, 'admin': 5, 'customer': 0 },
      'manager': { 'consultant': 8, 'document_processor': 9, 'manager': 10, 'admin': 9, 'customer': 0 },
      'admin': { 'consultant': 7, 'document_processor': 7, 'manager': 9, 'admin': 10, 'customer': 0 },
      'customer': { 'consultant': 0, 'document_processor': 0, 'manager': 0, 'admin': 0, 'customer': 10 }
    };

    return Math.max(...targetRoles.map(role => compatibilityMatrix[userRole][role] || 0));
  }

  /**
   * 验证案件存在性和状态
   */
  private async validateCaseExists(
    manager: EntityManager, 
    caseId: string
  ): Promise<Case> {
    const caseEntity = await manager.findOne(Case, {
      where: { id: caseId },
      relations: ['customer', 'consultant', 'processor']
    });
    
    if (!caseEntity) {
      throw new ValidationError('指定案件不存在', 'CASE_NOT_FOUND');
    }
    
    return caseEntity;
  }

  /**
   * 验证用户存在性和状态
   */
  private async validateUserExists(
    manager: EntityManager, 
    userId: string,
    requiredRole?: UserRole
  ): Promise<User> {
    const user = await manager.findOne(User, {
      where: { id: userId }
    });
    
    if (!user) {
      throw new ValidationError('指定的用户不存在', 'USER_NOT_FOUND');
    }

    if (requiredRole && user.role !== requiredRole) {
      throw new ValidationError(`用户角色不符合要求，需要: ${requiredRole}`, 'INVALID_USER_ROLE');
    }
    
    return user;
  }

  /**
   * 验证用户角色与任务类型兼容性
   */
  private validateRoleTaskCompatibility(userRole: UserRole, taskType: TaskType): boolean {
    const targetRoles = this.getTargetRolesForTaskType(taskType);
    return targetRoles.includes(userRole);
  }
}