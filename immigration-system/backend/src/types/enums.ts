/**
 * 系统枚举定义和类型转换工具
 * 统一管理所有系统中使用的枚举类型和转换函数
 */

// 用户相关枚举
export const UserRoleEnum = {
  CUSTOMER: 'customer',
  CONSULTANT: 'consultant',
  DOCUMENT_PROCESSOR: 'document_processor',
  MANAGER: 'manager',
  ADMIN: 'admin'
} as const;

export const UserStatusEnum = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  PENDING: 'pending'
} as const;

// 案件相关枚举
export const CaseTypeEnum = {
  STUDY_PERMIT: 'study_permit',
  WORK_PERMIT: 'work_permit',
  PR_SKILLED: 'pr_skilled',
  PR_EXPERIENCE: 'pr_experience',
  PR_FAMILY: 'pr_family',
  CITIZENSHIP: 'citizenship'
} as const;

export const CaseStatusEnum = {
  CONSULTATION: 'consultation',
  DOCUMENT_PREPARATION: 'document_preparation',
  SUBMITTED: 'submitted',
  PROCESSING: 'processing',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CLOSED: 'closed'
} as const;

// 任务相关枚举
export const TaskTypeEnum = {
  CONSULTATION: 'consultation',
  DOCUMENT_COLLECTION: 'document_collection',
  DOCUMENT_REVIEW: 'document_review',
  FORM_PREPARATION: 'form_preparation',
  FORM_REVIEW: 'form_review',
  APPLICATION_SUBMISSION: 'application_submission',
  FOLLOW_UP: 'follow_up',
  CLIENT_COMMUNICATION: 'client_communication',
  QUALITY_CHECK: 'quality_check',
  FINAL_REVIEW: 'final_review'
} as const;

export const TaskStatusEnum = {
  PENDING: 'pending',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled'
} as const;

// 通用优先级枚举
export const PriorityEnum = {
  LOW: 'low',
  NORMAL: 'normal',
  HIGH: 'high',
  URGENT: 'urgent'
} as const;

// 审核任务相关枚举
export const ReviewTaskTypeEnum = {
  INITIAL_REVIEW: 'initial_review',
  QUALITY_CHECK: 'quality_check',
  FINAL_APPROVAL: 'final_approval',
  REVISION_REVIEW: 'revision_review'
} as const;

export const ReviewResultEnum = {
  APPROVED: 'approved',
  REJECTED: 'rejected',
  NEEDS_REVISION: 'needs_revision',
  REQUIRES_CLARIFICATION: 'requires_clarification'
} as const;

// 注释相关枚举
export const AnnotationTypeEnum = {
  REQUIRED: 'required',
  SUGGESTION: 'suggestion',
  QUESTION: 'question',
  RESOLVED: 'resolved',
  INFO: 'info'
} as const;

export const AnnotationSeverityEnum = {
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  CRITICAL: 'critical'
} as const;

export const AnnotationStatusEnum = {
  ACTIVE: 'active',
  RESOLVED: 'resolved',
  DISPUTED: 'disputed',
  CANCELLED: 'cancelled'
} as const;

// 文档相关枚举
export const AccessLevelEnum = {
  NORMAL: 'normal',
  CONFIDENTIAL: 'confidential',
  RESTRICTED: 'restricted'
} as const;

// 语言偏好枚举
export const PreferredLanguageEnum = {
  ZH_CN: 'zh-CN',
  ZH_TW: 'zh-TW',
  EN: 'en',
  FR: 'fr'
} as const;

