import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

@Entity('audit_logs')
@Index(['user_id'])
@Index(['action'])
@Index(['resource'])
@Index(['timestamp'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  user_id!: string;

  @Column({ type: 'varchar', length: 50 })
  user_role!: string;

  @Column({ type: 'varchar', length: 100 })
  action!: string;

  @Column({ type: 'varchar', length: 50 })
  resource!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  resource_id!: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  table_name!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  record_id!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  old_values!: Record<string, any> | null;

  @Column({ type: 'jsonb', nullable: true })
  new_values!: Record<string, any> | null;

  @Column({ type: 'jsonb', nullable: true })
  details!: Record<string, any> | null;

  @Column({ type: 'varchar', length: 45, nullable: true })
  ip_address!: string | null;

  @Column({ type: 'text', nullable: true })
  user_agent!: string | null;

  @Column({ type: 'boolean', default: true })
  success!: boolean;

  @Column({ type: 'text', nullable: true })
  error_message!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  session_id!: string | null;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  timestamp!: Date;

  @CreateDateColumn()
  created_at!: Date;
}