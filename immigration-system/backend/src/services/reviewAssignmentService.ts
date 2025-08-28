import { Repository } from 'typeorm';
import { AppDataSource } from '../config/database';
import { ReviewTask, ReviewTaskType, ReviewTaskPriority } from '../models/ReviewTask';
import { User } from '../models/User';
import { Document } from '../models/Document';
import { Case } from '../models/Case';

/**
 * 审核员负载信息接口
 */
interface ReviewerLoad {
  user: User;
  currentTasks: number;
  avgCompletionTime: number; // 平均完成时间（小时）
  successRate: number; // 成功率（0-1）
  specializations: ReviewTaskType[]; // 专长的审核类型
  workloadScore: number; // 综合工作负载评分
}

/**
 * 任务分配结果接口
 */
interface AssignmentResult {
  success: boolean;
  message: string;
  reviewTask?: ReviewTask;
  assignedTo?: User;
}

/**
 * 分配策略配置
 */
interface AssignmentStrategy {
  enableLoadBalancing: boolean;
  maxTasksPerReviewer: number;
  urgentTaskThreshold: number; // 紧急任务阈值（小时）
  requireSpecialization: boolean;
  dualReviewRequired: boolean; // 是否需要双人审核
}

/**
 * 审核任务分配服务
 * 实现智能负载均衡和专业化分配算法
 */
export class ReviewAssignmentService {
  private reviewTaskRepository: Repository<ReviewTask>;
  private userRepository: Repository<User>;
  private documentRepository: Repository<Document>;
  private caseRepository: Repository<Case>;

  constructor() {
    this.reviewTaskRepository = AppDataSource.getRepository(ReviewTask);
    this.userRepository = AppDataSource.getRepository(User);
    this.documentRepository = AppDataSource.getRepository(Document);
    this.caseRepository = AppDataSource.getRepository(Case);
  }

  /**
   * 主要分配方法：将文档审核任务分配给最合适的审核员
   */
  async assignReviewTask(
    documentId: string, 
    taskType: ReviewTaskType,
    priority: ReviewTaskPriority = 'normal',
    assignedBy?: string,
    strategy?: Partial<AssignmentStrategy>
  ): Promise<AssignmentResult> {
    try {
      // 获取文档和案例信息
      const document = await this.documentRepository.findOne({
        where: { id: documentId },
        relations: ['case']
      });

      if (!document) {
        return { success: false, message: '文档未找到' };
      }

      // 应用默认策略
      const assignmentStrategy: AssignmentStrategy = {
        enableLoadBalancing: true,
        maxTasksPerReviewer: 20,
        urgentTaskThreshold: 24,
        requireSpecialization: false,
        dualReviewRequired: false,
        ...strategy
      };

      // 获取可用的审核员
      const availableReviewers = await this.getAvailableReviewers(taskType);
      if (availableReviewers.length === 0) {
        return { success: false, message: '没有可用的审核员' };
      }

      // 计算每个审核员的负载
      const reviewerLoads = await this.calculateReviewerLoads(availableReviewers, taskType);

      // 选择最合适的审核员
      const selectedReviewer = this.selectBestReviewer(
        reviewerLoads, 
        taskType, 
        priority, 
        assignmentStrategy
      );

      if (!selectedReviewer) {
        return { success: false, message: '无法找到合适的审核员' };
      }

      // 创建审核任务
      const reviewTask = await this.createReviewTask(
        document,
        taskType,
        priority,
        selectedReviewer.user,
        assignedBy
      );

      return {
        success: true,
        message: `成功分配给 ${selectedReviewer.user.email}`,
        reviewTask,
        assignedTo: selectedReviewer.user
      };

    } catch (error) {
      console.error('分配审核任务失败:', error);
      return { 
        success: false, 
        message: `分配失败: ${error instanceof Error ? error.message : '未知错误'}` 
      };
    }
  }

  /**
   * 批量分配审核任务
   */
  async batchAssignReviewTasks(
    documentIds: string[],
    taskType: ReviewTaskType,
    priority: ReviewTaskPriority = 'normal',
    assignedBy?: string
  ): Promise<AssignmentResult[]> {
    const results: AssignmentResult[] = [];
    
    for (const documentId of documentIds) {
      const result = await this.assignReviewTask(documentId, taskType, priority, assignedBy);
      results.push(result);
      
      // 添加小延迟避免数据库压力
      await this.delay(100);
    }
    
    return results;
  }

