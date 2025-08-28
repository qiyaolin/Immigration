import { Repository } from 'typeorm';
import { AppDataSource } from '../config/database';
import { ReviewTask, ReviewTaskType, ReviewTaskStatus, ReviewTaskPriority, ReviewResult } from '../models/ReviewTask';
import { User } from '../models/User';
import { Document } from '../models/Document';
import { Case } from '../models/Case';
import { ReviewAssignmentService } from './reviewAssignmentService';

// Import socket server instance for notifications
let socketServerInstance: any = null;
export function setSocketServerInstance(instance: any) {
  socketServerInstance = instance;
}

/**
 * 任务查询参数接口
 */
interface TaskQueryParams {
  assignedTo?: string;
  status?: ReviewTaskStatus;
  taskType?: ReviewTaskType;
  priority?: ReviewTaskPriority;
  caseId?: string;
  documentId?: string;
  overdue?: boolean;
  page?: number;
  limit?: number;
  sortBy?: 'created_at' | 'due_date' | 'priority' | 'urgency_score';
  sortOrder?: 'ASC' | 'DESC';
}

/**
 * 任务统计信息接口
 */
interface TaskStatistics {
  total: number;
  pending: number;
  inProgress: number;
  completed: number;
  cancelled: number;
  overdue: number;
  avgCompletionTime: number;
  completionRate: number;
}

/**
 * 任务操作结果接口
 */
interface TaskOperationResult {
  success: boolean;
  message: string;
  task?: ReviewTask;
  data?: any;
}

/**
 * 审核任务服务
 * 提供审核任务的完整生命周期管理
 */
export class ReviewTaskService {
  private reviewTaskRepository: Repository<ReviewTask>;
  private userRepository: Repository<User>;
  private documentRepository: Repository<Document>;
  private caseRepository: Repository<Case>;
  private assignmentService: ReviewAssignmentService;

  constructor() {
    this.reviewTaskRepository = AppDataSource.getRepository(ReviewTask);
    this.userRepository = AppDataSource.getRepository(User);
    this.documentRepository = AppDataSource.getRepository(Document);
    this.caseRepository = AppDataSource.getRepository(Case);
    this.assignmentService = new ReviewAssignmentService();
  }

  /**
   * 创建审核任务
   */
  async createTask(
    documentId: string,
    taskType: ReviewTaskType,
    priority: ReviewTaskPriority = 'normal',
    assignedBy?: string,
    assignedTo?: string,
    dueDate?: Date
  ): Promise<TaskOperationResult> {
    try {
      // 验证文档存在
      const document = await this.documentRepository.findOne({
        where: { id: documentId },
        relations: ['case']
      });

      if (!document) {
        return { success: false, message: '文档未找到' };
      }

      // 检查是否已存在相同类型的活跃任务
      const existingTask = await this.reviewTaskRepository.findOne({
        where: {
          document_id: documentId,
          task_type: taskType,
          status: ['pending', 'in_progress'] as any
        }
      });

      if (existingTask) {
        return { success: false, message: `已存在相同类型的活跃任务` };
      }

      // 如果指定了分配对象，直接创建任务
      if (assignedTo) {
        const assignee = await this.userRepository.findOne({
          where: { id: assignedTo, role: 'document_processor', status: 'active' }
        });

        if (!assignee) {
          return { success: false, message: '指定的审核员不可用' };
        }

        const task = new ReviewTask();
        task.document_id = documentId;
        task.case_id = document.case_id;
        task.assigned_to = assignedTo;
        task.assigned_by = assignedBy || null;
        task.task_type = taskType;
        task.priority = priority;
        task.due_date = dueDate || task.getSuggestedDueDate();

        const savedTask = await this.reviewTaskRepository.save(task);

        return {
          success: true,
          message: `任务创建成功，分配给 ${assignee.email}`,
          task: savedTask
        };
      }

      // 使用自动分配服务
      const assignmentResult = await this.assignmentService.assignReviewTask(
        documentId,
        taskType,
        priority,
        assignedBy
      );

      return assignmentResult;

    } catch (error) {
      console.error('创建审核任务失败:', error);
      return {
        success: false,
        message: `创建失败: ${error instanceof Error ? error.message : '未知错误'}`
      };
    }
  }

