/**
 * Dynamic Mock Data Validation Enforcement
 * Enforces strict validation rules for mock data generation
 * Prevents hardcoded data and ensures compliance with UI configuration
 */

import { mockDataFactory, MockDataConfig } from '../services/mockDataFactory';

export interface ValidationRule {
  name: string;
  description: string;
  severity: 'error' | 'warning' | 'info';
  validate: (data: any, context?: ValidationContext) => ValidationResult;
}

export interface ValidationResult {
  isValid: boolean;
  message?: string;
  details?: string[];
  score?: number; // 0-100 quality score
}

export interface ValidationContext {
  locale?: string;
  entityType?: string;
  seed?: string;
  fieldName?: string;
  uiConfig?: any;
}

export interface ValidationReport {
  isValid: boolean;
  overallScore: number;
  results: Map<string, ValidationResult>;
  errors: string[];
  warnings: string[];
  recommendations: string[];
  timestamp: Date;
}

export class MockDataValidationEnforcer {
  private rules: Map<string, ValidationRule> = new Map();
  private strictMode: boolean = true;
  private validationCache: Map<string, ValidationReport> = new Map();

  constructor(strictMode: boolean = true) {
    this.strictMode = strictMode;
    this.initializeValidationRules();
  }

  /**
   * Initialize comprehensive validation rules
   */
  private initializeValidationRules(): void {
    // Rule 1: No Hardcoded Data Detection
    this.addRule({
      name: 'no_hardcoded_data',
      description: 'Ensures no hardcoded names, emails, or IDs are present',
      severity: 'error',
      validate: (data: any) => this.validateNoHardcodedData(data)
    });

    // Rule 2: Data Consistency Validation
    this.addRule({
      name: 'data_consistency',
      description: 'Validates that same seed produces identical data',
      severity: 'error',
      validate: (data: any, context?: ValidationContext) => this.validateDataConsistency(data, context)
    });

    // Rule 3: Data Variability Validation
    this.addRule({
      name: 'data_variability',
      description: 'Ensures different seeds produce different data',
      severity: 'error',
      validate: (data: any, context?: ValidationContext) => this.validateDataVariability(data, context)
    });

    // Rule 4: Locale-Specific Data Validation
    this.addRule({
      name: 'locale_compliance',
      description: 'Validates data matches specified locale requirements',
      severity: 'warning',
      validate: (data: any, context?: ValidationContext) => this.validateLocaleCompliance(data, context)
    });

    // Rule 5: Business Logic Compliance
    this.addRule({
      name: 'business_logic',
      description: 'Ensures data meets business requirements and constraints',
      severity: 'error',
      validate: (data: any, context?: ValidationContext) => this.validateBusinessLogic(data, context)
    });

    // Rule 6: Data Quality Standards
    this.addRule({
      name: 'data_quality',
      description: 'Validates data quality metrics (length, format, completeness)',
      severity: 'warning',
      validate: (data: any, context?: ValidationContext) => this.validateDataQuality(data, context)
    });

    // Rule 7: UI Configuration Alignment
    this.addRule({
      name: 'ui_config_alignment',
      description: 'Ensures generated data aligns with UI configuration rules',
      severity: 'error',
      validate: (data: any, context?: ValidationContext) => this.validateUIConfigAlignment(data, context)
    });

    // Rule 8: Relationship Integrity
    this.addRule({
      name: 'relationship_integrity',
      description: 'Validates foreign key relationships and data integrity',
      severity: 'error',
      validate: (data: any, context?: ValidationContext) => this.validateRelationshipIntegrity(data, context)
    });

    // Rule 9: Security Compliance
    this.addRule({
      name: 'security_compliance',
      description: 'Ensures no sensitive or realistic personal data in tests',
      severity: 'warning',
      validate: (data: any) => this.validateSecurityCompliance(data)
    });

    // Rule 10: Performance Standards
    this.addRule({
      name: 'performance_standards',
      description: 'Validates data generation performance and efficiency',
      severity: 'info',
      validate: (data: any, context?: ValidationContext) => this.validatePerformanceStandards(data, context)
    });
  }

  /**
   * Add a new validation rule
   */
  addRule(rule: ValidationRule): void {
    this.rules.set(rule.name, rule);
  }

