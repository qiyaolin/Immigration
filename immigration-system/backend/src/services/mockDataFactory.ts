/**
 * Backend Mock Data Factory
 * Generates realistic test data without hardcoded values
 * Follows dynamic Mock data requirements from CLAUDE.md
 */

import { CaseType, CasePriority } from '../models/Case';
import { PreferredLanguage } from '../models/CustomerProfile';

export interface MockUserData {
  id?: string;
  email: string;
  password: string;
  role: string;
  first_name: string;
  last_name: string;
  phone: string;
  status?: string;
}

export interface MockCustomerData {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  birth_date: string;
  nationality: string;
  passport_number: string;
}

export interface MockCaseData {
  id?: string;
  application_type: string;
  priority: string;
  description: string;
  status: string;
  case_type: string;
  case_number: string;
  customer_id?: string;
  assigned_consultant?: string;
  assigned_processor?: string;
}

export interface MockDataConfig {
  locale?: 'zh-CN' | 'en-US';
  role?: string;
  seed?: string;
  userType?: 'customer' | 'consultant' | 'manager' | 'admin';
}

export interface MockIRCCFormConfig {
  locale?: 'en-CA' | 'fr-CA' | 'zh-CN';
  includeAllFields?: boolean;
  validData?: boolean;
  missingFields?: string[];
  formatIssues?: Record<string, any>;
  crossFieldIssues?: Record<string, any>;
  fieldCompleteness?: number;
  extraFields?: number;
  seed?: string;
}

export interface MockDataValidation {
  validateEntity<T>(entity: T, schema: any): ValidationResult;
  validateHardcodedData(data: any): HardcodedDataReport;
  validateUICompatibility(formData: any): UIValidationReport;
  validateDatabaseConstraints(dataSource: any, tableName: string, data: any): Promise<ValidationResult>;
}

export interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

export interface HardcodedDataReport {
  isValid: boolean;
  detectedPatterns: string[];
  recommendations: string[];
}

export interface UIValidationReport {
  isValid: boolean;
  fieldValidations: Array<{
    fieldName: string;
    isValid: boolean;
    errors: string[];
  }>;
  missingFields: string[];
}

class MockDataFactory {
  private readonly namePatterns = {
    'zh-CN': {
      surnames: ['王', '李', '张', '刘', '陈', '杨', '赵', '黄', '周', '吴'],
      givenNames: ['伟', '芳', '娜', '秀英', '敏', '静', '丽', '强', '磊', '军'],
    },
    'en-US': {
      firstNames: ['Alex', 'Taylor', 'Jordan', 'Casey', 'Riley', 'Morgan', 'Sage', 'Avery'],
      lastNames: ['Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis'],
    }
  };

  private readonly applicationTypes: CaseType[] = [
    'work_permit', 'study_permit', 'pr_skilled', 'pr_experience', 'pr_family', 'citizenship'
  ];

  private readonly priorities: CasePriority[] = ['low', 'normal', 'high', 'urgent'];
  private readonly countries = ['CN', 'US', 'UK', 'AU', 'CA', 'JP', 'KR', 'IN'];
  private readonly statuses = ['consultation', 'document_preparation', 'submitted', 'processing', 'approved', 'rejected', 'closed'];

  /**
   * Simple hash function for consistent random generation
   */
  private hashCode(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return hash;
  }

  /**
   * Generate random selection from array based on seed
   */
  private selectRandom<T>(array: T[], seed?: string): T {
    if (!seed) {
      return array[Math.floor(Math.random() * array.length)];
    }
    // Add array length to seed to ensure different selections for same base seed
    const hash = Math.abs(this.hashCode(seed + array.length.toString()));
    return array[hash % array.length];
  }

  /**
   * Generate random number in range based on seed
   */
  private randomInRange(min: number, max: number, seed?: string): number {
    if (!seed) {
      return Math.floor(Math.random() * (max - min + 1)) + min;
    }
    const hash = Math.abs(this.hashCode(seed));
    return (hash % (max - min + 1)) + min;
  }

