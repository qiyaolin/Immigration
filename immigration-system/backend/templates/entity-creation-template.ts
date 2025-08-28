/**
 * TypeScript严格类型实体创建模板
 * 
 * 基于移民服务系统最佳实践，确保类型安全和数据完整性
 */

import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, OneToMany, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { IsString, IsEnum, IsOptional, Length, IsUUID, IsDate, ValidateNested } from 'class-validator';
import { Transform, Type } from 'class-transformer';

// 📝 步骤1: 定义枚举类型（替代magic strings）
export enum EntityStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  PENDING = 'pending',
  ARCHIVED = 'archived'
}

export enum Priority {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  URGENT = 'urgent'
}

// 📝 步骤2: 定义相关接口和DTO
interface CreateEntityDTO {
  readonly title: string;
  readonly description?: string;
  readonly status?: EntityStatus;
  readonly priority?: Priority;
  readonly parentId?: string;
}

interface UpdateEntityDTO {
  readonly title?: string;
  readonly description?: string;
  readonly status?: EntityStatus;
  readonly priority?: Priority;
}

interface EntityQueryOptions {
  readonly status?: EntityStatus[];
  readonly priority?: Priority[];
  readonly parentId?: string;
  readonly createdAfter?: Date;
  readonly createdBefore?: Date;
  readonly page?: number;
  readonly limit?: number;
}

// 📝 步骤3: 主实体定义（遵循严格类型规范）
@Entity('sample_entities')
export class SampleEntity {
  // 🆔 主键 - 必须使用UUID
  @PrimaryGeneratedColumn('uuid')
  @IsUUID(4)
  id!: string;

  // 📝 基础字段 - 严格长度和验证
  @Column('varchar', { length: 200, nullable: false })
  @IsString()
  @Length(1, 200, { message: '标题长度必须在1-200字符之间' })
  title!: string;

  @Column('text', { nullable: true })
  @IsOptional()
  @IsString()
  @Length(0, 5000, { message: '描述不能超过5000字符' })
  description?: string;

  // 🏷️ 枚举字段 - 使用严格枚举
  @Column({
    type: 'enum',
    enum: EntityStatus,
    default: EntityStatus.PENDING,
    nullable: false
  })
  @IsEnum(EntityStatus, { message: '状态必须是有效的枚举值' })
  status!: EntityStatus;

  @Column({
    type: 'enum',
    enum: Priority,
    default: Priority.MEDIUM,
    nullable: false
  })
  @IsEnum(Priority, { message: '优先级必须是有效的枚举值' })
  priority!: Priority;

  // 📊 数值字段 - 严格范围验证
  @Column('integer', { default: 0, nullable: false })
  @Transform(({ value }) => parseInt(value, 10))
  orderIndex!: number;

  // 📅 时间字段 - 自动管理
  @CreateDateColumn({ 
    type: 'timestamp with time zone',
    nullable: false 
  })
  @IsDate()
  createdAt!: Date;

  @UpdateDateColumn({ 
    type: 'timestamp with time zone',
    nullable: false 
  })
  @IsDate()
  updatedAt!: Date;

  // 🔗 关系字段 - 严格外键约束
  @ManyToOne(() => SampleEntity, entity => entity.children, {
    nullable: true,
    onDelete: 'SET NULL'
  })
  @ValidateNested()
  @Type(() => SampleEntity)
  parent?: SampleEntity;

  @OneToMany(() => SampleEntity, entity => entity.parent, {
    cascade: ['insert', 'update'],
    eager: false
  })
  @ValidateNested({ each: true })
  @Type(() => SampleEntity)
  children!: SampleEntity[];

  // 🛡️ 计算属性 - 只读访问器
  get isActive(): boolean {
    return this.status === EntityStatus.ACTIVE;
  }

  get isHighPriority(): boolean {
    return this.priority === Priority.HIGH || this.priority === Priority.URGENT;
  }

  get hasChildren(): boolean {
    return this.children && this.children.length > 0;
  }
}

// 📝 步骤4: 类型安全的服务层模板
export class SampleEntityService {
  constructor(
    private readonly repository: Repository<SampleEntity>
  ) {}

  // ➕ 创建实体 - 严格类型
  async create(data: CreateEntityDTO): Promise<SampleEntity> {
    const entity = this.repository.create({
      title: data.title,
      description: data.description,
      status: data.status ?? EntityStatus.PENDING,
      priority: data.priority ?? Priority.MEDIUM,
      parent: data.parentId ? { id: data.parentId } : undefined
    });

    // 验证实体数据
    await this.validateEntity(entity);
    
    return this.repository.save(entity);
  }

  // 🔍 查询实体 - 类型安全查询
  async findById(id: string): Promise<SampleEntity | null> {
    const entity = await this.repository.findOne({
      where: { id },
      relations: ['parent', 'children']
    });

    return entity ?? null;
  }

  // 🔄 更新实体 - 部分更新支持
  async update(id: string, data: UpdateEntityDTO): Promise<SampleEntity> {
    const entity = await this.findById(id);
    if (!entity) {
      throw new EntityNotFoundError(`SampleEntity with id ${id} not found`);
    }

    // 类型安全的更新
    Object.assign(entity, {
      ...data,
      updatedAt: new Date()
    });

    await this.validateEntity(entity);
    return this.repository.save(entity);
  }

  // 🗑️ 删除实体 - 安全删除
  async delete(id: string): Promise<void> {
    const entity = await this.findById(id);
    if (!entity) {
      throw new EntityNotFoundError(`SampleEntity with id ${id} not found`);
    }

    // 检查关系约束
    if (entity.children.length > 0) {
      throw new BusinessLogicError('Cannot delete entity with children');
    }

    await this.repository.remove(entity);
  }

