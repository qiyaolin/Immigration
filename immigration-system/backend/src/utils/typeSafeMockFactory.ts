import { DeepPartial } from 'typeorm';
import { User, UserRole, UserStatus } from '../models/User';
import { Case, CaseType, CaseStatus, CasePriority } from '../models/Case';
import { Task, TaskType, TaskStatus, TaskPriority } from '../models/Task';
import { CustomerProfile, PreferredLanguage } from '../models/CustomerProfile';
import { ReviewTask, ReviewTaskType, ReviewTaskStatus, ReviewTaskPriority, ReviewResult } from '../models/ReviewTask';
import { Annotation, AnnotationType, AnnotationSeverity, AnnotationStatus } from '../models/Annotation';
import { Document, AccessLevel, Priority } from '../models/Document';
import { mockDataFactory } from '../services/mockDataFactory';
import {
  EntityFactory,
  convertUserRole,
  convertUserStatus,
  convertCaseType,
  convertCaseStatus,
  convertTaskType,
  convertTaskStatus,
  convertPriority,
  convertLanguage,
  EntityCreationResult
} from './entityCreationHelpers';

/**
 * 类型安全的Mock数据工厂系统
 * 整合动态Mock数据生成和类型安全的实体创建
 */

/**
 * Mock实体创建配置接口
 */
export interface MockEntityConfig {
  locale?: 'zh-CN' | 'zh-TW' | 'en' | 'fr';
  seed?: string;
  validate?: boolean;
}

/**
 * Mock用户创建配置
 */
export interface MockUserConfig extends MockEntityConfig {
  role?: UserRole;
  status?: UserStatus;
  includeProfile?: boolean;
}

/**
 * Mock案件创建配置
 */
export interface MockCaseConfig extends MockEntityConfig {
  customer_id?: string;
  case_type?: CaseType;
  status?: CaseStatus;
  priority?: CasePriority;
  includeTasks?: boolean;
  taskCount?: number;
}

/**
 * Mock任务创建配置
 */
export interface MockTaskConfig extends MockEntityConfig {
  case_id?: string;
  assigned_by?: string;
  assigned_to?: string;
  task_type?: TaskType;
  status?: TaskStatus;
  priority?: TaskPriority;
}

/**
 * Mock审核任务创建配置
 */
export interface MockReviewTaskConfig extends MockEntityConfig {
  case_id?: string;
  document_id?: string;
  assigned_to?: string;
  assigned_by?: string;
  task_type?: ReviewTaskType;
  status?: ReviewTaskStatus;
  priority?: ReviewTaskPriority;
  review_result?: ReviewResult;
}

/**
 * 类型安全的Mock实体工厂
 */
export class TypeSafeMockFactory {
  
  /**
   * 创建类型安全的Mock用户实体
   */
  static async createMockUser(config: MockUserConfig = {}): Promise<EntityCreationResult<User>> {
    const {
      locale = 'zh-CN',
      seed = 'mock-user',
      role = 'customer',
      status = 'active',
      includeProfile = false,
      validate = true
    } = config;

    // 使用动态Mock数据生成基础数据
    const userData = mockDataFactory.generateTestUser({
      locale,
      seed,
      role: role as any
    });

    // 使用类型安全的实体创建助手
    const userResult = await EntityFactory.user.createUser({
      email: userData.user.email,
      password_hash: userData.user.password_hash || 'hashed_password',
      role: convertUserRole(role),
      status: convertUserStatus(status)
    });

    // 如果需要创建客户档案
    if (includeProfile && userData.profile) {
      const profileResult = await EntityFactory.customerProfile.createCustomerProfile({
        user_id: userResult.entity.id,
        first_name: userData.profile.first_name,
        last_name: userData.profile.last_name,
        chinese_name: userData.profile.chinese_name,
        phone: userData.profile.phone,
        address: userData.profile.address,
        passport_number: userData.profile.passport_number,
        passport_country: userData.profile.passport_country,
        passport_expiry: userData.profile.passport_expiry,
        preferred_language: convertLanguage(userData.profile.preferred_language),
        emergency_contact_name: userData.profile.emergency_contact_name,
        emergency_contact_phone: userData.profile.emergency_contact_phone,
        emergency_contact_relationship: userData.profile.emergency_contact_relationship
      });

      // 将档案添加到用户实体
      userResult.entity.customerProfile = profileResult.entity;
    }

    return userResult;
  }