// 类型定义（保持与模型文件的兼容性）
export type UserRole = typeof UserRoleEnum[keyof typeof UserRoleEnum];
export type UserStatus = typeof UserStatusEnum[keyof typeof UserStatusEnum];
export type CaseType = typeof CaseTypeEnum[keyof typeof CaseTypeEnum];
export type CaseStatus = typeof CaseStatusEnum[keyof typeof CaseStatusEnum];
export type CasePriority = typeof PriorityEnum[keyof typeof PriorityEnum];
export type TaskType = typeof TaskTypeEnum[keyof typeof TaskTypeEnum];
export type TaskStatus = typeof TaskStatusEnum[keyof typeof TaskStatusEnum];
export type TaskPriority = typeof PriorityEnum[keyof typeof PriorityEnum];
export type ReviewTaskType = typeof ReviewTaskTypeEnum[keyof typeof ReviewTaskTypeEnum];
export type ReviewTaskStatus = TaskStatus; // 复用任务状态
export type ReviewTaskPriority = typeof PriorityEnum[keyof typeof PriorityEnum];
export type ReviewResult = typeof ReviewResultEnum[keyof typeof ReviewResultEnum];
export type AnnotationType = typeof AnnotationTypeEnum[keyof typeof AnnotationTypeEnum];
export type AnnotationSeverity = typeof AnnotationSeverityEnum[keyof typeof AnnotationSeverityEnum];
export type AnnotationStatus = typeof AnnotationStatusEnum[keyof typeof AnnotationStatusEnum];
export type AccessLevel = typeof AccessLevelEnum[keyof typeof AccessLevelEnum];
export type Priority = typeof PriorityEnum[keyof typeof PriorityEnum];
export type PreferredLanguage = typeof PreferredLanguageEnum[keyof typeof PreferredLanguageEnum];

/**
 * 通用枚举值验证器
 */
export class EnumValidator {
  /**
   * 验证枚举值是否有效
   */
  static isValidEnumValue<T extends Record<string, string>>(
    enumObject: T,
    value: string
  ): value is T[keyof T] {
    return Object.values(enumObject).includes(value);
  }

  /**
   * 获取枚举的所有有效值
   */
  static getEnumValues<T extends Record<string, string>>(enumObject: T): Array<T[keyof T]> {
    return Object.values(enumObject);
  }

  /**
   * 获取枚举的默认值（通常是第一个值）
   */
  static getDefaultEnumValue<T extends Record<string, string>>(enumObject: T): T[keyof T] {
    const values = Object.values(enumObject);
    return values[0];
  }
}

/**
 * 类型安全的枚举转换函数
 */
export class EnumConverter {
  /**
   * 安全转换用户角色
   */
  static convertUserRole(value: string | UserRole | undefined | null): UserRole {
    if (!value) return UserRoleEnum.CUSTOMER;
    if (EnumValidator.isValidEnumValue(UserRoleEnum, value)) {
      return value;
    }
    console.warn(`Invalid UserRole: ${value}. Using default: ${UserRoleEnum.CUSTOMER}`);
    return UserRoleEnum.CUSTOMER;
  }

  /**
   * 安全转换用户状态
   */
  static convertUserStatus(value: string | UserStatus | undefined | null): UserStatus {
    if (!value) return UserStatusEnum.PENDING;
    if (EnumValidator.isValidEnumValue(UserStatusEnum, value)) {
      return value;
    }
    console.warn(`Invalid UserStatus: ${value}. Using default: ${UserStatusEnum.PENDING}`);
    return UserStatusEnum.PENDING;
  }

  /**
   * 安全转换案件类型
   */
  static convertCaseType(value: string | CaseType | undefined | null): CaseType {
    if (!value) return CaseTypeEnum.STUDY_PERMIT;
    if (EnumValidator.isValidEnumValue(CaseTypeEnum, value)) {
      return value;
    }
    console.warn(`Invalid CaseType: ${value}. Using default: ${CaseTypeEnum.STUDY_PERMIT}`);
    return CaseTypeEnum.STUDY_PERMIT;
  }

  /**
   * 安全转换案件状态
   */
  static convertCaseStatus(value: string | CaseStatus | undefined | null): CaseStatus {
    if (!value) return CaseStatusEnum.CONSULTATION;
    if (EnumValidator.isValidEnumValue(CaseStatusEnum, value)) {
      return value;
    }
    console.warn(`Invalid CaseStatus: ${value}. Using default: ${CaseStatusEnum.CONSULTATION}`);
    return CaseStatusEnum.CONSULTATION;
  }

  /**
   * 安全转换任务类型
   */
  static convertTaskType(value: string | TaskType | undefined | null): TaskType {
    if (!value) return TaskTypeEnum.CONSULTATION;
    if (EnumValidator.isValidEnumValue(TaskTypeEnum, value)) {
      return value;
    }
    console.warn(`Invalid TaskType: ${value}. Using default: ${TaskTypeEnum.CONSULTATION}`);
    return TaskTypeEnum.CONSULTATION;
  }

