import { DataSource } from 'typeorm';
import { DatabaseConstraintValidator, TestDataValidationEnforcer } from './databaseConstraintValidator';
import { DataValidator } from './validation';
import { mockDataFactory } from '../services/mockDataFactory';

/**
 * 测试数据完整性验证器
 * 提供测试数据的完整性验证，包括约束检查、外键完整性和硬编码检测
 */
export class TestDataIntegrityValidator {
  private dataSource: DataSource;
  private constraintValidator: DatabaseConstraintValidator;
  private testDataEnforcer: TestDataValidationEnforcer;

  constructor(dataSource: DataSource) {
    this.dataSource = dataSource;
    this.constraintValidator = new DatabaseConstraintValidator(dataSource);
    this.testDataEnforcer = new TestDataValidationEnforcer(dataSource);
  }

  /**
   * 执行完整的测试数据验证流程
   */
  async validateTestDataIntegrity(
    tableName: string,
    testData: Record<string, any>[],
    options: {
      checkApplicationValidation?: boolean;
      checkDatabaseConstraints?: boolean;
      checkHardcodedData?: boolean;
      checkUICompatibility?: boolean;
      strictMode?: boolean;
    } = {}
  ): Promise<TestDataIntegrityReport> {
    const {
      checkApplicationValidation = true,
      checkDatabaseConstraints = true,
      checkHardcodedData = true,
      checkUICompatibility = true,
      strictMode = true
    } = options;

    const report: TestDataIntegrityReport = {
      tableName,
      totalRecords: testData.length,
      validRecords: 0,
      integrity: {
        applicationValidation: { passed: 0, failed: 0, errors: [] },
        databaseConstraints: { passed: 0, failed: 0, errors: [] },
        hardcodedDataCheck: { passed: 0, failed: 0, errors: [] },
        uiCompatibility: { passed: 0, failed: 0, errors: [] }
      },
      violations: {
        constraintViolations: [],
        foreignKeyViolations: [],
        hardcodedPatterns: [],
        uiCompatibilityIssues: []
      },
      recommendations: [],
      isValid: true
    };

    // 1. 应用级验证
    if (checkApplicationValidation) {
      await this.performApplicationValidation(tableName, testData, report, strictMode);
    }

    // 2. 数据库约束验证
    if (checkDatabaseConstraints) {
      await this.performDatabaseConstraintValidation(tableName, testData, report, strictMode);
    }

    // 3. 硬编码数据检测
    if (checkHardcodedData) {
      this.performHardcodedDataCheck(testData, report);
    }

    // 4. UI兼容性验证
    if (checkUICompatibility) {
      await this.performUICompatibilityCheck(tableName, testData, report);
    }

    // 5. 生成综合建议
    this.generateComprehensiveRecommendations(report);

    // 6. 计算最终结果
    report.validRecords = this.calculateValidRecords(report);
    report.isValid = report.validRecords === report.totalRecords;

    return report;
  }

  /**
   * 执行应用级验证
   */
  private async performApplicationValidation(
    tableName: string,
    testData: Record<string, any>[],
    report: TestDataIntegrityReport,
    _strictMode: boolean
  ): Promise<void> {
    const validationRules = this.getValidationRules(tableName);
    
    if (!validationRules) {
      report.recommendations.push(`警告: 表 ${tableName} 没有定义应用级验证规则`);
      return;
    }

    for (const data of testData) {
      try {
        const validation = DataValidator.validate(data, validationRules);
        
        if (validation.isValid) {
          report.integrity.applicationValidation.passed++;
        } else {
          report.integrity.applicationValidation.failed++;
          report.integrity.applicationValidation.errors.push(...validation.errors);
        }
      } catch (error) {
        report.integrity.applicationValidation.failed++;
        report.integrity.applicationValidation.errors.push(
          `应用验证错误: ${error instanceof Error ? error.message : '未知错误'}`
        );
      }
    }
  }

