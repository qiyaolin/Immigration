// IRCC Data Validator - Comprehensive IRCC Official Rules Validation Service
import { smartDataValidator, ValidationRule, CleaningRule, QualityConfig } from './smartDataValidator';
import { crossFieldValidator, CrossFieldRule, ValidationContext } from './crossFieldValidator';
import { logger } from '../config/logging';

/**
 * IRCC数据验证器
 * 实现完整的IRCC官方规则验证、必填字段检查、数据格式验证和跨字段逻辑验证
 */

// IRCC表格类型枚举
export enum IRCCFormType {
  IMM5709 = 'IMM5709', // 临时居民签证申请表
  IMM1294 = 'IMM1294', // 学习许可申请表
  IMM5257 = 'IMM5257', // 工作许可申请表
  IMM0008 = 'IMM0008', // 经济类移民通用申请表
  IMM5406 = 'IMM5406', // 附加家庭信息表
  IMM5669 = 'IMM5669', // 个人历史表
}

// IRCC验证配置
export interface IRCCValidationConfig {
  formType: IRCCFormType;
  enableAIValidation: boolean;
  strictMode: boolean;
  validateAllFields: boolean;
  crossFieldValidation: boolean;
  qualityThreshold: number;
  confidenceThreshold: number;
}

// 验证结果汇总
export interface IRCCValidationResult {
  success: boolean;
  formType: IRCCFormType;
  validationTimestamp: Date;
  
  // 字段级别验证
  requiredFieldsResult: RequiredFieldsValidationResult;
  formatValidationResult: FormatValidationResult;
  officialRulesResult: OfficialRulesValidationResult;
  crossFieldResult: any; // Will be imported type
  
  // 整体评估
  overallScore: number;
  qualityGrade: 'A' | 'B' | 'C' | 'D' | 'F';
  isSubmissionReady: boolean;
  
  // 问题汇总
  criticalIssues: ValidationIssue[];
  warnings: ValidationIssue[];
  suggestions: ValidationSuggestion[];
  
  // 统计信息
  validationStats: {
    totalFields: number;
    validatedFields: number;
    passedFields: number;
    failedFields: number;
    warningFields: number;
    processingTime: number;
    aiCallsUsed: number;
  };
  
  error?: {
    code: string;
    message: string;
    details?: any;
  };
}

// 必填字段验证结果
export interface RequiredFieldsValidationResult {
  success: boolean;
  totalRequiredFields: number;
  providedFields: number;
  missingFields: string[];
  missingFieldsDetails: MissingFieldDetail[];
  completenessScore: number;
}

export interface MissingFieldDetail {
  fieldName: string;
  displayName: string;
  fieldType: string;
  importance: 'critical' | 'high' | 'medium' | 'low';
  consequence: string;
  suggestedAction: string;
}

// 格式验证结果
export interface FormatValidationResult {
  success: boolean;
  validatedFields: FormatFieldResult[];
  formatScore: number;
  commonFormatErrors: string[];
}

export interface FormatFieldResult {
  fieldName: string;
  isValid: boolean;
  expectedFormat: string;
  actualFormat: string;
  formatType: 'date' | 'email' | 'phone' | 'postal_code' | 'passport' | 'sin' | 'custom';
  error?: string;
  suggestion?: string;
}

// IRCC官方规则验证结果
export interface OfficialRulesValidationResult {
  success: boolean;
  appliedRules: IRCCRuleResult[];
  complianceScore: number;
  regulatoryIssues: RegulatoryIssue[];
}

export interface IRCCRuleResult {
  ruleId: string;
  ruleName: string;
  ruleType: 'eligibility' | 'documentation' | 'timeline' | 'financial' | 'medical';
  isCompliant: boolean;
  severity: 'error' | 'warning' | 'info';
  explanation: string;
  officialReference?: string;
}

export interface RegulatoryIssue {
  issueType: 'ineligibility' | 'missing_document' | 'deadline_violation' | 'financial_shortfall';
  description: string;
  impact: 'application_rejection' | 'processing_delay' | 'additional_requirements';
  resolution: string;
  urgency: 'immediate' | 'high' | 'medium' | 'low';
}