  /**
   * 安全转换任务状态
   */
  static convertTaskStatus(value: string | TaskStatus | undefined | null): TaskStatus {
    if (!value) return TaskStatusEnum.PENDING;
    if (EnumValidator.isValidEnumValue(TaskStatusEnum, value)) {
      return value;
    }
    console.warn(`Invalid TaskStatus: ${value}. Using default: ${TaskStatusEnum.PENDING}`);
    return TaskStatusEnum.PENDING;
  }

  /**
   * 安全转换优先级
   */
  static convertPriority(value: string | Priority | undefined | null): Priority {
    if (!value) return PriorityEnum.NORMAL;
    if (EnumValidator.isValidEnumValue(PriorityEnum, value)) {
      return value;
    }
    console.warn(`Invalid Priority: ${value}. Using default: ${PriorityEnum.NORMAL}`);
    return PriorityEnum.NORMAL;
  }

  /**
   * 安全转换语言偏好
   */
  static convertPreferredLanguage(value: string | PreferredLanguage | undefined | null): PreferredLanguage {
    if (!value) return PreferredLanguageEnum.ZH_CN;
    if (EnumValidator.isValidEnumValue(PreferredLanguageEnum, value)) {
      return value;
    }
    console.warn(`Invalid PreferredLanguage: ${value}. Using default: ${PreferredLanguageEnum.ZH_CN}`);
    return PreferredLanguageEnum.ZH_CN;
  }

  /**
   * 安全转换审核任务类型
   */
  static convertReviewTaskType(value: string | ReviewTaskType | undefined | null): ReviewTaskType {
    if (!value) return ReviewTaskTypeEnum.INITIAL_REVIEW;
    if (EnumValidator.isValidEnumValue(ReviewTaskTypeEnum, value)) {
      return value;
    }
    console.warn(`Invalid ReviewTaskType: ${value}. Using default: ${ReviewTaskTypeEnum.INITIAL_REVIEW}`);
    return ReviewTaskTypeEnum.INITIAL_REVIEW;
  }

  /**
   * 安全转换审核结果
   */
  static convertReviewResult(value: string | ReviewResult | undefined | null): ReviewResult {
    if (!value) return ReviewResultEnum.APPROVED;
    if (EnumValidator.isValidEnumValue(ReviewResultEnum, value)) {
      return value;
    }
    console.warn(`Invalid ReviewResult: ${value}. Using default: ${ReviewResultEnum.APPROVED}`);
    return ReviewResultEnum.APPROVED;
  }

  /**
   * 安全转换注释类型
   */
  static convertAnnotationType(value: string | AnnotationType | undefined | null): AnnotationType {
    if (!value) return AnnotationTypeEnum.INFO;
    if (EnumValidator.isValidEnumValue(AnnotationTypeEnum, value)) {
      return value;
    }
    console.warn(`Invalid AnnotationType: ${value}. Using default: ${AnnotationTypeEnum.INFO}`);
    return AnnotationTypeEnum.INFO;
  }

  /**
   * 安全转换注释状态
   */
  static convertAnnotationStatus(value: string | AnnotationStatus | undefined | null): AnnotationStatus {
    if (!value) return AnnotationStatusEnum.ACTIVE;
    if (EnumValidator.isValidEnumValue(AnnotationStatusEnum, value)) {
      return value;
    }
    console.warn(`Invalid AnnotationStatus: ${value}. Using default: ${AnnotationStatusEnum.ACTIVE}`);
    return AnnotationStatusEnum.ACTIVE;
  }

  /**
   * 安全转换访问级别
   */
  static convertAccessLevel(value: string | AccessLevel | undefined | null): AccessLevel {
    if (!value) return AccessLevelEnum.NORMAL;
    if (EnumValidator.isValidEnumValue(AccessLevelEnum, value)) {
      return value;
    }
    console.warn(`Invalid AccessLevel: ${value}. Using default: ${AccessLevelEnum.NORMAL}`);
    return AccessLevelEnum.NORMAL;
  }
}

/**
 * 枚举值常量导出（用于快速访问）
 */
export const ENUMS = {
  UserRole: UserRoleEnum,
  UserStatus: UserStatusEnum,
  CaseType: CaseTypeEnum,
  CaseStatus: CaseStatusEnum,
  TaskType: TaskTypeEnum,
  TaskStatus: TaskStatusEnum,
  Priority: PriorityEnum,
  ReviewTaskType: ReviewTaskTypeEnum,
  ReviewResult: ReviewResultEnum,
  AnnotationType: AnnotationTypeEnum,
  AnnotationSeverity: AnnotationSeverityEnum,
  AnnotationStatus: AnnotationStatusEnum,
  AccessLevel: AccessLevelEnum,
  PreferredLanguage: PreferredLanguageEnum
} as const;

