// import { validate } from 'class-validator';
import * as DOMPurify from 'isomorphic-dompurify';
import validator from 'validator';
import { DataSource } from 'typeorm';
import { DatabaseConstraintValidator, TestDataValidationEnforcer } from './databaseConstraintValidator';

// 验证结果接口
export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  sanitizedData?: any;
}

// 自定义验证规则类型
export type ValidatorFunction = (value: any) => boolean | string;

// 字段验证配置
export interface FieldValidation {
  required?: boolean;
  type?: 'string' | 'number' | 'boolean' | 'date' | 'email' | 'phone' | 'passport';
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  pattern?: RegExp;
  custom?: ValidatorFunction;
  sanitize?: boolean;
  allowedValues?: any[];
}

// 案件数据验证规则
export const CASE_VALIDATION_RULES = {
  customer_id: {
    required: true,
    type: 'string' as const,
    pattern: /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/
  },
  case_type: {
    required: true,
    type: 'string' as const,
    allowedValues: ['study_permit', 'work_permit', 'pr_skilled', 'pr_experience', 'pr_family', 'citizenship']
  },
  assigned_consultant: {
    required: false,
    type: 'string' as const,
    pattern: /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/
  },
  assigned_processor: {
    required: false,
    type: 'string' as const,
    pattern: /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/
  },
  priority: {
    required: false,
    type: 'string' as const,
    allowedValues: ['low', 'normal', 'high', 'urgent']
  },
  deadline: {
    required: false,
    type: 'date' as const,
    custom: (value: string) => {
      const date = new Date(value);
      const now = new Date();
      return date > now || "Deadline must be in the future";
    }
  },
  notes: {
    required: false,
    type: 'string' as const,
    maxLength: 2000,
    sanitize: true
  }
};