  /**
   * Generate dynamic user data
   */
  generateUserData(config: MockDataConfig = {}): MockUserData {
    const { locale = 'en-US', role = 'customer', seed = Date.now().toString() } = config;
    const patterns = this.namePatterns[locale];
    
    let firstName: string;
    let lastName: string;

    if (locale === 'zh-CN' && patterns) {
      // Check if it's a Chinese pattern object
      if ('surnames' in patterns && 'givenNames' in patterns) {
        lastName = this.selectRandom(patterns.surnames, seed + 'surname');
        firstName = this.selectRandom(patterns.givenNames, seed + role + 'given');
      } else {
        // Fallback to default names if pattern doesn't match expected structure
        firstName = 'Mock';
        lastName = 'User';
      }
    } else if (patterns && 'firstNames' in patterns && 'lastNames' in patterns) {
      firstName = this.selectRandom(patterns.firstNames, seed + 'first');
      lastName = this.selectRandom(patterns.lastNames, seed + role + 'last');
    } else {
      // Fallback to varied names based on seed
      const fallbackFirstNames = ['Alex', 'Jordan', 'Taylor', 'Casey', 'Riley', 'Morgan', 'Sage', 'Avery'];
      const fallbackLastNames = ['Smith', 'Johnson', 'Brown', 'Davis', 'Miller', 'Wilson', 'Moore', 'Taylor'];
      firstName = this.selectRandom(fallbackFirstNames, seed + 'firstname');
      lastName = this.selectRandom(fallbackLastNames, seed + 'lastname');
    }

    const emailDomains = ['testmail.com', 'demo.org', 'sample.net', 'mock.io'];
    const emailDomain = this.selectRandom(emailDomains, seed + 'domain');
    const emailPrefix = (firstName + lastName).toLowerCase().replace(/\s+/g, '');
    const emailSuffix = this.randomInRange(100, 999, seed + 'email');
    const email = `${emailPrefix}${emailSuffix}@${emailDomain}`;

    const phoneAreaCodes = ['514', '416', '604', '403', '902', '506'];
    const areaCode = this.selectRandom(phoneAreaCodes, seed);
    const phoneNumber = this.randomInRange(1000000, 9999999, seed + 'phone');
    const phone = `+1 (${areaCode}) ${phoneNumber.toString().slice(0, 3)}-${phoneNumber.toString().slice(3)}`;

    // Generate consistent ID based on seed
    // 🔧 UUID Fix: Remove manual ID generation, let PostgreSQL auto-generate UUID
    return {
      email,
      password: 'Test123!@#',
      role,
      first_name: firstName,
      last_name: lastName,
      phone,
      status: 'active'
    };
  }

  /**
   * Generate dynamic customer profile data
   */
  generateCustomerData(config: MockDataConfig = {}): MockCustomerData {
    const { locale = 'en-US', seed = Date.now().toString() } = config;
    const user = this.generateUserData({ locale, seed, role: 'customer' });
    
    const birthYear = this.randomInRange(1970, 2000, seed);
    const birthMonth = this.randomInRange(1, 12, seed + 'month');
    const birthDay = this.randomInRange(1, 28, seed + 'day');
    const birth_date = `${birthYear}-${birthMonth.toString().padStart(2, '0')}-${birthDay.toString().padStart(2, '0')}`;
    
    const nationality = this.selectRandom(this.countries, seed + 'nationality');
    
    // Generate passport number (6-9 characters, alphanumeric)
    const passportPrefix = this.selectRandom(['A', 'B', 'C', 'E', 'G', 'H', 'P'], seed + 'passport');
    const passportNum = this.randomInRange(1000000, 99999999, seed + 'passnum');
    const passport_number = passportPrefix + passportNum.toString().slice(0, 7);

    return {
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      phone: user.phone,
      birth_date,
      nationality,
      passport_number
    };
  }

  /**
   * Generate dynamic case data
   */
  generateCaseData(config: MockDataConfig = {}): MockCaseData {
    const { seed = Date.now().toString() } = config;
    
    const application_type = this.selectRandom(this.applicationTypes, seed);
    const priority = this.selectRandom(this.priorities, seed + 'priority');
    const status = this.selectRandom(this.statuses, seed + 'status');
    
    // Generate meaningful description (>50 characters as required by UI validation)
    const descriptionTemplates = [
      `Application for ${application_type.replace('_', ' ')} with ${priority} priority. Required documentation includes passport, financial statements, and supporting evidence. Processing timeline estimated based on current workload and application complexity.`,
      `${application_type.replace('_', ' ')} case requiring comprehensive review of eligibility criteria, background verification, and compliance with immigration regulations. All supporting documents must be authentic and properly translated.`,
      `Complex ${application_type.replace('_', ' ')} submission involving multiple family members and extensive documentation review. Special attention required for verification of relationships and financial capacity requirements.`
    ];
    
    const description = this.selectRandom(descriptionTemplates, seed + 'desc');

    // Generate unique case number based on application type and seed
    const year = new Date().getFullYear();
    const prefixMap: Record<string, string> = {
      'study_permit': 'SP',
      'work_permit': 'WP',
      'pr_skilled': 'PRS',
      'pr_experience': 'PRE', 
      'pr_family': 'PRF',
      'citizenship': 'CIT',
      'visitor_visa': 'VV',
      'permanent_residence': 'PR',
      'family_sponsorship': 'FS',
      'business_visa': 'BV',
      'refugee_claim': 'RC'
    };
    const prefix = prefixMap[application_type] || 'GEN';
    const uniqueId = Math.abs(this.hashCode(seed + application_type)) % 999999;
    const case_number = `${prefix}${year}${uniqueId.toString().padStart(6, '0')}`;
    
    // 🔧 UUID Fix: Remove manual ID generation, let PostgreSQL auto-generate UUID

    return {
      application_type,
      priority,
      description,
      status,
      case_type: application_type, // Add case_type field to match Case entity
      case_number
    };
  }