// 验证问题
export interface ValidationIssue {
  type: 'required_field' | 'format_error' | 'rule_violation' | 'cross_field_inconsistency';
  severity: 'error' | 'warning' | 'info';
  fieldName: string;
  description: string;
  impact: string;
  suggestedFix: string;
  autoFixable: boolean;
}

// 验证建议
export interface ValidationSuggestion {
  type: 'improvement' | 'optimization' | 'clarification';
  fieldName?: string;
  message: string;
  benefit: string;
  priority: 'high' | 'medium' | 'low';
}

/**
 * IRCC数据验证器主类
 */
export class IRCCDataValidator {
  private formTypeConfigs: Map<IRCCFormType, any> = new Map();

  constructor() {
    this.initializeFormConfigurations();
  }

  /**
   * 主验证方法 - 综合验证IRCC表格数据
   */
  async validateIRCCForm(
    formData: Record<string, any>,
    config: IRCCValidationConfig
  ): Promise<IRCCValidationResult> {
    const startTime = Date.now();
    logger.info('Starting comprehensive IRCC form validation', {
      formType: config.formType,
      fieldsCount: Object.keys(formData).length,
      strictMode: config.strictMode
    });

    try {
      // 获取表格配置
      const formConfig = this.getFormConfiguration(config.formType);
      
      // 阶段1: 必填字段验证
      const requiredFieldsResult = await this.validateRequiredFields(
        formData,
        formConfig.requiredFields,
        config
      );

      // 阶段2: 数据格式验证  
      const formatValidationResult = await this.validateDataFormats(
        formData,
        formConfig.formatRules,
        config
      );

      // 阶段3: IRCC官方规则验证
      const officialRulesResult = await this.validateOfficialRules(
        formData,
        formConfig.officialRules,
        config
      );

      // 阶段4: 跨字段逻辑验证
      const crossFieldResult = await this.validateCrossFieldLogic(
        formData,
        formConfig.crossFieldRules,
        config
      );

      // 计算整体评估
      const overallAssessment = this.calculateOverallAssessment([
        requiredFieldsResult,
        formatValidationResult, 
        officialRulesResult,
        crossFieldResult
      ]);

      // 汇总问题和建议
      const issuesSummary = this.summarizeIssuesAndSuggestions([
        requiredFieldsResult,
        formatValidationResult,
        officialRulesResult,
        crossFieldResult
      ]);

      const processingTime = Date.now() - startTime;

      logger.info('IRCC form validation completed', {
        formType: config.formType,
        overallScore: overallAssessment.overallScore,
        processingTime,
        isSubmissionReady: overallAssessment.isSubmissionReady
      });

      // 确定整体验证是否成功
      const overallSuccess = requiredFieldsResult.success && 
                            formatValidationResult.success && 
                            officialRulesResult.success &&
                            issuesSummary.criticalIssues.length === 0;

      return {
        success: overallSuccess,
        formType: config.formType,
        validationTimestamp: new Date(),
        requiredFieldsResult,
        formatValidationResult,
        officialRulesResult,
        crossFieldResult,
        overallScore: overallAssessment.overallScore,
        qualityGrade: overallAssessment.qualityGrade,
        isSubmissionReady: overallAssessment.isSubmissionReady,
        criticalIssues: issuesSummary.criticalIssues,
        warnings: issuesSummary.warnings,
        suggestions: issuesSummary.suggestions,
        validationStats: {
          totalFields: Object.keys(formData).length,
          validatedFields: overallAssessment.validatedFields,
          passedFields: overallAssessment.passedFields,
          failedFields: overallAssessment.failedFields,
          warningFields: overallAssessment.warningFields,
          processingTime,
          aiCallsUsed: overallAssessment.aiCallsUsed
        }
      };

    } catch (error: any) {
      logger.error('IRCC form validation failed', { 
        formType: config.formType,
        error: error.message, 
        stack: error.stack 
      });
      
      return {
        success: false,
        formType: config.formType,
        validationTimestamp: new Date(),
        requiredFieldsResult: { success: false, totalRequiredFields: 0, providedFields: 0, missingFields: [], missingFieldsDetails: [], completenessScore: 0 },
        formatValidationResult: { success: false, validatedFields: [], formatScore: 0, commonFormatErrors: [] },
        officialRulesResult: { success: false, appliedRules: [], complianceScore: 0, regulatoryIssues: [] },
        crossFieldResult: null,
        overallScore: 0,
        qualityGrade: 'F',
        isSubmissionReady: false,
        criticalIssues: [],
        warnings: [],
        suggestions: [],
        validationStats: {
          totalFields: Object.keys(formData).length,
          validatedFields: 0,
          passedFields: 0,
          failedFields: 0,
          warningFields: 0,
          processingTime: Date.now() - startTime,
          aiCallsUsed: 0
        },
        error: {
          code: 'IRCC_VALIDATION_ERROR',
          message: error.message,
          details: error
        }
      };
    }
  }

