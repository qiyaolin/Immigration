import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, OneToOne, JoinColumn } from 'typeorm';
import { User } from './User';

export type PreferredLanguage = 'zh-CN' | 'zh-TW' | 'en' | 'fr';

@Entity('customer_profiles')
export class CustomerProfile {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  user_id!: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  first_name!: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  last_name!: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  chinese_name!: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone!: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  wechat!: string;

  @Column({ type: 'date', nullable: true })
  date_of_birth!: Date;

  @Column({ type: 'varchar', length: 50, nullable: true })
  passport_number!: string;

  @Column({ type: 'text', nullable: true })
  current_address!: string;

  @Column({
    type: 'enum',
    enum: ['zh-CN', 'zh-TW', 'en', 'fr'],
    default: 'zh-CN'
  })
  preferred_language!: PreferredLanguage;

  @Column({ type: 'varchar', length: 100, nullable: true })
  source_channel!: string;

  @CreateDateColumn()
  created_at!: Date;

  @OneToOne(() => User, user => user.customerProfile)
  @JoinColumn({ name: 'user_id' })
  user!: User;
}