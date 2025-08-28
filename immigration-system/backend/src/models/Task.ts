import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from './User';
import { Case } from './Case';

export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
export type TaskPriority = 'low' | 'normal' | 'high' | 'urgent';
export type TaskType = 
  | 'consultation'
  | 'document_collection'
  | 'document_review'
  | 'form_preparation'
  | 'form_review'
  | 'application_submission'
  | 'follow_up'
  | 'client_communication'
  | 'quality_check'
  | 'final_review';

@Entity('tasks')
export class Task {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  case_id!: string;

  @Column({ type: 'uuid', nullable: true })
  assigned_to!: string;

  @Column({ type: 'uuid' })
  assigned_by!: string;

  @Column({
    type: 'enum',
    enum: [
      'consultation',
      'document_collection', 
      'document_review',
      'form_preparation',
      'form_review',
      'application_submission',
      'follow_up',
      'client_communication',
      'quality_check',
      'final_review'
    ]
  })
  task_type!: TaskType;

  @Column({ type: 'varchar', length: 255 })
  title!: string;

  @Column({ type: 'text', nullable: true })
  description!: string;

  @Column({
    type: 'enum',
    enum: ['pending', 'in_progress', 'completed', 'cancelled'],
    default: 'pending'
  })
  status!: TaskStatus;

  @Column({
    type: 'enum',
    enum: ['low', 'normal', 'high', 'urgent'],
    default: 'normal'
  })
  priority!: TaskPriority;

  @Column({ type: 'timestamp', nullable: true })
  due_date!: Date;

  @Column({ type: 'timestamp', nullable: true })
  completed_at!: Date;

  @Column({ type: 'text', nullable: true })
  completion_notes!: string;

  @Column({ type: 'int', nullable: true })
  estimated_hours!: number;

  @Column({ type: 'int', nullable: true })
  actual_hours!: number;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  // Relations
  @ManyToOne(() => Case, caseEntity => caseEntity.tasks)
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
    return descriptions[this.task_type];
  }

  /**
   * 获取任务状态的中文描述
   */
  getStatusDescription(): string {
    const descriptions: Record<TaskStatus, string> = {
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
    const descriptions: Record<TaskPriority, string> = {
      'low': '低',
      'normal': '普通',
      'high': '高',
      'urgent': '紧急'
    };
    return descriptions[this.priority];
  }

  /**
   * 获取优先级权重 (用于排序和分配算法)
   */
  getPriorityWeight(): number {
    const weights: Record<TaskPriority, number> = {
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
   * 计算任务完成进度百分比
   */
  getProgressPercentage(): number {
    const statusProgress: Record<TaskStatus, number> = {
      'pending': 0,
      'in_progress': 50,
      'completed': 100,
      'cancelled': 0
    };
    return statusProgress[this.status];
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
        if (hoursRemaining <= 24) score += 50; // 24小时内
        else if (hoursRemaining <= 72) score += 25; // 72小时内
        else if (hoursRemaining <= 168) score += 10; // 1周内
      }
    }

    return Math.min(score, 100);
  }

  /**
   * 检查任务状态转换是否有效
   */
  canTransitionTo(newStatus: TaskStatus): boolean {
    const validTransitions: Record<TaskStatus, TaskStatus[]> = {
      'pending': ['in_progress', 'cancelled'],
      'in_progress': ['completed', 'pending', 'cancelled'],
      'completed': [], // 已完成的任务不能转换状态
      'cancelled': ['pending'] // 已取消的任务只能重新激活
    };
    
    return validTransitions[this.status].includes(newStatus);
  }

  /**
   * 标记任务完成
   */
  markCompleted(notes?: string, actualHours?: number): void {
    this.status = 'completed';
    this.completed_at = new Date();
    if (notes) this.completion_notes = notes;
    if (actualHours) this.actual_hours = actualHours;
  }

  /**
   * 获取任务工作量评估
   */
  getWorkloadEstimate(): string {
    if (!this.estimated_hours) return '未估算';
    
    if (this.estimated_hours <= 2) return '轻量';
    if (this.estimated_hours <= 8) return '中等';
    if (this.estimated_hours <= 16) return '重量';
    return '超重量';
  }
}