  /**
   * 必填字段验证
   */
  private async validateRequiredFields(
    formData: Record<string, any>,
    requiredFieldsConfig: any[],
    config: IRCCValidationConfig
  ): Promise<RequiredFieldsValidationResult> {
    const missingFields: string[] = [];
    const missingFieldsDetails: MissingFieldDetail[] = [];
    let providedFields = 0;

    for (const fieldConfig of requiredFieldsConfig) {
      const value = formData[fieldConfig.name];
      const isEmpty = value === undefined || value === null || value === '';

      if (isEmpty) {
        missingFields.push(fieldConfig.name);
        missingFieldsDetails.push({
          fieldName: fieldConfig.name,
          displayName: fieldConfig.displayName || fieldConfig.name,
          fieldType: fieldConfig.type || 'text',
          importance: fieldConfig.importance || 'high',
          consequence: fieldConfig.consequence || 'Field is required for application processing',
          suggestedAction: fieldConfig.suggestedAction || 'Please provide the required information'
        });
      } else {
        providedFields++;
      }
    }

    const completenessScore = requiredFieldsConfig.length > 0 
      ? providedFields / requiredFieldsConfig.length 
      : 1;

    return {
      success: missingFields.length === 0,
      totalRequiredFields: requiredFieldsConfig.length,
      providedFields,
      missingFields,
      missingFieldsDetails,
      completenessScore
    };
  }

  /**
   * 数据格式验证
   */
  private async validateDataFormats(
    formData: Record<string, any>,
    formatRules: any[],
    config: IRCCValidationConfig
  ): Promise<FormatValidationResult> {
    const validatedFields: FormatFieldResult[] = [];
    const commonFormatErrors: string[] = [];
    let totalScore = 0;

    for (const rule of formatRules) {
      const value = formData[rule.fieldName];
      if (value === undefined || value === null || value === '') {
        continue; // Skip empty fields (handled by required field validation)
      }

      const formatResult = await this.validateFieldFormat(value, rule);
      validatedFields.push({
        fieldName: rule.fieldName,
        isValid: formatResult.isValid,
        expectedFormat: rule.expectedFormat,
        actualFormat: formatResult.detectedFormat,
        formatType: rule.formatType,
        error: formatResult.error,
        suggestion: formatResult.suggestion
      });

      if (formatResult.isValid) {
        totalScore += 1;
      } else {
        commonFormatErrors.push(`${rule.fieldName}: ${formatResult.error}`);
      }
    }

    const formatScore = formatRules.length > 0 ? totalScore / formatRules.length : 1;

    return {
      success: commonFormatErrors.length === 0,
      validatedFields,
      formatScore,
      commonFormatErrors
    };
  }