  /**
   * 重新分配审核任务
   */
  async reassignReviewTask(
    taskId: string, 
    newAssigneeId?: string,
    reason?: string
  ): Promise<AssignmentResult> {
    try {
      const task = await this.reviewTaskRepository.findOne({
        where: { id: taskId },
        relations: ['document', 'assignee']
      });

      if (!task) {
        return { success: false, message: '任务未找到' };
      }

      if (task.status === 'completed') {
        return { success: false, message: '已完成的任务不能重新分配' };
      }

      // 如果指定了新的审核员
      if (newAssigneeId) {
        const newAssignee = await this.userRepository.findOne({
          where: { id: newAssigneeId, role: 'document_processor', status: 'active' }
        });

        if (!newAssignee) {
          return { success: false, message: '指定的审核员不可用' };
        }

        task.assigned_to = newAssigneeId;
        task.status = 'pending'; // 重置状态
        if (reason) {
          task.review_comments = `重新分配原因: ${reason}`;
        }

        await this.reviewTaskRepository.save(task);

        return {
          success: true,
          message: `成功重新分配给 ${newAssignee.email}`,
          reviewTask: task,
          assignedTo: newAssignee
        };
      }

      // 自动重新分配
      const availableReviewers = await this.getAvailableReviewers(task.task_type);
      const reviewerLoads = await this.calculateReviewerLoads(availableReviewers, task.task_type);
      
      // 排除当前分配的审核员
      const filteredLoads = reviewerLoads.filter(load => load.user.id !== task.assigned_to);
      
      if (filteredLoads.length === 0) {
        return { success: false, message: '没有其他可用的审核员' };
      }

      const selectedReviewer = this.selectBestReviewer(
        filteredLoads,
        task.task_type,
        task.priority,
        { enableLoadBalancing: true, maxTasksPerReviewer: 20, urgentTaskThreshold: 24, requireSpecialization: false, dualReviewRequired: false }
      );

      if (!selectedReviewer) {
        return { success: false, message: '无法找到合适的审核员' };
      }

      task.assigned_to = selectedReviewer.user.id;
      task.status = 'pending';
      if (reason) {
        task.review_comments = `重新分配原因: ${reason}`;
      }

      await this.reviewTaskRepository.save(task);

      return {
        success: true,
        message: `成功重新分配给 ${selectedReviewer.user.email}`,
        reviewTask: task,
        assignedTo: selectedReviewer.user
      };

    } catch (error) {
      console.error('重新分配任务失败:', error);
      return { 
        success: false, 
        message: `重新分配失败: ${error instanceof Error ? error.message : '未知错误'}` 
      };
    }
  }

  /**
   * 获取审核员的当前工作负载
   */
  async getReviewerWorkload(reviewerId: string): Promise<ReviewerLoad | null> {
    const reviewer = await this.userRepository.findOne({
      where: { id: reviewerId, role: 'document_processor', status: 'active' }
    });

    if (!reviewer) return null;

    const loads = await this.calculateReviewerLoads([reviewer], 'initial_review');
    return loads[0] || null;
  }

  /**
   * 获取所有审核员的工作负载统计
   */
  async getAllReviewersWorkload(): Promise<ReviewerLoad[]> {
    const reviewers = await this.getAvailableReviewers('initial_review');
    return this.calculateReviewerLoads(reviewers, 'initial_review');
  }

  /**
   * 获取可用的审核员列表
   */
  private async getAvailableReviewers(_taskType: ReviewTaskType): Promise<User[]> {
    return this.userRepository.find({
      where: { 
        role: 'document_processor', 
        status: 'active'
      }
    });
  }