  /**
   * 执行数据库约束验证
   */
  private async performDatabaseConstraintValidation(
    tableName: string,
    testData: Record<string, any>[],
    report: TestDataIntegrityReport,
    strictMode: boolean
  ): Promise<void> {
    try {
      const batchResult = await this.constraintValidator.validateBatchConstraints(
        tableName,
        testData,
        { strictMode, checkCrossReferences: true }
      );

      report.integrity.databaseConstraints.passed = batchResult.summary.valid;
      report.integrity.databaseConstraints.failed = batchResult.summary.invalid;
      report.integrity.databaseConstraints.errors = batchResult.summary.totalErrors;

      // 收集违反详情
      batchResult.results.forEach(result => {
        report.violations.constraintViolations.push(...result.constraintViolations);
        report.violations.foreignKeyViolations.push(...result.foreignKeyViolations);
      });

    } catch (error) {
      report.integrity.databaseConstraints.failed = testData.length;
      report.integrity.databaseConstraints.errors.push(
        `数据库约束验证失败: ${error instanceof Error ? error.message : '未知错误'}`
      );
    }
  }

  /**
   * 执行硬编码数据检测
   */
  private performHardcodedDataCheck(
    testData: Record<string, any>[],
    report: TestDataIntegrityReport
  ): void {
    const hardcodedPatterns = [
      // 中文硬编码模式
      '张文案', '李复核', '王处理', '约翰·史密斯',
      // 英文硬编码模式
      'John Smith', 'Jane Doe', 'Test User', 'Admin User',
      // 邮箱硬编码模式
      'zhang@company.com', 'li@company.com', 'test@example.com', 'admin@test.com',
      // ID硬编码模式
      'user-1', 'case-001', 'annotation-1', 'test-id-123',
      // 护照硬编码模式
      'A1234567', 'G12345678', 'E123456789',
      // 其他硬编码模式
      'Test Case', '测试案例', '示例数据', 'Sample Data'
    ];

    const testDataJson = JSON.stringify(testData);
    const detectedPatterns: string[] = [];

    hardcodedPatterns.forEach(pattern => {
      if (testDataJson.includes(pattern)) {
        detectedPatterns.push(pattern);
      }
    });

    if (detectedPatterns.length === 0) {
      report.integrity.hardcodedDataCheck.passed = testData.length;
    } else {
      report.integrity.hardcodedDataCheck.failed = testData.length;
      report.integrity.hardcodedDataCheck.errors.push(
        `检测到硬编码模式: ${detectedPatterns.join(', ')}`
      );
      report.violations.hardcodedPatterns = detectedPatterns;
    }
  }

  /**
   * 执行UI兼容性验证
   */
  private async performUICompatibilityCheck(
    tableName: string,
    testData: Record<string, any>[],
    report: TestDataIntegrityReport
  ): Promise<void> {
    try {
      // 这里应该与前端的UI配置服务集成
      // 暂时实现基本的字段存在性检查
      const expectedFields = this.getExpectedUIFields(tableName);
      
      for (const data of testData) {
        const missingFields = expectedFields.filter(field => 
          !(field in data) || data[field] === undefined || data[field] === null
        );

        if (missingFields.length === 0) {
          report.integrity.uiCompatibility.passed++;
        } else {
          report.integrity.uiCompatibility.failed++;
          report.integrity.uiCompatibility.errors.push(
            `缺失UI必需字段: ${missingFields.join(', ')}`
          );
          report.violations.uiCompatibilityIssues.push(...missingFields);
        }
      }
    } catch (error) {
      report.integrity.uiCompatibility.failed = testData.length;
      report.integrity.uiCompatibility.errors.push(
        `UI兼容性验证失败: ${error instanceof Error ? error.message : '未知错误'}`
      );
    }
  }

