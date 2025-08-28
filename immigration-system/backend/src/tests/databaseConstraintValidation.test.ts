import { DataSource } from 'typeorm';
import { 
  DatabaseConstraintValidator, 
  TestDataValidationEnforcer,
  DatabaseConstraintValidationResult,
  ConstraintViolation,
  ForeignKeyViolation
} from '../utils/databaseConstraintValidator';
import { DataValidator, CASE_VALIDATION_RULES } from '../utils/validation';
import { AppDataSource } from '../config/database';
import { mockDataFactory } from '../services/mockDataFactory';

describe('Database Constraint Validation System', () => {
  let testDataSource: DataSource;
  let constraintValidator: DatabaseConstraintValidator;
  let testDataEnforcer: TestDataValidationEnforcer;

  beforeAll(async () => {
    testDataSource = AppDataSource;
    
    if (!testDataSource.isInitialized) {
      await testDataSource.initialize();
    }
    
    constraintValidator = new DatabaseConstraintValidator(testDataSource);
    testDataEnforcer = new TestDataValidationEnforcer(testDataSource);
  });

  afterAll(async () => {
    constraintValidator.clearCache();
    
    if (testDataSource.isInitialized) {
      await testDataSource.destroy();
    }
  });

  beforeEach(() => {
    constraintValidator.clearCache();
  });

  describe('DatabaseConstraintValidator', () => {
    
    describe('NOT NULL Constraint Validation', () => {
      test('should detect NOT NULL violations in user data', async () => {
        const invalidUserData = {
          email: null, // NOT NULL violation
          role: 'customer',
          status: 'active'
        };

        const result = await constraintValidator.validateEntityConstraints('users', invalidUserData);
        
        expect(result.isValid).toBe(false);
        expect(result.constraintViolations.some(v => 
          v.constraintType === 'NOT_NULL' && v.columnName === 'email'
        )).toBe(true);
      });

      test('should pass validation for complete user data', async () => {
        const validUserData = mockDataFactory.generateTestUser({ 
          locale: 'en-US', 
          seed: 'test-not-null' 
        }).user;

        const result = await constraintValidator.validateEntityConstraints('users', validUserData, {
          skipForeignKeyCheck: true // 跳过外键检查专注于NOT NULL测试
        });
        
        expect(result.isValid).toBe(true);
        expect(result.constraintViolations.filter(v => v.constraintType === 'NOT_NULL')).toHaveLength(0);
      });
    });

    describe('UNIQUE Constraint Validation', () => {
      test('should detect duplicate email violations', async () => {
        // 首先创建一个用户
        const existingUser = mockDataFactory.generateUserData({ seed: 'unique-test-1' });
        
        // 手动插入到数据库以建立基线
        await testDataSource.query(`
          INSERT INTO users (id, email, role, status) 
          VALUES ($1, $2, $3, $4) 
          ON CONFLICT (email) DO NOTHING
        `, [existingUser.id, existingUser.email, existingUser.role, existingUser.status]);

        // 尝试创建具有相同邮箱的用户
        const duplicateUser = {
          ...mockDataFactory.generateUserData({ seed: 'unique-test-2' }),
          email: existingUser.email // 使用相同邮箱
        };

        const result = await constraintValidator.validateEntityConstraints('users', duplicateUser);
        
        expect(result.isValid).toBe(false);
        expect(result.constraintViolations.some(v => 
          v.constraintType === 'UNIQUE' && v.columnName.includes('email')
        )).toBe(true);

        // 清理测试数据
        await testDataSource.query(`DELETE FROM users WHERE email = $1`, [existingUser.email]);
      });

      test('should detect duplicate case numbers', async () => {
        // 创建第一个案件
        const user = mockDataFactory.generateUserData({ seed: 'case-unique-1' });
        await testDataSource.query(`
          INSERT INTO users (id, email, role, status) 
          VALUES ($1, $2, $3, $4)
        `, [user.id, user.email, user.role, user.status]);

        const firstCase = mockDataFactory.generateCaseData({ seed: 'case-1' });
        firstCase.customer_id = user.id;
        await testDataSource.query(`
          INSERT INTO cases (id, case_number, customer_id, case_type, status, priority) 
          VALUES ($1, $2, $3, $4, $5, $6)
        `, [firstCase.id, firstCase.case_number, firstCase.customer_id, firstCase.case_type, firstCase.status, firstCase.priority]);

        // 尝试创建具有相同案件号的案件
        const duplicateCase = {
          ...mockDataFactory.generateCaseData({ seed: 'case-2' }),
          customer_id: user.id,
          case_number: firstCase.case_number // 使用相同案件号
        };

        const result = await constraintValidator.validateEntityConstraints('cases', duplicateCase);
        
        expect(result.isValid).toBe(false);
        expect(result.constraintViolations.some(v => 
          v.constraintType === 'UNIQUE' && v.columnName.includes('case_number')
        )).toBe(true);

        // 清理测试数据
        await testDataSource.query(`DELETE FROM cases WHERE case_number = $1`, [firstCase.case_number]);
        await testDataSource.query(`DELETE FROM users WHERE id = $1`, [user.id]);
      });
    });

    describe('CHECK Constraint Validation', () => {
      test('should validate enum constraints for user roles', async () => {
        const invalidUserData = {
          id: 'test-id',
          email: 'test@example.com',
          role: 'invalid_role', // 违反CHECK约束
          status: 'active'
        };

        const result = await constraintValidator.validateEntityConstraints('users', invalidUserData);
        
        // 应用级验证应该捕获这个错误
        const appValidation = DataValidator.validateUserData(invalidUserData);
        expect(appValidation.isValid).toBe(false);
        expect(appValidation.errors.some(e => e.includes('role'))).toBe(true);
      });

      test('should validate enum constraints for case types', async () => {
        const invalidCaseData = {
          customer_id: 'test-customer-id',
          case_type: 'invalid_case_type', // 违反CHECK约束
          status: 'consultation'
        };

        // 应用级验证应该捕获这个错误
        const appValidation = DataValidator.validateCaseData(invalidCaseData);
        expect(appValidation.isValid).toBe(false);
        expect(appValidation.errors.some(e => e.includes('case_type'))).toBe(true);
      });
    });

    describe('Foreign Key Integrity Checks', () => {
      test('should detect missing user reference in cases table', async () => {
        const caseData = {
          id: 'test-case-id',
          case_number: 'TEST2025001',
          customer_id: 'non-existent-user-id', // 不存在的用户引用
          case_type: 'work_permit',
          status: 'consultation',
          priority: 'normal'
        };

        const result = await constraintValidator.validateEntityConstraints('cases', caseData);
        
        expect(result.isValid).toBe(false);
        expect(result.foreignKeyViolations.some(v => 
          v.reason === 'REFERENCE_NOT_EXISTS' && 
          v.sourceColumn === 'customer_id'
        )).toBe(true);
      });

      test('should validate valid foreign key references', async () => {
        // 创建有效的用户引用
        const user = mockDataFactory.generateUserData({ seed: 'fk-test-user' });
        await testDataSource.query(`
          INSERT INTO users (id, email, role, status) 
          VALUES ($1, $2, $3, $4)
        `, [user.id, user.email, user.role, user.status]);

        const validCaseData = mockDataFactory.generateCaseData({ seed: 'fk-test-case' });
        validCaseData.customer_id = user.id;

        const result = await constraintValidator.validateEntityConstraints('cases', validCaseData);
        
        expect(result.isValid).toBe(true);
        expect(result.foreignKeyViolations.filter(v => 
          v.sourceColumn === 'customer_id' && v.reason === 'REFERENCE_NOT_EXISTS'
        )).toHaveLength(0);

        // 清理测试数据
        await testDataSource.query(`DELETE FROM cases WHERE id = $1`, [validCaseData.id]);
        await testDataSource.query(`DELETE FROM users WHERE id = $1`, [user.id]);
      });

      test('should detect inactive user references', async () => {
        // 创建非活跃用户
        const inactiveUser = {
          ...mockDataFactory.generateUserData({ seed: 'inactive-user' }),
          status: 'inactive'
        };
        
        await testDataSource.query(`
          INSERT INTO users (id, email, role, status) 
          VALUES ($1, $2, $3, $4)
        `, [inactiveUser.id, inactiveUser.email, inactiveUser.role, inactiveUser.status]);

        const caseData = mockDataFactory.generateCaseData({ seed: 'inactive-case' });
        caseData.customer_id = inactiveUser.id;

        const result = await constraintValidator.validateEntityConstraints('cases', caseData);
        
        expect(result.isValid).toBe(false);
        expect(result.foreignKeyViolations.some(v => 
          v.reason === 'INVALID_STATUS' && v.sourceColumn === 'customer_id'
        )).toBe(true);

        // 清理测试数据
        await testDataSource.query(`DELETE FROM users WHERE id = $1`, [inactiveUser.id]);
      });
    });

    describe('Batch Validation', () => {
      test('should validate multiple records with cross-reference checks', async () => {
        const testUser = mockDataFactory.generateUserData({ seed: 'batch-user' });
        
        // 插入用户作为外键引用
        await testDataSource.query(`
          INSERT INTO users (id, email, role, status) 
          VALUES ($1, $2, $3, $4)
        `, [testUser.id, testUser.email, testUser.role, testUser.status]);

        const testCases = [
          { ...mockDataFactory.generateCaseData({ seed: 'batch-case-1' }), customer_id: testUser.id },
          { ...mockDataFactory.generateCaseData({ seed: 'batch-case-2' }), customer_id: testUser.id },
          {
            ...mockDataFactory.generateCaseData({ seed: 'batch-case-3' }),
            customer_id: testUser.id,
            case_number: mockDataFactory.generateCaseData({ seed: 'batch-case-1' }).case_number // 重复的案件号
          }
        ];

        const result = await constraintValidator.validateBatchConstraints('cases', testCases, {
          checkCrossReferences: true,
          strictMode: true
        });
        
        expect(result.isValid).toBe(false);
        expect(result.summary.invalid).toBe(1); // 应该有一个重复
        expect(result.results.some(r => 
          r.constraintViolations.some(v => v.violationType === 'BATCH_DUPLICATE_VALUE')
        )).toBe(true);

        // 清理测试数据
        await testDataSource.query(`DELETE FROM cases WHERE customer_id = $1`, [testUser.id]);
        await testDataSource.query(`DELETE FROM users WHERE id = $1`, [testUser.id]);
      });
    });
  });

  describe('TestDataValidationEnforcer', () => {
    
    describe('Test Data Set Validation', () => {
      test('should validate complete test data dependencies', async () => {
        const testDataSet = [
          {
            tableName: 'users',
            data: [mockDataFactory.generateUserData({ seed: 'dep-user-1' })]
          },
          {
            tableName: 'customer_profiles', 
            data: [mockDataFactory.generateCustomerData({ seed: 'dep-profile-1' })]
          }
        ];

        // 确保外键引用正确
        // No user_id field in customer data, this was likely a different entity

        const result = await testDataEnforcer.validateTestDataSet(testDataSet);
        
        expect(result.isValid).toBe(true);
        expect(result.dependencyAnalysis.dependencyOrder).toContain('users');
      });

      test('should detect missing dependencies and provide recommendations', async () => {
        const testDataSet = [
          {
            tableName: 'cases',
            data: [{
              id: 'test-case-id',
              case_number: 'TEST2025001',
              customer_id: 'non-existent-customer', // 缺失的用户引用
              case_type: 'work_permit',
              status: 'consultation',
              priority: 'normal'
            }]
          }
        ];

        const result = await testDataEnforcer.validateTestDataSet(testDataSet);
        
        expect(result.isValid).toBe(false);
        expect(result.recommendations.length).toBeGreaterThan(0);
        expect(result.recommendations.some(r => r.includes('缺失的引用记录'))).toBe(true);
      });

      test('should provide correct dependency order for complex data sets', async () => {
        const testDataSet = [
          { tableName: 'cases', data: [{ ...mockDataFactory.generateCaseData({ seed: 'dep-case' }), customer_id: 'user-id' }] },
          { tableName: 'tasks', data: [mockDataFactory.generateTestTask({ seed: 'dep-task', caseId: 'case-id', assigneeId: 'user-id' }).task] },
          { tableName: 'users', data: [mockDataFactory.generateUserData({ seed: 'dep-user' })] },
          { tableName: 'customer_profiles', data: [mockDataFactory.generateCustomerData({ seed: 'dep-profile' })] }
        ];

        const result = await testDataEnforcer.validateTestDataSet(testDataSet);
        
        // 依赖顺序应该是: users -> customer_profiles -> cases -> tasks
        const expectedOrder = ['users', 'customer_profiles', 'cases', 'tasks'];
        expect(result.dependencyAnalysis.dependencyOrder).toEqual(expectedOrder);
      });
    });

    describe('Constraint-Compatible Test Data Generation', () => {
      test('should generate unique test data for multiple records', async () => {
        const templateUser = {
          email: 'template@example.com',
          role: 'customer',
          status: 'active'
        };

        const generatedUsers = await testDataEnforcer.generateConstraintCompatibleTestData(
          'users',
          templateUser,
          3
        );
        
        expect(generatedUsers).toHaveLength(3);
        
        // 验证所有邮箱都是唯一的
        const emails = generatedUsers.map(u => u.email);
        const uniqueEmails = new Set(emails);
        expect(uniqueEmails.size).toBe(3);
        
        // 验证邮箱格式仍然有效
        emails.forEach(email => {
          expect(email).toContain('@');
          expect(email).toMatch(/\S+@\S+\.\S+/);
        });
      });

      test('should ensure foreign key references exist in generated data', async () => {
        // 先创建用户作为外键引用
        const user = mockDataFactory.generateUserData({ seed: 'gen-user' });
        await testDataSource.query(`
          INSERT INTO users (id, email, role, status) 
          VALUES ($1, $2, $3, $4)
        `, [user.id, user.email, user.role, user.status]);

        const templateCase = {
          customer_id: user.id,
          case_type: 'work_permit',
          status: 'consultation',
          priority: 'normal'
        };

        const generatedCases = await testDataEnforcer.generateConstraintCompatibleTestData(
          'cases',
          templateCase,
          2
        );
        
        expect(generatedCases).toHaveLength(2);
        
        // 验证所有案件都引用有效用户
        for (const caseData of generatedCases) {
          expect(caseData.customer_id).toBe(user.id);
          
          const validation = await constraintValidator.validateEntityConstraints('cases', caseData);
          expect(validation.isValid).toBe(true);
        }

        // 清理测试数据
        for (const caseData of generatedCases) {
          await testDataSource.query(`DELETE FROM cases WHERE id = $1`, [caseData.id]);
        }
        await testDataSource.query(`DELETE FROM users WHERE id = $1`, [user.id]);
      });
    });

    describe('Constraint Validation Reports', () => {
      test('should generate comprehensive validation reports', async () => {
        const invalidTestData = [
          {
            email: null, // NOT NULL violation
            role: 'invalid_role', // CHECK constraint violation
            status: 'active'
          },
          {
            email: 'valid@example.com',
            role: 'customer',
            status: 'active'
          },
          {
            email: 'valid@example.com', // UNIQUE violation with previous record
            role: 'consultant',
            status: 'active'
          }
        ];

        const report = await testDataEnforcer.generateConstraintValidationReport('users', invalidTestData);
        
        expect(report.summary.totalRecords).toBe(3);
        expect(report.summary.validRecords).toBeLessThan(3);
        expect(report.summary.constraintViolationCount).toBeGreaterThan(0);
        expect(report.details.recommendations.length).toBeGreaterThan(0);
      });
    });
  });

  describe('Combined Application and Database Validation', () => {
    
    test('should perform comprehensive validation with both levels', async () => {
      // 创建引用用户
      const user = mockDataFactory.generateUserData({ seed: 'combined-user' });
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, [user.id, user.email, user.role, user.status]);

      const testCaseData = {
        customer_id: user.id,
        case_type: 'work_permit',
        assigned_consultant: 'non-existent-consultant', // 数据库级错误
        priority: 'invalid_priority', // 应用级错误
        deadline: '2020-01-01', // 应用级错误（过去日期）
        notes: '<script>alert("xss")</script>Valid note' // XSS，应用级会清理
      };

      const result = await DataValidator.validateWithDatabaseConstraints(
        testDataSource,
        'cases',
        testCaseData,
        { customer_id: { required: true, type: 'string' as const }, case_type: { required: true, type: 'string' as const } }
      );
      
      expect(result.isValid).toBe(false);
      expect(result.combinedErrors.length).toBeGreaterThan(0);
      
      // 应用级错误
      expect(result.applicationValidation.errors.some(e => e.includes('priority'))).toBe(true);
      expect(result.applicationValidation.errors.some(e => e.includes('deadline'))).toBe(true);
      
      // 数据库级错误
      expect(result.databaseValidation.foreignKeyViolations.some((v: ForeignKeyViolation) => 
        v.sourceColumn === 'assigned_consultant' && v.reason === 'REFERENCE_NOT_EXISTS'
      )).toBe(true);

      // 清理测试数据
      await testDataSource.query(`DELETE FROM users WHERE id = $1`, [user.id]);
    });

    test('should pass comprehensive validation for valid data', async () => {
      // 创建完整的测试数据依赖链
      const consultant = mockDataFactory.generateUserData({ 
        seed: 'valid-consultant',
        role: 'consultant' 
      });
      const customer = mockDataFactory.generateUserData({ 
        seed: 'valid-customer',
        role: 'customer' 
      });

      // 插入用户
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4), ($5, $6, $7, $8)
      `, [
        consultant.id, consultant.email, consultant.role, consultant.status,
        customer.id, customer.email, customer.role, customer.status
      ]);

      const validCaseData = {
        ...mockDataFactory.generateCaseData({ seed: 'valid-case' }),
        customer_id: customer.id,
        assigned_consultant: consultant.id
      };

      const result = await DataValidator.validateWithDatabaseConstraints(
        testDataSource,
        'cases',
        validCaseData,
CASE_VALIDATION_RULES
      );
      
      expect(result.isValid).toBe(true);
      expect(result.combinedErrors).toHaveLength(0);

      // 清理测试数据
      await testDataSource.query(`DELETE FROM cases WHERE id = $1`, [validCaseData.id]);
      await testDataSource.query(`DELETE FROM users WHERE id IN ($1, $2)`, [consultant.id, customer.id]);
    });
  });

  describe('Cascade Deletion Safety', () => {
    
    test('should detect unsafe deletions', async () => {
      // 创建有依赖关系的测试数据
      const user = mockDataFactory.generateUserData({ seed: 'cascade-user' });
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, [user.id, user.email, user.role, user.status]);

      const caseData = mockDataFactory.generateCaseData({ seed: 'cascade-case' });
      caseData.customer_id = user.id;
      await testDataSource.query(`
        INSERT INTO cases (id, case_number, customer_id, case_type, status, priority) 
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [caseData.id, caseData.case_number, caseData.customer_id, caseData.case_type, caseData.status, caseData.priority]);

      // 检查删除用户的安全性
      const safetyCheck = await constraintValidator.validateCascadeDeletionSafety('users', user.id);
      
      expect(safetyCheck.isSafe).toBe(false);
      expect(safetyCheck.affectedTables).toContain('cases');
      expect(safetyCheck.warnings.length).toBeGreaterThan(0);

      // 清理测试数据
      await testDataSource.query(`DELETE FROM cases WHERE id = $1`, [caseData.id]);
      await testDataSource.query(`DELETE FROM users WHERE id = $1`, [user.id]);
    });

    test('should confirm safe deletions for isolated records', async () => {
      const isolatedUser = mockDataFactory.generateUserData({ seed: 'isolated-user' });
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, [isolatedUser.id, isolatedUser.email, isolatedUser.role, isolatedUser.status]);

      const safetyCheck = await constraintValidator.validateCascadeDeletionSafety('users', isolatedUser.id);
      
      expect(safetyCheck.isSafe).toBe(true);
      expect(safetyCheck.affectedTables).toHaveLength(0);

      // 清理测试数据
      await testDataSource.query(`DELETE FROM users WHERE id = $1`, [isolatedUser.id]);
    });
  });

  describe('Performance and Caching', () => {
    
    test('should cache constraint information for performance', async () => {
      const initialCacheStats = constraintValidator.getCacheStats();
      
      // 执行多次相同的约束检查
      await constraintValidator.validateEntityConstraints('users', { email: 'test1@example.com', role: 'customer' });
      await constraintValidator.validateEntityConstraints('users', { email: 'test2@example.com', role: 'consultant' });
      await constraintValidator.validateEntityConstraints('users', { email: 'test3@example.com', role: 'admin' });
      
      const finalCacheStats = constraintValidator.getCacheStats();
      
      expect(finalCacheStats.totalCacheEntries).toBeGreaterThan(initialCacheStats.totalCacheEntries);
    });

    test('should clear cache when requested', async () => {
      // 填充缓存
      await constraintValidator.validateEntityConstraints('users', { email: 'cache@example.com', role: 'customer' });
      
      let cacheStats = constraintValidator.getCacheStats();
      expect(cacheStats.totalCacheEntries).toBeGreaterThan(0);
      
      // 清理缓存
      constraintValidator.clearCache();
      
      cacheStats = constraintValidator.getCacheStats();
      expect(cacheStats.totalCacheEntries).toBe(0);
    });
  });

  describe('Error Handling and Edge Cases', () => {
    
    test('should handle non-existent table gracefully', async () => {
      const result = await constraintValidator.validateEntityConstraints(
        'non_existent_table', 
        { field: 'value' }
      );
      
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes('validation failed'))).toBe(true);
    });

    test('should handle malformed data gracefully', async () => {
      const malformedData = {
        email: { nested: 'object' }, // 不应该是对象
        role: ['array', 'value'], // 不应该是数组
        status: undefined
      };

      const result = await constraintValidator.validateEntityConstraints('users', malformedData);
      
      expect(result.isValid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    test('should handle database connection errors gracefully', async () => {
      // 创建一个无效的数据源来模拟连接错误
      const invalidDataSource = new DataSource({
        type: 'postgres',
        host: 'invalid-host',
        port: 9999,
        username: 'invalid',
        password: 'invalid',
        database: 'invalid'
      });

      const invalidValidator = new DatabaseConstraintValidator(invalidDataSource);
      
      const result = await invalidValidator.validateEntityConstraints('users', { 
        email: 'test@example.com',
        role: 'customer' 
      });
      
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes('validation failed'))).toBe(true);
    });
  });

  describe('Integration with Mock Data Factory', () => {
    
    test('should validate mock data factory output against database constraints', async () => {
      // 生成Mock数据
      const user = mockDataFactory.generateUserData({ seed: 'mock-validation-user' });
      const customerProfile = mockDataFactory.generateCustomerData({ seed: 'mock-validation-profile' });

      // 验证Mock用户数据
      const userValidation = await constraintValidator.validateEntityConstraints('users', user);
      expect(userValidation.isValid).toBe(true);

      // 插入用户以建立外键引用
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, [user.id, user.email, user.role, user.status]);

      // 验证Mock客户档案数据
      const profileValidation = await constraintValidator.validateEntityConstraints('customer_profiles', customerProfile);
      expect(profileValidation.isValid).toBe(true);

      // 清理测试数据
      await testDataSource.query(`DELETE FROM users WHERE id = $1`, [user.id]);
    });

    test('should detect when mock data violates database constraints', async () => {
      // 修改Mock数据使其违反约束
      const invalidMockData = {
        ...mockDataFactory.generateUserData({ seed: 'invalid-mock' }),
        email: null, // NOT NULL violation
        role: 'invalid_role' // CHECK constraint violation
      };

      const result = await constraintValidator.validateEntityConstraints('users', invalidMockData);
      
      expect(result.isValid).toBe(false);
      expect(result.constraintViolations.some(v => v.constraintType === 'NOT_NULL')).toBe(true);
    });
  });

  describe('Real-World Scenarios', () => {
    
    test('should validate complete immigration case workflow data', async () => {
      // 创建完整的工作流程数据集
      const consultant = mockDataFactory.generateUserData({ seed: 'workflow-consultant', role: 'consultant' });
      const customer = mockDataFactory.generateUserData({ seed: 'workflow-customer', role: 'customer' });
      
      const testDataSet = [
        {
          tableName: 'users',
          data: [consultant, customer],
          insertOrder: 1
        },
        {
          tableName: 'customer_profiles',
          data: [mockDataFactory.generateCustomerData({ seed: 'workflow-profile' })],
          // Customer data doesn't have user_id field
          insertOrder: 2
        },
        {
          tableName: 'cases',
          data: [{
            ...mockDataFactory.generateCaseData({ seed: 'workflow-case' }),
            customer_id: customer.id,
            assigned_consultant: consultant.id
          }],
          insertOrder: 3
        }
      ];

      const result = await testDataEnforcer.validateTestDataSet(testDataSet);
      
      expect(result.isValid).toBe(true);
      expect(result.dependencyAnalysis.isValid).toBe(true);
      expect(result.recommendations).toHaveLength(0);
    });

    test('should handle complex multi-table validation scenarios', async () => {
      // 创建一个复杂场景：多个用户，多个案件，多个任务
      const users = [
        mockDataFactory.generateUserData({ seed: 'complex-user-1', role: 'customer' }),
        mockDataFactory.generateUserData({ seed: 'complex-user-2', role: 'consultant' }),
        mockDataFactory.generateUserData({ seed: 'complex-user-3', role: 'document_processor' })
      ];

      // 插入用户
      for (const user of users) {
        await testDataSource.query(`
          INSERT INTO users (id, email, role, status) 
          VALUES ($1, $2, $3, $4)
        `, [user.id, user.email, user.role, user.status]);
      }

      const cases = [
        {
          ...mockDataFactory.generateCaseData({ seed: 'complex-case-1' }),
          customer_id: users[0].id,
          assigned_consultant: users[1].id
        },
        {
          ...mockDataFactory.generateCaseData({ seed: 'complex-case-2' }),
          customer_id: users[0].id,
          assigned_processor: users[2].id
        }
      ];

      // 验证案件数据
      for (const caseData of cases) {
        const result = await constraintValidator.validateEntityConstraints('cases', caseData);
        expect(result.isValid).toBe(true);
      }

      // 清理测试数据
      await testDataSource.query(`DELETE FROM users WHERE id = ANY($1)`, [users.map(u => u.id)]);
    });
  });

  describe('Hardcoded Data Detection', () => {
    
    test('should detect hardcoded test data violations', () => {
      const hardcodedPatterns = [
        '张文案', '李复核', 'John Smith', '约翰·史密斯',
        'A1234567', 'zhang@company.com', 'li@company.com',
        'test@example.com', 'user-1', 'case-001'
      ];

      // 测试Mock数据不包含硬编码值
      const mockUser = mockDataFactory.generateUserData({ seed: 'hardcode-test' });
      const mockCase = mockDataFactory.generateCaseData({ seed: 'hardcode-case' });
      mockCase.customer_id = mockUser.id;
      const mockProfile = mockDataFactory.generateCustomerData({ seed: 'hardcode-profile' });

      const testDataJson = JSON.stringify({ mockUser, mockCase, mockProfile });

      hardcodedPatterns.forEach(pattern => {
        expect(testDataJson).not.toContain(pattern);
      });
    });

    test('should ensure consistent data generation with same seed', () => {
      const seed = 'consistency-test';
      
      const data1 = mockDataFactory.generateUserData({ seed });
      const data2 = mockDataFactory.generateUserData({ seed });
      
      expect(data1.email).toBe(data2.email);
      expect(data1.role).toBe(data2.role);
      expect(data1.status).toBe(data2.status);
    });

    test('should generate different data with different seeds', () => {
      const data1 = mockDataFactory.generateUserData({ seed: 'seed1' });
      const data2 = mockDataFactory.generateUserData({ seed: 'seed2' });
      
      expect(data1.email).not.toBe(data2.email);
      // 角色可能相同（因为是随机选择），但整体数据应该不同
      expect(JSON.stringify(data1)).not.toBe(JSON.stringify(data2));
    });
  });
});