  /**
   * Generate dynamic authentication tokens for testing
   */
  generateAuthData(config: MockDataConfig = {}): { email: string; password: string; userId: string } {
    const { seed = Date.now().toString(), userType = 'customer' } = config;
    const user = this.generateUserData({ seed, role: userType });
    
    const userIdPrefix = userType.slice(0, 3);
    const userId = `${userIdPrefix}_${Math.abs(this.hashCode(seed)) % 100000}`;
    
    return {
      email: user.email,
      password: user.password,
      userId
    };
  }

  /**
   * Generate complete test user with profile
   */
  generateTestUser(config: MockDataConfig = {}): {
    user: MockUserData;
    profile?: {
      first_name: string;
      last_name: string;
      chinese_name?: string;
      phone: string;
      preferred_language: PreferredLanguage;
      birth_date?: string;
      nationality?: string;
      passport_number?: string;
    };
  } {
    const { locale = 'en-US', seed = Date.now().toString(), role = 'customer' } = config;
    const user = this.generateUserData({ locale, seed, role });
    
    let profile = undefined;
    if (role === 'customer') {
      const customerData = this.generateCustomerData({ locale, seed });
      
      profile = {
        first_name: customerData.first_name,
        last_name: customerData.last_name,
        chinese_name: locale === 'zh-CN' ? customerData.first_name + customerData.last_name : undefined,
        phone: customerData.phone,
        preferred_language: locale === 'zh-CN' ? 'zh-CN' as PreferredLanguage : 'en' as PreferredLanguage,
        birth_date: customerData.birth_date,
        nationality: customerData.nationality,
        passport_number: customerData.passport_number
      };
    } else {
      profile = {
        first_name: user.first_name,
        last_name: user.last_name,
        chinese_name: locale === 'zh-CN' ? user.first_name + user.last_name : undefined,
        phone: user.phone,
        preferred_language: locale === 'zh-CN' ? 'zh-CN' as PreferredLanguage : 'en' as PreferredLanguage
      };
    }

    return {
      user,
      profile
    };
  }

  /**
   * Generate test case with related data
   */
  generateTestCase(config: MockDataConfig & { customerId?: string; consultantId?: string; processorId?: string } = {}): {
    case: MockCaseData & { customer_id?: string; assigned_consultant?: string; assigned_processor?: string; case_type: CaseType; priority: CasePriority };
  } {
    const { seed = Date.now().toString(), customerId, consultantId, processorId } = config;
    const caseData = this.generateCaseData({ seed });
    
    return {
      case: {
        ...caseData,
        customer_id: customerId,
        assigned_consultant: consultantId,
        assigned_processor: processorId,
        case_type: caseData.application_type as CaseType,
        priority: caseData.priority as CasePriority
      }
    };
  }

  /**
   * Generate test task data
   */
  generateTestTask(config: MockDataConfig & { caseId?: string; assigneeId?: string; assignerId?: string; taskType?: string } = {}): {
    task: {
      case_id?: string;
      task_type: string;
      title: string;
      description: string;
      priority: string;
      assigned_to?: string;
      assigned_by?: string;
    };
  } {
    const { seed = Date.now().toString(), caseId, assigneeId, assignerId, taskType } = config;
    
    const taskTypes = [
      'consultation', 'document_collection', 'document_review', 
      'form_preparation', 'form_review', 'application_submission',
      'follow_up', 'client_communication', 'quality_check', 'final_review'
    ];
    
    const selectedTaskType = taskType || this.selectRandom(taskTypes, seed);
    const priority = this.selectRandom(this.priorities, seed + 'priority');
    
    // Generate meaningful task title and description (>50 characters as required)
    const taskTitleTemplates = [
      `${selectedTaskType.replace('_', ' ')} task for case processing with detailed review requirements`,
      `Comprehensive ${selectedTaskType.replace('_', ' ')} workflow including documentation verification`,
      `Strategic ${selectedTaskType.replace('_', ' ')} implementation with quality assurance measures`
    ];
    
    const taskDescriptionTemplates = [
      `Detailed ${selectedTaskType.replace('_', ' ')} task requiring comprehensive analysis and documentation review. All requirements must be verified against immigration regulations and compliance standards. Special attention to detail required for accurate processing.`,
      `Complex ${selectedTaskType.replace('_', ' ')} workflow involving multiple stakeholders and extensive documentation verification. Coordination with relevant parties essential for successful completion. Quality control measures mandatory throughout process.`,
      `Critical ${selectedTaskType.replace('_', ' ')} operation demanding thorough evaluation of all supporting materials and compliance with established procedures. Risk assessment and mitigation strategies must be implemented throughout execution phase.`
    ];
    
    const title = this.selectRandom(taskTitleTemplates, seed + 'title');
    const description = this.selectRandom(taskDescriptionTemplates, seed + 'desc');
    
    return {
      task: {
        case_id: caseId,
        task_type: selectedTaskType,
        title,
        description,
        priority,
        assigned_to: assigneeId,
        assigned_by: assignerId
      }
    };
  }