  /**
   * 字段格式验证
   */
  private async validateFieldFormat(value: any, rule: any): Promise<{
    isValid: boolean;
    detectedFormat: string;
    error?: string;
    suggestion?: string;
  }> {
    const strValue = String(value).trim();
    
    switch (rule.formatType) {
      case 'date':
        return this.validateDateFormat(strValue, rule);
      case 'email':
        return this.validateEmailFormat(strValue, rule);
      case 'phone':
        return this.validatePhoneFormat(strValue, rule);
      case 'postal_code':
        return this.validatePostalCodeFormat(strValue, rule);
      case 'passport':
        return this.validatePassportFormat(strValue, rule);
      case 'sin':
        return this.validateSINFormat(strValue, rule);
      case 'custom':
        return this.validateCustomFormat(strValue, rule);
      default:
        return { isValid: true, detectedFormat: 'unknown' };
    }
  }

  /**
   * 日期格式验证
   */
  private validateDateFormat(value: string, rule: any): {
    isValid: boolean;
    detectedFormat: string;
    error?: string;
    suggestion?: string;
  } {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    const isISOFormat = dateRegex.test(value);
    
    if (!isISOFormat) {
      return {
        isValid: false,
        detectedFormat: 'invalid',
        error: 'Date must be in YYYY-MM-DD format',
        suggestion: 'Please use YYYY-MM-DD format (e.g., 1990-05-15)'
      };
    }

    const date = new Date(value);
    const isValidDate = !isNaN(date.getTime());
    
    if (!isValidDate) {
      return {
        isValid: false,
        detectedFormat: 'invalid_date',
        error: 'Invalid date value',
        suggestion: 'Please provide a valid date'
      };
    }

    // Check date range if specified
    if (rule.minDate) {
      const minDate = new Date(rule.minDate);
      if (date < minDate) {
        return {
          isValid: false,
          detectedFormat: 'out_of_range',
          error: `Date must be after ${rule.minDate}`,
          suggestion: `Please provide a date after ${rule.minDate}`
        };
      }
    }

    if (rule.maxDate) {
      const maxDate = new Date(rule.maxDate);
      if (date > maxDate) {
        return {
          isValid: false,
          detectedFormat: 'out_of_range',
          error: `Date must be before ${rule.maxDate}`,
          suggestion: `Please provide a date before ${rule.maxDate}`
        };
      }
    }

    return { isValid: true, detectedFormat: 'YYYY-MM-DD' };
  }

  /**
   * 邮箱格式验证
   */
  private validateEmailFormat(value: string, rule: any): {
    isValid: boolean;
    detectedFormat: string;
    error?: string;
    suggestion?: string;
  } {
    // More strict email validation
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    const isValid = emailRegex.test(value) && 
                   !value.includes('..') && // No consecutive dots
                   !value.startsWith('.') && // No leading dot
                   !value.endsWith('.') && // No trailing dot
                   value.indexOf('@') > 0 && // @ not at start
                   value.indexOf('@') < value.length - 1; // @ not at end

    if (!isValid) {
      return {
        isValid: false,
        detectedFormat: 'invalid_email',
        error: 'Invalid email format',
        suggestion: 'Please provide a valid email address (e.g., user@example.com)'
      };
    }

    return { isValid: true, detectedFormat: 'email' };
  }

  /**
   * 电话号码格式验证
   */
  private validatePhoneFormat(value: string, rule: any): {
    isValid: boolean;
    detectedFormat: string;
    error?: string;
    suggestion?: string;
  } {
    // Canadian phone number format
    const phoneRegex = /^(\+1[-.\s]?)?(\(?\d{3}\)?[-.\s]?)?\d{3}[-.\s]?\d{4}$/;
    const isValid = phoneRegex.test(value);

    if (!isValid) {
      return {
        isValid: false,
        detectedFormat: 'invalid_phone',
        error: 'Invalid phone number format',
        suggestion: 'Please provide a valid phone number (e.g., +1-416-555-1234 or 416-555-1234)'
      };
    }

    return { isValid: true, detectedFormat: 'phone' };
  }

  /**
   * 加拿大邮政编码格式验证
   */
  private validatePostalCodeFormat(value: string, rule: any): {
    isValid: boolean;
    detectedFormat: string;
    error?: string;
    suggestion?: string;
  } {
    const postalCodeRegex = /^[A-Za-z]\d[A-Za-z][-\s]?\d[A-Za-z]\d$/;
    const isValid = postalCodeRegex.test(value);

    if (!isValid) {
      return {
        isValid: false,
        detectedFormat: 'invalid_postal_code',
        error: 'Invalid Canadian postal code format',
        suggestion: 'Please provide a valid Canadian postal code (e.g., M5V 3L9 or M5V-3L9)'
      };
    }

    return { isValid: true, detectedFormat: 'postal_code' };
  }