// 客户数据验证规则
export const CUSTOMER_VALIDATION_RULES = {
  first_name: {
    required: true,
    type: 'string' as const,
    minLength: 1,
    maxLength: 100,
    pattern: /^[a-zA-Z\u4e00-\u9fff\u00C0-\u017F\s'-]+$/,
    sanitize: true
  },
  last_name: {
    required: true,
    type: 'string' as const,
    minLength: 1,
    maxLength: 100,
    pattern: /^[a-zA-Z\u4e00-\u9fff\u00C0-\u017F\s'-]+$/,
    sanitize: true
  },
  chinese_name: {
    required: false,
    type: 'string' as const,
    maxLength: 100,
    pattern: /^[\u4e00-\u9fff]+$/,
    sanitize: true
  },
  email: {
    required: true,
    type: 'email' as const,
    maxLength: 255
  },
  phone: {
    required: true,
    type: 'phone' as const,
    minLength: 10,
    maxLength: 15
  },
  wechat: {
    required: false,
    type: 'string' as const,
    maxLength: 100,
    pattern: /^[a-zA-Z0-9_-]+$/,
    sanitize: true
  },
  date_of_birth: {
    required: true,
    type: 'date' as const,
    custom: (value: string) => {
      const birthDate = new Date(value);
      const now = new Date();
      const age = now.getFullYear() - birthDate.getFullYear();
      return age >= 16 && age <= 120 || "Age must be between 16 and 120";
    }
  },
  passport_number: {
    required: true,
    type: 'passport' as const,
    minLength: 6,
    maxLength: 15,
    pattern: /^[A-Z0-9]+$/
  },
  current_address: {
    required: true,
    type: 'string' as const,
    minLength: 10,
    maxLength: 500,
    sanitize: true
  },
  preferred_language: {
    required: true,
    type: 'string' as const,
    allowedValues: ['zh-CN', 'zh-TW', 'en', 'fr']
  },
  source_channel: {
    required: false,
    type: 'string' as const,
    maxLength: 100,
    sanitize: true
  }
};

// 任务数据验证规则
export const TASK_VALIDATION_RULES = {
  case_id: {
    required: true,
    type: 'string' as const,
    pattern: /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/
  },
  assigned_to: {
    required: true,
    type: 'string' as const,
    pattern: /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/
  },
  task_type: {
    required: true,
    type: 'string' as const,
    maxLength: 100,
    sanitize: true
  },
  title: {
    required: true,
    type: 'string' as const,
    minLength: 1,
    maxLength: 255,
    sanitize: true
  },
  description: {
    required: false,
    type: 'string' as const,
    maxLength: 2000,
    sanitize: true
  },
  priority: {
    required: false,
    type: 'string' as const,
    allowedValues: ['low', 'normal', 'high', 'urgent']
  },
  due_date: {
    required: false,
    type: 'date' as const,
    custom: (value: string) => {
      const dueDate = new Date(value);
      const now = new Date();
      return dueDate >= now || "Due date cannot be in the past";
    }
  }
};

/**
 * 业务逻辑错误类
 */
export class BusinessLogicError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  
  constructor(message: string, code: string, statusCode: number = 422) {
    super(message);
    this.name = 'BusinessLogicError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * 数据验证器类
 */
export class DataValidator {
  
  /**
   * 验证数据
   */
  static validate(data: any, rules: Record<string, FieldValidation>): ValidationResult {
    const errors: string[] = [];
    const sanitizedData: any = {};
    
    // 验证必需字段
    for (const [field, rule] of Object.entries(rules)) {
      const value = data[field];
      
      // 检查必需字段
      if (rule.required && (value === undefined || value === null || value === '')) {
        errors.push(`${field} is required`);
        continue;
      }
      
      // 如果字段不存在且非必需，跳过验证
      if (value === undefined || value === null || value === '') {
        if (!rule.required) {
          sanitizedData[field] = value;
        }
        continue;
      }
      
      // 验证字段
      const fieldValidation = this.validateField(field, value, rule);
      if (!fieldValidation.isValid) {
        errors.push(...fieldValidation.errors);
      } else {
        sanitizedData[field] = fieldValidation.sanitizedValue;
      }
    }
    
    // 检查额外字段
    for (const field of Object.keys(data)) {
      if (!rules[field]) {
        errors.push(`Unknown field: ${field}`);
      }
    }
    
    return {
      isValid: errors.length === 0,
      errors,
      sanitizedData: errors.length === 0 ? sanitizedData : undefined
    };
  }
  
  /**
   * 验证单个字段
   */
  private static validateField(fieldName: string, value: any, rule: FieldValidation): {
    isValid: boolean;
    errors: string[];
    sanitizedValue: any;
  } {
    const errors: string[] = [];
    let sanitizedValue = value;
    
    // 数据清理
    if (rule.sanitize && typeof value === 'string') {
      sanitizedValue = this.sanitizeString(value);
    }
    
    // 类型验证
    if (rule.type) {
      const typeValidation = this.validateType(fieldName, sanitizedValue, rule.type);
      if (!typeValidation.isValid) {
        errors.push(...typeValidation.errors);
        return { isValid: false, errors, sanitizedValue };
      }
      sanitizedValue = typeValidation.convertedValue;
    }
    
    // 长度验证
    if (typeof sanitizedValue === 'string') {
      if (rule.minLength && sanitizedValue.length < rule.minLength) {
        errors.push(`${fieldName} must be at least ${rule.minLength} characters long`);
      }
      if (rule.maxLength && sanitizedValue.length > rule.maxLength) {
        errors.push(`${fieldName} must be no more than ${rule.maxLength} characters long`);
      }
    }
    
    // 数值验证
    if (typeof sanitizedValue === 'number') {
      if (rule.min !== undefined && sanitizedValue < rule.min) {
        errors.push(`${fieldName} must be at least ${rule.min}`);
      }
      if (rule.max !== undefined && sanitizedValue > rule.max) {
        errors.push(`${fieldName} must be no more than ${rule.max}`);
      }
    }
    
    // 正则验证
    if (rule.pattern && typeof sanitizedValue === 'string') {
      if (!rule.pattern.test(sanitizedValue)) {
        errors.push(`${fieldName} format is invalid`);
      }
    }
    
    // 允许值验证
    if (rule.allowedValues && !rule.allowedValues.includes(sanitizedValue)) {
      errors.push(`${fieldName} must be one of: ${rule.allowedValues.join(', ')}`);
    }
    
    // 自定义验证
    if (rule.custom) {
      const customResult = rule.custom(sanitizedValue);
      if (customResult !== true) {
        errors.push(typeof customResult === 'string' ? customResult : `${fieldName} is invalid`);
      }
    }
    
    return {
      isValid: errors.length === 0,
      errors,
      sanitizedValue
    };
  }
  
  /**
   * 类型验证
   */
  private static validateType(fieldName: string, value: any, type: string): {
    isValid: boolean;
    errors: string[];
    convertedValue: any;
  } {
    const errors: string[] = [];
    let convertedValue = value;
    
    switch (type) {
      case 'string':
        if (typeof value !== 'string') {
          errors.push(`${fieldName} must be a string`);
        }
        break;
        
      case 'number':
        if (typeof value === 'string') {
          convertedValue = parseFloat(value);
        }
        if (typeof convertedValue !== 'number' || isNaN(convertedValue)) {
          errors.push(`${fieldName} must be a valid number`);
        }
        break;
        
      case 'boolean':
        if (typeof value === 'string') {
          convertedValue = value.toLowerCase() === 'true';
        }
        if (typeof convertedValue !== 'boolean') {
          errors.push(`${fieldName} must be a boolean`);
        }
        break;
        
      case 'date':
        if (typeof value === 'string') {
          convertedValue = new Date(value);
        }
        if (!(convertedValue instanceof Date) || isNaN(convertedValue.getTime())) {
          errors.push(`${fieldName} must be a valid date`);
        }
        break;
        
      case 'email':
        if (typeof value !== 'string' || !validator.isEmail(value)) {
          errors.push(`${fieldName} must be a valid email address`);
        }
        break;
        
      case 'phone':
        if (typeof value !== 'string' || !this.isValidPhone(value)) {
          errors.push(`${fieldName} must be a valid phone number`);
        }
        break;
        
      case 'passport':
        if (typeof value !== 'string' || !this.isValidPassport(value)) {
          errors.push(`${fieldName} must be a valid passport number`);
        }
        break;
        
      default:
        errors.push(`Unknown validation type: ${type}`);
    }
    
    return {
      isValid: errors.length === 0,
      errors,
      convertedValue
    };
  }
  
  /**
   * 字符串清理
   */
  private static sanitizeString(value: string): string {
    // 移除XSS攻击代码
    let sanitized = DOMPurify.sanitize(value, { 
      ALLOWED_TAGS: [],
      ALLOWED_ATTR: []
    });
    
    // 修剪空白字符
    sanitized = sanitized.trim();
    
    // 标准化空白字符
    sanitized = sanitized.replace(/\s+/g, ' ');
    
    return sanitized;
  }
  
  /**
   * 验证电话号码
   */
  private static isValidPhone(phone: string): boolean {
    // 移除所有非数字字符
    const cleaned = phone.replace(/\D/g, '');
    
    // 检查长度和格式
    if (cleaned.length < 10 || cleaned.length > 15) {
      return false;
    }
    
    // 常见的电话号码格式 - 更宽松的验证
    const phonePatterns = [
      /^(\+?1[-.\s]?)?(\(?[0-9]{3}\)?[-.\s]?)?[0-9]{3}[-.\s]?[0-9]{4}$/,  // US format
      /^(\+?86[-.\s]?)?1[3-9][0-9][-.\s]?[0-9]{4}[-.\s]?[0-9]{4}$/,       // China format
      /^[0-9]{10,15}$/,                                                    // Pure digits
      /^(\+?[1-9][0-9]{0,3}[-.\s]?)?[0-9]{4,14}$/                         // International
    ];
    
    return phonePatterns.some(pattern => pattern.test(phone)) || /^[0-9]{10,15}$/.test(cleaned);
  }
  
  /**
   * 验证护照号码
   */
  private static isValidPassport(passport: string): boolean {
    // 护照号码通常包含字母和数字 - 更宽松的验证
    const cleanPassport = passport.replace(/[-\s]/g, '').toUpperCase();
    const passportPatterns = [
      /^[A-Z]{1,2}[0-9]{6,9}$/,    // Most common format (1-2 letters + 6-9 digits)
      /^[A-Z0-9]{6,15}$/,          // Mixed alphanumeric
      /^[0-9]{8,9}$/,              // All digits (some countries)
      /^[A-Z]{2,3}[0-9]{6,8}$/     // 2-3 letters + 6-8 digits
    ];
    
    return passportPatterns.some(pattern => pattern.test(cleanPassport));
  }
  
  /**
   * 验证案件数据
   */
  static validateCaseData(data: any): ValidationResult {
    return this.validate(data, CASE_VALIDATION_RULES);
  }
  
  /**
   * 验证客户数据
   */
  static validateCustomerData(data: any): ValidationResult {
    return this.validate(data, CUSTOMER_VALIDATION_RULES);
  }
  
  /**
   * 验证任务数据
   */
  static validateTaskData(data: any): ValidationResult {
    return this.validate(data, TASK_VALIDATION_RULES);
  }
  
  /**
   * 验证用户数据
   */
  static validateUserData(data: any): ValidationResult {
    const rules = {
      email: {
        required: true,
        type: 'email' as const,
        maxLength: 255
      },
      role: {
        required: true,
        type: 'string' as const,
        allowedValues: ['customer', 'consultant', 'document_processor', 'manager', 'admin']
      },
      status: {
        required: false,
        type: 'string' as const,
        allowedValues: ['active', 'inactive', 'pending']
      }
    };
    
    return this.validate(data, rules);
  }
  
  /**
   * 批量验证
   */
  static validateBatch(items: any[], rules: Record<string, FieldValidation>): {
    isValid: boolean;
    results: ValidationResult[];
    summary: {
      total: number;
      valid: number;
      invalid: number;
      errors: string[];
    };
  } {
    const results = items.map(item => this.validate(item, rules));
    const validCount = results.filter(r => r.isValid).length;
    const allErrors = results.flatMap(r => r.errors);
    
    return {
      isValid: results.every(r => r.isValid),
      results,
      summary: {
        total: items.length,
        valid: validCount,
        invalid: items.length - validCount,
        errors: allErrors
      }
    };
  }
  
  /**
   * 创建自定义验证器
   */
  static createValidator(rules: Record<string, FieldValidation>) {
    return (data: any) => this.validate(data, rules);
  }

  /**
   * 数据库约束验证（用于测试数据）
   */
  static async validateDatabaseConstraints(
    dataSource: DataSource,
    tableName: string,
    data: Record<string, any>,
    options: {
      skipForeignKeyCheck?: boolean;
      strictMode?: boolean;
      checkCircularReferences?: boolean;
    } = {}
  ) {
    const validator = new DatabaseConstraintValidator(dataSource);
    return await validator.validateEntityConstraints(tableName, data, options);
  }

  /**
   * 测试数据外键引用完整性验证
   */
  static async validateTestDataForeignKeys(
    dataSource: DataSource,
    testDataSet: {
      tableName: string;
      data: Record<string, any>[];
    }[]
  ) {
    const enforcer = new TestDataValidationEnforcer(dataSource);
    return await enforcer.validateTestDataSet(testDataSet.map(item => ({...item})));
  }

  /**
   * 组合验证：应用级别 + 数据库级别约束
   */
  static async validateWithDatabaseConstraints(
    dataSource: DataSource,
    tableName: string,
    data: any,
    applicationRules: Record<string, FieldValidation>,
    options: {
      skipForeignKeyCheck?: boolean;
      strictMode?: boolean;
    } = {}
  ): Promise<{
    isValid: boolean;
    applicationValidation: ValidationResult;
    databaseValidation: any;
    combinedErrors: string[];
  }> {
    // 1. 应用级验证
    const appValidation = this.validate(data, applicationRules);
    
    // 2. 数据库约束验证
    const dbValidation = await this.validateDatabaseConstraints(
      dataSource, tableName, data, options
    );
    
    // 3. 合并结果
    const combinedErrors = [...appValidation.errors, ...dbValidation.errors];
    
    return {
      isValid: appValidation.isValid && dbValidation.isValid,
      applicationValidation: appValidation,
      databaseValidation: dbValidation,
      combinedErrors
    };
  }

  /**
   * 验证案件存在性和状态（与EntityManager兼容）
   */
  static async validateCaseExists(
    manager: any, 
    caseId: string
  ): Promise<any> {
    const caseEntity = await manager.findOne('Case', {
      where: { id: caseId },
      relations: ['customer', 'assignedConsultant']
    });
    
    if (!caseEntity) {
      throw new BusinessLogicError('案件不存在', 'CASE_NOT_FOUND');
    }
    
    if (caseEntity.status === 'closed') {
      throw new BusinessLogicError('已关闭的案件无法进行操作', 'CASE_CLOSED');
    }
    
    return caseEntity;
  }

  /**
   * 验证用户存在性和角色（与EntityManager兼容）
   */
  static async validateUserExists(
    manager: any,
    userId: string,
    requiredRole?: string
  ): Promise<any> {
    const user = await manager.findOne('User', {
      where: { id: userId }
    });
    
    if (!user) {
      throw new BusinessLogicError('指定的用户不存在', 'USER_NOT_FOUND');
    }

    if (user.status !== 'active') {
      throw new BusinessLogicError('用户账户已停用', 'USER_INACTIVE');
    }

    if (requiredRole && user.role !== requiredRole) {
      throw new BusinessLogicError(`用户角色不符合要求，需要: ${requiredRole}，实际: ${user.role}`, 'INVALID_USER_ROLE');
    }
    
    return user;
  }

  /**
   * 验证任务分配兼容性
   */
  static validateTaskAssignmentCompatibility(
    userRole: string,
    taskType: string
  ): boolean {
    const roleTaskMapping: { [key: string]: string[] } = {
      'consultation': ['consultant'],
      'document_collection': ['consultant', 'document_processor'],
      'document_review': ['document_processor'],
      'form_preparation': ['document_processor'],
      'form_review': ['document_processor', 'manager'],
      'application_submission': ['document_processor'],
      'follow_up': ['consultant'],
      'client_communication': ['consultant'],
      'quality_check': ['manager'],
      'final_review': ['manager']
    };

    const allowedRoles = roleTaskMapping[taskType] || ['consultant', 'document_processor'];
    return allowedRoles.includes(userRole);
  }

  /**
   * 验证案件状态转换的有效性
   */
  static validateCaseStatusTransition(
    currentStatus: string,
    newStatus: string
  ): boolean {
    const validTransitions: { [key: string]: string[] } = {
      'consultation': ['document_preparation', 'closed'],
      'document_preparation': ['submitted', 'consultation', 'closed'],
      'submitted': ['processing', 'document_preparation', 'closed'],
      'processing': ['approved', 'rejected', 'document_preparation'],
      'approved': ['closed'],
      'rejected': ['document_preparation', 'closed'],
      'closed': [] // 关闭状态不能转换到其他状态
    };
    
    return (validTransitions[currentStatus] || []).includes(newStatus);
  }
}

/**
 * SQL注入防护
 */
export class SQLInjectionProtector {
  
  // 危险的SQL关键词 - 加强安全检测
  private static readonly DANGEROUS_KEYWORDS = [
    'DROP TABLE', 'DROP DATABASE', 'DELETE FROM', 'INSERT INTO',
    'TRUNCATE', 'EXEC ', 'EXECUTE ', 'xp_cmdshell', 'sp_executesql',
    'UNION SELECT', 'OR 1=1', 'OR 1 = 1', "OR '1'='1", 'OR "1"="1',
    '; DROP', '; DELETE', '; INSERT', '; UPDATE', 'ALTER TABLE',
    'CREATE USER', 'GRANT ALL', 'LOAD_FILE', 'INTO OUTFILE', 'INTO DUMPFILE',
    'BENCHMARK(', 'SLEEP(', 'WAITFOR DELAY', 'pg_sleep', 'dbms_lock.sleep'
  ];
  
  /**
   * 检测SQL注入攻击
   */
  static detectSQLInjection(input: string): boolean {
    if (!input || typeof input !== 'string') {
      return false;
    }
    
    const upperInput = input.toUpperCase();
    
    // 检查危险关键词
    for (const keyword of this.DANGEROUS_KEYWORDS) {
      if (upperInput.includes(keyword)) {
        return true;
      }
    }
    
    // 检查常见的注入模式 - 加强检测
    const injectionPatterns = [
      /(\w+\s*=\s*\w+\s*or\s*\w+\s*=\s*\w+)/i,  // x=x or y=y
      /(\w+\s*=\s*\d+\s*or\s*\d+\s*=\s*\d+)/i,  // x=1 or 1=1
      /(union\s+(all\s+)?select)/i,              // union select / union all select
      /(\d+;\s*(drop|delete|insert|update|alter))/i, // ; dangerous commands
      /(\/\*.*?\*\/)/,                           // /* comment */
      /(-{2,})/,                                 // -- comment
      /(exec\s*\()/i,                           // exec(
      /(';\s*(exec|drop|delete|insert|update))/i, // '; dangerous commands
      /(0x[0-9a-f]+)/i,                         // hex encoding
      /(\b(char|ascii|substring)\s*\()/i,       // string functions
      /(\|\|.*['"])/i,                          // concatenation attacks
      /(having\s+\d+\s*=\s*\d+)/i,             // having clause attacks
      /(waitfor\s+delay\s+['"])/i,              // time-based attacks
      /(convert\s*\(\s*int)/i,                  // conversion attacks
      /(\s+(and|or)\s+[\w\s]*\s*=\s*[\w\s]*\s*--)/i // comment-based bypasses
    ];
    
    for (const pattern of injectionPatterns) {
      if (pattern.test(input)) {
        return true;
      }
    }
    
    return false;
  }
  
  /**
   * 清理可能的SQL注入
   */
  static sanitizeSQL(input: string): string {
    if (!input || typeof input !== 'string') {
      return input;
    }
    
    let sanitized = input;
    
    // 移除危险字符
    sanitized = sanitized.replace(/['"`;\\]/g, '');
    
    // 移除注释
    sanitized = sanitized.replace(/\/\*[\s\S]*?\*\//g, '');
    sanitized = sanitized.replace(/--.*$/gm, '');
    
    // 移除多余的空白
    sanitized = sanitized.replace(/\s+/g, ' ').trim();
    
    return sanitized;
  }
}

/**
 * XSS防护
 */
export class XSSProtector {
  
  /**
   * 清理XSS攻击代码
   */
  static sanitize(input: string, options: {
    allowTags?: string[];
    allowAttributes?: string[];
    strict?: boolean;
  } = {}): string {
    if (!input || typeof input !== 'string') {
      return input;
    }
    
    const {
      allowTags = [],
      allowAttributes = [],
      strict = true
    } = options;
    
    return DOMPurify.sanitize(input, {
      ALLOWED_TAGS: strict ? [] : allowTags,
      ALLOWED_ATTR: strict ? [] : allowAttributes,
      FORBID_ATTR: ['onclick', 'onload', 'onerror', 'onmouseover', 'onfocus', 'onblur'],
      FORBID_TAGS: ['script', 'object', 'embed', 'form', 'input', 'button'],
      USE_PROFILES: { html: false }
    });
  }
  
  /**
   * 检测XSS攻击
   */
  static detectXSS(input: string): boolean {
    if (!input || typeof input !== 'string') {
      return false;
    }
    
    const xssPatterns = [
      /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
      /<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi,
      /javascript:/gi,
      /vbscript:/gi,
      /data:\s*text\/html/gi,
      /on\w+\s*=/gi,                           // 所有事件处理器
      /onload\s*=/gi,
      /onerror\s*=/gi,
      /onclick\s*=/gi,
      /onmouseover\s*=/gi,
      /onkeydown\s*=/gi,
      /onkeyup\s*=/gi,
      /onfocus\s*=/gi,
      /onblur\s*=/gi,
      /onsubmit\s*=/gi,
      /<embed\b/gi,
      /<object\b/gi,
      /<applet\b/gi,
      /<meta\b.*http-equiv/gi,
      /expression\s*\(/gi,
      /url\s*\(\s*javascript:/gi,
      /@import\s+.*javascript:/gi,
      /style\s*=.*javascript:/gi,
      /style\s*=.*expression\s*\(/gi,
      /<link\b.*javascript:/gi,
      /src\s*=\s*['"]\s*javascript:/gi,
      /href\s*=\s*['"]\s*javascript:/gi
    ];
    
    for (const pattern of xssPatterns) {
      if (pattern.test(input)) {
        return true;
      }
    }
    
    return false;
  }
}

/**
 * 安全增强工具类
 */
export class SecurityEnhancer {
  /**
   * 检查IP是否在允许列表中
   */
  static isAllowedIP(ip: string, allowedIPs: string[] = []): boolean {
    if (allowedIPs.length === 0) return true; // 如果没有限制，允许所有IP
    
    return allowedIPs.some(allowedIP => {
      if (allowedIP.includes('/')) {
        // CIDR 格式支持
        return this.isIPInCIDR(ip, allowedIP);
      }
      return ip === allowedIP;
    });
  }
  
  /**
   * 检查IP是否在CIDR范围内
   */
  private static isIPInCIDR(ip: string, cidr: string): boolean {
    try {
      const [range, bits = 32] = cidr.split('/');
      const mask = ~(2 ** (32 - +bits) - 1);
      const ipNum = this.ip2num(ip);
      const rangeNum = this.ip2num(range);
      return (ipNum & mask) === (rangeNum & mask);
    } catch {
      return false;
    }
  }
  
  /**
   * IP地址转数字
   */
  private static ip2num(ip: string): number {
    return ip.split('.').reduce((acc, octet) => (acc << 8) + parseInt(octet, 10), 0) >>> 0;
  }
  
  /**
   * 检测可疑的用户代理
   */
  static isSuspiciousUserAgent(userAgent: string): boolean {
    const suspiciousPatterns = [
      /curl/i,
      /wget/i,
      /scanner/i,
      /bot/i,
      /crawler/i,
      /spider/i,
      /scraper/i,
      /hack/i,
      /attack/i,
      /injection/i,
      /<script/i,
      /null/i,
      /^$/,
    ];
    
    return suspiciousPatterns.some(pattern => pattern.test(userAgent || ''));
  }
}

/**
 * 通用输入清理器
 */
export class InputSanitizer {
  
  /**
   * 全面清理输入
   */
  static sanitize(input: any, options: {
    xssProtection?: boolean;
    sqlProtection?: boolean;
    trimWhitespace?: boolean;
    removeControlChars?: boolean;
    maxLength?: number;
  } = {}): any {
    const {
      xssProtection = true,
      sqlProtection = true,
      trimWhitespace = true,
      removeControlChars = true,
      maxLength
    } = options;
    
    if (typeof input !== 'string') {
      return input;
    }
    
    let sanitized = input;
    
    // XSS防护
    if (xssProtection) {
      sanitized = XSSProtector.sanitize(sanitized);
    }
    
    // SQL注入防护
    if (sqlProtection) {
      sanitized = SQLInjectionProtector.sanitizeSQL(sanitized);
    }
    
    // 移除控制字符
    if (removeControlChars) {
      // eslint-disable-next-line no-control-regex
      sanitized = sanitized.replace(/[\x00-\x1f\x7f-\x9f]/g, '');
    }
    
    // 修剪空白
    if (trimWhitespace) {
      sanitized = sanitized.trim();
    }
    
    // 长度限制
    if (maxLength && sanitized.length > maxLength) {
      sanitized = sanitized.substring(0, maxLength);
    }
    
    return sanitized;
  }
  
  /**
   * 深度清理对象
   */
  static sanitizeObject(obj: any, options?: any): any {
    if (typeof obj !== 'object' || obj === null) {
      return this.sanitize(obj, options);
    }
    
    if (Array.isArray(obj)) {
      return obj.map(item => this.sanitizeObject(item, options));
    }
    
    const sanitizedObj: any = {};
    for (const [key, value] of Object.entries(obj)) {
      const sanitizedKey = this.sanitize(key, options);
      sanitizedObj[sanitizedKey] = this.sanitizeObject(value, options);
    }
    
    return sanitizedObj;
  }
}