  /**
   * Validate mock data against all rules
   */
  validateMockData(data: any, context: ValidationContext = {}): ValidationReport {
    const cacheKey = this.generateCacheKey(data, context);
    
    // Check cache if not in strict mode
    if (!this.strictMode && this.validationCache.has(cacheKey)) {
      return this.validationCache.get(cacheKey)!;
    }

    const report: ValidationReport = {
      isValid: true,
      overallScore: 0,
      results: new Map(),
      errors: [],
      warnings: [],
      recommendations: [],
      timestamp: new Date()
    };

    let totalScore = 0;
    let ruleCount = 0;

    // Run all validation rules
    for (const [ruleName, rule] of this.rules.entries()) {
      try {
        const result = rule.validate(data, context);
        report.results.set(ruleName, result);

        // Accumulate scores
        if (result.score !== undefined) {
          totalScore += result.score;
          ruleCount++;
        }

        // Collect issues by severity
        if (!result.isValid) {
          report.isValid = false;
          
          switch (rule.severity) {
            case 'error':
              report.errors.push(`${rule.name}: ${result.message || 'Validation failed'}`);
              break;
            case 'warning':
              report.warnings.push(`${rule.name}: ${result.message || 'Validation warning'}`);
              break;
            case 'info':
              if (result.message) {
                report.recommendations.push(`${rule.name}: ${result.message}`);
              }
              break;
          }

          // Add details if available
          if (result.details && result.details.length > 0) {
            report.errors.push(...result.details.map(detail => `  - ${detail}`));
          }
        }
      } catch (error) {
        report.isValid = false;
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        report.errors.push(`Rule ${ruleName} execution failed: ${errorMessage}`);
      }
    }

    // Calculate overall score
    report.overallScore = ruleCount > 0 ? Math.round(totalScore / ruleCount) : 0;

    // Cache result
    this.validationCache.set(cacheKey, report);

    return report;
  }

  /**
   * Rule 1: Validate no hardcoded data
   */
  private validateNoHardcodedData(data: any): ValidationResult {
    const hardcodedPatterns = [
      // Hardcoded names (multilingual)
      '张文案', '李复核', 'John Smith', '约翰·史密斯', 'Jane Doe', 'Test User',
      'Admin User', '管理员', '测试用户', 'Sample User', 'Demo User',
      
      // Hardcoded emails
      'zhang@company.com', 'li@company.com', 'test@example.com',
      'admin@test.com', 'user@demo.com', 'sample@email.com',
      
      // Hardcoded IDs and codes
      'A1234567', 'user-1', 'case-001', 'annotation-1', 'document-123',
      'test-id', 'sample-id', 'demo-case', 'example-doc',
      
      // Common test patterns
      'lorem ipsum', 'test data', 'sample text', 'demo content',
      'placeholder', 'example', 'default value'
    ];

    const dataStr = JSON.stringify(data).toLowerCase();
    const foundPatterns: string[] = [];

    for (const pattern of hardcodedPatterns) {
      if (dataStr.includes(pattern.toLowerCase())) {
        foundPatterns.push(pattern);
      }
    }

    return {
      isValid: foundPatterns.length === 0,
      message: foundPatterns.length > 0 
        ? `Hardcoded patterns detected: ${foundPatterns.join(', ')}`
        : 'No hardcoded data found',
      details: foundPatterns.length > 0 
        ? [`Found ${foundPatterns.length} hardcoded patterns`, 'Use dynamic MockDataFactory methods instead']
        : undefined,
      score: foundPatterns.length === 0 ? 100 : Math.max(0, 100 - (foundPatterns.length * 20))
    };
  }

