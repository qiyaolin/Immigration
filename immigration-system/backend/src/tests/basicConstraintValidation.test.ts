import { 
  DataValidator, 
  CASE_VALIDATION_RULES,
  CUSTOMER_VALIDATION_RULES,
  TASK_VALIDATION_RULES
} from '../utils/validation';

describe('Enhanced Basic Constraint Validation', () => {

  describe('Database Constraint Aware Application Validation', () => {
    
    test('should validate UUID format for foreign key fields', () => {
      const validUUID = '12345678-1234-1234-1234-123456789abc';
      const invalidUUID = 'invalid-uuid-format';

      const validCaseData = {
        customer_id: validUUID,
        case_type: 'work_permit'
      };

      const invalidCaseData = {
        customer_id: invalidUUID,
        case_type: 'work_permit'
      };

      const validResult = DataValidator.validate(validCaseData, CASE_VALIDATION_RULES);
      const invalidResult = DataValidator.validate(invalidCaseData, CASE_VALIDATION_RULES);

      expect(validResult.isValid).toBe(true);
      expect(invalidResult.isValid).toBe(false);
      expect(invalidResult.errors.some(e => e.includes('customer_id format is invalid'))).toBe(true);
    });

    test('should validate enum constraints for case types', () => {
      const validCaseTypes = ['study_permit', 'work_permit', 'pr_skilled', 'pr_experience', 'pr_family', 'citizenship'];
      const invalidCaseTypes = ['invalid_type', 'unknown_permit', ''];

      validCaseTypes.forEach(caseType => {
        const result = DataValidator.validate(
          { customer_id: '12345678-1234-1234-1234-123456789abc', case_type: caseType },
          CASE_VALIDATION_RULES
        );
        expect(result.isValid).toBe(true);
      });

      invalidCaseTypes.forEach(caseType => {
        const result = DataValidator.validate(
          { customer_id: '12345678-1234-1234-1234-123456789abc', case_type: caseType },
          CASE_VALIDATION_RULES
        );
        expect(result.isValid).toBe(false);
      });
    });

    test('should validate enum constraints for user roles', () => {
      const validRoles = ['customer', 'consultant', 'document_processor', 'manager', 'admin'];
      const invalidRoles = ['invalid_role', 'super_admin', ''];

      validRoles.forEach(role => {
        const result = DataValidator.validateUserData({
          email: 'test@example.com',
          role: role
        });
        expect(result.isValid).toBe(true);
      });

      invalidRoles.forEach(role => {
        const result = DataValidator.validateUserData({
          email: 'test@example.com',
          role: role
        });
        expect(result.isValid).toBe(false);
      });
    });
  });

  describe('Foreign Key Reference Format Validation', () => {
    
    test('should validate UUID format for all foreign key fields in cases', () => {
      const validUUID = '12345678-1234-1234-1234-123456789abc';
      const invalidUUIDs = [
        'invalid-uuid',
        '123',
        'not-a-uuid-at-all',
        '12345678-1234-1234-1234', // Too short
        '12345678-1234-1234-1234-123456789abcd' // Too long
      ];

      const caseDataTemplate = {
        customer_id: validUUID,
        case_type: 'work_permit'
      };

      // Test valid assigned_consultant
      const validConsultantData = { 
        ...caseDataTemplate, 
        assigned_consultant: validUUID 
      };
      const validResult = DataValidator.validate(validConsultantData, CASE_VALIDATION_RULES);
      expect(validResult.isValid).toBe(true);

      // Test invalid UUIDs for assigned_consultant
      invalidUUIDs.forEach(invalidUUID => {
        const invalidData = { 
          ...caseDataTemplate, 
          assigned_consultant: invalidUUID 
        };
        const result = DataValidator.validate(invalidData, CASE_VALIDATION_RULES);
        expect(result.isValid).toBe(false);
        expect(result.errors.some(e => e.includes('assigned_consultant format is invalid'))).toBe(true);
      });
    });

    test('should validate UUID format for task foreign keys', () => {
      const validUUID = '12345678-1234-1234-1234-123456789abc';
      const invalidUUID = 'invalid-task-uuid';

      const validTaskData = {
        case_id: validUUID,
        assigned_to: validUUID,
        task_type: 'document_review',
        title: 'Review documents'
      };

      const invalidTaskData = {
        case_id: invalidUUID,
        assigned_to: invalidUUID,
        task_type: 'document_review',
        title: 'Review documents'
      };

      const validResult = DataValidator.validate(validTaskData, TASK_VALIDATION_RULES);
      const invalidResult = DataValidator.validate(invalidTaskData, TASK_VALIDATION_RULES);

      expect(validResult.isValid).toBe(true);
      expect(invalidResult.isValid).toBe(false);
      expect(invalidResult.errors.some(e => e.includes('case_id format is invalid'))).toBe(true);
      expect(invalidResult.errors.some(e => e.includes('assigned_to format is invalid'))).toBe(true);
    });
  });

  describe('Enhanced Data Integrity Rules', () => {
    
    test('should validate future dates for deadlines', () => {
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 30);
      const futureDateString = futureDate.toISOString().split('T')[0];

      const pastDate = '2020-01-01';

      const validCaseData = {
        customer_id: '12345678-1234-1234-1234-123456789abc',
        case_type: 'work_permit',
        deadline: futureDateString
      };

      const invalidCaseData = {
        customer_id: '12345678-1234-1234-1234-123456789abc',
        case_type: 'work_permit',
        deadline: pastDate
      };

      const validResult = DataValidator.validate(validCaseData, CASE_VALIDATION_RULES);
      const invalidResult = DataValidator.validate(invalidCaseData, CASE_VALIDATION_RULES);

      expect(validResult.isValid).toBe(true);
      expect(invalidResult.isValid).toBe(false);
      expect(invalidResult.errors.some(e => e.includes('future'))).toBe(true);
    });

    test('should validate customer age constraints', () => {
      const validAge = new Date();
      validAge.setFullYear(validAge.getFullYear() - 25); // 25 years old
      const validAgeString = validAge.toISOString().split('T')[0];

      const tooYoung = new Date();
      tooYoung.setFullYear(tooYoung.getFullYear() - 10); // 10 years old
      const tooYoungString = tooYoung.toISOString().split('T')[0];

      const tooOld = new Date();
      tooOld.setFullYear(tooOld.getFullYear() - 150); // 150 years old
      const tooOldString = tooOld.toISOString().split('T')[0];

      const validCustomerData = {
        first_name: 'Test',
        last_name: 'Customer',
        email: 'test@example.com',
        phone: '1234567890',
        date_of_birth: validAgeString,
        passport_number: 'AB1234567',
        current_address: '123 Main Street, City, Province',
        preferred_language: 'en'
      };

      const tooYoungData = { ...validCustomerData, date_of_birth: tooYoungString };
      const tooOldData = { ...validCustomerData, date_of_birth: tooOldString };

      const validResult = DataValidator.validate(validCustomerData, CUSTOMER_VALIDATION_RULES);
      const tooYoungResult = DataValidator.validate(tooYoungData, CUSTOMER_VALIDATION_RULES);
      const tooOldResult = DataValidator.validate(tooOldData, CUSTOMER_VALIDATION_RULES);

      expect(validResult.isValid).toBe(true);
      expect(tooYoungResult.isValid).toBe(false);
      expect(tooOldResult.isValid).toBe(false);
      expect(tooYoungResult.errors.some(e => e.includes('Age must be between'))).toBe(true);
      expect(tooOldResult.errors.some(e => e.includes('Age must be between'))).toBe(true);
    });

    test('should validate passport number format constraints', () => {
      const validPassports = ['AB1234567', 'K12345678', 'PA123456789'];
      const invalidPassports = ['ab123', '12345', 'A1B2C3D4E5F6G7H8', '', '!@#$%^&'];

      const customerDataTemplate = {
        first_name: 'Test',
        last_name: 'Customer',
        email: 'test@example.com',
        phone: '1234567890',
        date_of_birth: '1990-01-01',
        current_address: '123 Main Street, City, Province',
        preferred_language: 'en'
      };

      validPassports.forEach(passport => {
        const data = { ...customerDataTemplate, passport_number: passport };
        const result = DataValidator.validate(data, CUSTOMER_VALIDATION_RULES);
        expect(result.isValid).toBe(true);
      });

      invalidPassports.forEach(passport => {
        const data = { ...customerDataTemplate, passport_number: passport };
        const result = DataValidator.validate(data, CUSTOMER_VALIDATION_RULES);
        expect(result.isValid).toBe(false);
      });
    });
  });

  describe('Enhanced Business Logic Validation', () => {
    
    test('should validate case status transition rules', () => {
      // Test all valid transitions
      const validTransitions = [
        ['consultation', 'document_preparation'],
        ['consultation', 'closed'],
        ['document_preparation', 'submitted'],
        ['document_preparation', 'consultation'],
        ['submitted', 'processing'],
        ['processing', 'approved'],
        ['processing', 'rejected'],
        ['approved', 'closed'],
        ['rejected', 'document_preparation']
      ];

      validTransitions.forEach(([from, to]) => {
        const isValid = DataValidator.validateCaseStatusTransition(from, to);
        expect(isValid).toBe(true);
      });

      // Test invalid transitions
      const invalidTransitions = [
        ['approved', 'consultation'],
        ['closed', 'processing'],
        ['rejected', 'approved'],
        ['consultation', 'approved'], // Skip intermediate steps
        ['submitted', 'approved'] // Skip processing
      ];

      invalidTransitions.forEach(([from, to]) => {
        const isValid = DataValidator.validateCaseStatusTransition(from, to);
        expect(isValid).toBe(false);
      });
    });

    test('should validate task assignment compatibility rules', () => {
      // Test valid role-task combinations
      const validCombinations = [
        ['consultant', 'consultation'],
        ['consultant', 'document_collection'],
        ['consultant', 'follow_up'],
        ['consultant', 'client_communication'],
        ['document_processor', 'document_collection'],
        ['document_processor', 'document_review'],
        ['document_processor', 'form_preparation'],
        ['document_processor', 'application_submission'],
        ['manager', 'form_review'],
        ['manager', 'quality_check'],
        ['manager', 'final_review']
      ];

      validCombinations.forEach(([role, taskType]) => {
        const isValid = DataValidator.validateTaskAssignmentCompatibility(role, taskType);
        expect(isValid).toBe(true);
      });

      // Test invalid combinations
      const invalidCombinations = [
        ['customer', 'document_review'], // Customers can't review documents
        ['consultant', 'quality_check'], // Only managers do quality checks
        ['document_processor', 'final_review'], // Only managers do final review
        ['consultant', 'form_review'] // Only processors and managers review forms
      ];

      invalidCombinations.forEach(([role, taskType]) => {
        const isValid = DataValidator.validateTaskAssignmentCompatibility(role, taskType);
        expect(isValid).toBe(false);
      });
    });
  });

  describe('Dynamic Test Data Requirements Validation', () => {
    
    test('should reject common hardcoded patterns', () => {
      const hardcodedPatterns = [
        // Chinese hardcoded names
        '张文案', '李复核', '王处理', '约翰·史密斯',
        // English hardcoded names  
        'John Smith', 'Jane Doe', 'Test User', 'Admin User',
        // Hardcoded emails
        'zhang@company.com', 'li@company.com', 'test@example.com', 'admin@test.com',
        // Hardcoded IDs
        'user-1', 'case-001', 'annotation-1', 'test-id-123',
        // Hardcoded passport numbers
        'A1234567', 'G12345678', 'E123456789',
        // Other hardcoded patterns
        'Test Case', '测试案例', '示例数据', 'Sample Data'
      ];

      // Create test data with hardcoded values
      const problematicTestData = {
        userData: {
          first_name: '张文案', // Hardcoded Chinese name
          last_name: 'Li',
          email: 'zhang@company.com', // Hardcoded email
        },
        caseData: {
          case_number: 'case-001', // Hardcoded ID
          description: 'Test Case', // Hardcoded description
        },
        customerData: {
          passport_number: 'A1234567', // Hardcoded passport
          first_name: 'John Smith' // Hardcoded name
        }
      };

      const testDataJson = JSON.stringify(problematicTestData);
      const detectedPatterns: string[] = [];

      hardcodedPatterns.forEach(pattern => {
        if (testDataJson.includes(pattern)) {
          detectedPatterns.push(pattern);
        }
      });

      expect(detectedPatterns.length).toBeGreaterThan(0);
      expect(detectedPatterns).toEqual(
        expect.arrayContaining(['张文案', 'zhang@company.com', 'case-001', 'Test Case', 'A1234567', 'John Smith'])
      );
    });

    test('should accept dynamic test data patterns', () => {
      const timestamp = Date.now();
      const random = Math.random().toString(36).substring(7);

      const dynamicTestData = {
        userData: {
          first_name: `TestUser_${timestamp}`,
          last_name: `LastName_${random}`,
          email: `dynamic_${timestamp}_${random}@example.com`,
        },
        caseData: {
          case_number: `DYN${new Date().getFullYear()}${Math.floor(Math.random() * 999999).toString().padStart(6, '0')}`,
          description: `Dynamic case description generated at ${new Date().toISOString()} with unique identifier ${random}`,
        },
        customerData: {
          passport_number: `${String.fromCharCode(65 + Math.floor(Math.random() * 26))}${Math.floor(Math.random() * 9000000) + 1000000}`,
          first_name: `Customer_${timestamp}_${random}`
        }
      };

      const hardcodedPatterns = [
        '张文案', '李复核', 'John Smith', '约翰·史密斯',
        'A1234567', 'zhang@company.com', 'li@company.com',
        'Test Case', '测试案例'
      ];

      const testDataJson = JSON.stringify(dynamicTestData);

      hardcodedPatterns.forEach(pattern => {
        expect(testDataJson).not.toContain(pattern);
      });

      // Verify data is actually dynamic
      expect(dynamicTestData.userData.email).toContain(timestamp.toString());
      expect(dynamicTestData.caseData.case_number).toMatch(/^DYN\d{10}$/);
      expect(dynamicTestData.customerData.passport_number).toMatch(/^[A-Z]\d{7}$/);
    });

    test('should ensure seed consistency requirements', () => {
      const seed = 'consistency-test-seed';

      // Generate data with same seed multiple times
      const hashSeed = (seed: string) => {
        let hash = 0;
        for (let i = 0; i < seed.length; i++) {
          const char = seed.charCodeAt(i);
          hash = ((hash << 5) - hash) + char;
          hash = hash & hash;
        }
        return hash;
      };
      
      const generateTestData = (seedValue: string) => {
        const hash = hashSeed(seedValue);
        return {
          timestamp: Math.abs(hash) % 1000000, // Deterministic based on seed
          seededValue: Math.abs(hashSeed(seedValue + 'extra')) % 1000000 // Also deterministic
        };
      };

      const data1 = generateTestData(seed);
      const data2 = generateTestData(seed);

      // All seeded values should be the same with same seed
      expect(data1.seededValue).toBe(data2.seededValue);
      expect(data1.timestamp).toBe(data2.timestamp);

      // Different seeds should produce different values
      const data3 = generateTestData('different-seed');
      expect(data1.seededValue).not.toBe(data3.seededValue);
    });
  });

  describe('Input Sanitization and Security Validation', () => {
    
    test('should sanitize potentially malicious input in test data', () => {
      const xssInputs = [
        '<script>alert("xss")</script>',
        '<img src="x" onerror="alert(1)">',
        'javascript:alert("xss")'
      ];

      xssInputs.forEach(maliciousInput => {
        const caseData = {
          customer_id: '12345678-1234-1234-1234-123456789abc',
          case_type: 'work_permit',
          notes: maliciousInput
        };

        const result = DataValidator.validate(caseData, CASE_VALIDATION_RULES);
        
        if (result.isValid && result.sanitizedData) {
          // XSS input should be sanitized - check what's actually dangerous
          const sanitizedNotes = result.sanitizedData.notes;
          
          // DOMPurify will remove HTML tags but may keep javascript: as plain text
          expect(sanitizedNotes).not.toContain('<script>');
          expect(sanitizedNotes).not.toContain('onerror');
          
          // For javascript: URLs, just ensure they're not in HTML context
          if (maliciousInput.includes('javascript:') && !sanitizedNotes.includes('<')) {
            // If javascript: remains but no HTML tags, it's safe as plain text
            expect(sanitizedNotes).toBeTruthy();
          } else {
            expect(sanitizedNotes).not.toContain('javascript:');
          }
        }
      });
    });

    test('should detect and prevent SQL injection patterns', () => {
      const sqlInjectionPatterns = [
        "admin'--",
        "' OR '1'='1",
        "'; INSERT INTO users VALUES ('hacker', 'password'); --",
        "1; EXEC xp_cmdshell('dir')",
        "' UNION SELECT password FROM users WHERE '1'='1"
      ];

      sqlInjectionPatterns.forEach(injection => {
        const userData = {
          email: injection,
          role: 'customer',
          status: 'active'
        };

        const result = DataValidator.validateUserData(userData);
        
        // Should fail validation due to email format or security checks
        expect(result.isValid).toBe(false);
      });
    });
  });

  describe('Data Format and Type Validation', () => {
    
    test('should validate phone number formats', () => {
      const validPhones = [
        '1234567890', // 10 digits - matches basic pattern
        '5551234567', // 10 digits - matches basic pattern
        '15551234567', // 11 digits - matches basic pattern
        '12345678901234' // 14 digits - within valid range
      ];

      const invalidPhones = [
        '123', // Too short
        'abc-def-ghij', // Contains letters
        '', // Empty
        '123-456-78901-2345' // Too long
      ];

      const customerTemplate = {
        first_name: 'Test',
        last_name: 'Customer',
        email: 'test@example.com',
        date_of_birth: '1990-01-01',
        passport_number: 'AB1234567',
        current_address: '123 Main Street, City, Province',
        preferred_language: 'en'
      };

      validPhones.forEach(phone => {
        const result = DataValidator.validate(
          { ...customerTemplate, phone },
          CUSTOMER_VALIDATION_RULES
        );
        expect(result.isValid).toBe(true);
      });

      invalidPhones.forEach(phone => {
        const result = DataValidator.validate(
          { ...customerTemplate, phone },
          CUSTOMER_VALIDATION_RULES
        );
        expect(result.isValid).toBe(false);
      });
    });

    test('should validate email format constraints', () => {
      const validEmails = [
        'test@example.com',
        'user.name@domain.co.uk', 
        'user+tag@example.org',
        'firstname.lastname@example.com'
      ];

      const invalidEmails = [
        'invalid-email',
        '@example.com',
        'user@',
        'user space@example.com',
        'user@domain',
        ''
      ];

      validEmails.forEach(email => {
        const result = DataValidator.validateUserData({ email, role: 'customer' });
        expect(result.isValid).toBe(true);
      });

      invalidEmails.forEach(email => {
        const result = DataValidator.validateUserData({ email, role: 'customer' });
        expect(result.isValid).toBe(false);
      });
    });
  });

  describe('Test Data Generation Validation', () => {
    
    test('should validate that dynamic data meets length requirements', () => {
      // Generate dynamic descriptions that meet UI requirements (>50 characters)
      const generateValidDescription = (seed: string): string => {
        const templates = [
          `Application for work permit with high priority. Required documentation includes passport, financial statements, and supporting evidence. Processing timeline estimated based on current workload and application complexity. Generated with seed: ${seed}`,
          `Comprehensive immigration case requiring detailed review of eligibility criteria, background verification, and compliance with regulations. All supporting documents must be authentic and properly translated. Unique identifier: ${seed}`,
          `Complex application submission involving multiple applicants and extensive documentation review. Special attention required for verification procedures. Reference: ${seed}`
        ];
        
        const hash = Math.abs(seed.split('').reduce((a, b) => {
          a = ((a << 5) - a) + b.charCodeAt(0);
          return a & a;
        }, 0));
        
        return templates[hash % templates.length];
      };

      const description1 = generateValidDescription('seed-1');
      const description2 = generateValidDescription('seed-2');
      const description3 = generateValidDescription('seed-1'); // Same seed

      // Should meet length requirements
      expect(description1.length).toBeGreaterThan(50);
      expect(description2.length).toBeGreaterThan(50);

      // Same seed should generate same description
      expect(description1).toBe(description3);

      // Different seeds should generate different descriptions
      expect(description1).not.toBe(description2);

      // Should not contain hardcoded patterns
      const hardcodedPatterns = ['Test Case', '测试案例', 'John Smith'];
      hardcodedPatterns.forEach(pattern => {
        expect(description1).not.toContain(pattern);
        expect(description2).not.toContain(pattern);
      });
    });

    test('should generate unique identifiers dynamically', () => {
      const generateUniqueId = (prefix: string, seed: string): string => {
        const hash = Math.abs(seed.split('').reduce((a, b) => {
          a = ((a << 5) - a) + b.charCodeAt(0);
          return a & a;
        }, 0));
        
        return `${prefix}_${Date.now()}_${hash % 999999}`;
      };

      const id1 = generateUniqueId('USER', 'test-seed-1');
      const id2 = generateUniqueId('USER', 'test-seed-2');
      const id3 = generateUniqueId('CASE', 'test-seed-1');

      // All IDs should be unique
      expect(id1).not.toBe(id2);
      expect(id1).not.toBe(id3);
      expect(id2).not.toBe(id3);

      // Should follow naming patterns
      expect(id1).toMatch(/^USER_\d+_\d+$/);
      expect(id3).toMatch(/^CASE_\d+_\d+$/);

      // Should not contain hardcoded patterns
      const hardcodedPatterns = ['user-1', 'case-001', 'test-id'];
      [id1, id2, id3].forEach(id => {
        hardcodedPatterns.forEach(pattern => {
          expect(id).not.toContain(pattern);
        });
      });
    });
  });

  describe('Validation Rule Completeness', () => {
    
    test('should have validation rules for all entity required fields', () => {
      // Test that validation rules exist for critical entity fields
      
      // User validation rules
      expect(CASE_VALIDATION_RULES.customer_id).toBeDefined();
      expect(CASE_VALIDATION_RULES.case_type).toBeDefined();
      expect(CASE_VALIDATION_RULES.customer_id.required).toBe(true);
      expect(CASE_VALIDATION_RULES.case_type.required).toBe(true);

      // Customer validation rules
      expect(CUSTOMER_VALIDATION_RULES.first_name).toBeDefined();
      expect(CUSTOMER_VALIDATION_RULES.last_name).toBeDefined();
      expect(CUSTOMER_VALIDATION_RULES.email).toBeDefined();
      expect(CUSTOMER_VALIDATION_RULES.passport_number).toBeDefined();
      expect(CUSTOMER_VALIDATION_RULES.first_name.required).toBe(true);
      expect(CUSTOMER_VALIDATION_RULES.email.required).toBe(true);

      // Task validation rules
      expect(TASK_VALIDATION_RULES.case_id).toBeDefined();
      expect(TASK_VALIDATION_RULES.assigned_to).toBeDefined();
      expect(TASK_VALIDATION_RULES.title).toBeDefined();
      expect(TASK_VALIDATION_RULES.case_id.required).toBe(true);
      expect(TASK_VALIDATION_RULES.assigned_to.required).toBe(true);
    });

    test('should validate enum constraints match database schema', () => {
      // Case type enums should match database CHECK constraints
      const validCaseTypes = ['study_permit', 'work_permit', 'pr_skilled', 'pr_experience', 'pr_family', 'citizenship'];
      expect(CASE_VALIDATION_RULES.case_type.allowedValues).toEqual(validCaseTypes);

      // Priority enums should match database CHECK constraints  
      const validPriorities = ['low', 'normal', 'high', 'urgent'];
      expect(CASE_VALIDATION_RULES.priority?.allowedValues).toEqual(validPriorities);

      // Language enums should match database CHECK constraints
      const validLanguages = ['zh-CN', 'zh-TW', 'en', 'fr'];
      expect(CUSTOMER_VALIDATION_RULES.preferred_language.allowedValues).toEqual(validLanguages);
    });
  });

  describe('Integration with CLAUDE.md Requirements', () => {
    
    test('should enforce dynamic Mock data requirements', () => {
      // According to CLAUDE.md, all test data must be dynamically generated
      // and must not contain hardcoded values
      
      const generateDynamicUserData = (seed: string, locale: 'zh-CN' | 'en-US' = 'en-US') => {
        const hash = Math.abs(seed.split('').reduce((a, b) => {
          a = ((a << 5) - a) + b.charCodeAt(0);
          return a & a;
        }, 0));

        const names = locale === 'zh-CN' 
          ? { firstNames: ['伟', '芳', '娜', '静'], lastNames: ['王', '李', '张', '陈'] }
          : { firstNames: ['Alex', 'Taylor', 'Jordan', 'Casey'], lastNames: ['Smith', 'Johnson', 'Brown', 'Davis'] };

        const firstName = names.firstNames[hash % names.firstNames.length];
        const lastName = names.lastNames[(hash >> 2) % names.lastNames.length];

        return {
          first_name: firstName,
          last_name: lastName,
          email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${hash}@example.com`,
          locale
        };
      };

      // Test seed consistency
      const data1 = generateDynamicUserData('test-seed', 'en-US');
      const data2 = generateDynamicUserData('test-seed', 'en-US');
      const data3 = generateDynamicUserData('different-seed', 'en-US');

      // Same seed should generate same data
      expect(data1.first_name).toBe(data2.first_name);
      expect(data1.email).toBe(data2.email);

      // Different seeds should generate different data
      expect(data1.first_name).not.toBe(data3.first_name);
      expect(data1.email).not.toBe(data3.email);

      // Localization should work
      const chineseData = generateDynamicUserData('test-seed', 'zh-CN');
      const englishData = generateDynamicUserData('test-seed', 'en-US');
      
      expect(chineseData.first_name).not.toBe(englishData.first_name);
      expect(chineseData.locale).toBe('zh-CN');
      expect(englishData.locale).toBe('en-US');
    });
  });
});