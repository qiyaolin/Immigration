import { Repository, DeepPartial, FindOptionsWhere, SaveOptions } from 'typeorm';
import { AppDataSource } from '../config/database';
import { User, UserRole, UserStatus } from '../models/User';
import { Case, CaseType, CaseStatus, CasePriority } from '../models/Case';
import { Task, TaskType, TaskStatus, TaskPriority } from '../models/Task';
import { CustomerProfile, PreferredLanguage } from '../models/CustomerProfile';
import { Document, AccessLevel, Priority } from '../models/Document';
import { ReviewTask, ReviewTaskType, ReviewTaskStatus, ReviewTaskPriority, ReviewResult } from '../models/ReviewTask';
import { Annotation, AnnotationType, AnnotationSeverity, AnnotationStatus } from '../models/Annotation';

/**
 * Generic Entity Creation Helper System
 * 提供类型安全的实体创建辅助函数，解决TypeORM实体创建的类型问题
 */

/**
 * 通用实体创建接口
 */
export interface EntityCreationOptions<T> {
  data: DeepPartial<T>;
  validate?: boolean;
  saveOptions?: SaveOptions;
}

/**
 * 实体创建结果接口
 */
export interface EntityCreationResult<T> {
  entity: T;
  isNew: boolean;
  validationErrors?: string[];
}

/**
 * 枚举类型转换器基类
 */
abstract class BaseEnumConverter<T extends string> {
  protected validValues: readonly T[];
  protected defaultValue: T;

  constructor(validValues: readonly T[], defaultValue: T) {
    this.validValues = validValues;
    this.defaultValue = defaultValue;
  }

  /**
   * 安全转换枚举值
   */
  convert(value: string | T | undefined | null): T {
    if (!value) {
      return this.defaultValue;
    }

    const stringValue = String(value);
    if (this.isValidValue(stringValue)) {
      return stringValue as T;
    }

    console.warn(`Invalid enum value: ${stringValue}. Using default: ${this.defaultValue}`);
    return this.defaultValue;
  }

  /**
   * 验证枚举值是否有效
   */
  isValidValue(value: string): value is T {
    return this.validValues.includes(value as T);
  }

  /**
   * 获取所有有效值
   */
  getAllValidValues(): readonly T[] {
    return this.validValues;
  }
}

/**
 * 用户角色转换器
 */
export class UserRoleConverter extends BaseEnumConverter<UserRole> {
  constructor() {
    super(['customer', 'consultant', 'document_processor', 'manager', 'admin'], 'customer');
  }
}

/**
 * 用户状态转换器
 */
export class UserStatusConverter extends BaseEnumConverter<UserStatus> {
  constructor() {
    super(['active', 'inactive', 'pending'], 'pending');
  }
}

/**
 * 案件类型转换器
 */
export class CaseTypeConverter extends BaseEnumConverter<CaseType> {
  constructor() {
    super(['study_permit', 'work_permit', 'pr_skilled', 'pr_experience', 'pr_family', 'citizenship'], 'study_permit');
  }
}

/**
 * 案件状态转换器
 */
export class CaseStatusConverter extends BaseEnumConverter<CaseStatus> {
  constructor() {
    super(['consultation', 'document_preparation', 'submitted', 'processing', 'approved', 'rejected', 'closed'], 'consultation');
  }
}

/**
 * 任务类型转换器
 */
export class TaskTypeConverter extends BaseEnumConverter<TaskType> {
  constructor() {
    super([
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
    ], 'consultation');
  }
}

/**
 * 任务状态转换器
 */
export class TaskStatusConverter extends BaseEnumConverter<TaskStatus> {
  constructor() {
    super(['pending', 'in_progress', 'completed', 'cancelled'], 'pending');
  }
}

/**
 * 优先级转换器（通用）
 */
export class PriorityConverter extends BaseEnumConverter<CasePriority | TaskPriority | ReviewTaskPriority> {
  constructor() {
    super(['low', 'normal', 'high', 'urgent'], 'normal');
  }
}

/**
 * 语言偏好转换器
 */