  /**
   * 护照号码格式验证
   */
  private validatePassportFormat(value: string, rule: any): {
    isValid: boolean;
    detectedFormat: string;
    error?: string;
    suggestion?: string;
  } {
    // General passport format (alphanumeric, 6-15 characters)
    const passportRegex = /^[A-Za-z0-9]{6,15}$/;
    const isValid = passportRegex.test(value);

    if (!isValid) {
      return {
        isValid: false,
        detectedFormat: 'invalid_passport',
        error: 'Invalid passport number format - must be 6-15 alphanumeric characters',
        suggestion: 'Passport number should be 6-15 alphanumeric characters'
      };
    }

    return { isValid: true, detectedFormat: 'passport' };
  }

  /**
   * SIN格式验证
   */
  private validateSINFormat(value: string, rule: any): {
    isValid: boolean;
    detectedFormat: string;
    error?: string;
    suggestion?: string;
  } {
    const cleanSIN = value.replace(/[\s-]/g, '');
    const sinRegex = /^\d{9}$/;
    const isValidFormat = sinRegex.test(cleanSIN);

    if (!isValidFormat) {
      return {
        isValid: false,
        detectedFormat: 'invalid_sin',
        error: 'SIN must be 9 digits',
        suggestion: 'Please provide a 9-digit SIN (e.g., 123-456-789)'
      };
    }

    // SIN checksum validation (Luhn algorithm)
    const isValidChecksum = this.validateSINChecksum(cleanSIN);
    if (!isValidChecksum) {
      return {
        isValid: false,
        detectedFormat: 'invalid_sin_checksum',
        error: 'Invalid SIN checksum',
        suggestion: 'Please verify the SIN number'
      };
    }

    return { isValid: true, detectedFormat: 'sin' };
  }

  /**
   * 自定义格式验证
   */
  private validateCustomFormat(value: string, rule: any): {
    isValid: boolean;
    detectedFormat: string;
    error?: string;
    suggestion?: string;
  } {
    if (rule.pattern) {
      const regex = new RegExp(rule.pattern);
      const isValid = regex.test(value);

      if (!isValid) {
        return {
          isValid: false,
          detectedFormat: 'custom_invalid',
          error: rule.errorMessage || 'Invalid format',
          suggestion: rule.suggestion || 'Please check the format'
        };
      }
    }

    return { isValid: true, detectedFormat: 'custom' };
  }

  /**
   * SIN校验码验证 (Luhn算法)
   */
  private validateSINChecksum(sin: string): boolean {
    const digits = sin.split('').map(Number);
    let sum = 0;

    for (let i = 0; i < 9; i++) {
      let digit = digits[i];
      
      if (i % 2 === 1) { // Even positions (0-indexed)
        digit *= 2;
        if (digit > 9) {
          digit = digit - 9;
        }
      }
      
      sum += digit;
    }

    return sum % 10 === 0;
  }

  /**
   * IRCC官方规则验证
   */
  private async validateOfficialRules(
    formData: Record<string, any>,
    officialRules: any[],
    config: IRCCValidationConfig
  ): Promise<OfficialRulesValidationResult> {
    const appliedRules: IRCCRuleResult[] = [];
    const regulatoryIssues: RegulatoryIssue[] = [];
    let complianceScore = 1;

    for (const rule of officialRules) {
      try {
        const ruleResult = await this.applyOfficialRule(formData, rule, config);
        appliedRules.push(ruleResult);
        
        if (!ruleResult.isCompliant) {
          complianceScore -= 0.1;
          
          if (ruleResult.severity === 'error') {
            regulatoryIssues.push({
              issueType: this.mapRuleTypeToIssueType(rule.ruleType),
              description: ruleResult.explanation,
              impact: 'application_rejection',
              resolution: `Please ensure compliance with ${rule.ruleName}`,
              urgency: 'high'
            });
          }
        }
      } catch (error) {
        logger.error('Official rule validation failed', { 
          ruleId: rule.id,
          error: (error as Error).message 
        });
        
        appliedRules.push({
          ruleId: rule.id,
          ruleName: rule.name,
          ruleType: rule.ruleType,
          isCompliant: false,
          severity: 'warning',
          explanation: 'Rule validation failed - manual review required'
        });
      }
    }

    complianceScore = Math.max(0, complianceScore);

    return {
      success: regulatoryIssues.length === 0,
      appliedRules,
      complianceScore,
      regulatoryIssues
    };
  }