/**
 * 枚举描述映射（用于UI显示）
 */
export const EnumDescriptions = {
  UserRole: {
    [UserRoleEnum.CUSTOMER]: { en: 'Customer', zh: '客户' },
    [UserRoleEnum.CONSULTANT]: { en: 'Consultant', zh: '顾问' },
    [UserRoleEnum.DOCUMENT_PROCESSOR]: { en: 'Document Processor', zh: '文档处理员' },
    [UserRoleEnum.MANAGER]: { en: 'Manager', zh: '经理' },
    [UserRoleEnum.ADMIN]: { en: 'Administrator', zh: '管理员' }
  },
  
  UserStatus: {
    [UserStatusEnum.ACTIVE]: { en: 'Active', zh: '激活' },
    [UserStatusEnum.INACTIVE]: { en: 'Inactive', zh: '停用' },
    [UserStatusEnum.PENDING]: { en: 'Pending', zh: '待激活' }
  },

  CaseType: {
    [CaseTypeEnum.STUDY_PERMIT]: { en: 'Study Permit', zh: '学习许可' },
    [CaseTypeEnum.WORK_PERMIT]: { en: 'Work Permit', zh: '工作许可' },
    [CaseTypeEnum.PR_SKILLED]: { en: 'Skilled Worker PR', zh: '技术移民' },
    [CaseTypeEnum.PR_EXPERIENCE]: { en: 'Canadian Experience PR', zh: '经验类移民' },
    [CaseTypeEnum.PR_FAMILY]: { en: 'Family Sponsorship PR', zh: '家庭团聚' },
    [CaseTypeEnum.CITIZENSHIP]: { en: 'Citizenship Application', zh: '入籍申请' }
  },

  CaseStatus: {
    [CaseStatusEnum.CONSULTATION]: { en: 'Consultation', zh: '咨询阶段' },
    [CaseStatusEnum.DOCUMENT_PREPARATION]: { en: 'Document Preparation', zh: '文档准备' },
    [CaseStatusEnum.SUBMITTED]: { en: 'Submitted', zh: '已提交' },
    [CaseStatusEnum.PROCESSING]: { en: 'Processing', zh: '处理中' },
    [CaseStatusEnum.APPROVED]: { en: 'Approved', zh: '已批准' },
    [CaseStatusEnum.REJECTED]: { en: 'Rejected', zh: '已拒绝' },
    [CaseStatusEnum.CLOSED]: { en: 'Closed', zh: '已关闭' }
  },

  TaskType: {
    [TaskTypeEnum.CONSULTATION]: { en: 'Consultation', zh: '咨询' },
    [TaskTypeEnum.DOCUMENT_COLLECTION]: { en: 'Document Collection', zh: '文档收集' },
    [TaskTypeEnum.DOCUMENT_REVIEW]: { en: 'Document Review', zh: '文档审查' },
    [TaskTypeEnum.FORM_PREPARATION]: { en: 'Form Preparation', zh: '表格准备' },
    [TaskTypeEnum.FORM_REVIEW]: { en: 'Form Review', zh: '表格审查' },
    [TaskTypeEnum.APPLICATION_SUBMISSION]: { en: 'Application Submission', zh: '申请提交' },
    [TaskTypeEnum.FOLLOW_UP]: { en: 'Follow Up', zh: '跟进' },
    [TaskTypeEnum.CLIENT_COMMUNICATION]: { en: 'Client Communication', zh: '客户沟通' },
    [TaskTypeEnum.QUALITY_CHECK]: { en: 'Quality Check', zh: '质量检查' },
    [TaskTypeEnum.FINAL_REVIEW]: { en: 'Final Review', zh: '最终审查' }
  },

  TaskStatus: {
    [TaskStatusEnum.PENDING]: { en: 'Pending', zh: '待处理' },
    [TaskStatusEnum.IN_PROGRESS]: { en: 'In Progress', zh: '进行中' },
    [TaskStatusEnum.COMPLETED]: { en: 'Completed', zh: '已完成' },
    [TaskStatusEnum.CANCELLED]: { en: 'Cancelled', zh: '已取消' }
  },

  Priority: {
    [PriorityEnum.LOW]: { en: 'Low', zh: '低' },
    [PriorityEnum.NORMAL]: { en: 'Normal', zh: '正常' },
    [PriorityEnum.HIGH]: { en: 'High', zh: '高' },
    [PriorityEnum.URGENT]: { en: 'Urgent', zh: '紧急' }
  }
} as const;

