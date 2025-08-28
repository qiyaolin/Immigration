import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from './User';
import { Case } from './Case';
import { Document } from './Document';

export type ReviewTaskType = 'initial_review' | 'quality_check' | 'final_approval' | 'revision_review';
export type ReviewTaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
export type ReviewTaskPriority = 'low' | 'normal' | 'high' | 'urgent';
export type ReviewResult = 'approved' | 'rejected' | 'needs_revision' | 'requires_clarification';

/**
 * 审核任务实体
 * 专门用于双人交叉审核系统的任务管理
 */
@Entity('document_review_tasks')
export class ReviewTask {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  document_id!: string;

  @Column({ type: 'uuid' })
  case_id!: string;

  @Column({ type: 'uuid' })
  assigned_to!: string;

  @Column({ type: 'uuid', nullable: true })
  assigned_by!: string | null;

  @Column({
    type: 'enum',
    enum: ['initial_review', 'quality_check', 'final_approval', 'revision_review']
  })
  task_type!: ReviewTaskType;

  @Column({
    type: 'enum',
    enum: ['low', 'normal', 'high', 'urgent'],
    default: 'normal'
  })
  priority!: ReviewTaskPriority;

  @Column({
    type: 'enum',
    enum: ['pending', 'in_progress', 'completed', 'cancelled'],
    default: 'pending'
  })
  status!: ReviewTaskStatus;

  @Column({ type: 'timestamp', nullable: true })
  due_date!: Date;

  @Column({ type: 'timestamp', nullable: true })
  completed_at!: Date;

  @Column({
    type: 'enum',
    enum: ['approved', 'rejected', 'needs_revision', 'requires_clarification'],
    nullable: true
  })
  review_result!: ReviewResult;

  @Column({ type: 'text', nullable: true })
  review_comments!: string;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  // Relations
  @ManyToOne(() => Document, { eager: false })
  @JoinColumn({ name: 'document_id' })
  document!: Document;

  @ManyToOne(() => Case, { eager: false })
  @JoinColumn({ name: 'case_id' })
  case!: Case;

  @ManyToOne(() => User, { eager: false })
  @JoinColumn({ name: 'assigned_to' })
  assignee!: User;

  @ManyToOne(() => User, { eager: false })
  @JoinColumn({ name: 'assigned_by' })
  assigner!: User;

  /**
   * 获取任务类型的中文描述
   */
  getTaskTypeDescription(): string {
    const descriptions: Record<ReviewTaskType, string> = {
      'initial_review': '初次审核',
      'quality_check': '质量检查',
      'final_approval': '最终批准',
      'revision_review': '修订审核'
    };
    return descriptions[this.task_type];
  }

  /**
   * 获取任务状态的中文描述
   */
  getStatusDescription(): string {
    const descriptions: Record<ReviewTaskStatus, string> = {
      'pending': '待处理',
      'in_progress': '进行中',
      'completed': '已完成',
      'cancelled': '已取消'
    };
    return descriptions[this.status];
  }

  /**
   * 获取优先级的中文描述
   */
  getPriorityDescription(): string {
    const descriptions: Record<ReviewTaskPriority, string> = {
      'low': '低',
      'normal': '普通',
      'high': '高',
      'urgent': '紧急'
    };
    return descriptions[this.priority];
  }

  /**
   * 获取审核结果的中文描述
   */
  getReviewResultDescription(): string {
    if (!this.review_result) return '未审核';
    
    const descriptions: Record<ReviewResult, string> = {
      'approved': '已批准',
      'rejected': '已拒绝',
      'needs_revision': '需要修订',
      'requires_clarification': '需要澄清'
    };
    return descriptions[this.review_result];
  }

  /**
   * 获取优先级权重 (用于排序和分配算法)
   */
  getPriorityWeight(): number {
    const weights: Record<ReviewTaskPriority, number> = {
      'low': 1,
      'normal': 2,
      'high': 3,
      'urgent': 4
    };
    return weights[this.priority];
  }

  /**
   * 判断任务是否逾期
   */
  isOverdue(): boolean {
    if (!this.due_date || this.status === 'completed' || this.status === 'cancelled') {
      return false;
    }
    return new Date() > this.due_date;
  }