  /**
   * Validate generated data has no hardcoded patterns
   */
  validateNoHardcodedData(data: any): boolean {
    const hardcodedPatterns = [
      '张文案', '李复核', 'John Smith', '约翰·史密斯',
      'A1234567', 'zhang@company.com', 'li@company.com',
      'test@example.com', 'customer@test.com'
    ];

    const dataStr = JSON.stringify(data);
    return !hardcodedPatterns.some(pattern => dataStr.includes(pattern));
  }

  /**
   * Enhanced Mock data type validation
   */
  validateEntity<T>(entity: T, _schema?: any): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!entity) {
      errors.push('Entity is null or undefined');
      return { isValid: false, errors, warnings };
    }

    // Validate entity structure and required fields
    if (typeof entity === 'object') {
      const entityObj = entity as Record<string, any>;
      
      // Check for common required fields based on entity type
      if ('email' in entityObj && !this.isValidEmail(entityObj.email)) {
        errors.push('Invalid email format');
      }
      
      if ('passport_number' in entityObj && !this.isValidPassportNumber(entityObj.passport_number)) {
        errors.push('Invalid passport number format');
      }
      
      if ('preferred_language' in entityObj && !this.isValidPreferredLanguage(entityObj.preferred_language)) {
        errors.push('Invalid preferred language value');
      }
      
      if ('description' in entityObj && entityObj.description && entityObj.description.length < 50) {
        warnings.push('Description should be at least 50 characters for UI compatibility');
      }
    }

    return { isValid: errors.length === 0, errors, warnings };
  }

  /**
   * Validate hardcoded data patterns with detailed reporting
   */
  validateHardcodedDataDetailed(data: any): HardcodedDataReport {
    const hardcodedPatterns = [
      '张文案', '李复核', 'John Smith', '约翰·史密斯',
      'A1234567', 'zhang@company.com', 'li@company.com',
      'test@example.com', 'customer@test.com', 'user-1', 'case-001'
    ];

    const dataStr = JSON.stringify(data);
    const detectedPatterns = hardcodedPatterns.filter(pattern => dataStr.includes(pattern));
    
    const recommendations: string[] = [];
    if (detectedPatterns.length > 0) {
      recommendations.push('Use dynamic Mock data factory with seed-based generation');
      recommendations.push('Ensure all test data is generated using mockDataFactory methods');
      recommendations.push('Validate generated data against business rules');
    }

    return {
      isValid: detectedPatterns.length === 0,
      detectedPatterns,
      recommendations
    };
  }

  /**
   * Validate UI configuration compatibility
   */
  validateUICompatibility(formData: any): UIValidationReport {
    const fieldValidations: Array<{fieldName: string; isValid: boolean; errors: string[]}> = [];
    const missingFields: string[] = [];

    if (!formData || typeof formData !== 'object') {
      return {
        isValid: false,
        fieldValidations: [{fieldName: 'formData', isValid: false, errors: ['Form data is not a valid object']}],
        missingFields: []
      };
    }

    // Validate specific field requirements
    const fieldRequirements = {
      description: { minLength: 50, required: false },
      title: { minLength: 10, required: false },
      passport_number: { pattern: /^[A-Z0-9]{6,15}$/, required: false },
      email: { pattern: /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/, required: false },
      preferred_language: { validValues: ['zh-CN', 'zh-TW', 'en', 'fr'], required: false }
    };

    Object.entries(fieldRequirements).forEach(([fieldName, requirements]) => {
      const fieldValue = formData[fieldName];
      const errors: string[] = [];
      
      if (fieldValue !== undefined) {
        if ('minLength' in requirements && typeof fieldValue === 'string' && fieldValue.length < requirements.minLength!) {
          errors.push(`Field ${fieldName} must be at least ${requirements.minLength} characters`);
        }
        
        if ('pattern' in requirements && typeof fieldValue === 'string' && !requirements.pattern!.test(fieldValue)) {
          errors.push(`Field ${fieldName} does not match required pattern`);
        }
        
        if ('validValues' in requirements && !requirements.validValues!.includes(fieldValue)) {
          errors.push(`Field ${fieldName} must be one of: ${requirements.validValues!.join(', ')}`);
        }
      } else if (requirements.required) {
        missingFields.push(fieldName);
      }

      fieldValidations.push({
        fieldName,
        isValid: errors.length === 0,
        errors
      });
    });

    const allFieldsValid = fieldValidations.every(f => f.isValid) && missingFields.length === 0;

    return {
      isValid: allFieldsValid,
      fieldValidations,
      missingFields
    };
  }

  /**
   * Generate case statistics with dynamic data distribution
   */
  generateCaseStats(config: MockDataConfig = {}): {
    total: number;
    by_status: Record<string, number>;
    by_type: Record<string, number>;
    by_priority: Record<string, number>;
    overdue_count: number;
    completed_this_month: number;
    avg_processing_time: number;
  } {
    const { seed = 'casestats' } = config;
    
    const total = 50 + Math.abs(this.hashCode(seed + 'total')) % 200;
    
    // Generate realistic distribution for each status
    const statusDistribution = {
      consultation: 0.15,
      document_preparation: 0.25,
      submitted: 0.20,
      processing: 0.15,
      approved: 0.15,
      rejected: 0.05,
      closed: 0.05
    };
    
    const by_status = Object.entries(statusDistribution).reduce((acc, [status, percentage]) => {
      const variance = (Math.abs(this.hashCode(seed + status)) % 20 - 10) / 100;
      const adjustedPercentage = Math.max(0, Math.min(1, percentage + variance));
      acc[status] = Math.round(total * adjustedPercentage);
      return acc;
    }, {} as Record<string, number>);

    // Generate distribution for case types
    const typeDistribution = {
      study_permit: 0.30,
      work_permit: 0.25,
      pr_skilled: 0.20,
      pr_experience: 0.10,
      pr_family: 0.10,
      citizenship: 0.05
    };
    
    const by_type = Object.entries(typeDistribution).reduce((acc, [type, percentage]) => {
      const variance = (Math.abs(this.hashCode(seed + type)) % 20 - 10) / 100;
      const adjustedPercentage = Math.max(0, Math.min(1, percentage + variance));
      acc[type] = Math.round(total * adjustedPercentage);
      return acc;
    }, {} as Record<string, number>);

    // Generate distribution for priorities
    const priorityDistribution = {
      low: 0.20,
      normal: 0.50,
      high: 0.25,
      urgent: 0.05
    };
    
    const by_priority = Object.entries(priorityDistribution).reduce((acc, [priority, percentage]) => {
      const variance = (Math.abs(this.hashCode(seed + priority)) % 15 - 7) / 100;
      const adjustedPercentage = Math.max(0, Math.min(1, percentage + variance));
      acc[priority] = Math.round(total * adjustedPercentage);
      return acc;
    }, {} as Record<string, number>);

    return {
      total,
      by_status,
      by_type,
      by_priority,
      overdue_count: Math.round(total * 0.08) + Math.abs(this.hashCode(seed + 'overdue')) % 10,
      completed_this_month: Math.round(total * 0.15) + Math.abs(this.hashCode(seed + 'completed')) % 15,
      avg_processing_time: 14 + Math.abs(this.hashCode(seed + 'avgtime')) % 20 // 14-34 days
    };
  }

  /**
   * Generate Mock service functions for backend testing
   * Provides compatible Mock methods that match service interface
   */
  createMockCaseService() {
    return {
      createCase: async (data: any) => {
        const testCase = this.generateTestCase({ 
          seed: JSON.stringify(data),
          customerId: data.customer_id,
          consultantId: data.assigned_consultant,
          processorId: data.assigned_processor
        });
        return testCase.case;
      },

      getCases: async (filters: any = {}, pagination: any = {}) => {
        const config = {
          count: pagination.limit || 20,
          page: pagination.page || 1,
          limit: pagination.limit || 20,
          locale: 'zh-CN' as const,
          seed: JSON.stringify(filters) + JSON.stringify(pagination)
        };
        const cases = [];
        for (let i = 0; i < config.count; i++) {
          const caseData = this.generateTestCase({
            seed: config.seed + i
          });
          cases.push(caseData.case);
        }
        return {
          cases,
          total: config.count,
          page: config.page,
          limit: config.limit
        };
      },

      getCaseById: async (id: string) => {
        const testCase = this.generateTestCase({
          seed: id
        });
        return testCase.case;
      },

      updateCase: async (id: string, data: any) => {
        const testCase = this.generateTestCase({
          seed: id + JSON.stringify(data)
        });
        return { ...testCase.case, ...data };
      },

      updateCaseStatus: async (id: string, newStatus: string, _userId: string, _reason?: string) => {
        const testCase = this.generateTestCase({
          seed: id + newStatus
        });
        return { ...testCase.case, status: newStatus };
      },

      deleteCase: async (_id: string) => {
        return true;
      },

      getCaseStats: async (filters?: any) => {
        return this.generateCaseStats({
          seed: 'backend-stats-' + JSON.stringify(filters)
        });
      },

      getCaseStatistics: async (filters?: any) => {
        return this.generateCaseStats({
          seed: 'backend-statistics-' + JSON.stringify(filters)
        });
      }
    };
  }

  // Helper validation methods
  private isValidEmail(email: string): boolean {
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    return emailRegex.test(email);
  }

  private isValidPassportNumber(passportNumber: string): boolean {
    const passportRegex = /^[A-Z0-9]{6,15}$/;
    return passportRegex.test(passportNumber);
  }

  private isValidPreferredLanguage(language: string): boolean {
    const validLanguages: PreferredLanguage[] = ['zh-CN', 'zh-TW', 'en', 'fr'];
    return validLanguages.includes(language as PreferredLanguage);
  }

  /**
   * Generate IRCC form data for testing data validation services
   */
  generateIRCCForm(formType: string, config: MockIRCCFormConfig = {}): Record<string, any> {
    const {
      locale = 'en-CA',
      includeAllFields = true,
      validData = true,
      missingFields = [],
      formatIssues = {},
      crossFieldIssues = {},
      fieldCompleteness = 1.0,
      extraFields = 0,
      seed = Date.now().toString()
    } = config;

    const baseData = this.generateBaseIRCCFormData(formType, locale, seed);
    let formData = { ...baseData };

    // Apply completeness filtering
    if (!includeAllFields || fieldCompleteness < 1.0) {
      formData = this.applyFieldCompleteness(formData, fieldCompleteness, missingFields, seed);
    }

    // Apply format issues if requested
    if (!validData || Object.keys(formatIssues).length > 0) {
      formData = { ...formData, ...formatIssues };
    }

    // Apply cross-field issues if requested
    if (Object.keys(crossFieldIssues).length > 0) {
      formData = { ...formData, ...crossFieldIssues };
    }

    // Add extra fields for performance testing
    if (extraFields > 0) {
      for (let i = 0; i < extraFields; i++) {
        formData[`extra_field_${i}`] = `Generated extra field value ${i} for testing purposes`;
      }
    }

    return formData;
  }

  /**
   * Generate base IRCC form data based on form type
   */
  private generateBaseIRCCFormData(formType: string, locale: string, seed: string): Record<string, any> {
    // Use a more specific locale mapping and ensure variation
    const mockLocale = locale.includes('zh') ? 'zh-CN' : 'en-US';
    const customerData = this.generateCustomerData({ locale: mockLocale, seed: seed + formType });
    
    const baseForm = {
      // Personal Information
      family_name: customerData.last_name,
      given_name: customerData.first_name,
      date_of_birth: customerData.birth_date,
      place_of_birth_country: customerData.nationality,
      place_of_birth_city: this.generateCityName(customerData.nationality, seed),
      nationality: customerData.nationality,
      
      // Contact Information  
      current_address: this.generateAddress(locale, seed),
      email_address: customerData.email,
      phone_number: customerData.phone,
      
      // Identity Documents
      passport_number: customerData.passport_number,
      passport_issue_date: this.generatePastDate(5, 1, seed + 'issue'),
      passport_expiry_date: this.generateFutureDate(1, 10, seed + 'expiry'),
      passport_country: customerData.nationality,
      
      // Additional fields based on form type
      ...this.getFormSpecificFields(formType, locale, seed)
    };

    return baseForm;
  }

  /**
   * Get form-specific fields based on IRCC form type
   */
  private getFormSpecificFields(formType: string, locale: string, seed: string): Record<string, any> {
    switch (formType) {
      case 'IMM5709': // Temporary Resident Visa Application
        return {
          application_type: 'visitor_visa',
          purpose_of_visit: this.selectRandom([
            'Tourism and sightseeing in Canada',
            'Visit family members and friends',
            'Business meetings and conferences',
            'Medical treatment and consultation'
          ], seed + 'purpose'),
          intended_duration_stay: `${this.randomInRange(1, 6, seed + 'duration')} months`,
          funds_available: this.randomInRange(5000, 50000, seed + 'funds'),
          have_invitation: this.selectRandom(['yes', 'no'], seed + 'invitation'),
          previous_canada_visits: this.selectRandom(['yes', 'no'], seed + 'previous'),
          employment_status: this.selectRandom([
            'employed', 'self_employed', 'unemployed', 'student', 'retired'
          ], seed + 'employment')
        };
        
      case 'IMM1294': // Study Permit Application
        return {
          application_type: 'study_permit',
          school_name: this.generateSchoolName(locale, seed),
          program_of_study: this.generateStudyProgram(seed),
          level_of_study: this.selectRandom([
            'primary', 'secondary', 'post_secondary', 'masters', 'doctorate'
          ], seed + 'level'),
          program_start_date: this.generateFutureDate(1, 12, seed + 'start'),
          program_end_date: this.generateFutureDate(12, 48, seed + 'end'),
          tuition_fees: this.randomInRange(10000, 80000, seed + 'tuition'),
          living_expenses: this.randomInRange(12000, 30000, seed + 'living')
        };
        
      case 'IMM5257': // Work Permit Application
        return {
          application_type: 'work_permit',
          employer_name: this.generateCompanyName(locale, seed),
          job_title: this.generateJobTitle(seed),
          workplace_address: this.generateAddress(locale, seed + 'work'),
          wage_offered: this.randomInRange(40000, 120000, seed + 'wage'),
          work_start_date: this.generateFutureDate(1, 6, seed + 'workstart'),
          work_permit_duration: `${this.randomInRange(1, 4, seed + 'workduration')} years`,
          lmia_number: this.generateLMIANumber(seed)
        };
        
      default:
        return {
          application_type: 'general',
          additional_info: 'General IRCC form application with standard requirements'
        };
    }
  }

  /**
   * Apply field completeness filtering
   */
  private applyFieldCompleteness(
    formData: Record<string, any>, 
    completeness: number, 
    missingFields: string[],
    seed: string
  ): Record<string, any> {
    const allFields = Object.keys(formData);
    const fieldsToKeep = Math.floor(allFields.length * completeness);
    
    // Always remove explicitly missing fields
    const filteredData = { ...formData };
    missingFields.forEach(field => {
      delete filteredData[field];
    });

    // Remove additional fields to reach target completeness
    if (fieldsToKeep < allFields.length) {
      const remainingFields = Object.keys(filteredData);
      const fieldsToRemove = remainingFields.length - fieldsToKeep;
      
      for (let i = 0; i < fieldsToRemove; i++) {
        const randomField = this.selectRandom(
          remainingFields.filter(f => !missingFields.includes(f)), 
          seed + i
        );
        delete filteredData[randomField];
      }
    }

    return filteredData;
  }

  /**
   * Generate address based on locale
   */
  private generateAddress(locale: string, seed: string): string {
    const streetNumber = this.randomInRange(100, 9999, seed + 'street');
    
    if (locale.includes('zh')) {
      const streetNames = ['中山路', '人民大道', '解放路', '建设街', '和平路'];
      const cities = ['北京', '上海', '广州', '深圳', '杭州'];
      const street = this.selectRandom(streetNames, seed + 'streetname');
      const city = this.selectRandom(cities, seed + 'city');
      return `${city}市${street}${streetNumber}号`;
    } else {
      const streetNames = ['Main St', 'Oak Ave', 'Pine Rd', 'Cedar Way', 'Maple Dr'];
      const cities = ['Toronto', 'Vancouver', 'Montreal', 'Calgary', 'Ottawa'];
      const street = this.selectRandom(streetNames, seed + 'streetname');
      const city = this.selectRandom(cities, seed + 'city');
      const postal = this.generatePostalCode(seed);
      return `${streetNumber} ${street}, ${city}, ON ${postal}`;
    }
  }

  /**
   * Generate Canadian postal code
   */
  private generatePostalCode(seed: string): string {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const digits = '0123456789';
    
    const l1 = letters[Math.abs(this.hashCode(seed + '1')) % letters.length];
    const d1 = digits[Math.abs(this.hashCode(seed + '2')) % digits.length];
    const l2 = letters[Math.abs(this.hashCode(seed + '3')) % letters.length];
    const d2 = digits[Math.abs(this.hashCode(seed + '4')) % digits.length];
    const l3 = letters[Math.abs(this.hashCode(seed + '5')) % letters.length];
    const d3 = digits[Math.abs(this.hashCode(seed + '6')) % digits.length];
    
    return `${l1}${d1}${l2} ${d2}${l3}${d3}`;
  }

  /**
   * Generate city name based on country
   */
  private generateCityName(country: string, seed: string): string {
    const cityMap: Record<string, string[]> = {
      'CN': ['北京', '上海', '广州', '深圳', '杭州', '南京', '武汉', '成都'],
      'US': ['New York', 'Los Angeles', 'Chicago', 'Houston', 'Philadelphia'],
      'UK': ['London', 'Manchester', 'Birmingham', 'Leeds', 'Liverpool'],
      'AU': ['Sydney', 'Melbourne', 'Brisbane', 'Perth', 'Adelaide'],
      'CA': ['Toronto', 'Vancouver', 'Montreal', 'Calgary', 'Ottawa'],
      'JP': ['Tokyo', 'Osaka', 'Kyoto', 'Yokohama', 'Kobe'],
      'KR': ['Seoul', 'Busan', 'Incheon', 'Daegu', 'Daejeon'],
      'IN': ['Mumbai', 'Delhi', 'Bangalore', 'Chennai', 'Kolkata']
    };
    
    const cities = cityMap[country] || ['International City', 'Global City', 'Metropolitan Area'];
    return this.selectRandom(cities, seed);
  }

  /**
   * Generate school name
   */
  private generateSchoolName(locale: string, seed: string): string {
    if (locale.includes('zh')) {
      const schoolTypes = ['大学', '学院', '职业技术学院', '师范大学'];
      const schoolNames = ['清华', '北京', '复旦', '上海交通', '浙江', '南京'];
      const type = this.selectRandom(schoolTypes, seed + 'type');
      const name = this.selectRandom(schoolNames, seed + 'name');
      return `${name}${type}`;
    } else {
      const schoolTypes = ['University', 'College', 'Institute', 'Academy'];
      const schoolNames = ['Royal', 'Metropolitan', 'Central', 'Northern', 'Pacific'];
      const subjects = ['Technology', 'Business', 'Arts', 'Science', 'Engineering'];
      const type = this.selectRandom(schoolTypes, seed + 'type');
      const name = this.selectRandom(schoolNames, seed + 'name');
      const subject = this.selectRandom(subjects, seed + 'subject');
      return `${name} ${subject} ${type}`;
    }
  }

  /**
   * Generate study program
   */
  private generateStudyProgram(seed: string): string {
    const programs = [
      'Computer Science and Engineering',
      'Business Administration and Management',
      'International Relations and Diplomacy',
      'Environmental Science and Sustainability',
      'Mechanical Engineering and Design',
      'Psychology and Human Behavior',
      'Economics and Financial Analysis',
      'Biomedical Sciences and Research'
    ];
    return this.selectRandom(programs, seed);
  }

  /**
   * Generate company name
   */
  private generateCompanyName(locale: string, seed: string): string {
    if (locale.includes('zh')) {
      const prefixes = ['华为', '腾讯', '阿里巴巴', '百度', '字节跳动', '美团'];
      const suffixes = ['科技有限公司', '集团有限公司', '股份有限公司'];
      const prefix = this.selectRandom(prefixes, seed + 'prefix');
      const suffix = this.selectRandom(suffixes, seed + 'suffix');
      return `${prefix}${suffix}`;
    } else {
      const prefixes = ['Global', 'Advanced', 'Premier', 'Dynamic', 'Innovative'];
      const subjects = ['Technologies', 'Solutions', 'Systems', 'Services', 'Enterprises'];
      const suffixes = ['Inc.', 'Corp.', 'Ltd.', 'LLC'];
      const prefix = this.selectRandom(prefixes, seed + 'prefix');
      const subject = this.selectRandom(subjects, seed + 'subject');
      const suffix = this.selectRandom(suffixes, seed + 'suffix');
      return `${prefix} ${subject} ${suffix}`;
    }
  }

  /**
   * Generate job title
   */
  private generateJobTitle(seed: string): string {
    const jobTitles = [
      'Software Developer and Engineer',
      'Project Manager and Coordinator',
      'Business Analyst and Consultant',
      'Marketing Specialist and Manager',
      'Financial Analyst and Advisor',
      'Operations Manager and Supervisor',
      'Research Scientist and Analyst',
      'Quality Assurance Specialist'
    ];
    return this.selectRandom(jobTitles, seed);
  }

  /**
   * Generate LMIA number
   */
  private generateLMIANumber(seed: string): string {
    const year = new Date().getFullYear().toString();
    const sequence = Math.abs(this.hashCode(seed)) % 999999;
    return `${year}-${sequence.toString().padStart(6, '0')}`;
  }

  /**
   * Generate past date within specified range
   */
  private generatePastDate(minYearsAgo: number, maxYearsAgo: number, seed: string): string {
    const now = new Date();
    const yearsAgo = this.randomInRange(minYearsAgo, maxYearsAgo, seed + 'years');
    const monthsAgo = this.randomInRange(0, 11, seed + 'months');
    const daysAgo = this.randomInRange(1, 28, seed + 'days');
    
    const targetDate = new Date(
      now.getFullYear() - yearsAgo,
      now.getMonth() - monthsAgo,
      now.getDate() - daysAgo
    );
    
    return targetDate.toISOString().split('T')[0];
  }

  /**
   * Generate future date within specified range
   */
  private generateFutureDate(minMonthsAhead: number, maxMonthsAhead: number, seed: string): string {
    const now = new Date();
    const monthsAhead = this.randomInRange(minMonthsAhead, maxMonthsAhead, seed + 'months');
    const daysAhead = this.randomInRange(1, 28, seed + 'days');
    
    const targetDate = new Date(
      now.getFullYear(),
      now.getMonth() + monthsAhead,
      now.getDate() + daysAhead
    );
    
    return targetDate.toISOString().split('T')[0];
  }

  /**
   * Generate personal information for IRCC form testing
   */
  generatePersonalInfo(config: MockDataConfig = {}): Record<string, any> {
    const { locale = 'en-CA', seed = Date.now().toString() } = config;
    const customerData = this.generateCustomerData({ locale: locale.includes('zh') ? 'zh-CN' : 'en-US', seed });
    
    return {
      family_name: customerData.last_name,
      given_name: customerData.first_name,
      date_of_birth: customerData.birth_date,
      nationality: customerData.nationality,
      passport_number: customerData.passport_number,
      place_of_birth_country: customerData.nationality,
      place_of_birth_city: this.generateCityName(customerData.nationality, seed)
    };
  }

  /**
   * Generate contact information for IRCC form testing
   */
  generateContactInfo(config: MockDataConfig = {}): Record<string, any> {
    const { locale = 'en-CA', seed = Date.now().toString() } = config;
    const customerData = this.generateCustomerData({ locale: locale.includes('zh') ? 'zh-CN' : 'en-US', seed });
    
    return {
      current_address: this.generateAddress(locale, seed),
      email_address: customerData.email,
      phone_number: customerData.phone,
      mailing_address: this.generateAddress(locale, seed + 'mailing'),
      emergency_contact_name: this.generateUserData({ locale: locale.includes('zh') ? 'zh-CN' : 'en-US', seed: seed + 'emergency' }).first_name + ' ' + this.generateUserData({ locale: locale.includes('zh') ? 'zh-CN' : 'en-US', seed: seed + 'emergency' }).last_name,
      emergency_contact_phone: this.generateUserData({ locale: locale.includes('zh') ? 'zh-CN' : 'en-US', seed: seed + 'emergency' }).phone
    };
  }
}

export const mockDataFactory = new MockDataFactory();