  /**
   * 计算审核员的工作负载
   */
  private async calculateReviewerLoads(
    reviewers: User[], 
    _taskType: ReviewTaskType
  ): Promise<ReviewerLoad[]> {
    const loads: ReviewerLoad[] = [];

    for (const reviewer of reviewers) {
      // 获取当前活跃任务数
      const currentTasks = await this.reviewTaskRepository.count({
        where: {
          assigned_to: reviewer.id,
          status: ['pending', 'in_progress'] as any
        }
      });

      // 计算平均完成时间（最近30天）
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      
      const completedTasks = await this.reviewTaskRepository.find({
        where: {
          assigned_to: reviewer.id,
          status: 'completed',
          completed_at: { $gte: thirtyDaysAgo } as any
        }
      });

      const avgCompletionTime = completedTasks.length > 0 
        ? completedTasks.reduce((sum, task) => {
            if (task.completed_at && task.created_at) {
              const hours = (task.completed_at.getTime() - task.created_at.getTime()) / (1000 * 60 * 60);
              return sum + hours;
            }
            return sum;
          }, 0) / completedTasks.length
        : 24; // 默认24小时

      // 计算成功率
      const totalRecentTasks = await this.reviewTaskRepository.count({
        where: {
          assigned_to: reviewer.id,
          created_at: { $gte: thirtyDaysAgo } as any
        }
      });

      const successfulTasks = completedTasks.filter(task => 
        task.review_result === 'approved'
      ).length;

      const successRate = totalRecentTasks > 0 ? successfulTasks / totalRecentTasks : 0.8; // 默认80%

      // 获取专长（基于历史表现）
      const specializations = await this.getReviewerSpecializations(reviewer.id);

      // 计算综合工作负载评分
      const workloadScore = this.calculateWorkloadScore({
        currentTasks,
        avgCompletionTime,
        successRate,
        specializations
      });

      loads.push({
        user: reviewer,
        currentTasks,
        avgCompletionTime,
        successRate,
        specializations,
        workloadScore
      });
    }

    return loads.sort((a, b) => a.workloadScore - b.workloadScore);
  }

  /**
   * 选择最佳审核员
   */
  private selectBestReviewer(
    reviewerLoads: ReviewerLoad[],
    taskType: ReviewTaskType,
    priority: ReviewTaskPriority,
    strategy: AssignmentStrategy
  ): ReviewerLoad | null {
    // 过滤超负荷的审核员
    const availableLoads = reviewerLoads.filter(load => 
      load.currentTasks < strategy.maxTasksPerReviewer
    );

    if (availableLoads.length === 0) return null;

    // 如果需要专业化，优先选择有专长的审核员
    let candidates = availableLoads;
    if (strategy.requireSpecialization) {
      const specializedCandidates = availableLoads.filter(load =>
        load.specializations.includes(taskType)
      );
      if (specializedCandidates.length > 0) {
        candidates = specializedCandidates;
      }
    }

    // 计算综合评分
    candidates.forEach(candidate => {
      let score = 0;

      // 工作负载权重 (40%)
      score += (1 - (candidate.currentTasks / strategy.maxTasksPerReviewer)) * 40;

      // 成功率权重 (30%)
      score += candidate.successRate * 30;

      // 平均完成时间权重 (20%) - 越快越好
      const timeScore = Math.max(0, (48 - candidate.avgCompletionTime) / 48);
      score += timeScore * 20;

      // 专长匹配权重 (10%)
      if (candidate.specializations.includes(taskType)) {
        score += 10;
      }

      // 紧急任务额外权重
      if (priority === 'urgent' || priority === 'high') {
        // 优先考虑当前任务较少的审核员
        score += (strategy.maxTasksPerReviewer - candidate.currentTasks) * 2;
      }

      candidate.workloadScore = score;
    });

    // 返回评分最高的审核员
    return candidates.reduce((best, current) => 
      current.workloadScore > best.workloadScore ? current : best
    );
  }

  /**
   * 创建审核任务
   */
  private async createReviewTask(
    document: Document,
    taskType: ReviewTaskType,
    priority: ReviewTaskPriority,
    assignee: User,
    assignedBy?: string
  ): Promise<ReviewTask> {
    const reviewTask = new ReviewTask();
    reviewTask.document_id = document.id;
    reviewTask.case_id = document.case_id;
    reviewTask.assigned_to = assignee.id;
    reviewTask.assigned_by = assignedBy || null;
    reviewTask.task_type = taskType;
    reviewTask.priority = priority;
    reviewTask.due_date = reviewTask.getSuggestedDueDate();

    return this.reviewTaskRepository.save(reviewTask);
  }

