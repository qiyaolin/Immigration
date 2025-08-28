import { 
  DataValidator, 
  SQLInjectionProtector, 
  XSSProtector, 
  InputSanitizer,
  CASE_VALIDATION_RULES,
  CUSTOMER_VALIDATION_RULES,
  TASK_VALIDATION_RULES
} from '../utils/validation';

describe('Data Validation System Tests', () => {
  
  describe('DataValidator', () => {
    
    describe('Case Data Validation', () => {
      test('should validate correct case data', () => {
        const validCaseData = {
          customer_id: '12345678-1234-1234-1234-123456789abc',
          case_type: 'work_permit',
          assigned_consultant: '87654321-4321-4321-4321-cba987654321',
          priority: 'normal',
          deadline: '2024-12-31',
          notes: 'This is a valid note'
        };

        const result = DataValidator.validateCaseData(validCaseData);
        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
        expect(result.sanitizedData).toBeDefined();
      });

      test('should reject invalid case data', () => {
        const invalidCaseData = {
          customer_id: 'invalid-uuid',
          case_type: 'invalid_type',
          priority: 'invalid_priority',
          deadline: '2020-01-01', // Past date
          notes: '<script>alert("xss")</script>'
        };

        const result = DataValidator.validateCaseData(invalidCaseData);
        expect(result.isValid).toBe(false);
        expect(result.errors.length).toBeGreaterThan(0);
        expect(result.errors.some(e => e.includes('customer_id'))).toBe(true);
        expect(result.errors.some(e => e.includes('case_type'))).toBe(true);
      });

      test('should handle missing required fields', () => {
        const incompleteCaseData = {
          case_type: 'work_permit'
          // Missing customer_id
        };

        const result = DataValidator.validateCaseData(incompleteCaseData);
        expect(result.isValid).toBe(false);
        expect(result.errors.some(e => e.includes('customer_id is required'))).toBe(true);
      });

      test('should sanitize notes field', () => {
        const caseDataWithXSS = {
          customer_id: '12345678-1234-1234-1234-123456789abc',
          case_type: 'work_permit',
          notes: '<script>alert("xss")</script>Normal note'
        };

        const result = DataValidator.validateCaseData(caseDataWithXSS);
        expect(result.isValid).toBe(true);
        expect(result.sanitizedData!.notes).not.toContain('<script>');
        expect(result.sanitizedData!.notes).toContain('Normal note');
      });
    });

    describe('Customer Data Validation', () => {
      test('should validate correct customer data', () => {
        const validCustomerData = {
          first_name: 'John',
          last_name: 'Doe',
          chinese_name: '张三',
          email: 'john.doe@example.com',
          phone: '+1-555-123-4567',
          wechat: 'johndoe123',
          date_of_birth: '1990-05-15',
          passport_number: 'AB1234567',
          current_address: '123 Main St, Vancouver, BC, Canada',
          preferred_language: 'en',
          source_channel: 'Website'
        };

        const result = DataValidator.validateCustomerData(validCustomerData);
        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });

      test('should reject invalid customer data', () => {
        const invalidCustomerData = {
          first_name: '', // Empty required field
          last_name: 'D@e', // Invalid characters
          email: 'invalid-email',
          phone: '123', // Too short
          date_of_birth: '2010-01-01', // Too young
          passport_number: 'invalid123', // Invalid format
          current_address: 'Short', // Too short
          preferred_language: 'invalid_lang'
        };

        const result = DataValidator.validateCustomerData(invalidCustomerData);
        expect(result.isValid).toBe(false);
        expect(result.errors.length).toBeGreaterThan(5);
        expect(result.errors.some(e => e.includes('first_name is required'))).toBe(true);
        expect(result.errors.some(e => e.includes('email must be a valid email'))).toBe(true);
      });

      test('should validate phone numbers correctly', () => {
        const validPhones = ['+1-555-123-4567', '5551234567', '(555) 123-4567', '+86 138 0013 8000'];
        const invalidPhones = ['123', 'abc-def-ghij', ''];

        validPhones.forEach(phone => {
          const result = DataValidator.validateCustomerData({
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
            phone,
            date_of_birth: '1990-01-01',
            passport_number: 'AB1234567',
            current_address: '123 Main Street, City, Province',
            preferred_language: 'en'
          });
          expect(result.isValid).toBe(true);
        });

        invalidPhones.forEach(phone => {
          const result = DataValidator.validateCustomerData({
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
            phone,
            date_of_birth: '1990-01-01',
            passport_number: 'AB1234567',
            current_address: '123 Main Street, City, Province',
            preferred_language: 'en'
          });
          expect(result.isValid).toBe(false);
        });
      });

      test('should validate passport numbers correctly', () => {
        const validPassports = ['AB1234567', 'K12345678', 'PA1234567'];
        const invalidPassports = ['ab123', '123456789', 'AB-123-456', ''];

        validPassports.forEach(passport => {
          const result = DataValidator.validateCustomerData({
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
            phone: '5551234567',
            date_of_birth: '1990-01-01',
            passport_number: passport,
            current_address: '123 Main Street, City, Province',
            preferred_language: 'en'
          });
          expect(result.isValid).toBe(true);
        });

        invalidPassports.forEach(passport => {
          const result = DataValidator.validateCustomerData({
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
            phone: '5551234567',
            date_of_birth: '1990-01-01',
            passport_number: passport,
            current_address: '123 Main Street, City, Province',
            preferred_language: 'en'
          });
          expect(result.isValid).toBe(false);
        });
      });
    });

    describe('Task Data Validation', () => {
      test('should validate correct task data', () => {
        const validTaskData = {
          case_id: '12345678-1234-1234-1234-123456789abc',
          assigned_to: '87654321-4321-4321-4321-cba987654321',
          task_type: 'document_review',
          title: 'Review passport documents',
          description: 'Review and validate all submitted passport documents',
          priority: 'high',
          due_date: '2024-12-31'
        };

        const result = DataValidator.validateTaskData(validTaskData);
        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });

      test('should reject invalid task data', () => {
        const invalidTaskData = {
          case_id: 'invalid-uuid',
          assigned_to: 'invalid-uuid',
          title: '', // Empty required field
          priority: 'invalid_priority',
          due_date: '2020-01-01' // Past date
        };

        const result = DataValidator.validateTaskData(invalidTaskData);
        expect(result.isValid).toBe(false);
        expect(result.errors.length).toBeGreaterThan(0);
        expect(result.errors.some(e => e.includes('case_id'))).toBe(true);
        expect(result.errors.some(e => e.includes('title is required'))).toBe(true);
      });
    });

    describe('Batch Validation', () => {
      test('should handle batch validation correctly', () => {
        const items = [
          { customer_id: '12345678-1234-1234-1234-123456789abc', case_type: 'work_permit' },
          { customer_id: 'invalid-uuid', case_type: 'work_permit' },
          { customer_id: '12345678-1234-1234-1234-123456789abc', case_type: 'invalid_type' }
        ];

        const result = DataValidator.validateBatch(items, CASE_VALIDATION_RULES);
        
        expect(result.isValid).toBe(false);
        expect(result.summary.total).toBe(3);
        expect(result.summary.valid).toBe(1);
        expect(result.summary.invalid).toBe(2);
        expect(result.results).toHaveLength(3);
      });
    });
  });

  describe('SQL Injection Protection', () => {
    
    test('should detect common SQL injection patterns', () => {
      const maliciousInputs = [
        "'; DROP TABLE users; --",
        "1' OR '1'='1",
        "admin'--",
        "' UNION SELECT password FROM users WHERE '1'='1",
        "1; EXEC xp_cmdshell('dir')",
        "'; INSERT INTO users VALUES ('hacker', 'password'); --"
      ];

      maliciousInputs.forEach(input => {
        expect(SQLInjectionProtector.detectSQLInjection(input)).toBe(true);
      });
    });

    test('should not flag legitimate inputs', () => {
      const legitimateInputs = [
        "John Doe",
        "user@example.com",
        "123 Main Street",
        "Notes about the case",
        "Regular text with numbers 123",
        "Date: 2024-01-01"
      ];

      legitimateInputs.forEach(input => {
        expect(SQLInjectionProtector.detectSQLInjection(input)).toBe(false);
      });
    });

    test('should sanitize potentially dangerous input', () => {
      const dangerousInput = "John'; DROP TABLE users; --";
      const sanitized = SQLInjectionProtector.sanitizeSQL(dangerousInput);
      
      expect(sanitized).not.toContain("'");
      expect(sanitized).not.toContain(';');
      expect(sanitized).not.toContain('--');
      expect(sanitized).toContain('John');
    });
  });

  describe('XSS Protection', () => {
    
    test('should detect XSS attack patterns', () => {
      const xssInputs = [
        '<script>alert("xss")</script>',
        '<img src="x" onerror="alert(1)">',
        'javascript:alert("xss")',
        '<iframe src="javascript:alert(1)"></iframe>',
        '<body onload="alert(1)">',
        '<svg onload="alert(1)">',
        'expression(alert("xss"))'
      ];

      xssInputs.forEach(input => {
        expect(XSSProtector.detectXSS(input)).toBe(true);
      });
    });

    test('should not flag legitimate HTML-like content', () => {
      const legitimateInputs = [
        "Price: $100 < $200",
        "Email: user@domain.com",
        "Math: 2 + 2 = 4",
        "Template <variable>",
        "Regular text with <brackets>"
      ];

      legitimateInputs.forEach(input => {
        expect(XSSProtector.detectXSS(input)).toBe(false);
      });
    });

    test('should sanitize XSS attempts', () => {
      const maliciousInput = '<script>alert("xss")</script>Hello World<img src="x" onerror="alert(1)">';
      const sanitized = XSSProtector.sanitize(maliciousInput);
      
      expect(sanitized).not.toContain('<script>');
      expect(sanitized).not.toContain('onerror');
      expect(sanitized).toContain('Hello World');
    });

    test('should allow safe HTML when configured', () => {
      const input = '<p>Safe paragraph</p><script>alert("bad")</script>';
      const sanitized = XSSProtector.sanitize(input, {
        allowTags: ['p'],
        strict: false
      });
      
      expect(sanitized).toContain('<p>');
      expect(sanitized).not.toContain('<script>');
    });
  });

  describe('Input Sanitizer', () => {
    
    test('should comprehensively sanitize input', () => {
      const maliciousInput = '<script>alert("xss")</script>   John\'; DROP TABLE users; --   ';
      const sanitized = InputSanitizer.sanitize(maliciousInput, {
        xssProtection: true,
        sqlProtection: true,
        trimWhitespace: true,
        removeControlChars: true
      });
      
      expect(sanitized).not.toContain('<script>');
      expect(sanitized).not.toContain("'");
      expect(sanitized).not.toContain('--');
      expect(sanitized.trim()).toBe(sanitized); // No leading/trailing whitespace
      expect(sanitized).toContain('John');
    });

    test('should sanitize objects recursively', () => {
      const maliciousObject = {
        name: '<script>alert("xss")</script>John',
        notes: "'; DROP TABLE users; --",
        nested: {
          field: '<img src="x" onerror="alert(1)">'
        },
        array: ['<script>bad</script>', 'good text']
      };

      const sanitized = InputSanitizer.sanitizeObject(maliciousObject);
      
      expect(sanitized.name).not.toContain('<script>');
      expect(sanitized.notes).not.toContain("'");
      expect(sanitized.nested.field).not.toContain('onerror');
      expect(sanitized.array[0]).not.toContain('<script>');
      expect(sanitized.array[1]).toBe('good text');
    });

    test('should respect length limits', () => {
      const longInput = 'a'.repeat(1000);
      const sanitized = InputSanitizer.sanitize(longInput, { maxLength: 100 });
      
      expect(sanitized.length).toBe(100);
    });

    test('should remove control characters', () => {
      const inputWithControlChars = 'Hello\x00\x01\x1f\x7fWorld';
      const sanitized = InputSanitizer.sanitize(inputWithControlChars, {
        removeControlChars: true
      });
      
      expect(sanitized).toBe('HelloWorld');
    });
  });

  describe('Type Validation', () => {
    
    test('should validate and convert types correctly', () => {
      const mixedData = {
        stringField: 'text',
        numberField: '123',
        booleanField: 'true',
        dateField: '2024-01-01',
        emailField: 'test@example.com'
      };

      const rules = {
        stringField: { type: 'string' as const },
        numberField: { type: 'number' as const },
        booleanField: { type: 'boolean' as const },
        dateField: { type: 'date' as const },
        emailField: { type: 'email' as const }
      };

      const result = DataValidator.validate(mixedData, rules);
      
      expect(result.isValid).toBe(true);
      expect(typeof result.sanitizedData!.numberField).toBe('number');
      expect(typeof result.sanitizedData!.booleanField).toBe('boolean');
      expect(result.sanitizedData!.dateField instanceof Date).toBe(true);
    });

    test('should reject invalid type conversions', () => {
      const invalidData = {
        numberField: 'not-a-number',
        dateField: 'not-a-date',
        emailField: 'not-an-email'
      };

      const rules = {
        numberField: { type: 'number' as const },
        dateField: { type: 'date' as const },
        emailField: { type: 'email' as const }
      };

      const result = DataValidator.validate(invalidData, rules);
      
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes('must be a valid number'))).toBe(true);
      expect(result.errors.some(e => e.includes('must be a valid date'))).toBe(true);
      expect(result.errors.some(e => e.includes('must be a valid email'))).toBe(true);
    });
  });

  describe('Custom Validation', () => {
    
    test('should handle custom validation functions', () => {
      const data = {
        customField: 'test-value',
        anotherField: 'invalid-value'
      };

      const rules = {
        customField: {
          custom: (value: string) => value.startsWith('test-') || 'Must start with test-'
        },
        anotherField: {
          custom: (value: string) => value.startsWith('valid-') || 'Must start with valid-'
        }
      };

      const result = DataValidator.validate(data, rules);
      
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes('Must start with valid-'))).toBe(true);
      expect(result.errors.some(e => e.includes('Must start with test-'))).toBe(false);
    });

    test('should validate age correctly', () => {
      const validAge = '1990-01-01';
      const invalidAge = '2010-01-01'; // Too young
      
      const validData = { date_of_birth: validAge };
      const invalidData = { date_of_birth: invalidAge };

      const validResult = DataValidator.validateCustomerData({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '5551234567',
        date_of_birth: validAge,
        passport_number: 'AB1234567',
        current_address: '123 Main Street, City, Province',
        preferred_language: 'en'
      });

      const invalidResult = DataValidator.validateCustomerData({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '5551234567',
        date_of_birth: invalidAge,
        passport_number: 'AB1234567',
        current_address: '123 Main Street, City, Province',
        preferred_language: 'en'
      });

      expect(validResult.isValid).toBe(true);
      expect(invalidResult.isValid).toBe(false);
      expect(invalidResult.errors.some(e => e.includes('Age must be between'))).toBe(true);
    });
  });

  describe('Edge Cases', () => {
    
    test('should handle null and undefined values', () => {
      const dataWithNulls = {
        requiredField: null,
        optionalField: undefined,
        stringField: ''
      };

      const rules = {
        requiredField: { required: true, type: 'string' as const },
        optionalField: { required: false, type: 'string' as const },
        stringField: { required: true, type: 'string' as const }
      };

      const result = DataValidator.validate(dataWithNulls, rules);
      
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes('requiredField is required'))).toBe(true);
      expect(result.errors.some(e => e.includes('stringField is required'))).toBe(true);
      expect(result.errors.some(e => e.includes('optionalField'))).toBe(false);
    });

    test('should detect unknown fields', () => {
      const dataWithExtra = {
        validField: 'value',
        unknownField: 'extra',
        anotherUnknown: 'more extra'
      };

      const rules = {
        validField: { type: 'string' as const }
      };

      const result = DataValidator.validate(dataWithExtra, rules);
      
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes('Unknown field: unknownField'))).toBe(true);
      expect(result.errors.some(e => e.includes('Unknown field: anotherUnknown'))).toBe(true);
    });

    test('should handle extremely long input', () => {
      const veryLongString = 'a'.repeat(10000);
      const data = { notes: veryLongString };
      
      const result = DataValidator.validateCaseData(data);
      
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes('must be no more than'))).toBe(true);
    });

    test('should handle special characters in names', () => {
      const namesWithSpecialChars = {
        validName1: "O'Connor",
        validName2: "Jean-Pierre",
        validName3: "José María",
        invalidName1: "John123",
        invalidName2: "Jane@Doe"
      };

      const rules = {
        validName1: CUSTOMER_VALIDATION_RULES.first_name,
        validName2: CUSTOMER_VALIDATION_RULES.first_name,
        validName3: CUSTOMER_VALIDATION_RULES.first_name,
        invalidName1: CUSTOMER_VALIDATION_RULES.first_name,
        invalidName2: CUSTOMER_VALIDATION_RULES.first_name
      };

      const result = DataValidator.validate(namesWithSpecialChars, rules);
      
      // Should accept valid names with apostrophes and hyphens
      expect(result.errors.filter(e => e.includes('validName1')).length).toBe(0);
      expect(result.errors.filter(e => e.includes('validName2')).length).toBe(0);
      
      // Should reject names with numbers and special symbols
      expect(result.errors.filter(e => e.includes('invalidName1')).length).toBeGreaterThan(0);
      expect(result.errors.filter(e => e.includes('invalidName2')).length).toBeGreaterThan(0);
    });
  });
});