export class PreferredLanguageConverter extends BaseEnumConverter<PreferredLanguage> {
  constructor() {
    super(['zh-CN', 'zh-TW', 'en', 'fr'], 'zh-CN');
  }
}

/**
 * 审核任务类型转换器
 */
export class ReviewTaskTypeConverter extends BaseEnumConverter<ReviewTaskType> {
  constructor() {
    super(['initial_review', 'quality_check', 'final_approval', 'revision_review'], 'initial_review');
  }
}

/**
 * 审核结果转换器
 */
export class ReviewResultConverter extends BaseEnumConverter<ReviewResult> {
  constructor() {
    super(['approved', 'rejected', 'needs_revision', 'requires_clarification'], 'approved');
  }
}

/**
 * 注释类型转换器
 */
export class AnnotationTypeConverter extends BaseEnumConverter<AnnotationType> {
  constructor() {
    super(['required', 'suggestion', 'question', 'resolved', 'info'], 'info');
  }
}

/**
 * 注释状态转换器
 */
export class AnnotationStatusConverter extends BaseEnumConverter<AnnotationStatus> {
  constructor() {
    super(['active', 'resolved', 'disputed', 'cancelled'], 'active');
  }
}

/**
 * 通用实体创建助手类
 */
export class EntityCreationHelper {
  /**
   * 获取类型安全的Repository
   */
  static getRepository<T>(entityClass: new () => T): Repository<T> {
    return AppDataSource.getRepository(entityClass);
  }

  /**
   * 创建并保存实体的通用方法
   */
  static async createAndSave<T>(
    entityClass: new () => T,
    data: DeepPartial<T>,
    options: { validate?: boolean; saveOptions?: SaveOptions } = {}
  ): Promise<EntityCreationResult<T>> {
    const repository = this.getRepository(entityClass);
    
    try {
      // 创建实体实例
      const entity = repository.create(data);
      
      // 保存实体
      const savedEntity = await repository.save(entity, options.saveOptions);
      
      return {
        entity: savedEntity,
        isNew: true,
        validationErrors: []
      };
    } catch (error) {
      throw new Error(`Failed to create ${entityClass.name}: ${error}`);
    }
  }

  /**
   * 批量创建实体的通用方法
   */
  static async createAndSaveMany<T>(
    entityClass: new () => T,
    dataArray: DeepPartial<T>[],
    options: { validate?: boolean; saveOptions?: SaveOptions } = {}
  ): Promise<EntityCreationResult<T>[]> {
    const repository = this.getRepository(entityClass);
    
    try {
      const results: EntityCreationResult<T>[] = [];
      
      for (const data of dataArray) {
        const entity = repository.create(data);
        const savedEntity = await repository.save(entity, options.saveOptions);
        
        results.push({
          entity: savedEntity,
          isNew: true,
          validationErrors: []
        });
      }
      
      return results;
    } catch (error) {
      throw new Error(`Failed to create multiple ${entityClass.name}: ${error}`);
    }
  }

  /**
   * 查找或创建实体的通用方法
   */
  static async findOrCreate<T>(
    entityClass: new () => T,
    findConditions: FindOptionsWhere<T>,
    createData: DeepPartial<T>,
    options: { validate?: boolean; saveOptions?: SaveOptions } = {}
  ): Promise<EntityCreationResult<T>> {
    const repository = this.getRepository(entityClass);
    
    try {
      // 尝试查找现有实体
      const existingEntity = await repository.findOne({
        where: findConditions
      });
      
      if (existingEntity) {
        return {
          entity: existingEntity,
          isNew: false,
          validationErrors: []
        };
      }
      
      // 创建新实体
      const entity = repository.create(createData);
      const savedEntity = await repository.save(entity, options.saveOptions);
      
      return {
        entity: savedEntity,
        isNew: true,
        validationErrors: []
      };
    } catch (error) {
      throw new Error(`Failed to find or create ${entityClass.name}: ${error}`);
    }
  }
}

/**
 * 用户实体创建助手
 */
export class UserEntityHelper {
  private static roleConverter = new UserRoleConverter();
  private static statusConverter = new UserStatusConverter();