  // 🔎 分页查询 - 类型安全分页
  async search(
    criteria: EntityQueryOptions
  ): Promise<PaginatedResult<SampleEntity>> {
    const queryBuilder = this.repository.createQueryBuilder('entity')
      .leftJoinAndSelect('entity.parent', 'parent')
      .leftJoinAndSelect('entity.children', 'children');

    // 类型安全的条件构建
    if (criteria.status && criteria.status.length > 0) {
      queryBuilder.andWhere('entity.status IN (:...statuses)', {
        statuses: criteria.status
      });
    }

    if (criteria.priority && criteria.priority.length > 0) {
      queryBuilder.andWhere('entity.priority IN (:...priorities)', {
        priorities: criteria.priority
      });
    }

    if (criteria.parentId) {
      queryBuilder.andWhere('parent.id = :parentId', {
        parentId: criteria.parentId
      });
    }

    if (criteria.createdAfter) {
      queryBuilder.andWhere('entity.createdAt >= :createdAfter', {
        createdAfter: criteria.createdAfter
      });
    }

    if (criteria.createdBefore) {
      queryBuilder.andWhere('entity.createdAt <= :createdBefore', {
        createdBefore: criteria.createdBefore
      });
    }

    // 分页处理
    const page = criteria.page ?? 1;
    const limit = Math.min(criteria.limit ?? 20, 100); // 最大限制100
    const total = await queryBuilder.getCount();
    
    const data = await queryBuilder
      .orderBy('entity.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data,
      total,
      page,
      limit,
      hasMore: total > page * limit
    };
  }

  // 🛡️ 私有验证方法
  private async validateEntity(entity: SampleEntity): Promise<void> {
    // 基础数据验证
    if (!entity.title || entity.title.trim().length === 0) {
      throw new ValidationError('Entity title is required');
    }

    if (entity.description && entity.description.length > 5000) {
      throw new ValidationError('Description exceeds maximum length');
    }

    // 业务逻辑验证
    if (entity.parent?.id === entity.id) {
      throw new BusinessLogicError('Entity cannot be its own parent');
    }

    // 数据完整性验证
    if (entity.parent) {
      const parentExists = await this.repository.exists({
        where: { id: entity.parent.id }
      });
      
      if (!parentExists) {
        throw new ValidationError('Parent entity does not exist');
      }
    }
  }
}

// 📝 步骤5: 自定义错误类型
export class EntityNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EntityNotFoundError';
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class BusinessLogicError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BusinessLogicError';
  }
}

// 📝 步骤6: 分页结果类型
interface PaginatedResult<T> {
  readonly data: T[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
  readonly hasMore: boolean;
}

// 📝 步骤7: Mock数据工厂（用于测试）
export class SampleEntityMockFactory {
  private readonly faker = new Faker();

  generateEntity(options: {
    status?: EntityStatus;
    priority?: Priority;
    hasParent?: boolean;
    seed: string;
  }): SampleEntity {
    this.faker.seed(this.hashSeed(options.seed));

    const entity = new SampleEntity();
    entity.id = this.faker.string.uuid();
    entity.title = this.faker.lorem.sentence(3);
    entity.description = this.faker.lorem.paragraphs(2);
    entity.status = options.status ?? this.faker.helpers.enumValue(EntityStatus);
    entity.priority = options.priority ?? this.faker.helpers.enumValue(Priority);
    entity.orderIndex = this.faker.number.int({ min: 0, max: 1000 });
    entity.createdAt = new Date();
    entity.updatedAt = new Date();

    return entity;
  }

  private hashSeed(seed: string): number {
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      const char = seed.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash);
  }
}

// 📝 步骤8: 测试模板
export class SampleEntityTestTemplate {
  private mockFactory = new SampleEntityMockFactory();

  // ✅ 类型安全的测试示例
  async createEntityTest(): Promise<void> {
    const createData: CreateEntityDTO = {
      title: 'Test Entity',
      description: 'Test description',
      status: EntityStatus.ACTIVE,
      priority: Priority.HIGH
    };

    const entity = await this.service.create(createData);

    // 类型安全的断言
    expect(entity.id).toBeDefined();
    expect(entity.title).toBe(createData.title);
    expect(entity.status).toBe(createData.status);
    expect(entity.priority).toBe(createData.priority);
    expect(entity.createdAt).toBeInstanceOf(Date);
  }

  // ✅ 动态Mock数据测试
  async mockDataTest(): Promise<void> {
    const mockEntity = this.mockFactory.generateEntity({
      status: EntityStatus.ACTIVE,
      priority: Priority.HIGH,
      seed: 'consistent-test-seed'
    });

    // 验证Mock数据有效性
    expect(mockEntity.title).toBeDefined();
    expect(mockEntity.title.length).toBeGreaterThan(0);
    expect(Object.values(EntityStatus)).toContain(mockEntity.status);
    expect(Object.values(Priority)).toContain(mockEntity.priority);
  }
}

/**
 * 实体创建清单
 * 
 * ✅ 定义清晰的枚举类型
 * ✅ 创建严格的DTO接口
 * ✅ 使用TypeORM装饰器和验证
 * ✅ 实现类型安全的服务方法
 * ✅ 添加业务逻辑验证
 * ✅ 创建自定义错误类型
 * ✅ 实现分页查询支持
 * ✅ 添加Mock数据工厂
 * ✅ 编写类型安全测试
 * ✅ 文档化所有公共接口
 */