  /**
   * 创建类型安全的Mock案件实体
   */
  static async createMockCase(config: MockCaseConfig = {}): Promise<EntityCreationResult<Case>> {
    const {
      locale = 'zh-CN',
      seed = 'mock-case',
      customer_id,
      case_type = 'study_permit',
      status = 'consultation',
      priority = 'normal',
      includeTasks = false,
      taskCount = 3,
      validate = true
    } = config;

    // 如果没有提供customer_id，创建一个mock客户
    let finalCustomerId = customer_id;
    if (!finalCustomerId) {
      const customerResult = await this.createMockUser({
        locale,
        seed: `${seed}-customer`,
        role: 'customer',
        includeProfile: true
      });
      finalCustomerId = customerResult.entity.id;
    }

    // 使用动态Mock数据生成案件数据
    const caseData = mockDataFactory.generateTestCase({
      locale,
      seed,
      caseType: case_type as any,
      customerId: finalCustomerId
    });

    // 使用类型安全的实体创建助手
    const caseResult = await EntityFactory.case.createCase({
      customer_id: finalCustomerId,
      case_type: convertCaseType(case_type),
      status: convertCaseStatus(status),
      priority: convertPriority(priority) as CasePriority,
      notes: caseData.case.notes,
      deadline: caseData.case.deadline
    });

    // 如果需要创建相关任务
    if (includeTasks) {
      for (let i = 0; i < taskCount; i++) {
        await this.createMockTask({
          locale,
          seed: `${seed}-task-${i}`,
          case_id: caseResult.entity.id,
          assigned_by: finalCustomerId
        });
      }
    }

    return caseResult;
  }

  /**
   * 创建类型安全的Mock任务实体
   */
  static async createMockTask(config: MockTaskConfig = {}): Promise<EntityCreationResult<Task>> {
    const {
      locale = 'zh-CN',
      seed = 'mock-task',
      case_id,
      assigned_by,
      assigned_to,
      task_type = 'consultation',
      status = 'pending',
      priority = 'normal',
      validate = true
    } = config;

    // 如果没有提供case_id，创建一个mock案件
    let finalCaseId = case_id;
    if (!finalCaseId) {
      const caseResult = await this.createMockCase({
        locale,
        seed: `${seed}-case`
      });
      finalCaseId = caseResult.entity.id;
    }

    // 使用动态Mock数据生成任务数据
    const taskData = mockDataFactory.generateTestTask({
      locale,
      seed,
      caseId: finalCaseId,
      taskType: task_type as any
    });

    // 使用类型安全的实体创建助手
    return EntityFactory.task.createTask({
      case_id: finalCaseId,
      assigned_by: assigned_by || 'mock-assigner',
      assigned_to: assigned_to,
      task_type: convertTaskType(task_type),
      title: taskData.task.title,
      description: taskData.task.description,
      status: convertTaskStatus(status),
      priority: convertPriority(priority) as TaskPriority,
      due_date: taskData.task.due_date
    });
  }

  /**
   * 创建类型安全的Mock审核任务实体
   */
  static async createMockReviewTask(config: MockReviewTaskConfig = {}): Promise<EntityCreationResult<ReviewTask>> {
    const {
      locale = 'zh-CN',
      seed = 'mock-review-task',
      case_id,
      document_id = 'mock-document-id',
      assigned_to = 'mock-reviewer',
      assigned_by = 'mock-assigner',
      task_type = 'initial_review',
      status = 'pending',
      priority = 'normal',
      review_result,
      validate = true
    } = config;

    // 如果没有提供case_id，创建一个mock案件
    let finalCaseId = case_id;
    if (!finalCaseId) {
      const caseResult = await this.createMockCase({
        locale,
        seed: `${seed}-case`
      });
      finalCaseId = caseResult.entity.id;
    }

    // 使用动态Mock数据生成审核任务数据
    const reviewTaskData = mockDataFactory.generateReviewSession(
      finalCaseId,
      document_id,
      {
        locale,
        userCount: 2,
        annotationCount: 1,
        seed
      }
    );

    // 使用类型安全的实体创建助手
    return EntityFactory.reviewTask.createReviewTask({
      case_id: finalCaseId,
      document_id,
      assigned_to,
      assigned_by,
      task_type: EntityFactory.reviewTaskType.convert(task_type),
      title: `Review Task for ${document_id}`,
      description: reviewTaskData.formData.description,
      status: EntityFactory.taskStatus.convert(status) as ReviewTaskStatus,
      priority: EntityFactory.priority.convert(priority) as ReviewTaskPriority,
      review_result: review_result ? EntityFactory.reviewResult.convert(review_result) : undefined,
      due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    });
  }