  /**
   * 生成综合建议
   */
  private generateComprehensiveRecommendations(report: TestDataIntegrityReport): void {
    const recommendations = report.recommendations;

    // 应用验证建议
    if (report.integrity.applicationValidation.failed > 0) {
      recommendations.push('应用级验证失败，请检查数据格式和类型是否正确');
      if (report.integrity.applicationValidation.errors.length > 0) {
        recommendations.push('具体错误请查看 applicationValidation.errors 字段');
      }
    }

    // 数据库约束建议
    if (report.integrity.databaseConstraints.failed > 0) {
      recommendations.push('数据库约束违反，请检查外键引用和约束条件');
      
      const uniqueViolations = report.violations.constraintViolations
        .filter(v => v.constraintType === 'UNIQUE');
      if (uniqueViolations.length > 0) {
        recommendations.push('检测到唯一性约束违反，建议使用不同的种子值生成测试数据');
      }

      const fkViolations = report.violations.foreignKeyViolations
        .filter(v => v.reason === 'REFERENCE_NOT_EXISTS');
      if (fkViolations.length > 0) {
        recommendations.push('检测到外键引用不存在，请先创建被引用的记录');
        const missingRefs = new Set(fkViolations.map(v => `${v.targetTable}.${v.targetColumn}`));
        recommendations.push(`缺失的引用: ${Array.from(missingRefs).join(', ')}`);
      }
    }

    // 硬编码数据建议
    if (report.integrity.hardcodedDataCheck.failed > 0) {
      recommendations.push('检测到硬编码测试数据，违反动态Mock数据规范');
      recommendations.push('请使用 mockDataFactory 生成动态测试数据');
      if (report.violations.hardcodedPatterns.length > 0) {
        recommendations.push(`发现的硬编码模式: ${report.violations.hardcodedPatterns.join(', ')}`);
      }
    }

    // UI兼容性建议
    if (report.integrity.uiCompatibility.failed > 0) {
      recommendations.push('UI兼容性检查失败，请确保测试数据包含前端所需的所有字段');
      if (report.violations.uiCompatibilityIssues.length > 0) {
        const missingFields = new Set(report.violations.uiCompatibilityIssues);
        recommendations.push(`缺失的UI字段: ${Array.from(missingFields).join(', ')}`);
      }
    }
  }

  /**
   * 计算有效记录数
   */
  private calculateValidRecords(report: TestDataIntegrityReport): number {
    const checkCounts = [
      report.integrity.applicationValidation.passed || 0,
      report.integrity.databaseConstraints.passed || 0,
      report.integrity.hardcodedDataCheck.passed || 0,
      report.integrity.uiCompatibility.passed || 0
    ];

    // 取最小值（所有检查都必须通过）
    return Math.min(...checkCounts);
  }

  /**
   * 获取表对应的验证规则
   */
  private getValidationRules(tableName: string): Record<string, any> | null {
    const ruleMap: Record<string, any> = {
      'users': {
        email: { required: true, type: 'email', maxLength: 255 },
        role: { 
          required: true, 
          type: 'string', 
          allowedValues: ['customer', 'consultant', 'document_processor', 'manager', 'admin'] 
        },
        status: { 
          required: false, 
          type: 'string', 
          allowedValues: ['active', 'inactive', 'pending'] 
        }
      },
      'cases': {
        customer_id: { 
          required: true, 
          type: 'string',
          pattern: /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/
        },
        case_type: { 
          required: true, 
          type: 'string',
          allowedValues: ['study_permit', 'work_permit', 'pr_skilled', 'pr_experience', 'pr_family', 'citizenship']
        },
        status: {
          required: false,
          type: 'string',
          allowedValues: ['consultation', 'document_preparation', 'submitted', 'processing', 'approved', 'rejected', 'closed']
        },
        priority: {
          required: false,
          type: 'string',
          allowedValues: ['low', 'normal', 'high', 'urgent']
        }
      },
      'customer_profiles': {
        user_id: { 
          required: true, 
          type: 'string',
          pattern: /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/
        },
        first_name: { required: true, type: 'string', minLength: 1, maxLength: 100 },
        last_name: { required: true, type: 'string', minLength: 1, maxLength: 100 },
        passport_number: { required: true, type: 'string', minLength: 6, maxLength: 15 },
        preferred_language: {
          required: true,
          type: 'string',
          allowedValues: ['zh-CN', 'zh-TW', 'en', 'fr']
        }
      },
      'tasks': {
        case_id: { 
          required: true, 
          type: 'string',
          pattern: /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/
        },
        assigned_to: { 
          required: true, 
          type: 'string',
          pattern: /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/
        },
        title: { required: true, type: 'string', minLength: 1, maxLength: 255 },
        task_type: { required: true, type: 'string', maxLength: 100 }
      }
    };

    return ruleMap[tableName] || null;
  }

  /**
   * 获取表的期望UI字段
   */
  private getExpectedUIFields(tableName: string): string[] {
    const fieldMap: Record<string, string[]> = {
      'users': ['email', 'role', 'status'],
      'cases': ['customer_id', 'case_type', 'status', 'priority', 'case_number'],
      'customer_profiles': ['user_id', 'first_name', 'last_name', 'passport_number', 'preferred_language', 'phone'],
      'tasks': ['case_id', 'assigned_to', 'title', 'task_type', 'priority', 'status']
    };

    return fieldMap[tableName] || [];
  }