  /**
   * 获取审核员的专长
   */
  private async getReviewerSpecializations(reviewerId: string): Promise<ReviewTaskType[]> {
    // 基于过去30天的任务完成情况分析专长
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const taskStats = await this.reviewTaskRepository
      .createQueryBuilder('task')
      .select('task.task_type', 'task_type')
      .addSelect('COUNT(*)', 'count')
      .addSelect('AVG(EXTRACT(epoch FROM (task.completed_at - task.created_at)) / 3600)', 'avg_hours')
      .addSelect('COUNT(CASE WHEN task.review_result = \'approved\' THEN 1 END)', 'approved_count')
      .where('task.assigned_to = :reviewerId', { reviewerId })
      .andWhere('task.status = :status', { status: 'completed' })
      .andWhere('task.created_at >= :thirtyDaysAgo', { thirtyDaysAgo })
      .groupBy('task.task_type')
      .having('COUNT(*) >= 3') // 至少完成过3个该类型任务
      .getRawMany();

    // 根据完成效率和成功率确定专长
    const specializations: ReviewTaskType[] = [];
    
    taskStats.forEach(stat => {
      const successRate = parseInt(stat.approved_count) / parseInt(stat.count);
      const avgHours = parseFloat(stat.avg_hours);
      
      // 成功率大于80%且平均完成时间小于36小时的认为是专长
      if (successRate > 0.8 && avgHours < 36) {
        specializations.push(stat.task_type as ReviewTaskType);
      }
    });

    return specializations;
  }

  /**
   * 计算工作负载评分
   */
  private calculateWorkloadScore(params: {
    currentTasks: number;
    avgCompletionTime: number;
    successRate: number;
    specializations: ReviewTaskType[];
  }): number {
    // 工作负载评分越低表示越适合分配任务
    let score = params.currentTasks * 10; // 基础任务数权重
    
    // 平均完成时间影响
    score += params.avgCompletionTime * 0.5;
    
    // 成功率影响（成功率高减少评分）
    score -= params.successRate * 20;
    
    // 专长影响（专长多减少评分）
    score -= params.specializations.length * 5;
    
    return Math.max(0, score);
  }

  /**
   * 延迟函数
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * 获取任务分配统计信息
   */
  async getAssignmentStatistics(): Promise<{
    totalPendingTasks: number;
    totalInProgressTasks: number;
    avgAssignmentTime: number;
    reviewerUtilization: { reviewerId: string, email: string, utilization: number }[];
  }> {
    const totalPendingTasks = await this.reviewTaskRepository.count({
      where: { status: 'pending' }
    });

    const totalInProgressTasks = await this.reviewTaskRepository.count({
      where: { status: 'in_progress' }
    });

    // 计算平均分配时间（从任务创建到开始处理的时间）
    const recentTasks = await this.reviewTaskRepository.find({
      where: { status: 'in_progress' },
      order: { created_at: 'DESC' },
      take: 100
    });

    const avgAssignmentTime = recentTasks.length > 0 
      ? recentTasks.reduce((sum, task) => {
          const assignmentTime = (task.updated_at.getTime() - task.created_at.getTime()) / (1000 * 60 * 60);
          return sum + assignmentTime;
        }, 0) / recentTasks.length
      : 0;

    // 计算审核员利用率
    const reviewers = await this.getAvailableReviewers('initial_review');
    const reviewerUtilization = [];

    for (const reviewer of reviewers) {
      const currentTasks = await this.reviewTaskRepository.count({
        where: {
          assigned_to: reviewer.id,
          status: ['pending', 'in_progress'] as any
        }
      });

      const utilization = (currentTasks / 20) * 100; // 假设最大负载是20个任务
      
      reviewerUtilization.push({
        reviewerId: reviewer.id,
        email: reviewer.email,
        utilization: Math.min(100, Math.round(utilization))
      });
    }

    return {
      totalPendingTasks,
      totalInProgressTasks,
      avgAssignmentTime: Math.round(avgAssignmentTime * 100) / 100,
      reviewerUtilization
    };
  }
}