  /**
   * 创建类型安全的Mock注释实体
   */
  static async createMockAnnotation(config: {
    document_id?: string;
    user_id?: string;
    annotation_type?: AnnotationType;
    content?: string;
    status?: AnnotationStatus;
    severity?: AnnotationSeverity;
  } & MockEntityConfig = {}): Promise<EntityCreationResult<Annotation>> {
    const {
      locale = 'zh-CN',
      seed = 'mock-annotation',
      document_id = 'mock-document-id',
      user_id = 'mock-user-id',
      annotation_type = 'suggestion',
      content,
      status = 'active',
      severity = 'medium',
      validate = true
    } = config;

    // 使用动态Mock数据生成注释内容
    const annotationData = mockDataFactory.generateAnnotation({
      locale,
      seed,
      annotationType: annotation_type as any
    });

    return EntityFactory.annotation.createAnnotation({
      document_id,
      user_id,
      annotation_type: EntityFactory.annotationType.convert(annotation_type),
      content: content || annotationData.content,
      status: EntityFactory.annotationStatus.convert(status),
      severity: severity,
      position_data: annotationData.position_data
    });
  }

  /**
   * 创建完整的测试场景（用户+案件+任务）
   */
  static async createTestScenario(config: {
    locale?: 'zh-CN' | 'zh-TW' | 'en' | 'fr';
    seed?: string;
    includeConsultant?: boolean;
    includeProcessor?: boolean;
    taskCount?: number;
  } = {}): Promise<{
    customer: EntityCreationResult<User>;
    consultant?: EntityCreationResult<User>;
    processor?: EntityCreationResult<User>;
    case: EntityCreationResult<Case>;
    tasks: EntityCreationResult<Task>[];
  }> {
    const {
      locale = 'zh-CN',
      seed = 'test-scenario',
      includeConsultant = true,
      includeProcessor = false,
      taskCount = 3
    } = config;

    // 创建客户
    const customer = await this.createMockUser({
      locale,
      seed: `${seed}-customer`,
      role: 'customer',
      status: 'active',
      includeProfile: true
    });

    // 创建顾问
    let consultant: EntityCreationResult<User> | undefined;
    if (includeConsultant) {
      consultant = await this.createMockUser({
        locale: 'en',
        seed: `${seed}-consultant`,
        role: 'consultant',
        status: 'active'
      });
    }

    // 创建处理员
    let processor: EntityCreationResult<User> | undefined;
    if (includeProcessor) {
      processor = await this.createMockUser({
        locale: 'en',
        seed: `${seed}-processor`,
        role: 'document_processor',
        status: 'active'
      });
    }

    // 创建案件
    const caseResult = await this.createMockCase({
      locale,
      seed: `${seed}-case`,
      customer_id: customer.entity.id,
      case_type: 'study_permit',
      status: 'document_preparation',
      priority: 'normal'
    });

    // 创建任务
    const tasks: EntityCreationResult<Task>[] = [];
    for (let i = 0; i < taskCount; i++) {
      const taskResult = await this.createMockTask({
        locale,
        seed: `${seed}-task-${i}`,
        case_id: caseResult.entity.id,
        assigned_by: consultant?.entity.id || customer.entity.id,
        assigned_to: i % 2 === 0 ? consultant?.entity.id : processor?.entity.id,
        task_type: i === 0 ? 'consultation' : i === 1 ? 'document_collection' : 'document_review',
        status: 'pending',
        priority: 'normal'
      });
      tasks.push(taskResult);
    }

    return {
      customer,
      consultant,
      processor,
      case: caseResult,
      tasks
    };
  }
}

/**
 * 测试实体创建助手（专门用于测试）
 */
export class TestEntityFactory {
  