  /**
   * 验证测试数据与Mock数据工厂的一致性
   */
  async validateMockDataFactoryConsistency(
    tableName: string,
    testData: Record<string, any>[],
    mockOptions: { locale?: string; seed?: string } = {}
  ): Promise<{
    isConsistent: boolean;
    inconsistencies: string[];
    recommendations: string[];
  }> {
    const inconsistencies: string[] = [];
    const recommendations: string[] = [];

    try {
      // 使用相同种子生成Mock数据进行比较
      for (const data of testData) {
        if (mockOptions.seed) {
          let expectedData: any;
          
          switch (tableName) {
            case 'users':
              expectedData = mockDataFactory.generateUserData({
                ...mockOptions,
                locale: mockOptions.locale as 'zh-CN' | 'en-US' | undefined
              });
              break;
            case 'customer_profiles':
              expectedData = mockDataFactory.generateCustomerData({
                ...mockOptions,
                locale: mockOptions.locale as 'zh-CN' | 'en-US' | undefined
              });
              break;
            case 'cases':
              // 需要用户ID作为参数
              if (data.customer_id) {
                expectedData = mockDataFactory.generateCaseData({
                  ...mockOptions,
                  locale: mockOptions.locale as 'zh-CN' | 'en-US' | undefined
                });
                expectedData.customer_id = data.customer_id;
              }
              break;
            default:
              continue;
          }

          if (expectedData) {
            // 比较关键字段的一致性
            const keyFields = this.getKeyFields(tableName);
            
            keyFields.forEach(field => {
              if (data[field] !== expectedData[field]) {
                inconsistencies.push(
                  `字段 ${field} 不一致: 期望 '${expectedData[field]}', 实际 '${data[field]}'`
                );
              }
            });
          }
        }
      }

      if (inconsistencies.length > 0) {
        recommendations.push('检测到与Mock数据工厂生成的数据不一致');
        recommendations.push('建议使用 mockDataFactory.generate* 方法生成测试数据');
        recommendations.push('确保相同种子生成相同数据，不同种子生成不同数据');
      }

    } catch (error) {
      inconsistencies.push(`Mock数据一致性检查失败: ${error instanceof Error ? error.message : '未知错误'}`);
    }

    return {
      isConsistent: inconsistencies.length === 0,
      inconsistencies,
      recommendations
    };
  }

  /**
   * 生成约束兼容的测试数据集
   */
  async generateValidatedTestDataSet(
    tableConfigs: {
      tableName: string;
      count: number;
      template?: Record<string, any>;
      seed?: string;
    }[]
  ): Promise<{
    success: boolean;
    testDataSet: { tableName: string; data: Record<string, any>[] }[];
    validationReport: any;
    errors: string[];
  }> {
    const testDataSet: { tableName: string; data: Record<string, any>[] }[] = [];
    const errors: string[] = [];

    try {
      // 1. 按依赖顺序生成数据
      const sortedConfigs = await this.sortConfigsByDependencies(tableConfigs);
      const entityCache = new Map<string, any[]>(); // 缓存生成的实体以供外键引用

      for (const config of sortedConfigs) {
        const { tableName, count, template } = config;
        const _seed = config.seed;
        
        // 生成模板数据
        let baseTemplate = template || {};
        
        // 自动填充外键引用
        baseTemplate = await this.autoFillForeignKeyReferences(tableName, baseTemplate, entityCache);
        
        // 生成约束兼容的数据
        const generatedData = await this.testDataEnforcer.generateConstraintCompatibleTestData(
          tableName,
          baseTemplate,
          count
        );

        if (generatedData.length < count) {
          errors.push(`表 ${tableName}: 只生成了 ${generatedData.length}/${count} 条有效记录`);
        }

        testDataSet.push({ tableName, data: generatedData });
        entityCache.set(tableName, generatedData);
      }

      // 2. 验证完整数据集
      const validationReport = await this.testDataEnforcer.validateTestDataSet(testDataSet);

      return {
        success: errors.length === 0 && validationReport.isValid,
        testDataSet,
        validationReport,
        errors
      };

    } catch (error) {
      return {
        success: false,
        testDataSet: [],
        validationReport: null,
        errors: [`生成验证测试数据集失败: ${error instanceof Error ? error.message : '未知错误'}`]
      };
    }
  }