  /**
   * 创建用户实体
   */
  static async createUser(data: {
    email: string;
    password_hash?: string;
    role?: string | UserRole;
    status?: string | UserStatus;
  }): Promise<EntityCreationResult<User>> {
    const userData: DeepPartial<User> = {
      email: data.email,
      password_hash: data.password_hash,
      role: this.roleConverter.convert(data.role),
      status: this.statusConverter.convert(data.status)
    };

    return EntityCreationHelper.createAndSave(User, userData);
  }

  /**
   * 查找或创建用户
   */
  static async findOrCreateUser(
    email: string,
    createData: {
      password_hash?: string;
      role?: string | UserRole;
      status?: string | UserStatus;
    }
  ): Promise<EntityCreationResult<User>> {
    const userData: DeepPartial<User> = {
      email,
      password_hash: createData.password_hash,
      role: this.roleConverter.convert(createData.role),
      status: this.statusConverter.convert(createData.status)
    };

    return EntityCreationHelper.findOrCreate(
      User,
      { email } as FindOptionsWhere<User>,
      userData
    );
  }
}

/**
 * 案件实体创建助手
 */
export class CaseEntityHelper {
  private static typeConverter = new CaseTypeConverter();
  private static statusConverter = new CaseStatusConverter();
  private static priorityConverter = new PriorityConverter();

  /**
   * 创建案件实体
   */
  static async createCase(data: {
    customer_id: string;
    case_type: string | CaseType;
    status?: string | CaseStatus;
    priority?: string | CasePriority;
    assigned_consultant?: string;
    assigned_processor?: string;
    deadline?: Date;
    notes?: string;
  }): Promise<EntityCreationResult<Case>> {
    const caseData: DeepPartial<Case> = {
      customer_id: data.customer_id,
      case_type: this.typeConverter.convert(data.case_type),
      status: this.statusConverter.convert(data.status),
      priority: this.priorityConverter.convert(data.priority) as CasePriority,
      assigned_consultant: data.assigned_consultant,
      assigned_processor: data.assigned_processor,
      deadline: data.deadline,
      notes: data.notes
    };

    return EntityCreationHelper.createAndSave(Case, caseData);
  }
}

/**
 * 任务实体创建助手
 */
export class TaskEntityHelper {
  private static typeConverter = new TaskTypeConverter();
  private static statusConverter = new TaskStatusConverter();
  private static priorityConverter = new PriorityConverter();

  /**
   * 创建任务实体
   */
  static async createTask(data: {
    case_id: string;
    assigned_by: string;
    assigned_to?: string;
    task_type: string | TaskType;
    title: string;
    description?: string;
    status?: string | TaskStatus;
    priority?: string | TaskPriority;
    due_date?: Date;
  }): Promise<EntityCreationResult<Task>> {
    const taskData: DeepPartial<Task> = {
      case_id: data.case_id,
      assigned_by: data.assigned_by,
      assigned_to: data.assigned_to,
      task_type: this.typeConverter.convert(data.task_type),
      title: data.title,
      description: data.description,
      status: this.statusConverter.convert(data.status),
      priority: this.priorityConverter.convert(data.priority) as TaskPriority,
      due_date: data.due_date
    };

    return EntityCreationHelper.createAndSave(Task, taskData);
  }
}

/**
 * 客户档案实体创建助手
 */
export class CustomerProfileEntityHelper {
  private static languageConverter = new PreferredLanguageConverter();

  /**
   * 创建客户档案实体
   */
  static async createCustomerProfile(data: {
    user_id: string;
    first_name: string;
    last_name: string;
    chinese_name?: string;
    phone?: string;
    address?: string;
    passport_number?: string;
    passport_country?: string;
    passport_expiry?: Date;
    preferred_language?: string | PreferredLanguage;
    emergency_contact_name?: string;
    emergency_contact_phone?: string;
    emergency_contact_relationship?: string;
  }): Promise<EntityCreationResult<CustomerProfile>> {
    const profileData: DeepPartial<CustomerProfile> = {
      user_id: data.user_id,
      first_name: data.first_name,
      last_name: data.last_name,
      chinese_name: data.chinese_name,
      phone: data.phone,
      address: data.address,
      passport_number: data.passport_number,
      passport_country: data.passport_country,
      passport_expiry: data.passport_expiry,
      preferred_language: this.languageConverter.convert(data.preferred_language),
      emergency_contact_name: data.emergency_contact_name,
      emergency_contact_phone: data.emergency_contact_phone,
      emergency_contact_relationship: data.emergency_contact_relationship
    };

    return EntityCreationHelper.createAndSave(CustomerProfile, profileData);
  }
}