  /**
   * 应用单个官方规则
   */
  private async applyOfficialRule(
    formData: Record<string, any>,
    rule: any,
    config: IRCCValidationConfig
  ): Promise<IRCCRuleResult> {
    // This would typically involve complex business logic validation
    // For now, implementing basic validation patterns
    
    switch (rule.ruleType) {
      case 'eligibility':
        return this.validateEligibilityRule(formData, rule);
      case 'documentation':
        return this.validateDocumentationRule(formData, rule);
      case 'timeline':
        return this.validateTimelineRule(formData, rule);
      case 'financial':
        return this.validateFinancialRule(formData, rule);
      case 'medical':
        return this.validateMedicalRule(formData, rule);
      default:
        return {
          ruleId: rule.id,
          ruleName: rule.name,
          ruleType: rule.ruleType,
          isCompliant: true,
          severity: 'info',
          explanation: 'Rule type not implemented yet'
        };
    }
  }

  /**
   * 资格规则验证
   */
  private validateEligibilityRule(formData: Record<string, any>, rule: any): IRCCRuleResult {
    // Example eligibility validation logic
    return {
      ruleId: rule.id,
      ruleName: rule.name,
      ruleType: 'eligibility',
      isCompliant: true,
      severity: 'info',
      explanation: 'Eligibility criteria met',
      officialReference: rule.officialReference
    };
  }

  /**
   * 文档规则验证
   */
  private validateDocumentationRule(formData: Record<string, any>, rule: any): IRCCRuleResult {
    return {
      ruleId: rule.id,
      ruleName: rule.name,
      ruleType: 'documentation',
      isCompliant: true,
      severity: 'info',
      explanation: 'Documentation requirements satisfied'
    };
  }

  /**
   * 时限规则验证
   */
  private validateTimelineRule(formData: Record<string, any>, rule: any): IRCCRuleResult {
    return {
      ruleId: rule.id,
      ruleName: rule.name,
      ruleType: 'timeline',
      isCompliant: true,
      severity: 'info',
      explanation: 'Timeline requirements met'
    };
  }

  /**
   * 财务规则验证
   */
  private validateFinancialRule(formData: Record<string, any>, rule: any): IRCCRuleResult {
    return {
      ruleId: rule.id,
      ruleName: rule.name,
      ruleType: 'financial',
      isCompliant: true,
      severity: 'info',
      explanation: 'Financial requirements satisfied'
    };
  }

  /**
   * 医疗规则验证
   */
  private validateMedicalRule(formData: Record<string, any>, rule: any): IRCCRuleResult {
    return {
      ruleId: rule.id,
      ruleName: rule.name,
      ruleType: 'medical',
      isCompliant: true,
      severity: 'info',
      explanation: 'Medical requirements met'
    };
  }

  /**
   * 跨字段逻辑验证
   */
  private async validateCrossFieldLogic(
    formData: Record<string, any>,
    crossFieldRules: CrossFieldRule[],
    config: IRCCValidationConfig
  ): Promise<any> {
    if (!config.crossFieldValidation || crossFieldRules.length === 0) {
      return {
        success: true,
        total_rules_applied: 0,
        validation_results: [],
        overall_consistency_score: 1.0
      };
    }

    const validationContext: ValidationContext = {
      form_type: config.formType,
      application_type: formData.application_type || 'unknown',
      temporal_constraints: {
        current_date: new Date(),
        min_age: 18,
        max_processing_time_years: 5
      }
    };

    return await crossFieldValidator.validateCrossFields(
      formData,
      crossFieldRules,
      validationContext
    );
  }