  /**
   * 获取任务列表
   */
  async getTasks(params: TaskQueryParams): Promise<{
    tasks: ReviewTask[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const {
      assignedTo,
      status,
      taskType,
      priority,
      caseId,
      documentId,
      overdue,
      page = 1,
      limit = 20,
      sortBy = 'created_at',
      sortOrder = 'DESC'
    } = params;

    const queryBuilder = this.reviewTaskRepository
      .createQueryBuilder('task')
      .leftJoinAndSelect('task.document', 'document')
      .leftJoinAndSelect('task.case', 'case')
      .leftJoinAndSelect('task.assignee', 'assignee')
      .leftJoinAndSelect('task.assigner', 'assigner');

    // 应用筛选条件
    if (assignedTo) {
      queryBuilder.andWhere('task.assigned_to = :assignedTo', { assignedTo });
    }

    if (status) {
      queryBuilder.andWhere('task.status = :status', { status });
    }

    if (taskType) {
      queryBuilder.andWhere('task.task_type = :taskType', { taskType });
    }

    if (priority) {
      queryBuilder.andWhere('task.priority = :priority', { priority });
    }

    if (caseId) {
      queryBuilder.andWhere('task.case_id = :caseId', { caseId });
    }

    if (documentId) {
      queryBuilder.andWhere('task.document_id = :documentId', { documentId });
    }

    if (overdue) {
      queryBuilder.andWhere('task.due_date < :now AND task.status NOT IN (:...completedStatuses)', {
        now: new Date(),
        completedStatuses: ['completed', 'cancelled']
      });
    }

    // 排序逻辑
    if (sortBy === 'urgency_score') {
      // 自定义紧急程度排序逻辑
      queryBuilder.orderBy(`
        CASE task.priority 
          WHEN 'urgent' THEN 4 
          WHEN 'high' THEN 3 
          WHEN 'normal' THEN 2 
          ELSE 1 
        END +
        CASE 
          WHEN task.due_date < NOW() THEN 10 
          WHEN task.due_date < NOW() + INTERVAL '24 hours' THEN 5
          WHEN task.due_date < NOW() + INTERVAL '72 hours' THEN 2
          ELSE 0 
        END
      `, 'DESC');
    } else {
      queryBuilder.orderBy(`task.${sortBy}`, sortOrder);
    }

    // 分页
    const offset = (page - 1) * limit;
    queryBuilder.skip(offset).take(limit);

    // 执行查询
    const [tasks, total] = await queryBuilder.getManyAndCount();

    return {
      tasks,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  /**
   * 获取任务详情
   */
  async getTaskById(taskId: string): Promise<ReviewTask | null> {
    return this.reviewTaskRepository.findOne({
      where: { id: taskId },
      relations: ['document', 'case', 'assignee', 'assigner']
    });
  }

  /**
   * 接受任务
   */
  async acceptTask(taskId: string, userId: string): Promise<TaskOperationResult> {
    try {
      const task = await this.getTaskById(taskId);

      if (!task) {
        return { success: false, message: '任务未找到' };
      }

      if (task.assigned_to !== userId) {
        return { success: false, message: '只有被分配的审核员才能接受任务' };
      }

      if (task.status !== 'pending') {
        return { success: false, message: '只有待处理的任务才能接受' };
      }

      task.startReview();
      const updatedTask = await this.reviewTaskRepository.save(task);

      // Send WebSocket notification
      if (socketServerInstance) {
        const notificationService = socketServerInstance.getNotificationService();
        const assignee = await this.userRepository.findOne({ where: { id: userId } });
        if (assignee) {
          await notificationService.notifyTaskAccepted(updatedTask, assignee);
          await notificationService.broadcastTaskStatusUpdate(updatedTask, 'accepted', userId);
        }
      }

      return {
        success: true,
        message: '任务已接受',
        task: updatedTask
      };

    } catch (error) {
      console.error('接受任务失败:', error);
      return {
        success: false,
        message: `接受失败: ${error instanceof Error ? error.message : '未知错误'}`
      };
    }
  }

  /**
   * 拒绝任务
   */
  async rejectTask(taskId: string, userId: string, reason?: string): Promise<TaskOperationResult> {
    try {
      const task = await this.getTaskById(taskId);

      if (!task) {
        return { success: false, message: '任务未找到' };
      }

      if (task.assigned_to !== userId) {
        return { success: false, message: '只有被分配的审核员才能拒绝任务' };
      }

      if (task.status === 'completed') {
        return { success: false, message: '已完成的任务不能拒绝' };
      }

      task.rejectAssignment(reason);
      await this.reviewTaskRepository.save(task);

      // Send WebSocket notification
      if (socketServerInstance) {
        const notificationService = socketServerInstance.getNotificationService();
        const assignee = await this.userRepository.findOne({ where: { id: userId } });
        if (assignee) {
          await notificationService.notifyTaskRejected(task, assignee, reason);
          await notificationService.broadcastTaskStatusUpdate(task, 'rejected', userId);
        }
      }

      // 尝试重新分配给其他人
      const reassignResult = await this.assignmentService.reassignReviewTask(
        taskId,
        undefined,
        `原审核员拒绝: ${reason || '未提供原因'}`
      );

      return {
        success: true,
        message: reassignResult.success 
          ? `任务已拒绝并重新分配给 ${reassignResult.assignedTo?.email}` 
          : '任务已拒绝，但重新分配失败',
        task: task
      };

    } catch (error) {
      console.error('拒绝任务失败:', error);
      return {
        success: false,
        message: `拒绝失败: ${error instanceof Error ? error.message : '未知错误'}`
      };
    }
  }

  /**
   * 完成审核任务
   */
  async completeTask(
    taskId: string,
    userId: string,
    result: ReviewResult,
    comments?: string
  ): Promise<TaskOperationResult> {
    try {
      const task = await this.getTaskById(taskId);

      if (!task) {
        return { success: false, message: '任务未找到' };
      }

      if (task.assigned_to !== userId) {
        return { success: false, message: '只有被分配的审核员才能完成任务' };
      }

      if (task.status === 'completed') {
        return { success: false, message: '任务已经完成' };
      }

      if (task.status === 'cancelled') {
        return { success: false, message: '已取消的任务不能完成' };
      }

      task.completeReview(result, comments);
      const updatedTask = await this.reviewTaskRepository.save(task);

      // Send WebSocket notification
      if (socketServerInstance) {
        const notificationService = socketServerInstance.getNotificationService();
        const assignee = await this.userRepository.findOne({ where: { id: userId } });
        if (assignee) {
          await notificationService.notifyTaskCompleted(updatedTask, assignee);
          await notificationService.broadcastTaskStatusUpdate(updatedTask, 'completed', userId);
        }
      }

      // 根据审核结果更新文档状态
      const document = await this.documentRepository.findOne({
        where: { id: task.document_id }
      });

      if (document) {
        switch (result) {
          case 'approved':
            document.status = 'approved';
            break;
          case 'rejected':
            document.status = 'rejected';
            break;
          case 'needs_revision':
            document.status = 'needs_revision';
            break;
          case 'requires_clarification':
            document.status = 'under_review'; // 保持审核状态
            break;
        }
        await this.documentRepository.save(document);
      }

      return {
        success: true,
        message: '任务完成成功',
        task: updatedTask
      };

    } catch (error) {
      console.error('完成任务失败:', error);
      return {
        success: false,
        message: `完成失败: ${error instanceof Error ? error.message : '未知错误'}`
      };
    }
  }

  /**
   * 更新任务
   */
  async updateTask(
    taskId: string,
    updates: Partial<{
      priority: ReviewTaskPriority;
      due_date: Date;
      review_comments: string;
    }>,
    userId: string
  ): Promise<TaskOperationResult> {
    try {
      const task = await this.getTaskById(taskId);

      if (!task) {
        return { success: false, message: '任务未找到' };
      }

      // 只有分配者、被分配者或管理员才能更新任务
      const user = await this.userRepository.findOne({ where: { id: userId } });
      if (!user || (
        task.assigned_to !== userId && 
        task.assigned_by !== userId && 
        user.role !== 'admin'
      )) {
        return { success: false, message: '没有权限更新此任务' };
      }

      // 应用更新
      if (updates.priority !== undefined) {
        task.priority = updates.priority;
      }

      if (updates.due_date !== undefined) {
        task.due_date = updates.due_date;
      }

      if (updates.review_comments !== undefined) {
        task.review_comments = updates.review_comments;
      }

      const updatedTask = await this.reviewTaskRepository.save(task);

      return {
        success: true,
        message: '任务更新成功',
        task: updatedTask
      };

    } catch (error) {
      console.error('更新任务失败:', error);
      return {
        success: false,
        message: `更新失败: ${error instanceof Error ? error.message : '未知错误'}`
      };
    }
  }

  /**
   * 获取任务统计信息
   */
  async getTaskStatistics(assignedTo?: string, days: number = 30): Promise<TaskStatistics> {
    const baseQuery = this.reviewTaskRepository.createQueryBuilder('task');
    
    if (assignedTo) {
      baseQuery.where('task.assigned_to = :assignedTo', { assignedTo });
    }

    const daysAgo = new Date();
    daysAgo.setDate(daysAgo.getDate() - days);
    baseQuery.andWhere('task.created_at >= :daysAgo', { daysAgo });

    // 基础统计
    const total = await baseQuery.getCount();
    
    const pending = await baseQuery.clone()
      .andWhere('task.status = :status', { status: 'pending' })
      .getCount();
      
    const inProgress = await baseQuery.clone()
      .andWhere('task.status = :status', { status: 'in_progress' })
      .getCount();
      
    const completed = await baseQuery.clone()
      .andWhere('task.status = :status', { status: 'completed' })
      .getCount();
      
    const cancelled = await baseQuery.clone()
      .andWhere('task.status = :status', { status: 'cancelled' })
      .getCount();

    const overdue = await baseQuery.clone()
      .andWhere('task.due_date < :now AND task.status NOT IN (:...completedStatuses)', {
        now: new Date(),
        completedStatuses: ['completed', 'cancelled']
      })
      .getCount();

    // 计算平均完成时间
    const completedTasks = await baseQuery.clone()
      .andWhere('task.status = :status', { status: 'completed' })
      .andWhere('task.completed_at IS NOT NULL')
      .getMany();

    const avgCompletionTime = completedTasks.length > 0 
      ? completedTasks.reduce((sum, task) => {
          if (task.completed_at && task.created_at) {
            const hours = (task.completed_at.getTime() - task.created_at.getTime()) / (1000 * 60 * 60);
            return sum + hours;
          }
          return sum;
        }, 0) / completedTasks.length
      : 0;

    // 计算完成率
    const completionRate = total > 0 ? (completed / total) * 100 : 0;

    return {
      total,
      pending,
      inProgress,
      completed,
      cancelled,
      overdue,
      avgCompletionTime: Math.round(avgCompletionTime * 100) / 100,
      completionRate: Math.round(completionRate * 100) / 100
    };
  }

  /**
   * 获取用户的任务概览
   */
  async getUserTaskOverview(userId: string): Promise<{
    myTasks: {
      pending: number;
      inProgress: number;
      overdue: number;
      completedToday: number;
    };
    workload: {
      currentLoad: number;
      maxLoad: number;
      utilization: number;
    };
    performance: {
      avgCompletionTime: number;
      successRate: number;
      tasksCompletedThisWeek: number;
    };
  }> {
    // 我的任务状态
    const pending = await this.reviewTaskRepository.count({
      where: { assigned_to: userId, status: 'pending' }
    });

    const inProgress = await this.reviewTaskRepository.count({
      where: { assigned_to: userId, status: 'in_progress' }
    });

    const overdue = await this.reviewTaskRepository.count({
      where: {
        assigned_to: userId,
        status: ['pending', 'in_progress'] as any,
        due_date: { $lt: new Date() } as any
      }
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const completedToday = await this.reviewTaskRepository.count({
      where: {
        assigned_to: userId,
        status: 'completed',
        completed_at: { $gte: today, $lt: tomorrow } as any
      }
    });

    // 工作负载
    const currentLoad = pending + inProgress;
    const maxLoad = 20; // 假设最大负载
    const utilization = (currentLoad / maxLoad) * 100;

    // 性能指标
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const recentCompletedTasks = await this.reviewTaskRepository.find({
      where: {
        assigned_to: userId,
        status: 'completed',
        completed_at: { $gte: sevenDaysAgo } as any
      }
    });

    const avgCompletionTime = recentCompletedTasks.length > 0 
      ? recentCompletedTasks.reduce((sum, task) => {
          if (task.completed_at && task.created_at) {
            const hours = (task.completed_at.getTime() - task.created_at.getTime()) / (1000 * 60 * 60);
            return sum + hours;
          }
          return sum;
        }, 0) / recentCompletedTasks.length
      : 0;

    const successfulTasks = recentCompletedTasks.filter(task => 
      task.review_result === 'approved'
    ).length;

    const successRate = recentCompletedTasks.length > 0 
      ? (successfulTasks / recentCompletedTasks.length) * 100 
      : 0;

    return {
      myTasks: {
        pending,
        inProgress,
        overdue,
        completedToday
      },
      workload: {
        currentLoad,
        maxLoad,
        utilization: Math.min(100, Math.round(utilization))
      },
      performance: {
        avgCompletionTime: Math.round(avgCompletionTime * 100) / 100,
        successRate: Math.round(successRate * 100) / 100,
        tasksCompletedThisWeek: recentCompletedTasks.length
      }
    };
  }

  /**
   * 取消任务
   */
  async cancelTask(taskId: string, userId: string, reason?: string): Promise<TaskOperationResult> {
    try {
      const task = await this.getTaskById(taskId);

      if (!task) {
        return { success: false, message: '任务未找到' };
      }

      // 只有分配者或管理员才能取消任务
      const user = await this.userRepository.findOne({ where: { id: userId } });
      if (!user || (task.assigned_by !== userId && user.role !== 'admin')) {
        return { success: false, message: '没有权限取消此任务' };
      }

      if (task.status === 'completed') {
        return { success: false, message: '已完成的任务不能取消' };
      }

      task.status = 'cancelled';
      if (reason) {
        task.review_comments = `任务被取消: ${reason}`;
      }

      const updatedTask = await this.reviewTaskRepository.save(task);

      return {
        success: true,
        message: '任务已取消',
        task: updatedTask
      };

    } catch (error) {
      console.error('取消任务失败:', error);
      return {
        success: false,
        message: `取消失败: ${error instanceof Error ? error.message : '未知错误'}`
      };
    }
  }
}