/**
 * 审核任务实体创建助手
 */
export class ReviewTaskEntityHelper {
  private static typeConverter = new ReviewTaskTypeConverter();
  private static statusConverter = new TaskStatusConverter();
  private static priorityConverter = new PriorityConverter();
  private static resultConverter = new ReviewResultConverter();

  /**
   * 创建审核任务实体
   */
  static async createReviewTask(data: {
    case_id: string;
    document_id: string;
    assigned_to: string;
    assigned_by: string;
    task_type: string | ReviewTaskType;
    title: string;
    description?: string;
    status?: string | ReviewTaskStatus;
    priority?: string | ReviewTaskPriority;
    due_date?: Date;
    review_result?: string | ReviewResult;
    review_notes?: string;
  }): Promise<EntityCreationResult<ReviewTask>> {
    const reviewTaskData: DeepPartial<ReviewTask> = {
      case_id: data.case_id,
      document_id: data.document_id,
      assigned_to: data.assigned_to,
      assigned_by: data.assigned_by,
      task_type: this.typeConverter.convert(data.task_type),
      title: data.title,
      description: data.description,
      status: this.statusConverter.convert(data.status) as ReviewTaskStatus,
      priority: this.priorityConverter.convert(data.priority) as ReviewTaskPriority,
      due_date: data.due_date,
      review_result: data.review_result ? this.resultConverter.convert(data.review_result) : undefined,
      review_notes: data.review_notes
    };

    return EntityCreationHelper.createAndSave(ReviewTask, reviewTaskData);
  }
}

/**
 * 注释实体创建助手
 */
export class AnnotationEntityHelper {
  private static typeConverter = new AnnotationTypeConverter();
  private static statusConverter = new AnnotationStatusConverter();

  /**
   * 创建注释实体
   */
  static async createAnnotation(data: {
    document_id: string;
    user_id: string;
    annotation_type: string | AnnotationType;
    content: string;
    status?: string | AnnotationStatus;
    position_data?: any;
    resolved_by?: string;
    resolved_at?: Date;
    severity?: string | AnnotationSeverity;
  }): Promise<EntityCreationResult<Annotation>> {
    const annotationData: DeepPartial<Annotation> = {
      document_id: data.document_id,
      user_id: data.user_id,
      annotation_type: this.typeConverter.convert(data.annotation_type),
      content: data.content,
      status: this.statusConverter.convert(data.status),
      position_data: data.position_data,
      resolved_by: data.resolved_by,
      resolved_at: data.resolved_at,
      severity: data.severity as AnnotationSeverity
    };

    return EntityCreationHelper.createAndSave(Annotation, annotationData);
  }
}

/**
 * 统一的实体创建工厂
 */
export class EntityFactory {
  // 枚举转换器实例
  static readonly userRole = new UserRoleConverter();
  static readonly userStatus = new UserStatusConverter();
  static readonly caseType = new CaseTypeConverter();
  static readonly caseStatus = new CaseStatusConverter();
  static readonly taskType = new TaskTypeConverter();
  static readonly taskStatus = new TaskStatusConverter();
  static readonly priority = new PriorityConverter();
  static readonly language = new PreferredLanguageConverter();
  static readonly reviewTaskType = new ReviewTaskTypeConverter();
  static readonly reviewResult = new ReviewResultConverter();
  static readonly annotationType = new AnnotationTypeConverter();
  static readonly annotationStatus = new AnnotationStatusConverter();