  /**
   * 自动填充外键引用
   */
  private async autoFillForeignKeyReferences(
    tableName: string,
    template: Record<string, any>,
    entityCache: Map<string, any[]>
  ): Promise<Record<string, any>> {
    const foreignKeys = await this.constraintValidator['getForeignKeyConstraints'](tableName);
    const updatedTemplate = { ...template };

    for (const fk of foreignKeys) {
      if (!updatedTemplate[fk.source_column]) {
        // 尝试从缓存中找到有效的引用
        const targetEntities = entityCache.get(fk.target_table);
        
        if (targetEntities && targetEntities.length > 0) {
          // 使用第一个可用的实体
          updatedTemplate[fk.source_column] = targetEntities[0][fk.target_column];
        } else {
          // 从数据库中查找有效引用
          try {
            const validRef = await this.findValidReference(fk.target_table, fk.target_column);
            if (validRef) {
              updatedTemplate[fk.source_column] = validRef;
            }
          } catch (error) {
            console.warn(`无法为 ${tableName}.${fk.source_column} 找到有效的外键引用`);
          }
        }
      }
    }

    return updatedTemplate;
  }

  /**
   * 查找有效的外键引用
   */
  private async findValidReference(targetTable: string, targetColumn: string): Promise<any | null> {
    try {
      // 优先查找活跃状态的记录
      let query = `SELECT ${targetColumn} FROM ${targetTable} WHERE status = 'active' LIMIT 1`;
      let result = await this.dataSource.query(query);
      
      if (result.length > 0) {
        return result[0][targetColumn];
      }

      // 如果没有状态字段或没有活跃记录，获取任何记录
      query = `SELECT ${targetColumn} FROM ${targetTable} LIMIT 1`;
      result = await this.dataSource.query(query);
      
      return result.length > 0 ? result[0][targetColumn] : null;
    } catch (error) {
      console.warn(`查找 ${targetTable}.${targetColumn} 的有效引用失败:`, error);
      return null;
    }
  }

  /**
   * 按依赖关系排序配置
   */
  private async sortConfigsByDependencies(
    configs: { tableName: string; count: number; template?: Record<string, any>; seed?: string }[]
  ): Promise<typeof configs> {
    // 获取依赖关系
    const dependencyMap = new Map<string, string[]>();
    
    for (const config of configs) {
      const foreignKeys = await this.constraintValidator['getForeignKeyConstraints'](config.tableName);
      const dependencies = foreignKeys.map((fk: any) => fk.target_table);
      dependencyMap.set(config.tableName, dependencies);
    }

    // 拓扑排序
    const visited = new Set<string>();
    const result: typeof configs = [];
    
    const visit = (tableName: string) => {
      if (visited.has(tableName)) return;
      visited.add(tableName);
      
      const dependencies = dependencyMap.get(tableName) || [];
      dependencies.forEach(dep => {
        if (dependencyMap.has(dep)) {
          visit(dep);
        }
      });
      
      const config = configs.find(c => c.tableName === tableName);
      if (config) {
        result.push(config);
      }
    };
    
    configs.forEach(config => visit(config.tableName));
    
    return result;
  }

  /**
   * 获取表的关键字段用于一致性检查
   */
  private getKeyFields(tableName: string): string[] {
    const keyFieldMap: Record<string, string[]> = {
      'users': ['email', 'role'],
      'cases': ['case_number', 'case_type', 'priority'],
      'customer_profiles': ['first_name', 'last_name', 'passport_number'],
      'tasks': ['title', 'task_type', 'priority']
    };

    return keyFieldMap[tableName] || [];
  }
}

/**
 * 测试数据完整性报告接口
 */
export interface TestDataIntegrityReport {
  tableName: string;
  totalRecords: number;
  validRecords: number;
  integrity: {
    applicationValidation: { passed: number; failed: number; errors: string[] };
    databaseConstraints: { passed: number; failed: number; errors: string[] };
    hardcodedDataCheck: { passed: number; failed: number; errors: string[] };
    uiCompatibility: { passed: number; failed: number; errors: string[] };
  };
  violations: {
    constraintViolations: any[];
    foreignKeyViolations: any[];
    hardcodedPatterns: string[];
    uiCompatibilityIssues: string[];
  };
  recommendations: string[];
  isValid: boolean;
}

/**
 * 测试数据验证助手函数
 */
export class TestDataValidationHelper {
  
