import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, OneToMany } from 'typeorm';
import { User } from './User';
import { Case } from './Case';
import { Document } from './Document';

export type FormType = 
  | 'IMM0008' | 'IMM1344' | 'IMM5669' | 'IMM5406' | 'IMM5562'
  | 'IMM5709' | 'IMM1294' | 'IMM5257'
  | 'work_permit' | 'study_permit' | 'visitor_visa' | 'express_entry'
  | 'family_sponsorship' | 'business_immigration' | 'refugee_claim'
  | 'citizenship' | 'custom_form';

export type FormStatus = 
  | 'draft' | 'in_progress' | 'pending_validation' | 'validation_failed'
  | 'validated' | 'finalized' | 'submitted' | 'approved' | 'rejected';

export type FormPriority = 'low' | 'normal' | 'high' | 'urgent';

export type ValidationStatus = 'pending' | 'valid' | 'invalid' | 'warning';

@Entity('forms')
export class Form {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  case_id!: string;

  @Column('uuid')
  created_by!: string;

  @Column('uuid', { nullable: true })
  assigned_to!: string | null;

  @Column({ type: 'varchar', length: 100 })
  form_name!: string;

  @Column({
    type: 'enum',
    enum: [
      'IMM0008', 'IMM1344', 'IMM5669', 'IMM5406', 'IMM5562',
      'IMM5709', 'IMM1294', 'IMM5257',
      'work_permit', 'study_permit', 'visitor_visa', 'express_entry',
      'family_sponsorship', 'business_immigration', 'refugee_claim',
      'citizenship', 'custom_form'
    ]
  })
  form_type!: FormType;

  @Column({ type: 'varchar', length: 50, nullable: true })
  form_version!: string | null;

  @Column({
    type: 'enum',
    enum: ['draft', 'in_progress', 'pending_validation', 'validation_failed', 'validated', 'finalized', 'submitted', 'approved', 'rejected'],
    default: 'draft'
  })
  status!: FormStatus;

  @Column({
    type: 'enum',
    enum: ['low', 'normal', 'high', 'urgent'],
    default: 'normal'
  })
  priority!: FormPriority;

  // 表格数据存储
  @Column({ type: 'jsonb', default: '{}' })
  form_data!: Record<string, any>;

  @Column({ type: 'jsonb', default: '{}' })
  template_config!: Record<string, any>;

  @Column({ type: 'jsonb', default: '{}' })
  field_metadata!: Record<string, any>;

  // 验证相关
  @Column({
    type: 'enum',
    enum: ['pending', 'valid', 'invalid', 'warning'],
    default: 'pending'
  })
  validation_status!: ValidationStatus;

  @Column({ type: 'jsonb', default: '[]' })
  validation_errors!: Array<{
    field: string;
    message: string;
    severity: 'error' | 'warning';
    code: string;
  }>;

  @Column({ type: 'timestamp', nullable: true })
  last_validated_at!: Date | null;

  @Column({ type: 'uuid', nullable: true })
  validated_by!: string | null;

  // 进度追踪
  @Column({ type: 'integer', default: 0 })
  completion_percentage!: number;

  @Column({ type: 'integer', default: 0 })
  required_fields_filled!: number;

  @Column({ type: 'integer', default: 0 })
  total_required_fields!: number;

  // 业务字段
  @Column({ type: 'date', nullable: true })
  due_date!: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  submitted_at!: Date | null;

  @Column({ type: 'uuid', nullable: true })
  submitted_by!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  finalized_at!: Date | null;

  @Column({ type: 'uuid', nullable: true })
  finalized_by!: string | null;

  // 协作相关
  @Column({ type: 'jsonb', default: '[]' })
  collaborators!: Array<{
    user_id: string;
    role: 'editor' | 'reviewer' | 'viewer';
    assigned_at: Date;
  }>;

  @Column({ type: 'boolean', default: false })
  is_locked!: boolean;

  @Column({ type: 'uuid', nullable: true })
  locked_by!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  locked_at!: Date | null;

  // 版本控制
  @Column({ type: 'integer', default: 1 })
  version!: number;

  @Column({ type: 'uuid', nullable: true })
  parent_form_id!: string | null;

  @Column({ type: 'boolean', default: true })
  is_current_version!: boolean;

  @Column({ type: 'jsonb', default: '[]' })
  revision_history!: Array<{
    version: number;
    changed_by: string;
    changed_at: Date;
    changes: string[];
    comment?: string;
  }>;

  // 备注和说明
  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({ type: 'text', nullable: true })
  internal_notes!: string | null;

  // AI处理相关
  @Column({ type: 'boolean', default: false })
  ai_processed!: boolean;

  @Column({ type: 'timestamp', nullable: true })
  ai_processed_at!: Date | null;

  @Column({ type: 'jsonb', default: '{}' })
  ai_suggestions!: Record<string, any>;

  @Column({ type: 'decimal', precision: 3, scale: 2, nullable: true })
  ai_confidence_score!: number | null;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  // 关联关系
  @ManyToOne(() => Case, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'case_id' })
  case!: Case;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by' })
  creator!: User;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'assigned_to' })
  assignee!: User | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'validated_by' })
  validator!: User | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'submitted_by' })
  submitter!: User | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'finalized_by' })
  finalizer!: User | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'locked_by' })
  locker!: User | null;

  @ManyToOne(() => Form, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'parent_form_id' })
  parent_form!: Form | null;

  @OneToMany(() => Form, form => form.parent_form)
  child_forms!: Form[];

  // 获取完成度百分比
  getCompletionPercentage(): number {
    if (this.total_required_fields === 0) return 100;
    return Math.round((this.required_fields_filled / this.total_required_fields) * 100);
  }

  // 检查是否可以提交
  canSubmit(): boolean {
    return this.status === 'validated' && 
           this.validation_status === 'valid' && 
           this.completion_percentage >= 100;
  }

  // 检查是否已锁定
  isLocked(): boolean {
    return this.is_locked && 
           this.locked_by !== null && 
           this.locked_at !== null;
  }

  // 获取最新版本
  isLatestVersion(): boolean {
    return this.is_current_version;
  }
}