  // 实体创建助手
  static readonly user = UserEntityHelper;
  static readonly case = CaseEntityHelper;
  static readonly task = TaskEntityHelper;
  static readonly customerProfile = CustomerProfileEntityHelper;
  static readonly reviewTask = ReviewTaskEntityHelper;
  static readonly annotation = AnnotationEntityHelper;

  /**
   * 通用实体创建方法
   */
  static async create<T>(
    entityClass: new () => T,
    data: DeepPartial<T>,
    options: { validate?: boolean; saveOptions?: SaveOptions } = {}
  ): Promise<EntityCreationResult<T>> {
    return EntityCreationHelper.createAndSave(entityClass, data, options);
  }

  /**
   * 批量创建实体
   */
  static async createMany<T>(
    entityClass: new () => T,
    dataArray: DeepPartial<T>[],
    options: { validate?: boolean; saveOptions?: SaveOptions } = {}
  ): Promise<EntityCreationResult<T>[]> {
    return EntityCreationHelper.createAndSaveMany(entityClass, dataArray, options);
  }

  /**
   * 查找或创建实体
   */
  static async findOrCreate<T>(
    entityClass: new () => T,
    findConditions: FindOptionsWhere<T>,
    createData: DeepPartial<T>,
    options: { validate?: boolean; saveOptions?: SaveOptions } = {}
  ): Promise<EntityCreationResult<T>> {
    return EntityCreationHelper.findOrCreate(entityClass, findConditions, createData, options);
  }
}

/**
 * 快捷方式函数集合
 */
export const createUser = UserEntityHelper.createUser;
export const createCase = CaseEntityHelper.createCase;
export const createTask = TaskEntityHelper.createTask;
export const createCustomerProfile = CustomerProfileEntityHelper.createCustomerProfile;
export const createReviewTask = ReviewTaskEntityHelper.createReviewTask;
export const createAnnotation = AnnotationEntityHelper.createAnnotation;

/**
 * 类型安全的枚举转换函数
 */
export const convertUserRole = (value: string | UserRole | undefined | null): UserRole => 
  new UserRoleConverter().convert(value);

export const convertUserStatus = (value: string | UserStatus | undefined | null): UserStatus => 
  new UserStatusConverter().convert(value);

export const convertCaseType = (value: string | CaseType | undefined | null): CaseType => 
  new CaseTypeConverter().convert(value);

export const convertCaseStatus = (value: string | CaseStatus | undefined | null): CaseStatus => 
  new CaseStatusConverter().convert(value);

export const convertTaskType = (value: string | TaskType | undefined | null): TaskType => 
  new TaskTypeConverter().convert(value);

export const convertTaskStatus = (value: string | TaskStatus | undefined | null): TaskStatus => 
  new TaskStatusConverter().convert(value);

export const convertPriority = (value: string | CasePriority | TaskPriority | undefined | null): CasePriority => 
  new PriorityConverter().convert(value) as CasePriority;

export const convertLanguage = (value: string | PreferredLanguage | undefined | null): PreferredLanguage => 
  new PreferredLanguageConverter().convert(value);

/**
 * 使用示例:
 * 
 * // 创建用户（类型安全）
 * const userResult = await EntityFactory.user.createUser({
 *   email: 'user@example.com',
 *   role: 'consultant',  // 自动转换为正确的 UserRole 类型
 *   status: 'active'     // 自动转换为正确的 UserStatus 类型
 * });
 * 
 * // 创建案件（枚举转换）
 * const caseResult = await EntityFactory.case.createCase({
 *   customer_id: user.id,
 *   case_type: 'study_permit',  // 自动转换类型
 *   status: 'consultation',      // 自动转换类型
 *   priority: 'normal'           // 自动转换类型
 * });
 * 
 * // 通用创建方法
 * const documentResult = await EntityFactory.create(Document, {
 *   filename: 'test.pdf',
 *   case_id: caseResult.entity.id
 * });
 * 
 * // 枚举转换
 * const safeRole = convertUserRole('unknown_role'); // 返回 'customer' (默认值)
 * const safeStatus = convertCaseStatus('invalid_status'); // 返回 'consultation' (默认值)
 */