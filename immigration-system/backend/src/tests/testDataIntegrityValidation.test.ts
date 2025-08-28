import { DataSource } from 'typeorm';
import { 
  TestDataIntegrityValidator, 
  TestDataValidationHelper, 
  TestDataIntegrityReport 
} from '../utils/testDataIntegrityValidator';
import { AppDataSource } from '../config/database';
import { mockDataFactory } from '../services/mockDataFactory';

describe('Test Data Integrity Validation System', () => {
  let testDataSource: DataSource;
  let integrityValidator: TestDataIntegrityValidator;
  let validationHelper: any;

  beforeAll(async () => {
    testDataSource = AppDataSource;
    
    if (!testDataSource.isInitialized) {
      await testDataSource.initialize();
    }
    
    integrityValidator = new TestDataIntegrityValidator(testDataSource);
    validationHelper = TestDataValidationHelper.createValidationAssertions(testDataSource);
  });

  afterAll(async () => {
    if (testDataSource.isInitialized) {
      await testDataSource.destroy();
    }
  });

  describe('Complete Test Data Integrity Validation', () => {
    
    test('should validate all aspects of test data integrity', async () => {
      // 生成有效的测试数据
      const user = mockDataFactory.generateUserData({ seed: 'integrity-user', locale: 'en-US' });
      
      // 插入用户以建立外键基础
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, [user.id, user.email, user.role, user.status]);

      const testCase = mockDataFactory.generateCaseData({ seed: 'integrity-case' });
      testCase.customer_id = user.id;
      
      const report = await integrityValidator.validateTestDataIntegrity('cases', [testCase], {
        checkApplicationValidation: true,
        checkDatabaseConstraints: true,
        checkHardcodedData: true,
        checkUICompatibility: true,
        strictMode: true
      });

      expect(report.isValid).toBe(true);
      expect(report.validRecords).toBe(1);
      expect(report.totalRecords).toBe(1);
      expect(report.recommendations).toHaveLength(0);

      // 清理测试数据
      await testDataSource.query(`DELETE FROM users WHERE id = $1`, [user.id]);
    });

    test('should detect multiple types of violations', async () => {
      // 创建包含多种违规的测试数据
      const problematicData = [
        {
          id: 'test-case-id',
          case_number: 'TEST2025001',
          customer_id: 'non-existent-user', // 外键违反
          case_type: 'invalid_type', // 应用级验证失败
          status: null, // NOT NULL违反
          priority: 'normal',
          notes: '张文案', // 硬编码数据
          assigned_consultant: null
        }
      ];

      const report = await integrityValidator.validateTestDataIntegrity('cases', problematicData);

      expect(report.isValid).toBe(false);
      expect(report.integrity.applicationValidation.failed).toBeGreaterThan(0);
      expect(report.integrity.databaseConstraints.failed).toBeGreaterThan(0);
      expect(report.integrity.hardcodedDataCheck.failed).toBeGreaterThan(0);
      expect(report.recommendations.length).toBeGreaterThan(0);
    });

    test('should provide actionable recommendations for fixing violations', async () => {
      const invalidData = [
        {
          customer_id: 'invalid-uuid-format',
          case_type: 'work_permit',
          assigned_consultant: 'non-existent-consultant',
          notes: 'John Smith' // 硬编码名称
        }
      ];

      const report = await integrityValidator.validateTestDataIntegrity('cases', invalidData);

      expect(report.recommendations).toEqual(
        expect.arrayContaining([
          expect.stringContaining('应用级验证失败'),
          expect.stringContaining('数据库约束违反'),
          expect.stringContaining('硬编码测试数据'),
          expect.stringContaining('mockDataFactory')
        ])
      );
    });
  });

  describe('Mock Data Factory Consistency Validation', () => {
    
    test('should detect inconsistencies with mock data factory', async () => {
      const seed = 'consistency-test';
      
      // 生成标准Mock数据
      const standardMockUser = mockDataFactory.generateUserData({ seed, locale: 'en-US' });
      
      // 创建修改过的数据
      const modifiedData = {
        ...standardMockUser,
        email: 'different@email.com' // 与期望不符
      };

      const consistencyCheck = await integrityValidator.validateMockDataFactoryConsistency(
        'users',
        [modifiedData],
        { seed, locale: 'en-US' }
      );

      expect(consistencyCheck.isConsistent).toBe(false);
      expect(consistencyCheck.inconsistencies.some(i => i.includes('email'))).toBe(true);
      expect(consistencyCheck.recommendations.some(r => r.includes('mockDataFactory'))).toBe(true);
    });

    test('should confirm consistency with proper mock data', async () => {
      const seed = 'proper-consistency-test';
      
      const mockUser = mockDataFactory.generateUserData({ seed, locale: 'en-US' });
      
      const consistencyCheck = await integrityValidator.validateMockDataFactoryConsistency(
        'users',
        [mockUser],
        { seed, locale: 'en-US' }
      );

      expect(consistencyCheck.isConsistent).toBe(true);
      expect(consistencyCheck.inconsistencies).toHaveLength(0);
    });
  });

  describe('Validated Test Data Set Generation', () => {
    
    test('should generate complete valid test data set', async () => {
      const tableConfigs = [
        { tableName: 'users', count: 2, seed: 'gen-users' },
        { tableName: 'customer_profiles', count: 1, seed: 'gen-profiles' },
        { tableName: 'cases', count: 2, seed: 'gen-cases' }
      ];

      const result = await integrityValidator.generateValidatedTestDataSet(tableConfigs);

      expect(result.success).toBe(true);
      expect(result.testDataSet).toHaveLength(3);
      expect(result.errors).toHaveLength(0);

      // 验证生成的数据顺序正确（用户 -> 客户档案 -> 案件）
      expect(result.testDataSet[0].tableName).toBe('users');
      expect(result.testDataSet[1].tableName).toBe('customer_profiles');
      expect(result.testDataSet[2].tableName).toBe('cases');

      // 验证外键引用正确
      const users = result.testDataSet[0].data;
      const profiles = result.testDataSet[1].data;
      const cases = result.testDataSet[2].data;

      expect(profiles[0].user_id).toBe(users[0].id);
      expect(cases.every(c => users.some(u => u.id === c.customer_id))).toBe(true);

      // 清理生成的测试数据
      for (const caseData of cases) {
        await testDataSource.query(`DELETE FROM cases WHERE id = $1`, [caseData.id]);
      }
      for (const profile of profiles) {
        await testDataSource.query(`DELETE FROM customer_profiles WHERE id = $1`, [profile.id]);
      }
      for (const user of users) {
        await testDataSource.query(`DELETE FROM users WHERE id = $1`, [user.id]);
      }
    });

    test('should handle generation failures gracefully', async () => {
      const invalidConfigs = [
        { tableName: 'non_existent_table', count: 1, seed: 'invalid' }
      ];

      const result = await integrityValidator.generateValidatedTestDataSet(invalidConfigs);

      expect(result.success).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });
  });

  describe('Validation Helper Assertions', () => {
    
    test('should pass assertion for valid test data', async () => {
      const user = mockDataFactory.generateUserData({ seed: 'assertion-user' });
      
      // 插入用户
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, [user.id, user.email, user.role, user.status]);

      const validCase = mockDataFactory.generateCaseData({ seed: 'assertion-case' });
      validCase.customer_id = user.id;

      // 应该不抛出异常
      await expect(
        validationHelper.assertValidTestData('cases', [validCase])
      ).resolves.not.toThrow();

      // 清理测试数据
      await testDataSource.query(`DELETE FROM users WHERE id = $1`, [user.id]);
    });

    test('should throw assertion error for invalid test data', async () => {
      const invalidData = [
        {
          customer_id: 'non-existent-user',
          case_type: 'invalid_type',
          status: 'consultation'
        }
      ];

      await expect(
        validationHelper.assertValidTestData('cases', invalidData)
      ).rejects.toThrow('测试数据验证失败');
    });

    test('should detect hardcoded data in assertions', () => {
      const hardcodedData = [
        {
          first_name: '张文案', // 硬编码中文名
          last_name: 'Li',
          email: 'zhang@company.com' // 硬编码邮箱
        }
      ];

      expect(() => {
        validationHelper.assertNoHardcodedData(hardcodedData);
      }).toThrow('检测到硬编码测试数据');
    });

    test('should validate foreign key integrity across multiple tables', async () => {
      // 创建有效的测试数据集
      const user = mockDataFactory.generateUserData({ seed: 'fk-integrity-user' });
      const profile = {
        ...mockDataFactory.generateCustomerData({ seed: 'fk-integrity-profile' }),
        user_id: user.id
      };

      const testDataSet = [
        { tableName: 'users', data: [user] },
        { tableName: 'customer_profiles', data: [profile] }
      ];

      // 应该不抛出异常
      await expect(
        validationHelper.assertForeignKeyIntegrity(testDataSet)
      ).resolves.not.toThrow();
    });
  });

  describe('Quick Validation Helper', () => {
    
    test('should provide quick validation for mock data', async () => {
      const user = mockDataFactory.generateUserData({ seed: 'quick-valid-user' });

      // 插入用户以供外键引用
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, [user.id, user.email, user.role, user.status]);

      const mockCase = mockDataFactory.generateCaseData({ seed: 'quick-valid-case' });
      mockCase.customer_id = user.id;

      const quickResult = await TestDataValidationHelper.quickValidateMockData(
        testDataSource,
        'cases',
        mockCase
      );

      expect(quickResult.isValid).toBe(true);
      expect(quickResult.issues).toHaveLength(0);
      expect(quickResult.fixes).toHaveLength(0);

      // 清理测试数据
      await testDataSource.query(`DELETE FROM users WHERE id = $1`, [user.id]);
    });

    test('should identify issues and provide fixes for problematic data', async () => {
      const problematicCase = {
        customer_id: 'non-existent-user',
        case_type: 'work_permit',
        status: 'consultation',
        notes: '张文案' // 硬编码数据
      };

      const quickResult = await TestDataValidationHelper.quickValidateMockData(
        testDataSource,
        'cases',
        problematicCase
      );

      expect(quickResult.isValid).toBe(false);
      expect(quickResult.issues.length).toBeGreaterThan(0);
      expect(quickResult.fixes.length).toBeGreaterThan(0);
      expect(quickResult.issues).toContain('外键引用问题');
      expect(quickResult.issues).toContain('硬编码数据检测');
    });
  });

  describe('Validation Configuration Generation', () => {
    
    test('should generate appropriate validation config for different scenarios', () => {
      // 标准配置
      const standardConfig = TestDataValidationHelper.generateValidationConfig('users');
      expect(standardConfig.checkApplicationValidation).toBe(true);
      expect(standardConfig.checkDatabaseConstraints).toBe(true);
      expect(standardConfig.checkHardcodedData).toBe(true);
      expect(standardConfig.strictMode).toBe(true);

      // 宽松配置
      const relaxedConfig = TestDataValidationHelper.generateValidationConfig('users', {
        strictMode: false,
        requireHardcodedCheck: false
      });
      expect(relaxedConfig.strictMode).toBe(false);
      expect(relaxedConfig.checkHardcodedData).toBe(false);
    });
  });

  describe('Real-World Integration Scenarios', () => {
    
    test('should validate immigration case workflow with complete integrity checks', async () => {
      // 创建完整的移民案例工作流程
      const consultant = mockDataFactory.generateUserData({ 
        seed: 'workflow-consultant', 
        role: 'consultant',
        locale: 'zh-CN' 
      });
      
      const customer = mockDataFactory.generateUserData({ 
        seed: 'workflow-customer', 
        role: 'customer',
        locale: 'zh-CN'
      });

      // 插入用户
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4), ($5, $6, $7, $8)
      `, [
        consultant.id, consultant.email, consultant.role, consultant.status,
        customer.id, customer.email, customer.role, customer.status
      ]);

      // 生成相关数据
      const customerProfile = {
        id: `profile_${customer.id}`,
        ...mockDataFactory.generateCustomerData({ seed: 'workflow-profile', locale: 'zh-CN' }),
        user_id: customer.id
      };

      const immigrationCase = {
        ...mockDataFactory.generateCaseData({ seed: 'workflow-case', locale: 'zh-CN' }),
        customer_id: customer.id,
        assigned_consultant: consultant.id
      };

      // 验证客户档案
      const profileReport = await integrityValidator.validateTestDataIntegrity(
        'customer_profiles', 
        [customerProfile]
      );

      expect(profileReport.isValid).toBe(true);

      // 验证移民案件
      const caseReport = await integrityValidator.validateTestDataIntegrity(
        'cases', 
        [immigrationCase]
      );

      expect(caseReport.isValid).toBe(true);

      // 使用断言助手验证完整工作流程
      const workflowDataSet = [
        { tableName: 'users', data: [consultant, customer] },
        { tableName: 'customer_profiles', data: [customerProfile] },
        { tableName: 'cases', data: [immigrationCase] }
      ];

      await expect(
        validationHelper.assertForeignKeyIntegrity(workflowDataSet)
      ).resolves.not.toThrow();

      // 清理测试数据
      await testDataSource.query(`DELETE FROM cases WHERE id = $1`, [immigrationCase.id]);
      await testDataSource.query(`DELETE FROM customer_profiles WHERE user_id = $1`, [customer.id]);
      await testDataSource.query(`DELETE FROM users WHERE id IN ($1, $2)`, [consultant.id, customer.id]);
    });

    test('should handle complex multi-language test scenarios', async () => {
      // 测试多语言环境下的数据完整性
      const chineseUser = mockDataFactory.generateUserData({ seed: 'chinese-user', locale: 'zh-CN' });
      const englishUser = mockDataFactory.generateUserData({ seed: 'english-user', locale: 'en-US' });

      const multiLanguageData = [chineseUser, englishUser];

      const report = await integrityValidator.validateTestDataIntegrity('users', multiLanguageData, {
        checkHardcodedData: true,
        strictMode: true
      });

      expect(report.isValid).toBe(true);
      expect(report.violations.hardcodedPatterns).toHaveLength(0);

      // 验证数据确实是不同语言的
      expect(chineseUser.email).not.toBe(englishUser.email);
      expect(JSON.stringify(chineseUser)).not.toBe(JSON.stringify(englishUser));
    });
  });

  describe('Performance and Scalability Testing', () => {
    
    test('should handle large batch validation efficiently', async () => {
      const largeUserSet = Array.from({ length: 50 }, (_, index) => 
        mockDataFactory.generateUserData({ seed: `batch-user-${index}`, locale: 'en-US' })
      );

      const startTime = Date.now();
      
      const report = await integrityValidator.validateTestDataIntegrity('users', largeUserSet, {
        strictMode: false // 提高性能
      });

      const endTime = Date.now();
      const executionTime = endTime - startTime;

      expect(report.totalRecords).toBe(50);
      expect(report.isValid).toBe(true);
      expect(executionTime).toBeLessThan(5000); // 应该在5秒内完成

      console.log(`大批量验证 (50条记录) 耗时: ${executionTime}ms`);
    });

    test('should cache validation results for repeated checks', async () => {
      const testUser = mockDataFactory.generateUserData({ seed: 'cache-test-user' });

      // 第一次验证
      const startTime1 = Date.now();
      await integrityValidator.validateTestDataIntegrity('users', [testUser]);
      const firstRunTime = Date.now() - startTime1;

      // 第二次验证（应该使用缓存）
      const startTime2 = Date.now();
      await integrityValidator.validateTestDataIntegrity('users', [testUser]);
      const secondRunTime = Date.now() - startTime2;

      // 第二次应该明显更快（使用了约束信息缓存）
      expect(secondRunTime).toBeLessThanOrEqual(firstRunTime);
      
      console.log(`缓存效果: 首次 ${firstRunTime}ms, 二次 ${secondRunTime}ms`);
    });
  });

  describe('Error Recovery and Edge Cases', () => {
    
    test('should handle database connection errors gracefully', async () => {
      // 创建无效的数据源
      const invalidDataSource = new DataSource({
        type: 'postgres',
        host: 'invalid-host',
        port: 9999,
        username: 'invalid',
        password: 'invalid',
        database: 'invalid'
      });

      const invalidValidator = new TestDataIntegrityValidator(invalidDataSource);
      const testData = [mockDataFactory.generateUserData({ seed: 'error-test' })];

      const report = await invalidValidator.validateTestDataIntegrity('users', testData);

      expect(report.isValid).toBe(false);
      expect(report.integrity.databaseConstraints.failed).toBeGreaterThan(0);
      expect(report.recommendations.some(r => r.includes('数据库约束违反'))).toBe(true);
    });

    test('should handle malformed test data', async () => {
      const malformedData = [
        {
          email: { nested: 'object' }, // 错误的数据类型
          role: ['array', 'instead', 'of', 'string'], // 数组而不是字符串
          status: undefined,
          // 缺失必需字段
        }
      ];

      const report = await integrityValidator.validateTestDataIntegrity('users', malformedData);

      expect(report.isValid).toBe(false);
      expect(report.integrity.applicationValidation.failed).toBeGreaterThan(0);
      expect(report.recommendations.some(r => r.includes('应用级验证失败'))).toBe(true);
    });

    test('should provide helpful error messages for missing dependencies', async () => {
      const caseWithoutUser = mockDataFactory.generateCaseData({ 
        seed: 'missing-dep-case' 
      });
      caseWithoutUser.customer_id = 'non-existent-user-id';

      const report = await integrityValidator.validateTestDataIntegrity('cases', [caseWithoutUser]);

      expect(report.isValid).toBe(false);
      expect(report.violations.foreignKeyViolations.some(v => 
        v.reason === 'REFERENCE_NOT_EXISTS' && v.sourceColumn === 'customer_id'
      )).toBe(true);
      
      expect(report.recommendations.some(r => 
        r.includes('先创建被引用的记录')
      )).toBe(true);
    });
  });

  describe('Compliance with CLAUDE.md Requirements', () => {
    
    test('should enforce dynamic mock data requirements', () => {
      // 生成测试数据
      const user1 = mockDataFactory.generateUserData({ seed: 'compliance-1' });
      const user2 = mockDataFactory.generateUserData({ seed: 'compliance-2' });

      // 验证种子一致性
      const user1Copy = mockDataFactory.generateUserData({ seed: 'compliance-1' });
      expect(user1.email).toBe(user1Copy.email);

      // 验证数据变化性
      expect(user1.email).not.toBe(user2.email);

      // 验证无硬编码
      validationHelper.assertNoHardcodedData([user1, user2]);

      expect(true).toBe(true); // 如果到这里说明所有检查都通过了
    });

    test('should validate UI configuration alignment', async () => {
      // 生成Mock用户数据进行UI配置对齐测试
      const mockUser = mockDataFactory.generateUserData({
        seed: 'ui-alignment-test',
        locale: 'zh-CN'
      });
      
      const mockCase = mockDataFactory.generateCaseData({
        seed: 'ui-alignment-case'
      });
      mockCase.customer_id = mockUser.id;
      
      const mockCustomer = mockDataFactory.generateCustomerData({
        seed: 'ui-alignment-customer',
        locale: 'zh-CN'
      });

      // 验证表单数据字段
      expect(mockCase.description).toBeDefined();
      expect(mockCase.description.length).toBeGreaterThan(50); // UI要求

      // 验证护照号码格式
      if (mockCustomer.passport_number) {
        expect(mockCustomer.passport_number).toMatch(/^[A-Z0-9]{6,15}$/);
      }

      // 验证无硬编码数据
      const testDataJson = JSON.stringify({ mockUser, mockCase, mockCustomer });
      const hardcodedPatterns = ['张文案', '李复核', 'John Smith', 'A1234567'];
      
      hardcodedPatterns.forEach(pattern => {
        expect(testDataJson).not.toContain(pattern);
      });
    });

    test('should validate test data generation consistency requirements', () => {
      const baseSeed = 'consistency-requirement';
      
      // 相同种子应该生成完全相同的数据
      const data1 = mockDataFactory.generateUserData({ seed: baseSeed });
      const data2 = mockDataFactory.generateUserData({ seed: baseSeed });
      
      expect(JSON.stringify(data1)).toBe(JSON.stringify(data2));

      // 不同种子应该生成不同的数据
      const data3 = mockDataFactory.generateUserData({ seed: `${baseSeed}-different` });
      expect(JSON.stringify(data1)).not.toBe(JSON.stringify(data3));

      // 本地化支持验证
      const chineseData = mockDataFactory.generateUserData({ seed: baseSeed, locale: 'zh-CN' });
      const englishData = mockDataFactory.generateUserData({ seed: baseSeed, locale: 'en-US' });
      
      // 应该根据locale生成不同的数据
      expect(chineseData.email).not.toBe(englishData.email);
    });
  });

  describe('Integration with Existing Test Framework', () => {
    
    test('should integrate with existing Jest test structure', async () => {
      // 模拟现有测试中的数据使用模式
      const testContext = {
        users: [] as any[],
        cases: [] as any[],
        profiles: [] as any[]
      };

      // 生成测试用户
      const testUsers = Array.from({ length: 3 }, (_, i) => 
        mockDataFactory.generateUserData({ seed: `integration-user-${i}` })
      );

      // 验证生成的用户数据
      for (const user of testUsers) {
        const quickValidation = await TestDataValidationHelper.quickValidateMockData(
          testDataSource,
          'users',
          user
        );
        
        expect(quickValidation.isValid).toBe(true);
        testContext.users.push(user);
      }

      // 生成案件数据并建立外键关系
      for (const user of testUsers) {
        await testDataSource.query(`
          INSERT INTO users (id, email, role, status) 
          VALUES ($1, $2, $3, $4)
        `, [user.id, user.email, user.role, user.status]);

        const testCase = mockDataFactory.generateCaseData({ 
          seed: `integration-case-${user.id}` 
        });
        testCase.customer_id = user.id;
        
        const caseValidation = await TestDataValidationHelper.quickValidateMockData(
          testDataSource,
          'cases',
          testCase
        );
        
        expect(caseValidation.isValid).toBe(true);
        testContext.cases.push(testCase);
      }

      // 验证完整的测试上下文
      const fullDataSet = [
        { tableName: 'users', data: testContext.users },
        { tableName: 'cases', data: testContext.cases }
      ];

      await expect(
        validationHelper.assertForeignKeyIntegrity(fullDataSet)
      ).resolves.not.toThrow();

      // 清理测试数据
      for (const case_ of testContext.cases) {
        await testDataSource.query(`DELETE FROM cases WHERE id = $1`, [case_.id]);
      }
      for (const user of testContext.users) {
        await testDataSource.query(`DELETE FROM users WHERE id = $1`, [user.id]);
      }
    });

    test('should provide detailed validation reports for debugging', async () => {
      // 创建一个复杂的测试场景用于报告生成
      const problematicData = [
        {
          // 有效数据
          id: 'valid-case-id',
          case_number: 'VALID2025001',
          customer_id: 'will-be-created',
          case_type: 'work_permit',
          status: 'consultation',
          priority: 'normal'
        },
        {
          // 无效数据
          id: 'invalid-case-id',
          case_number: 'INVALID', // 格式错误
          customer_id: 'non-existent', // 外键错误
          case_type: 'invalid_type', // 枚举错误
          status: null, // NOT NULL错误
          priority: 'urgent',
          notes: 'John Smith' // 硬编码错误
        }
      ];

      // 创建一个用户供第一个案件引用
      const validUser = mockDataFactory.generateUserData({ seed: 'report-user' });
      problematicData[0].customer_id = validUser.id;

      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, [validUser.id, validUser.email, validUser.role, validUser.status]);

      const detailedReport = await integrityValidator.validateTestDataIntegrity(
        'cases', 
        problematicData,
        { strictMode: true }
      );

      // 验证报告的完整性和有用性
      expect(detailedReport.totalRecords).toBe(2);
      expect(detailedReport.validRecords).toBeLessThan(2);
      expect(detailedReport.isValid).toBe(false);

      // 验证报告包含所有类型的违规
      expect(detailedReport.integrity.applicationValidation.failed).toBeGreaterThan(0);
      expect(detailedReport.integrity.databaseConstraints.failed).toBeGreaterThan(0);
      expect(detailedReport.integrity.hardcodedDataCheck.failed).toBeGreaterThan(0);

      // 验证建议的实用性
      expect(detailedReport.recommendations.length).toBeGreaterThan(3);
      expect(detailedReport.recommendations.some(r => r.includes('mockDataFactory'))).toBe(true);

      // 清理测试数据
      await testDataSource.query(`DELETE FROM users WHERE id = $1`, [validUser.id]);
    });
  });
});