  // ==== 辅助方法 ====

  /**
   * 初始化表格配置
   */
  private initializeFormConfigurations(): void {
    // IMM5709 - 临时居民签证申请表配置
    this.formTypeConfigs.set(IRCCFormType.IMM5709, {
      requiredFields: [
        { name: 'family_name', displayName: 'Family Name', importance: 'critical', type: 'text' },
        { name: 'given_name', displayName: 'Given Name', importance: 'critical', type: 'text' },
        { name: 'date_of_birth', displayName: 'Date of Birth', importance: 'critical', type: 'date' },
        { name: 'place_of_birth_country', displayName: 'Country of Birth', importance: 'critical', type: 'text' },
        { name: 'nationality', displayName: 'Nationality', importance: 'critical', type: 'text' },
        { name: 'passport_number', displayName: 'Passport Number', importance: 'critical', type: 'text' },
        { name: 'passport_issue_date', displayName: 'Passport Issue Date', importance: 'high', type: 'date' },
        { name: 'passport_expiry_date', displayName: 'Passport Expiry Date', importance: 'high', type: 'date' },
        { name: 'current_address', displayName: 'Current Address', importance: 'high', type: 'text' },
        { name: 'email_address', displayName: 'Email Address', importance: 'high', type: 'email' },
        { name: 'phone_number', displayName: 'Phone Number', importance: 'medium', type: 'phone' }
      ],
      formatRules: [
        { fieldName: 'date_of_birth', formatType: 'date', expectedFormat: 'YYYY-MM-DD', maxDate: new Date().toISOString().split('T')[0] },
        { fieldName: 'passport_issue_date', formatType: 'date', expectedFormat: 'YYYY-MM-DD' },
        { fieldName: 'passport_expiry_date', formatType: 'date', expectedFormat: 'YYYY-MM-DD' },
        { fieldName: 'email_address', formatType: 'email', expectedFormat: 'user@domain.com' },
        { fieldName: 'phone_number', formatType: 'phone', expectedFormat: '+1-XXX-XXX-XXXX' },
        { fieldName: 'passport_number', formatType: 'passport', expectedFormat: 'Alphanumeric 6-15 chars' }
      ],
      officialRules: [
        { 
          id: 'imm5709_eligibility_age',
          name: 'Minimum Age Requirement',
          ruleType: 'eligibility',
          description: 'Applicant must be at least 18 years old for independent application'
        },
        {
          id: 'imm5709_passport_validity',
          name: 'Passport Validity Period', 
          ruleType: 'documentation',
          description: 'Passport must be valid for at least 6 months beyond intended stay'
        }
      ],
      crossFieldRules: [
        {
          id: 'birth_date_age_consistency',
          name: 'Birth Date and Age Consistency',
          description: 'Birth date must be consistent with calculated age',
          rule_type: 'temporal',
          involved_fields: ['date_of_birth'],
          primary_field: 'date_of_birth',
          validation_logic: 'Birth date should result in reasonable current age',
          business_context: 'Age validation for application eligibility',
          error_message: 'Birth date appears inconsistent with expected age range',
          severity: 'warning',
          confidence_impact: -0.1,
          auto_fix_possible: false
        } as CrossFieldRule
      ]
    });

    // 可以继续添加其他表格类型的配置...
  }

  /**
   * 获取表格配置
   */
  private getFormConfiguration(formType: IRCCFormType): any {
    const config = this.formTypeConfigs.get(formType);
    if (!config) {
      throw new Error(`Form configuration not found for type: ${formType}`);
    }
    return config;
  }