  /**
   * 获取任务剩余时间（小时）
   */
  getHoursRemaining(): number | null {
    if (!this.due_date || this.status === 'completed' || this.status === 'cancelled') {
      return null;
    }
    const now = new Date();
    const diffMs = this.due_date.getTime() - now.getTime();
    return Math.max(0, Math.round(diffMs / (1000 * 60 * 60)));
  }

  /**
   * 获取任务紧急程度分数 (综合优先级和截止时间)
   */
  getUrgencyScore(): number {
    let score = this.getPriorityWeight() * 25; // 基础优先级分数

    if (this.due_date) {
      const hoursRemaining = this.getHoursRemaining();
      if (hoursRemaining !== null) {
        // 时间越紧急，分数越高
        if (hoursRemaining <= 12) score += 60; // 12小时内 - 审核任务更紧急
        else if (hoursRemaining <= 24) score += 40; // 24小时内
        else if (hoursRemaining <= 48) score += 20; // 48小时内
        else if (hoursRemaining <= 72) score += 10; // 72小时内
      }
    }

    return Math.min(score, 100);
  }

  /**
   * 检查任务状态转换是否有效
   */
  canTransitionTo(newStatus: ReviewTaskStatus): boolean {
    const validTransitions: Record<ReviewTaskStatus, ReviewTaskStatus[]> = {
      'pending': ['in_progress', 'cancelled'],
      'in_progress': ['completed', 'pending', 'cancelled'],
      'completed': [], // 已完成的任务不能转换状态
      'cancelled': ['pending'] // 已取消的任务只能重新激活
    };
    
    return validTransitions[this.status].includes(newStatus);
  }

  /**
   * 标记任务开始
   */
  startReview(): void {
    if (this.status === 'pending') {
      this.status = 'in_progress';
    }
  }

  /**
   * 完成审核任务
   */
  completeReview(result: ReviewResult, comments?: string): void {
    this.status = 'completed';
    this.completed_at = new Date();
    this.review_result = result;
    if (comments) this.review_comments = comments;
  }

  /**
   * 拒绝任务分配
   */
  rejectAssignment(reason?: string): void {
    this.status = 'cancelled';
    if (reason) this.review_comments = `任务被拒绝: ${reason}`;
  }

  /**
   * 检查是否需要双人审核
   */
  requiresCrossReview(): boolean {
    // 高优先级或最终批准类型的任务需要双人审核
    return this.priority === 'urgent' || 
           this.priority === 'high' || 
           this.task_type === 'final_approval';
  }

  /**
   * 获取建议的截止时间（基于任务类型和优先级）
   */
  getSuggestedDueDate(): Date {
    const now = new Date();
    let hoursToAdd = 72; // 默认72小时

    // 根据任务类型调整
    const typeHours: Record<ReviewTaskType, number> = {
      'initial_review': 24,
      'quality_check': 48,
      'final_approval': 72,
      'revision_review': 24
    };
    hoursToAdd = typeHours[this.task_type];

    // 根据优先级调整
    const priorityMultiplier: Record<ReviewTaskPriority, number> = {
      'urgent': 0.5,    // 紧急任务减半时间
      'high': 0.75,     // 高优先级任务3/4时间
      'normal': 1.0,    // 正常时间
      'low': 1.5        // 低优先级任务延长50%
    };
    hoursToAdd *= priorityMultiplier[this.priority];

    return new Date(now.getTime() + hoursToAdd * 60 * 60 * 1000);
  }

  /**
   * 获取任务复杂度评分（用于分配算法）
   */
  getComplexityScore(): number {
    let complexity = 1; // 基础复杂度

    // 任务类型复杂度
    const typeComplexity: Record<ReviewTaskType, number> = {
      'initial_review': 1,
      'quality_check': 2,
      'final_approval': 3,
      'revision_review': 1.5
    };
    complexity = typeComplexity[this.task_type];

    // 优先级影响复杂度
    complexity *= this.getPriorityWeight() * 0.25;

    return Math.round(complexity * 10) / 10;
  }
}