  /**
   * 快速验证Mock数据的数据库兼容性
   */
  static async quickValidateMockData(
    dataSource: DataSource,
    tableName: string,
    mockData: Record<string, any>
  ): Promise<{
    isValid: boolean;
    issues: string[];
    fixes: string[];
  }> {
    const validator = new TestDataIntegrityValidator(dataSource);
    const report = await validator.validateTestDataIntegrity(tableName, [mockData], {
      strictMode: false // 快速验证模式
    });

    const issues: string[] = [];
    const fixes: string[] = [];

    // 提取主要问题
    if (report.violations.constraintViolations.length > 0) {
      issues.push('约束违反检测');
      fixes.push('检查数据类型和格式是否符合数据库schema');
    }

    if (report.violations.foreignKeyViolations.length > 0) {
      issues.push('外键引用问题');
      fixes.push('确保所有外键引用的记录存在且状态有效');
    }

    if (report.violations.hardcodedPatterns.length > 0) {
      issues.push('硬编码数据检测');
      fixes.push('使用mockDataFactory动态生成数据，避免硬编码');
    }

    return {
      isValid: report.isValid,
      issues,
      fixes
    };
  }

  /**
   * 生成测试数据验证配置
   */
  static generateValidationConfig(
    tableName: string,
    requirements: {
      requireForeignKeyValidation?: boolean;
      requireUniqueValidation?: boolean;
      requireHardcodedCheck?: boolean;
      strictMode?: boolean;
    } = {}
  ): {
    checkApplicationValidation: boolean;
    checkDatabaseConstraints: boolean;
    checkHardcodedData: boolean;
    checkUICompatibility: boolean;
    strictMode: boolean;
  } {
    const {
      requireForeignKeyValidation = true,
      requireUniqueValidation = true,
      requireHardcodedCheck = true,
      strictMode = true
    } = requirements;

    return {
      checkApplicationValidation: true, // 总是检查应用级验证
      checkDatabaseConstraints: requireForeignKeyValidation || requireUniqueValidation,
      checkHardcodedData: requireHardcodedCheck,
      checkUICompatibility: true, // 总是检查UI兼容性
      strictMode
    };
  }

  /**
   * 创建测试数据验证断言助手
   */
  static createValidationAssertions(dataSource: DataSource) {
    const validator = new TestDataIntegrityValidator(dataSource);

    return {
      /**
       * 断言测试数据完全有效
       */
      async assertValidTestData(
        tableName: string, 
        testData: Record<string, any>[]
      ): Promise<void> {
        const report = await validator.validateTestDataIntegrity(tableName, testData);
        
        if (!report.isValid) {
          const errorMessage = [
            `测试数据验证失败 (表: ${tableName})`,
            `有效记录: ${report.validRecords}/${report.totalRecords}`,
            '错误详情:',
            ...report.recommendations
          ].join('\n');
          
          throw new Error(errorMessage);
        }
      },

      /**
       * 断言无硬编码数据
       */
      assertNoHardcodedData(testData: Record<string, any>[]): void {
        const hardcodedPatterns = [
          '张文案', '李复核', 'John Smith', '约翰·史密斯',
          'A1234567', 'zhang@company.com', 'li@company.com',
          'test@example.com', 'user-1', 'case-001'
        ];

        const testDataJson = JSON.stringify(testData);
        const detectedPatterns = hardcodedPatterns.filter(pattern => 
          testDataJson.includes(pattern)
        );

        if (detectedPatterns.length > 0) {
          throw new Error(
            `检测到硬编码测试数据，违反动态Mock数据规范。检测到的模式: ${detectedPatterns.join(', ')}`
          );
        }
      },

      /**
       * 断言外键引用完整性
       */
      async assertForeignKeyIntegrity(
        testDataSet: { tableName: string; data: Record<string, any>[] }[]
      ): Promise<void> {
        const dependencyAnalysis = await validator['testDataEnforcer'].validateTestDataSet(testDataSet);
        
        if (!dependencyAnalysis.isValid) {
          const errorMessage = [
            '外键引用完整性验证失败',
            '建议的创建顺序: ' + dependencyAnalysis.dependencyAnalysis.dependencyOrder.join(' -> '),
            ...dependencyAnalysis.recommendations
          ].join('\n');
          
          throw new Error(errorMessage);
        }
      }
    };
  }
}