/**
 * 获取枚举值的本地化描述
 */
export function getEnumDescription<
  T extends keyof typeof EnumDescriptions
>(
  enumType: T,
  value: string,
  language: 'en' | 'zh' = 'zh'
): string {
  const descriptions = EnumDescriptions[enumType] as any;
  return descriptions[value]?.[language] || value;
}

/**
 * 枚举值集合获取器
 */
export class EnumCollections {
  static getUserRoles(): UserRole[] {
    return Object.values(UserRoleEnum);
  }

  static getUserStatuses(): UserStatus[] {
    return Object.values(UserStatusEnum);
  }

  static getCaseTypes(): CaseType[] {
    return Object.values(CaseTypeEnum);
  }

  static getCaseStatuses(): CaseStatus[] {
    return Object.values(CaseStatusEnum);
  }

  static getTaskTypes(): TaskType[] {
    return Object.values(TaskTypeEnum);
  }

  static getTaskStatuses(): TaskStatus[] {
    return Object.values(TaskStatusEnum);
  }

  static getPriorities(): Priority[] {
    return Object.values(PriorityEnum);
  }

  static getReviewTaskTypes(): ReviewTaskType[] {
    return Object.values(ReviewTaskTypeEnum);
  }

  static getReviewResults(): ReviewResult[] {
    return Object.values(ReviewResultEnum);
  }

  static getAnnotationTypes(): AnnotationType[] {
    return Object.values(AnnotationTypeEnum);
  }

  static getAnnotationSeverities(): AnnotationSeverity[] {
    return Object.values(AnnotationSeverityEnum);
  }

  static getAnnotationStatuses(): AnnotationStatus[] {
    return Object.values(AnnotationStatusEnum);
  }

  static getAccessLevels(): AccessLevel[] {
    return Object.values(AccessLevelEnum);
  }

  static getPreferredLanguages(): PreferredLanguage[] {
    return Object.values(PreferredLanguageEnum);
  }
}

/**
 * 枚举转换映射表（用于批量转换）
 */
export const ENUM_CONVERTERS = {
  userRole: EnumConverter.convertUserRole,
  userStatus: EnumConverter.convertUserStatus,
  caseType: EnumConverter.convertCaseType,
  caseStatus: EnumConverter.convertCaseStatus,
  taskType: EnumConverter.convertTaskType,
  taskStatus: EnumConverter.convertTaskStatus,
  priority: EnumConverter.convertPriority,
  preferredLanguage: EnumConverter.convertPreferredLanguage,
  reviewTaskType: EnumConverter.convertReviewTaskType,
  reviewResult: EnumConverter.convertReviewResult,
  annotationType: EnumConverter.convertAnnotationType,
  annotationStatus: EnumConverter.convertAnnotationStatus,
  accessLevel: EnumConverter.convertAccessLevel
} as const;

/**
 * 使用示例:
 * 
 * ```typescript
 * // 1. 使用枚举常量
 * const role = UserRoleEnum.CONSULTANT;
 * const status = CaseStatusEnum.PROCESSING;
 * 
 * // 2. 类型安全的枚举转换
 * const safeRole = EnumConverter.convertUserRole('unknown'); // 返回 'customer'
 * const safeStatus = EnumConverter.convertCaseStatus('invalid'); // 返回 'consultation'
 * 
 * // 3. 枚举值验证
 * const isValid = EnumValidator.isValidEnumValue(UserRoleEnum, 'consultant'); // true
 * 
 * // 4. 获取所有枚举值
 * const allRoles = EnumCollections.getUserRoles();
 * 
 * // 5. 本地化描述
 * const description = getEnumDescription('CaseType', 'study_permit', 'zh'); // '学习许可'
 * 
 * // 6. 批量转换
 * const converter = ENUM_CONVERTERS.userRole;
 * const convertedRole = converter('admin'); // UserRole
 * ```
 */