  /**
   * 为测试创建最小化的用户实体
   */
  static createMinimalUser(overrides: Partial<DeepPartial<User>> = {}): DeepPartial<User> {
    const baseData = mockDataFactory.generateTestUser({
      locale: 'zh-CN',
      seed: `test-user-${Date.now()}`,
      role: 'customer'
    });

    return {
      email: baseData.user.email,
      password_hash: 'test_password_hash',
      role: convertUserRole(overrides.role || 'customer'),
      status: convertUserStatus(overrides.status || 'active'),
      ...overrides
    };
  }

  /**
   * 为测试创建最小化的案件实体
   */
  static createMinimalCase(customer_id: string, overrides: Partial<DeepPartial<Case>> = {}): DeepPartial<Case> {
    const baseData = mockDataFactory.generateTestCase({
      locale: 'zh-CN',
      seed: `test-case-${Date.now()}`,
      caseType: 'study_permit',
      customerId: customer_id
    });

    return {
      customer_id,
      case_type: convertCaseType(overrides.case_type || 'study_permit'),
      status: convertCaseStatus(overrides.status || 'consultation'),
      priority: convertPriority(overrides.priority || 'normal') as CasePriority,
      notes: baseData.case.notes,
      deadline: baseData.case.deadline,
      ...overrides
    };
  }

  /**
   * 为测试创建最小化的任务实体
   */
  static createMinimalTask(case_id: string, assigned_by: string, overrides: Partial<DeepPartial<Task>> = {}): DeepPartial<Task> {
    const baseData = mockDataFactory.generateTestTask({
      locale: 'zh-CN',
      seed: `test-task-${Date.now()}`,
      caseId: case_id,
      taskType: 'consultation'
    });

    return {
      case_id,
      assigned_by,
      task_type: convertTaskType(overrides.task_type || 'consultation'),
      title: baseData.task.title,
      description: baseData.task.description,
      status: convertTaskStatus(overrides.status || 'pending'),
      priority: convertPriority(overrides.priority || 'normal') as TaskPriority,
      due_date: baseData.task.due_date,
      ...overrides
    };
  }

  /**
   * 为测试创建最小化的客户档案实体
   */
  static createMinimalCustomerProfile(user_id: string, overrides: Partial<DeepPartial<CustomerProfile>> = {}): DeepPartial<CustomerProfile> {
    const baseData = mockDataFactory.generateTestUser({
      locale: 'zh-CN',
      seed: `test-profile-${Date.now()}`,
      role: 'customer'
    });

    const profile = baseData.profile!;

    return {
      user_id,
      first_name: profile.first_name,
      last_name: profile.last_name,
      chinese_name: profile.chinese_name,
      phone: profile.phone,
      address: profile.address,
      passport_number: profile.passport_number,
      passport_country: profile.passport_country,
      passport_expiry: profile.passport_expiry,
      preferred_language: convertLanguage(profile.preferred_language),
      emergency_contact_name: profile.emergency_contact_name,
      emergency_contact_phone: profile.emergency_contact_phone,
      emergency_contact_relationship: profile.emergency_contact_relationship,
      ...overrides
    };
  }

  /**
   * 为测试创建最小化的审核任务实体
   */
  static createMinimalReviewTask(
    case_id: string, 
    document_id: string, 
    assigned_to: string, 
    assigned_by: string,
    overrides: Partial<DeepPartial<ReviewTask>> = {}
  ): DeepPartial<ReviewTask> {
    const reviewData = mockDataFactory.generateReviewSession(case_id, document_id, {
      locale: 'zh-CN',
      userCount: 2,
      annotationCount: 1,
      seed: `test-review-${Date.now()}`
    });

    return {
      case_id,
      document_id,
      assigned_to,
      assigned_by,
      task_type: EntityFactory.reviewTaskType.convert(overrides.task_type || 'initial_review'),
      title: `Review for Document ${document_id}`,
      description: reviewData.formData.description,
      status: EntityFactory.taskStatus.convert(overrides.status || 'pending') as ReviewTaskStatus,
      priority: EntityFactory.priority.convert(overrides.priority || 'normal') as ReviewTaskPriority,
      due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      ...overrides
    };
  }
}

/**
 * 类型安全的Repository获取器
 */
export class TypeSafeRepositoryHelper {
  /**
   * 获取类型安全的用户Repository
   */
  static getUserRepository(): Repository<User> {
    return AppDataSource.getRepository(User);
  }

  /**
   * 获取类型安全的案件Repository
   */
  static getCaseRepository(): Repository<Case> {
    return AppDataSource.getRepository(Case);
  }

