import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, OneToMany, JoinColumn, BeforeInsert } from 'typeorm';
import { User } from './User';
import { Task } from './Task';

export type CaseType = 'study_permit' | 'work_permit' | 'pr_skilled' | 'pr_experience' | 'pr_family' | 'citizenship';
export type CaseStatus = 'consultation' | 'document_preparation' | 'submitted' | 'processing' | 'approved' | 'rejected' | 'closed';
export type CasePriority = 'low' | 'normal' | 'high' | 'urgent';

@Entity('cases')
export class Case {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 50, unique: true })
  case_number!: string;

  @Column({ type: 'uuid' })
  customer_id!: string;

  @Column({
    type: 'enum',
    enum: ['study_permit', 'work_permit', 'pr_skilled', 'pr_experience', 'pr_family', 'citizenship']
  })
  case_type!: CaseType;

  @Column({
    type: 'enum',
    enum: ['consultation', 'document_preparation', 'submitted', 'processing', 'approved', 'rejected', 'closed'],
    default: 'consultation'
  })
  status!: CaseStatus;

  @Column({ type: 'uuid', nullable: true })
  assigned_consultant!: string;

  @Column({ type: 'uuid', nullable: true })
  assigned_processor!: string;

  @Column({ type: 'uuid', nullable: true })
  reviewer_processor!: string;

  @Column({
    type: 'enum',
    enum: ['low', 'normal', 'high', 'urgent'],
    default: 'normal'
  })
  priority!: CasePriority;

  @Column({ type: 'date', nullable: true })
  deadline!: Date;

  @Column({ type: 'text', nullable: true })
  notes!: string;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  // Relations
  @ManyToOne(() => User, { eager: false })
  @JoinColumn({ name: 'customer_id' })
  customer!: User;

  @ManyToOne(() => User, { eager: false })
  @JoinColumn({ name: 'assigned_consultant' })
  consultant!: User;

  @ManyToOne(() => User, { eager: false })
  @JoinColumn({ name: 'assigned_processor' })
  processor!: User;

  @ManyToOne(() => User, { eager: false })
  @JoinColumn({ name: 'reviewer_processor' })
  reviewer!: User;

  @OneToMany(() => Task, task => task.case)
  tasks!: Task[];

  /**
   * 生成案件编号
   * 格式: {CaseType前缀}{年份}{6位序号}
   * 例如: SP202400001, WP202400001, PR202400001
   */
  @BeforeInsert()
  generateCaseNumber() {
    if (!this.case_number) {
      const year = new Date().getFullYear();
      const prefixMap: Record<CaseType, string> = {
        'study_permit': 'SP',
        'work_permit': 'WP',
        'pr_skilled': 'PRS',
        'pr_experience': 'PRE',
        'pr_family': 'PRF',
        'citizenship': 'CIT'
      };
      const prefix = prefixMap[this.case_type];
      // 序号将在服务层中通过数据库查询生成
      this.case_number = `${prefix}${year}000000`;
    }
  }

  /**
   * 获取案件类型的中文描述
   */
  getCaseTypeDescription(): string {
    const descriptions: Record<CaseType, string> = {
      'study_permit': '学习许可',
      'work_permit': '工作许可',
      'pr_skilled': '技术移民',
      'pr_experience': '经验类移民',
      'pr_family': '家庭团聚',
      'citizenship': '入籍申请'
    };
    return descriptions[this.case_type];
  }

  /**
   * 获取案件状态的中文描述
   */
  getStatusDescription(): string {
    const descriptions: Record<CaseStatus, string> = {
      'consultation': '咨询阶段',
      'document_preparation': '文档准备',
      'submitted': '已提交',
      'processing': '处理中',
      'approved': '已批准',
      'rejected': '已拒绝',
      'closed': '已关闭'
    };
    return descriptions[this.status];
  }

  /**
   * 检查案件状态转换是否有效
   */
  canTransitionTo(newStatus: CaseStatus): boolean {
    const validTransitions: Record<CaseStatus, CaseStatus[]> = {
      'consultation': ['document_preparation', 'closed'],
      'document_preparation': ['submitted', 'consultation', 'closed'],
      'submitted': ['processing', 'document_preparation', 'closed'],
      'processing': ['approved', 'rejected', 'document_preparation'],
      'approved': ['closed'],
      'rejected': ['document_preparation', 'closed'],
      'closed': [] // 关闭状态不能转换到其他状态
    };
    
    return validTransitions[this.status].includes(newStatus);
  }

  /**
   * 计算案件处理进度百分比
   */
  getProgressPercentage(): number {
    const statusProgress: Record<CaseStatus, number> = {
      'consultation': 10,
      'document_preparation': 30,
      'submitted': 50,
      'processing': 75,
      'approved': 100,
      'rejected': 0,
      'closed': 100
    };
    
    return statusProgress[this.status];
  }

  /**
   * 判断案件是否逾期
   */
  isOverdue(): boolean {
    if (!this.deadline) return false;
    return new Date() > this.deadline && 
           !['approved', 'rejected', 'closed'].includes(this.status);
  }

  /**
   * 计算案件剩余天数
   */
  getDaysRemaining(): number | null {
    if (!this.deadline) return null;
    const today = new Date();
    const diffTime = this.deadline.getTime() - today.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  }
}