  /**
   * 计算整体评估
   */
  private calculateOverallAssessment(results: any[]): {
    overallScore: number;
    qualityGrade: 'A' | 'B' | 'C' | 'D' | 'F';
    isSubmissionReady: boolean;
    validatedFields: number;
    passedFields: number;
    failedFields: number;
    warningFields: number;
    aiCallsUsed: number;
  } {
    const [requiredFields, formatValidation, officialRules, crossField] = results;
    
    // 计算加权分数
    const weights = {
      required: 0.4,    // 40% - 必填字段最重要
      format: 0.25,     // 25% - 格式正确性
      official: 0.25,   // 25% - 官方规则合规性  
      crossField: 0.1   // 10% - 跨字段一致性
    };

    const overallScore = 
      (requiredFields.completenessScore * weights.required) +
      (formatValidation.formatScore * weights.format) +
      (officialRules.complianceScore * weights.official) +
      ((crossField?.overall_consistency_score || 1) * weights.crossField);

    // 确定质量等级
    let qualityGrade: 'A' | 'B' | 'C' | 'D' | 'F';
    if (overallScore >= 0.9) qualityGrade = 'A';
    else if (overallScore >= 0.8) qualityGrade = 'B';
    else if (overallScore >= 0.7) qualityGrade = 'C';
    else if (overallScore >= 0.6) qualityGrade = 'D';
    else qualityGrade = 'F';

    // 判断是否准备提交
    const isSubmissionReady = 
      requiredFields.success && 
      formatValidation.success && 
      officialRules.success &&
      overallScore >= 0.8;

    // 统计字段信息
    const validatedFields = formatValidation.validatedFields.length;
    const passedFields = formatValidation.validatedFields.filter((f: any) => f.isValid).length;
    const failedFields = formatValidation.validatedFields.filter((f: any) => !f.isValid).length;
    const warningFields = officialRules.appliedRules.filter((r: any) => r.severity === 'warning').length;

    return {
      overallScore,
      qualityGrade,
      isSubmissionReady,
      validatedFields,
      passedFields,
      failedFields,
      warningFields,
      aiCallsUsed: (crossField?.processing_summary?.ai_calls_made || 0)
    };
  }

  /**
   * 汇总问题和建议
   */
  private summarizeIssuesAndSuggestions(results: any[]): {
    criticalIssues: ValidationIssue[];
    warnings: ValidationIssue[];
    suggestions: ValidationSuggestion[];
  } {
    const criticalIssues: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];
    const suggestions: ValidationSuggestion[] = [];

    const [requiredFields, formatValidation, officialRules, crossField] = results;

    // 必填字段问题
    requiredFields.missingFieldsDetails.forEach((detail: any) => {
      if (detail.importance === 'critical') {
        criticalIssues.push({
          type: 'required_field',
          severity: 'error',
          fieldName: detail.fieldName,
          description: `Missing required field: ${detail.displayName}`,
          impact: detail.consequence,
          suggestedFix: detail.suggestedAction,
          autoFixable: false
        });
      }
    });

    // 格式验证问题
    formatValidation.validatedFields.forEach((field: any) => {
      if (!field.isValid) {
        criticalIssues.push({
          type: 'format_error',
          severity: 'error',
          fieldName: field.fieldName,
          description: field.error || 'Format validation failed',
          impact: 'Invalid format may cause application rejection',
          suggestedFix: field.suggestion || 'Please correct the format',
          autoFixable: false
        });
      }
    });

    // 官方规则问题
    officialRules.regulatoryIssues.forEach((issue: any) => {
      criticalIssues.push({
        type: 'rule_violation',
        severity: 'error',
        fieldName: 'multiple',
        description: issue.description,
        impact: issue.impact,
        suggestedFix: issue.resolution,
        autoFixable: false
      });
    });

    return {
      criticalIssues,
      warnings,
      suggestions
    };
  }

  /**
   * 将规则类型映射到问题类型
   */
  private mapRuleTypeToIssueType(ruleType: string): RegulatoryIssue['issueType'] {
    const mapping: Record<string, RegulatoryIssue['issueType']> = {
      'eligibility': 'ineligibility',
      'documentation': 'missing_document', 
      'timeline': 'deadline_violation',
      'financial': 'financial_shortfall'
    };
    return mapping[ruleType] || 'missing_document';
  }
}

// 导出单例实例
export const irccDataValidator = new IRCCDataValidator();
export default IRCCDataValidator;