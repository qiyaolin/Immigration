import { DataSource } from 'typeorm';
import { DatabaseConstraintValidator } from '../utils/databaseConstraintValidator';
import { DataValidator } from '../utils/validation';
import { AppDataSource } from '../config/database';

describe('Enhanced Test Data Validation', () => {
  let testDataSource: DataSource;
  let constraintValidator: DatabaseConstraintValidator;

  beforeAll(async () => {
    testDataSource = AppDataSource;
    
    if (!testDataSource.isInitialized) {
      await testDataSource.initialize();
    }
    
    constraintValidator = new DatabaseConstraintValidator(testDataSource);
  });

  afterAll(async () => {
    constraintValidator.clearCache();
    
    if (testDataSource.isInitialized) {
      await testDataSource.destroy();
    }
  });

  describe('Database Constraint Validation', () => {
    
    test('should validate NOT NULL constraints', async () => {
      const invalidData = {
        email: null, // NOT NULL violation
        role: 'customer',
        status: 'active'
      };

      const result = await constraintValidator.validateEntityConstraints('users', invalidData);
      
      expect(result.isValid).toBe(false);
      expect(result.constraintViolations.some(v => 
        v.constraintType === 'NOT_NULL' && v.columnName === 'email'
      )).toBe(true);
    });

    test('should validate UNIQUE constraints', async () => {
      const testEmail = `test_unique_${Date.now()}@example.com`;
      
      // Insert first user
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, ['test-user-1', testEmail, 'customer', 'active']);

      // Try to create duplicate
      const duplicateData = {
        id: 'test-user-2',
        email: testEmail, // Duplicate email
        role: 'consultant',
        status: 'active'
      };

      const result = await constraintValidator.validateEntityConstraints('users', duplicateData);
      
      expect(result.isValid).toBe(false);
      expect(result.constraintViolations.some(v => 
        v.constraintType === 'UNIQUE' && v.columnName.includes('email')
      )).toBe(true);

      // Cleanup
      await testDataSource.query(`DELETE FROM users WHERE email = $1`, [testEmail]);
    });

    test('should validate foreign key references', async () => {
      const caseData = {
        id: 'test-case-id',
        case_number: 'TEST2025001',
        customer_id: 'non-existent-user', // Invalid foreign key
        case_type: 'work_permit',
        status: 'consultation',
        priority: 'normal'
      };

      const result = await constraintValidator.validateEntityConstraints('cases', caseData);
      
      expect(result.isValid).toBe(false);
      expect(result.foreignKeyViolations.some(v => 
        v.reason === 'REFERENCE_NOT_EXISTS' && v.sourceColumn === 'customer_id'
      )).toBe(true);
    });

    test('should validate valid foreign key references', async () => {
      const testUserId = `test-user-${Date.now()}`;
      const testEmail = `valid_fk_${Date.now()}@example.com`;
      
      // Create valid user reference
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, [testUserId, testEmail, 'customer', 'active']);

      const validCaseData = {
        id: `test-case-${Date.now()}`,
        case_number: `TEST${Date.now()}`,
        customer_id: testUserId, // Valid foreign key
        case_type: 'work_permit',
        status: 'consultation',
        priority: 'normal'
      };

      const result = await constraintValidator.validateEntityConstraints('cases', validCaseData);
      
      expect(result.isValid).toBe(true);
      expect(result.foreignKeyViolations.filter(v => 
        v.sourceColumn === 'customer_id' && v.reason === 'REFERENCE_NOT_EXISTS'
      )).toHaveLength(0);

      // Cleanup
      await testDataSource.query(`DELETE FROM users WHERE id = $1`, [testUserId]);
    });
  });

  describe('Enhanced Validation Integration', () => {
    
    test('should combine application and database validation', async () => {
      const testUserId = `combined-user-${Date.now()}`;
      const testEmail = `combined_${Date.now()}@example.com`;
      
      // Create user for foreign key reference
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, [testUserId, testEmail, 'customer', 'active']);

      const testCaseData = {
        customer_id: testUserId,
        case_type: 'work_permit',
        assigned_consultant: 'non-existent-consultant', // Database level error
        priority: 'invalid_priority', // Application level error
        deadline: '2020-01-01', // Application level error (past date)
        notes: '<script>alert("xss")</script>Valid note' // XSS, will be sanitized
      };

      const caseValidationRules = {
        customer_id: { required: true, type: 'string' as const },
        case_type: { 
          required: true, 
          type: 'string' as const,
          allowedValues: ['study_permit', 'work_permit', 'pr_skilled', 'pr_experience', 'pr_family', 'citizenship']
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
        }
      };

      const result = await DataValidator.validateWithDatabaseConstraints(
        testDataSource,
        'cases',
        testCaseData,
        caseValidationRules
      );
      
      expect(result.isValid).toBe(false);
      expect(result.combinedErrors.length).toBeGreaterThan(0);
      
      // Application level errors
      expect(result.applicationValidation.errors.some(e => e.includes('priority'))).toBe(true);
      expect(result.applicationValidation.errors.some(e => e.includes('deadline'))).toBe(true);
      
      // Database level errors
      expect(result.databaseValidation.foreignKeyViolations.some((v: any) => 
        v.sourceColumn === 'assigned_consultant' && v.reason === 'REFERENCE_NOT_EXISTS'
      )).toBe(true);

      // Cleanup
      await testDataSource.query(`DELETE FROM users WHERE id = $1`, [testUserId]);
    });
  });

  describe('Foreign Key Integrity Validation', () => {
    
    test('should detect inactive user references', async () => {
      const inactiveUserId = `inactive-user-${Date.now()}`;
      const inactiveEmail = `inactive_${Date.now()}@example.com`;
      
      // Create inactive user
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, [inactiveUserId, inactiveEmail, 'customer', 'inactive']);

      const caseData = {
        id: `case-${Date.now()}`,
        case_number: `INACTIVE${Date.now()}`,
        customer_id: inactiveUserId,
        case_type: 'work_permit',
        status: 'consultation',
        priority: 'normal'
      };

      const result = await constraintValidator.validateEntityConstraints('cases', caseData);
      
      expect(result.isValid).toBe(false);
      expect(result.foreignKeyViolations.some(v => 
        v.reason === 'INVALID_STATUS' && v.sourceColumn === 'customer_id'
      )).toBe(true);

      // Cleanup
      await testDataSource.query(`DELETE FROM users WHERE id = $1`, [inactiveUserId]);
    });

    test('should validate cascade deletion safety', async () => {
      const userId = `cascade-user-${Date.now()}`;
      const userEmail = `cascade_${Date.now()}@example.com`;
      const caseId = `cascade-case-${Date.now()}`;
      const caseNumber = `CASCADE${Date.now()}`;
      
      // Create user and dependent case
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, [userId, userEmail, 'customer', 'active']);

      await testDataSource.query(`
        INSERT INTO cases (id, case_number, customer_id, case_type, status, priority) 
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [caseId, caseNumber, userId, 'work_permit', 'consultation', 'normal']);

      // Check deletion safety
      const safetyCheck = await constraintValidator.validateCascadeDeletionSafety('users', userId);
      
      expect(safetyCheck.isSafe).toBe(false);
      expect(safetyCheck.affectedTables).toContain('cases');
      expect(safetyCheck.warnings.length).toBeGreaterThan(0);

      // Cleanup
      await testDataSource.query(`DELETE FROM cases WHERE id = $1`, [caseId]);
      await testDataSource.query(`DELETE FROM users WHERE id = $1`, [userId]);
    });
  });

  describe('Batch Validation', () => {
    
    test('should validate multiple records with cross-reference checks', async () => {
      const baseTimestamp = Date.now();
      const testUserId = `batch-user-${baseTimestamp}`;
      const testEmail = `batch_${baseTimestamp}@example.com`;
      
      // Create user for foreign key reference
      await testDataSource.query(`
        INSERT INTO users (id, email, role, status) 
        VALUES ($1, $2, $3, $4)
      `, [testUserId, testEmail, 'customer', 'active']);

      const testCases = [
        {
          id: `case-1-${baseTimestamp}`,
          case_number: `BATCH1${baseTimestamp}`,
          customer_id: testUserId,
          case_type: 'work_permit',
          status: 'consultation',
          priority: 'normal'
        },
        {
          id: `case-2-${baseTimestamp}`,
          case_number: `BATCH2${baseTimestamp}`,
          customer_id: testUserId,
          case_type: 'study_permit',
          status: 'consultation',
          priority: 'high'
        },
        {
          id: `case-3-${baseTimestamp}`,
          case_number: `BATCH1${baseTimestamp}`, // Duplicate case number
          customer_id: testUserId,
          case_type: 'citizenship',
          status: 'consultation',
          priority: 'urgent'
        }
      ];

      const result = await constraintValidator.validateBatchConstraints('cases', testCases, {
        checkCrossReferences: true,
        strictMode: true
      });
      
      expect(result.isValid).toBe(false);
      expect(result.summary.invalid).toBe(1); // Should have one duplicate
      expect(result.results.some(r => 
        r.constraintViolations.some(v => v.violationType === 'BATCH_DUPLICATE_VALUE')
      )).toBe(true);

      // Cleanup
      await testDataSource.query(`DELETE FROM users WHERE id = $1`, [testUserId]);
    });
  });

  describe('Hardcoded Data Detection', () => {
    
    test('should reject hardcoded test data patterns', () => {
      const hardcodedPatterns = [
        '张文案', '李复核', 'John Smith', '约翰·史密斯',
        'A1234567', 'zhang@company.com', 'li@company.com',
        'test@example.com', 'user-1', 'case-001'
      ];

      const testData = {
        first_name: '张文案', // Hardcoded Chinese name
        last_name: 'Li',
        email: 'zhang@company.com', // Hardcoded email
        passport_number: 'A1234567' // Hardcoded passport
      };

      const testDataJson = JSON.stringify(testData);

      const detectedPatterns: string[] = [];
      hardcodedPatterns.forEach(pattern => {
        if (testDataJson.includes(pattern)) {
          detectedPatterns.push(pattern);
        }
      });

      expect(detectedPatterns.length).toBeGreaterThan(0);
      expect(detectedPatterns).toContain('张文案');
      expect(detectedPatterns).toContain('zhang@company.com');
      expect(detectedPatterns).toContain('A1234567');
    });

    test('should accept dynamic test data patterns', () => {
      const dynamicData = {
        id: `user_${Date.now()}`,
        email: `dynamic_${Math.random().toString(36).substring(7)}@example.com`,
        first_name: `TestUser_${Date.now()}`,
        case_number: `DYN${new Date().getFullYear()}${Math.floor(Math.random() * 999999).toString().padStart(6, '0')}`
      };

      const hardcodedPatterns = [
        '张文案', '李复核', 'John Smith', '约翰·史密斯',
        'A1234567', 'zhang@company.com', 'li@company.com'
      ];

      const testDataJson = JSON.stringify(dynamicData);

      hardcodedPatterns.forEach(pattern => {
        expect(testDataJson).not.toContain(pattern);
      });
    });
  });

  describe('Test Data Dependency Validation', () => {
    
    test('should validate test data dependency order', async () => {
      const testDataSet = [
        {
          tableName: 'cases',
          data: [{
            id: 'dep-case-1',
            case_number: 'DEP2025001',
            customer_id: 'dep-customer-1',
            case_type: 'work_permit',
            status: 'consultation',
            priority: 'normal'
          }]
        },
        {
          tableName: 'users',
          data: [{
            id: 'dep-customer-1',
            email: `dep_${Date.now()}@example.com`,
            role: 'customer',
            status: 'active'
          }]
        }
      ];

      const dependencyResult = await constraintValidator.validateTestDataDependencies(testDataSet);
      
      expect(dependencyResult.isValid).toBe(false); // Cases reference users that don't exist yet
      expect(dependencyResult.dependencyOrder).toEqual(['users', 'cases']);
      expect(dependencyResult.suggestions.some(s => s.includes('推荐顺序'))).toBe(true);
    });
  });

  describe('Performance Validation', () => {
    
    test('should cache constraint information for performance', async () => {
      const initialStats = constraintValidator.getCacheStats();
      
      // Execute multiple validations to populate cache
      for (let i = 0; i < 3; i++) {
        await constraintValidator.validateEntityConstraints('users', {
          id: `perf-test-${i}`,
          email: `perf_${i}_${Date.now()}@example.com`,
          role: 'customer',
          status: 'active'
        });
      }
      
      const finalStats = constraintValidator.getCacheStats();
      
      expect(finalStats.totalCacheEntries).toBeGreaterThan(initialStats.totalCacheEntries);
    });
  });

  describe('Error Handling', () => {
    
    test('should handle database connection errors gracefully', async () => {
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

    test('should handle malformed data gracefully', async () => {
      const malformedData = {
        email: { nested: 'object' }, // Wrong type
        role: ['array', 'value'], // Wrong type
        status: undefined
      };

      const result = await constraintValidator.validateEntityConstraints('users', malformedData);
      
      expect(result.isValid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });
  });

  describe('Data Validation Rules Integration', () => {
    
    test('should validate user data with correct rules', () => {
      const validUserData = {
        email: 'valid@example.com',
        role: 'customer',
        status: 'active'
      };

      const invalidUserData = {
        email: 'invalid-email',
        role: 'invalid_role',
        status: 'invalid_status'
      };

      const validResult = DataValidator.validateUserData(validUserData);
      const invalidResult = DataValidator.validateUserData(invalidUserData);

      expect(validResult.isValid).toBe(true);
      expect(invalidResult.isValid).toBe(false);
      expect(invalidResult.errors.some(e => e.includes('email'))).toBe(true);
      expect(invalidResult.errors.some(e => e.includes('role'))).toBe(true);
    });

    test('should validate case status transitions', () => {
      // Valid transitions
      expect(DataValidator.validateCaseStatusTransition('consultation', 'document_preparation')).toBe(true);
      expect(DataValidator.validateCaseStatusTransition('submitted', 'processing')).toBe(true);
      expect(DataValidator.validateCaseStatusTransition('processing', 'approved')).toBe(true);

      // Invalid transitions
      expect(DataValidator.validateCaseStatusTransition('approved', 'consultation')).toBe(false);
      expect(DataValidator.validateCaseStatusTransition('closed', 'processing')).toBe(false);
      expect(DataValidator.validateCaseStatusTransition('consultation', 'approved')).toBe(false);
    });

    test('should validate task assignment compatibility', () => {
      // Valid assignments
      expect(DataValidator.validateTaskAssignmentCompatibility('consultant', 'consultation')).toBe(true);
      expect(DataValidator.validateTaskAssignmentCompatibility('document_processor', 'document_review')).toBe(true);
      expect(DataValidator.validateTaskAssignmentCompatibility('manager', 'quality_check')).toBe(true);

      // Invalid assignments
      expect(DataValidator.validateTaskAssignmentCompatibility('customer', 'document_review')).toBe(false);
      expect(DataValidator.validateTaskAssignmentCompatibility('consultant', 'quality_check')).toBe(false);
    });
  });

  describe('Security Validation Enhancement', () => {
    
    test('should validate against SQL injection in test data', () => {
      const maliciousInputs = [
        "'; DROP TABLE users; --",
        "1' OR '1'='1",
        "admin'--",
        "' UNION SELECT password FROM users WHERE '1'='1"
      ];

      maliciousInputs.forEach(input => {
        const result = DataValidator.validateUserData({
          email: input,
          role: 'customer',
          status: 'active'
        });
        
        // Should be caught by application validation
        expect(result.isValid).toBe(false);
      });
    });

    test('should validate against XSS in test data', () => {
      const xssInputs = [
        '<script>alert("xss")</script>',
        '<img src="x" onerror="alert(1)">',
        'javascript:alert("xss")'
      ];

      xssInputs.forEach(input => {
        const caseData = {
          customer_id: 'test-customer',
          case_type: 'work_permit',
          notes: input
        };

        const rules = {
          customer_id: { required: true, type: 'string' as const },
          case_type: { required: true, type: 'string' as const },
          notes: { required: false, type: 'string' as const, sanitize: true }
        };

        const result = DataValidator.validate(caseData, rules);
        
        if (result.isValid && result.sanitizedData) {
          // Should be sanitized
          expect(result.sanitizedData.notes).not.toContain('<script>');
          expect(result.sanitizedData.notes).not.toContain('javascript:');
        }
      });
    });
  });
});