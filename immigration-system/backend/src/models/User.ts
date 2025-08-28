import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, OneToOne } from 'typeorm';
import { CustomerProfile } from './CustomerProfile';

export type UserRole = 'customer' | 'consultant' | 'document_processor' | 'manager' | 'admin';
export type UserStatus = 'active' | 'inactive' | 'pending';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  email!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  password_hash!: string;

  @Column({
    type: 'enum',
    enum: ['customer', 'consultant', 'document_processor', 'manager', 'admin'],
    default: 'customer'
  })
  role!: UserRole;

  @Column({
    type: 'enum',
    enum: ['active', 'inactive', 'pending'],
    default: 'pending'
  })
  status!: UserStatus;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  @OneToOne(() => CustomerProfile, customerProfile => customerProfile.user)
  customerProfile!: CustomerProfile;
}