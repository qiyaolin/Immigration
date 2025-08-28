import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Document } from './Document';
import { User } from './User';

export type AnnotationType = 'required' | 'suggestion' | 'question' | 'resolved' | 'info';
export type AnnotationSeverity = 'low' | 'medium' | 'high' | 'critical';
export type AnnotationStatus = 'active' | 'resolved' | 'disputed' | 'cancelled';

@Entity('document_annotations')
export class Annotation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  document_id!: string;

  @Column({ type: 'uuid', nullable: true })
  review_task_id!: string | null;

  @Column('uuid')
  created_by!: string;

  @Column({
    type: 'enum',
    enum: ['required', 'suggestion', 'question', 'resolved', 'info']
  })
  annotation_type!: AnnotationType;

  @Column({
    type: 'enum',
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'medium'
  })
  severity!: AnnotationSeverity;

  // 位置信息（用于定位批注）
  @Column({ type: 'integer', nullable: true })
  page_number!: number | null;

  @Column({ type: 'decimal', precision: 10, scale: 6, nullable: true })
  position_x!: number | null;

  @Column({ type: 'decimal', precision: 10, scale: 6, nullable: true })
  position_y!: number | null;

  @Column({ type: 'text', nullable: true })
  selection_text!: string | null;

  // 批注内容
  @Column({ type: 'varchar', length: 255, nullable: true })
  title!: string | null;

  @Column({ type: 'text' })
  content!: string;

  @Column({ type: 'text', nullable: true })
  suggested_text!: string | null;

  // 状态管理
  @Column({
    type: 'enum',
    enum: ['active', 'resolved', 'disputed', 'cancelled'],
    default: 'active'
  })
  status!: AnnotationStatus;

  @Column({ type: 'uuid', nullable: true })
  resolved_by!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  resolved_at!: Date | null;

  @Column({ type: 'text', nullable: true })
  resolution_comment!: string | null;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  // 关联关系
  @ManyToOne(() => Document, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'document_id' })
  document!: Document;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by' })
  creator!: User;

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'resolved_by' })
  resolver!: User | null;
}