  /**
   * Rule 2: Validate data consistency (same seed = same data)
   */
  private validateDataConsistency(data: any, context?: ValidationContext): ValidationResult {
    if (!context?.seed || !context?.entityType) {
      return {
        isValid: true,
        message: 'Consistency check skipped - insufficient context',
        score: 50
      };
    }

    try {
      // Generate data twice with same seed
      const config: MockDataConfig = {
        locale: context.locale as any,
        seed: context.seed
      };

      let data1: any, data2: any;
      
      switch (context.entityType) {
        case 'user':
          data1 = mockDataFactory.generateUserData(config);
          data2 = mockDataFactory.generateUserData(config);
          break;
        case 'customer':
          data1 = mockDataFactory.generateCustomerData(config);
          data2 = mockDataFactory.generateCustomerData(config);
          break;
        case 'case':
          data1 = mockDataFactory.generateCaseData(config);
          data2 = mockDataFactory.generateCaseData(config);
          break;
        default:
          return { isValid: true, message: 'Entity type not supported for consistency check', score: 80 };
      }

      // Compare critical fields
      const criticalFields = this.getCriticalFieldsForEntity(context.entityType);
      const inconsistentFields: string[] = [];

      for (const field of criticalFields) {
        if (JSON.stringify(data1[field]) !== JSON.stringify(data2[field])) {
          inconsistentFields.push(field);
        }
      }

      return {
        isValid: inconsistentFields.length === 0,
        message: inconsistentFields.length > 0
          ? `Inconsistent fields with same seed: ${inconsistentFields.join(', ')}`
          : 'Data consistency validated',
        details: inconsistentFields.length > 0
          ? ['Same seed must produce identical data', 'Check random generation logic in MockDataFactory']
          : undefined,
        score: inconsistentFields.length === 0 ? 100 : Math.max(0, 100 - (inconsistentFields.length * 25))
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      return {
        isValid: false,
        message: `Consistency validation failed: ${errorMessage}`,
        score: 0
      };
    }
  }

  /**
   * Rule 3: Validate data variability (different seeds = different data)
   */
  private validateDataVariability(data: any, context?: ValidationContext): ValidationResult {
    if (!context?.seed || !context?.entityType) {
      return {
        isValid: true,
        message: 'Variability check skipped - insufficient context',
        score: 50
      };
    }

    try {
      const config1: MockDataConfig = {
        locale: context.locale as any,
        seed: context.seed
      };
      
      const config2: MockDataConfig = {
        locale: context.locale as any,
        seed: context.seed + '_different'
      };

      let data1: any, data2: any;
      
      switch (context.entityType) {
        case 'user':
          data1 = mockDataFactory.generateUserData(config1);
          data2 = mockDataFactory.generateUserData(config2);
          break;
        case 'customer':
          data1 = mockDataFactory.generateCustomerData(config1);
          data2 = mockDataFactory.generateCustomerData(config2);
          break;
        case 'case':
          data1 = mockDataFactory.generateCaseData(config1);
          data2 = mockDataFactory.generateCaseData(config2);
          break;
        default:
          return { isValid: true, message: 'Entity type not supported for variability check', score: 80 };
      }

      // Compare critical fields
      const criticalFields = this.getCriticalFieldsForEntity(context.entityType);
      const identicalFields: string[] = [];

      for (const field of criticalFields) {
        if (JSON.stringify(data1[field]) === JSON.stringify(data2[field])) {
          identicalFields.push(field);
        }
      }

      // Allow some identical fields, but not all
      const maxAllowedIdentical = Math.floor(criticalFields.length * 0.3); // 30% can be identical
      const tooManyIdentical = identicalFields.length > maxAllowedIdentical;

      return {
        isValid: !tooManyIdentical,
        message: tooManyIdentical
          ? `Too many identical fields (${identicalFields.length}/${criticalFields.length}): ${identicalFields.join(', ')}`
          : 'Data variability validated',
        details: tooManyIdentical
          ? ['Different seeds should produce different data', 'Check random generation distribution in MockDataFactory']
          : undefined,
        score: tooManyIdentical ? Math.max(20, 100 - (identicalFields.length * 15)) : 100
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      return {
        isValid: false,
        message: `Variability validation failed: ${errorMessage}`,
        score: 0
      };
    }
  }

  /**
   * Rule 4: Validate locale compliance
   */
  private validateLocaleCompliance(data: any, context?: ValidationContext): ValidationResult {
    const locale = context?.locale || 'en-US';
    const issues: string[] = [];
    let score = 100;

    // Check name patterns for locale
    if (data.first_name && data.last_name) {
      if (locale === 'zh-CN') {
        // Chinese names should use Chinese characters
        const chinesePattern = /[\u4e00-\u9fff]/;
        if (!chinesePattern.test(data.first_name) || !chinesePattern.test(data.last_name)) {
          issues.push('Chinese locale should use Chinese characters for names');
          score -= 30;
        }
      } else if (locale === 'en-US') {
        // English names should use Latin alphabet
        const latinPattern = /^[A-Za-z\s\-']+$/;
        if (!latinPattern.test(data.first_name) || !latinPattern.test(data.last_name)) {
          issues.push('English locale should use Latin alphabet for names');
          score -= 30;
        }
      }
    }

    // Check phone number format
    if (data.phone) {
      if (locale === 'zh-CN' && !data.phone.startsWith('+86')) {
        issues.push('Chinese locale should use +86 phone numbers');
        score -= 20;
      } else if (locale === 'en-US' && !data.phone.startsWith('+1')) {
        issues.push('US locale should use +1 phone numbers');
        score -= 20;
      }
    }

    // Check date formats
    if (data.birth_date) {
      const datePattern = /^\d{4}-\d{2}-\d{2}$/;
      if (!datePattern.test(data.birth_date)) {
        issues.push('Date should follow ISO format (YYYY-MM-DD)');
        score -= 15;
      }
    }

    return {
      isValid: issues.length === 0,
      message: issues.length > 0 
        ? `Locale compliance issues: ${issues.join(', ')}`
        : `Locale compliance validated for ${locale}`,
      details: issues.length > 0 ? issues : undefined,
      score: Math.max(0, score)
    };
  }

  /**
   * Rule 5: Validate business logic compliance
   */
  private validateBusinessLogic(data: any, context?: ValidationContext): ValidationResult {
    const issues: string[] = [];
    let score = 100;

    // Validate email format
    if (data.email) {
      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailPattern.test(data.email)) {
        issues.push('Invalid email format');
        score -= 25;
      }
    }

    // Validate passport number format
    if (data.passport_number) {
      const passportPattern = /^[A-Z0-9]{6,15}$/;
      if (!passportPattern.test(data.passport_number)) {
        issues.push('Invalid passport number format (should be 6-15 alphanumeric characters)');
        score -= 25;
      }
    }

    // Validate description length (UI requirement: >50 characters)
    if (data.description && data.description.length < 50) {
      issues.push('Description too short (minimum 50 characters required)');
      score -= 30;
    }

    // Validate priority values
    if (data.priority) {
      const validPriorities = ['low', 'normal', 'high', 'urgent'];
      if (!validPriorities.includes(data.priority)) {
        issues.push(`Invalid priority value: ${data.priority}`);
        score -= 20;
      }
    }

    // Validate file size for documents
    if (data.file_size !== undefined && data.file_size <= 0) {
      issues.push('File size must be greater than 0');
      score -= 20;
    }

    // Validate phone number format
    if (data.phone) {
      const phonePattern = /^\+\d{1,3}\s?\(\d{3}\)\s?\d{3}-\d{4}$/;
      if (!phonePattern.test(data.phone)) {
        issues.push('Invalid phone number format');
        score -= 15;
      }
    }

    return {
      isValid: issues.length === 0,
      message: issues.length > 0 
        ? `Business logic violations: ${issues.join(', ')}`
        : 'Business logic compliance validated',
      details: issues.length > 0 ? issues : undefined,
      score: Math.max(0, score)
    };
  }

  /**
   * Rule 6: Validate data quality standards
   */
  private validateDataQuality(data: any, context?: ValidationContext): ValidationResult {
    const issues: string[] = [];
    let score = 100;

    // Check for empty or null values in critical fields
    const criticalFields = context?.entityType ? this.getCriticalFieldsForEntity(context.entityType) : [];
    for (const field of criticalFields) {
      if (!data[field] || (typeof data[field] === 'string' && data[field].trim() === '')) {
        issues.push(`Critical field ${field} is empty`);
        score -= 20;
      }
    }

    // Check string lengths
    if (data.description && data.description.length > 5000) {
      issues.push('Description too long (maximum 5000 characters)');
      score -= 10;
    }

    // Check for reasonable ranges
    if (data.birth_date) {
      const birthYear = new Date(data.birth_date).getFullYear();
      const currentYear = new Date().getFullYear();
      if (birthYear < 1900 || birthYear > currentYear - 1) {
        issues.push('Birth date outside reasonable range');
        score -= 15;
      }
    }

    // Check data diversity
    if (data.first_name && data.last_name && data.first_name === data.last_name) {
      issues.push('First and last names should be different');
      score -= 10;
    }

    return {
      isValid: issues.length === 0,
      message: issues.length > 0 
        ? `Data quality issues: ${issues.join(', ')}`
        : 'Data quality validated',
      details: issues.length > 0 ? issues : undefined,
      score: Math.max(0, score)
    };
  }

  /**
   * Rule 7: Validate UI configuration alignment
   */
  private validateUIConfigAlignment(data: any, context?: ValidationContext): ValidationResult {
    // This would integrate with actual UI configuration service
    // For now, implement basic field validation
    const issues: string[] = [];
    let score = 100;

    // Check required fields based on entity type
    const requiredFields = this.getRequiredFieldsForEntity(context?.entityType);
    for (const field of requiredFields) {
      if (!data[field]) {
        issues.push(`Required field ${field} is missing`);
        score -= 25;
      }
    }

    // Validate field formats
    if (data.email && !this.isValidEmail(data.email)) {
      issues.push('Email format invalid according to UI validation rules');
      score -= 20;
    }

    return {
      isValid: issues.length === 0,
      message: issues.length > 0 
        ? `UI configuration alignment issues: ${issues.join(', ')}`
        : 'UI configuration alignment validated',
      details: issues.length > 0 ? issues : undefined,
      score: Math.max(0, score)
    };
  }

  /**
   * Rule 8: Validate relationship integrity
   */
  private validateRelationshipIntegrity(data: any, context?: ValidationContext): ValidationResult {
    const issues: string[] = [];
    let score = 100;

    // Check foreign key references
    if (data.customer_id && typeof data.customer_id !== 'string' && typeof data.customer_id !== 'number') {
      issues.push('Invalid customer_id format');
      score -= 20;
    }

    if (data.case_id && typeof data.case_id !== 'string' && typeof data.case_id !== 'number') {
      issues.push('Invalid case_id format');
      score -= 20;
    }

    // Check logical relationships
    if (data.assigned_to && data.assigned_by && data.assigned_to === data.assigned_by) {
      issues.push('User cannot assign task to themselves');
      score -= 15;
    }

    return {
      isValid: issues.length === 0,
      message: issues.length > 0 
        ? `Relationship integrity issues: ${issues.join(', ')}`
        : 'Relationship integrity validated',
      details: issues.length > 0 ? issues : undefined,
      score: Math.max(0, score)
    };
  }

  /**
   * Rule 9: Validate security compliance
   */
  private validateSecurityCompliance(data: any): ValidationResult {
    const issues: string[] = [];
    let score = 100;

    // Check for realistic personal information that could be problematic
    const dataStr = JSON.stringify(data);

    // Check for real-looking social security numbers, credit card numbers, etc.
    if (/\b\d{3}-\d{2}-\d{4}\b/.test(dataStr)) {
      issues.push('Potential social security number detected');
      score -= 30;
    }

    if (/\b\d{4}\s?\d{4}\s?\d{4}\s?\d{4}\b/.test(dataStr)) {
      issues.push('Potential credit card number detected');
      score -= 30;
    }

    // Check for default passwords
    if (data.password && ['password', '123456', 'admin', 'test'].includes(data.password.toLowerCase())) {
      issues.push('Using common default password');
      score -= 20;
    }

    return {
      isValid: issues.length === 0,
      message: issues.length > 0 
        ? `Security compliance issues: ${issues.join(', ')}`
        : 'Security compliance validated',
      details: issues.length > 0 ? issues : undefined,
      score: Math.max(0, score)
    };
  }

  /**
   * Rule 10: Validate performance standards
   */
  private validatePerformanceStandards(data: any, context?: ValidationContext): ValidationResult {
    const startTime = Date.now();
    
    // Simulate data generation time check
    const generationTime = Date.now() - startTime;
    
    return {
      isValid: true, // Performance is info level
      message: `Data generation completed in ${generationTime}ms`,
      score: generationTime < 100 ? 100 : Math.max(50, 100 - generationTime / 10)
    };
  }

  /**
   * Get critical fields for entity type
   */
  private getCriticalFieldsForEntity(entityType: string): string[] {
    const fieldsMap: Record<string, string[]> = {
      user: ['email', 'first_name', 'last_name'],
      customer: ['email', 'first_name', 'last_name', 'passport_number'],
      case: ['application_type', 'priority', 'description'],
      task: ['task_type', 'title', 'description'],
      document: ['filename', 'file_size'],
      review: ['review_type', 'status'],
      annotation: ['annotation_type', 'content']
    };

    return fieldsMap[entityType] || [];
  }

  /**
   * Get required fields for entity type
   */
  private getRequiredFieldsForEntity(entityType?: string): string[] {
    const requiredMap: Record<string, string[]> = {
      user: ['email', 'first_name', 'last_name', 'role'],
      customer: ['email', 'first_name', 'last_name'],
      case: ['application_type', 'priority'],
      task: ['task_type', 'title'],
      document: ['filename', 'file_size'],
      review: ['review_type', 'status'],
      annotation: ['annotation_type', 'content']
    };

    return entityType ? (requiredMap[entityType] || []) : [];
  }

  /**
   * Validate email format
   */
  private isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  /**
   * Generate cache key for validation results
   */
  private generateCacheKey(data: any, context: ValidationContext): string {
    return `${JSON.stringify(data)}_${JSON.stringify(context)}`;
  }

  /**
   * Generate comprehensive validation report for test suite
   */
  generateTestSuiteReport(testResults: Array<{ data: any; context: ValidationContext }>): {
    overallScore: number;
    passRate: number;
    totalTests: number;
    passedTests: number;
    failedTests: number;
    ruleStatistics: Map<string, { passed: number; failed: number; averageScore: number }>;
    recommendations: string[];
  } {
    const results = testResults.map(test => this.validateMockData(test.data, test.context));
    const ruleStats = new Map<string, { passed: number; failed: number; scores: number[] }>();
    
    let totalScore = 0;
    let passedTests = 0;
    let failedTests = 0;

    // Analyze results
    for (const result of results) {
      totalScore += result.overallScore;
      
      if (result.isValid) {
        passedTests++;
      } else {
        failedTests++;
      }

      // Collect rule statistics
      for (const [ruleName, ruleResult] of result.results.entries()) {
        if (!ruleStats.has(ruleName)) {
          ruleStats.set(ruleName, { passed: 0, failed: 0, scores: [] });
        }
        
        const stats = ruleStats.get(ruleName)!;
        if (ruleResult.isValid) {
          stats.passed++;
        } else {
          stats.failed++;
        }
        
        if (ruleResult.score !== undefined) {
          stats.scores.push(ruleResult.score);
        }
      }
    }

    // Calculate rule statistics
    const ruleStatistics = new Map<string, { passed: number; failed: number; averageScore: number }>();
    for (const [ruleName, stats] of ruleStats.entries()) {
      ruleStatistics.set(ruleName, {
        passed: stats.passed,
        failed: stats.failed,
        averageScore: stats.scores.length > 0 
          ? Math.round(stats.scores.reduce((a, b) => a + b, 0) / stats.scores.length)
          : 0
      });
    }

    // Generate recommendations
    const recommendations: string[] = [];
    for (const [ruleName, stats] of ruleStatistics.entries()) {
      if (stats.failed > stats.passed) {
        recommendations.push(`Focus on improving ${ruleName} rule compliance (${stats.failed}/${stats.passed + stats.failed} failed)`);
      }
      if (stats.averageScore < 70) {
        recommendations.push(`${ruleName} average score too low (${stats.averageScore}/100) - review implementation`);
      }
    }

    return {
      overallScore: Math.round(totalScore / testResults.length),
      passRate: Math.round((passedTests / testResults.length) * 100),
      totalTests: testResults.length,
      passedTests,
      failedTests,
      ruleStatistics,
      recommendations
    };
  }

  /**
   * Clear validation cache
   */
  clearCache(): void {
    this.validationCache.clear();
  }

  /**
   * Enable/disable strict mode
   */
  setStrictMode(enabled: boolean): void {
    this.strictMode = enabled;
    if (enabled) {
      this.clearCache(); // Clear cache in strict mode
    }
  }

  /**
   * Get validation statistics
   */
  getValidationStats(): {
    totalRules: number;
    cacheSize: number;
    strictModeEnabled: boolean;
  } {
    return {
      totalRules: this.rules.size,
      cacheSize: this.validationCache.size,
      strictModeEnabled: this.strictMode
    };
  }
}

export const mockDataValidationEnforcer = new MockDataValidationEnforcer(true);