  /**
   * 获取类型安全的任务Repository
   */
  static getTaskRepository(): Repository<Task> {
    return AppDataSource.getRepository(Task);
  }

  /**
   * 获取类型安全的客户档案Repository
   */
  static getCustomerProfileRepository(): Repository<CustomerProfile> {
    return AppDataSource.getRepository(CustomerProfile);
  }

  /**
   * 获取类型安全的审核任务Repository
   */
  static getReviewTaskRepository(): Repository<ReviewTask> {
    return AppDataSource.getRepository(ReviewTask);
  }

  /**
   * 获取类型安全的注释Repository
   */
  static getAnnotationRepository(): Repository<Annotation> {
    return AppDataSource.getRepository(Annotation);
  }

  /**
   * 获取类型安全的文档Repository
   */
  static getDocumentRepository(): Repository<Document> {
    return AppDataSource.getRepository(Document);
  }

  /**
   * 通用类型安全的Repository获取器
   */
  static getRepository<T>(entityClass: new () => T): Repository<T> {
    return AppDataSource.getRepository(entityClass);
  }
}

/**
 * 批量实体清理助手
 */
export class TestCleanupHelper {
  /**
   * 清理所有测试实体
   */
  static async cleanupAllTestEntities(): Promise<void> {
    const userRepo = TypeSafeRepositoryHelper.getUserRepository();
    const caseRepo = TypeSafeRepositoryHelper.getCaseRepository();
    const taskRepo = TypeSafeRepositoryHelper.getTaskRepository();
    const profileRepo = TypeSafeRepositoryHelper.getCustomerProfileRepository();
    const reviewTaskRepo = TypeSafeRepositoryHelper.getReviewTaskRepository();
    const annotationRepo = TypeSafeRepositoryHelper.getAnnotationRepository();
    const documentRepo = TypeSafeRepositoryHelper.getDocumentRepository();

    // 按依赖顺序清理（子表 → 父表）
    await annotationRepo.delete({});
    await reviewTaskRepo.delete({});
    await taskRepo.delete({});
    await caseRepo.delete({});
    await profileRepo.delete({});
    await documentRepo.delete({});
    await userRepo.delete({});
  }

  /**
   * 按类型清理特定实体
   */
  static async cleanupEntityType<T>(entityClass: new () => T): Promise<void> {
    const repository = TypeSafeRepositoryHelper.getRepository(entityClass);
    await repository.delete({});
  }
}

/**
 * 使用示例和最佳实践:
 * 
 * ```typescript
 * // 1. 创建类型安全的Mock用户
 * const userResult = await TypeSafeMockFactory.createMockUser({
 *   locale: 'zh-CN',
 *   seed: 'test-user-001',
 *   role: 'consultant',
 *   status: 'active',
 *   includeProfile: true
 * });
 * 
 * // 2. 创建完整测试场景
 * const scenario = await TypeSafeMockFactory.createTestScenario({
 *   locale: 'en',
 *   seed: 'integration-test',
 *   includeConsultant: true,
 *   includeProcessor: true,
 *   taskCount: 5
 * });
 * 
 * // 3. 使用类型安全的Repository
 * const userRepo = TypeSafeRepositoryHelper.getUserRepository();
 * const users = await userRepo.find({ where: { role: 'consultant' } });
 * 
 * // 4. 创建最小化测试实体
 * const minimalUser = TestEntityFactory.createMinimalUser({ role: 'admin' });
 * const userRepo = TypeSafeRepositoryHelper.getUserRepository();
 * const user = await userRepo.save(userRepo.create(minimalUser));
 * 
 * // 5. 清理测试数据
 * await TestCleanupHelper.cleanupAllTestEntities();
 * 
 * // 6. 类型安全的枚举转换
 * const safeRole = convertUserRole('unknown_role'); // 返回 'customer' (默认值)
 * const safeStatus = convertCaseStatus('invalid'); // 返回 'consultation' (默认值)
 * ```
 */

// 导出所有助手类和函数
export {
  EntityFactory,
  TypeSafeRepositoryHelper as RepositoryHelper,
  TestCleanupHelper as CleanupHelper,
  convertUserRole,
  convertUserStatus,
  convertCaseType,
  convertCaseStatus,
  convertTaskType,
  convertTaskStatus,
  convertPriority,
  convertLanguage
};