import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from './User';
import { Case } from './Case';

export type DocumentCategory = 
  | 'identity' | 'education' | 'employment' | 'financial' 
  | 'medical' | 'legal' | 'government_form' | 'supporting' | 'other';

export type DocumentStatus = 
  | 'uploaded' | 'virus_scanning' | 'scan_failed' | 'under_review'
  | 'approved' | 'rejected' | 'needs_revision' | 'archived';

export type AccessLevel = 'normal' | 'confidential' | 'restricted';
export type Priority = 'low' | 'normal' | 'high' | 'urgent';

@Entity('documents')
export class Document {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  case_id!: string;

  @Column('uuid')
  uploaded_by!: string;

  @Column({ type: 'varchar', length: 100 })
  document_type!: string;

  @Column({
    type: 'enum',
    enum: ['identity', 'education', 'employment', 'financial', 'medical', 'legal', 'government_form', 'supporting', 'other']
  })
  document_category!: DocumentCategory;

  @Column({ type: 'varchar', length: 255 })
  file_name!: string;

  @Column({ type: 'varchar', length: 255 })
  original_file_name!: string;

  @Column({ type: 'varchar', length: 500 })
  file_path!: string;

  @Column({ type: 'bigint' })
  file_size!: number;

  @Column({ type: 'varchar', length: 100 })
  mime_type!: string;

  @Column({ type: 'varchar', length: 64 })
  file_hash!: string;

  @Column({
    type: 'enum',
    enum: ['uploaded', 'virus_scanning', 'scan_failed', 'under_review', 'approved', 'rejected', 'needs_revision', 'archived'],
    default: 'uploaded'
  })
  status!: DocumentStatus;

  @Column({ type: 'integer', default: 1 })
  version!: number;

  @Column({ type: 'uuid', nullable: true })
  parent_document_id!: string | null;

  @Column({ type: 'boolean', default: true })
  is_current_version!: boolean;

  // 元数据字段
  @Column({ type: 'jsonb', default: '{}' })
  metadata!: Record<string, any>;

  @Column({ type: 'text', nullable: true })
  ocr_extracted_text!: string | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  language!: string | null;

  @Column({ type: 'integer', nullable: true })
  page_count!: number | null;

  // 安全和审计字段
  @Column({ type: 'boolean', default: false })
  is_sensitive!: boolean;

  @Column({ type: 'varchar', length: 255, nullable: true })
  encryption_key!: string | null;

  @Column({
    type: 'enum',
    enum: ['normal', 'confidential', 'restricted'],
    default: 'normal'
  })
  access_level!: AccessLevel;

  // 业务字段
  @Column({ type: 'date', nullable: true })
  expiry_date!: Date | null;

  @Column({ type: 'boolean', default: false })
  is_required!: boolean;

  @Column({
    type: 'enum',
    enum: ['low', 'normal', 'high', 'urgent'],
    default: 'normal'
  })
  priority!: Priority;

  // 审核相关
  @Column({ type: 'uuid', nullable: true })
  reviewed_by!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  reviewed_at!: Date | null;

  @Column({ type: 'text', nullable: true })
  review_notes!: string | null;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  // 关联关系
  @ManyToOne(() => Case, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'case_id' })
  case!: Case;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'uploaded_by' })
  uploader!: User;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewed_by' })
  reviewer!: User | null;

  @ManyToOne(() => Document, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'parent_document_id' })
  parent_document!: Document | null;
}