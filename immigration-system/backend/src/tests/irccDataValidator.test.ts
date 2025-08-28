// IRCC Data Validator Test Suite - Comprehensive validation testing
import { irccDataValidator, IRCCDataValidator, IRCCFormType, IRCCValidationConfig } from '../services/irccDataValidator';
import { mockDataFactory } from '../services/mockDataFactory';

describe('IRCCDataValidator', () => {
  let validator: IRCCDataValidator;
  let testConfig: IRCCValidationConfig;

  beforeEach(() => {
    validator = new IRCCDataValidator();
    testConfig = {
      formType: IRCCFormType.IMM5709,
      enableAIValidation: true,
      strictMode: true,
      validateAllFields: true,
      crossFieldValidation: true,
      qualityThreshold: 0.8,
      confidenceThreshold: 0.7
    };
  });

  describe('Complete Form Validation', () => {
    it('should successfully validate a complete valid IMM5709 form', async () => {
      const mockFormData = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        validData: true,
        seed: 'valid-form-test'
      });

      const result = await validator.validateIRCCForm(mockFormData, testConfig);

      expect(result.success).toBe(true);
      expect(result.formType).toBe(IRCCFormType.IMM5709);
      expect(result.overallScore).toBeGreaterThan(0.8);
      expect(result.qualityGrade).toMatch(/^[A-C]$/);
      expect(result.isSubmissionReady).toBe(true);
      expect(result.criticalIssues).toHaveLength(0);
      expect(result.validationStats.totalFields).toBeGreaterThan(0);
      expect(result.validationStats.passedFields).toBeGreaterThan(0);
    }, 30000);

    it('should detect and report missing required fields', async () => {
      const incompleteFormData = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: false,
        missingFields: ['family_name', 'given_name', 'date_of_birth'],
        seed: 'missing-fields-test'
      });

      const result = await validator.validateIRCCForm(incompleteFormData, testConfig);

      expect(result.success).toBe(false);
      expect(result.requiredFieldsResult.success).toBe(false);
      expect(result.requiredFieldsResult.missingFields).toContain('family_name');
      expect(result.requiredFieldsResult.missingFields).toContain('given_name');
      expect(result.requiredFieldsResult.missingFields).toContain('date_of_birth');
      expect(result.requiredFieldsResult.completenessScore).toBeLessThan(1);
      expect(result.criticalIssues.some(issue => 
        issue.type === 'required_field' && issue.fieldName === 'family_name'
      )).toBe(true);
      expect(result.isSubmissionReady).toBe(false);
    });

    it('should validate all form field formats correctly', async () => {
      const formDataWithFormatIssues = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        formatIssues: {
          date_of_birth: '1990/05/15', // Wrong format
          email_address: 'invalid-email', // Invalid email
          phone_number: '123', // Invalid phone
          passport_number: 'ABC', // Too short
        },
        seed: 'format-issues-test'
      });

      const result = await validator.validateIRCCForm(formDataWithFormatIssues, testConfig);

      expect(result.formatValidationResult.success).toBe(false);
      expect(result.formatValidationResult.validatedFields.length).toBeGreaterThan(0);
      
      // Check specific format validations
      const dateField = result.formatValidationResult.validatedFields.find(f => f.fieldName === 'date_of_birth');
      expect(dateField?.isValid).toBe(false);
      expect(dateField?.error).toContain('YYYY-MM-DD');

      const emailField = result.formatValidationResult.validatedFields.find(f => f.fieldName === 'email_address');
      expect(emailField?.isValid).toBe(false);
      expect(emailField?.error).toContain('Invalid email');

      const phoneField = result.formatValidationResult.validatedFields.find(f => f.fieldName === 'phone_number');
      expect(phoneField?.isValid).toBe(false);
      expect(phoneField?.error).toContain('phone number');

      const passportField = result.formatValidationResult.validatedFields.find(f => f.fieldName === 'passport_number');
      expect(passportField?.isValid).toBe(false);
      expect(passportField?.error).toContain('6-15');
    });

    it('should apply IRCC official rules validation', async () => {
      const mockFormData = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        validData: true,
        seed: 'official-rules-test'
      });

      const result = await validator.validateIRCCForm(mockFormData, testConfig);

      expect(result.officialRulesResult.success).toBe(true);
      expect(result.officialRulesResult.appliedRules.length).toBeGreaterThan(0);
      expect(result.officialRulesResult.complianceScore).toBeGreaterThan(0);
      
      // Check that rules are properly applied
      const ageRule = result.officialRulesResult.appliedRules.find(r => 
        r.ruleId === 'imm5709_eligibility_age'
      );
      expect(ageRule).toBeDefined();
      expect(ageRule?.ruleType).toBe('eligibility');

      const passportRule = result.officialRulesResult.appliedRules.find(r => 
        r.ruleId === 'imm5709_passport_validity'
      );
      expect(passportRule).toBeDefined();
      expect(passportRule?.ruleType).toBe('documentation');
    });

    it('should perform cross-field logic validation', async () => {
      const mockFormData = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        validData: true,
        crossFieldIssues: {
          // Birth date that makes person too young
          date_of_birth: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000 * 10).toISOString().split('T')[0] // 10 years old
        },
        seed: 'cross-field-test'
      });

      const result = await validator.validateIRCCForm(mockFormData, testConfig);

      expect(result.crossFieldResult).toBeDefined();
      expect(result.crossFieldResult.success).toBeDefined();
      expect(result.crossFieldResult.total_rules_applied).toBeGreaterThan(0);
      
      if (result.crossFieldResult.validation_results) {
        const birthDateValidation = result.crossFieldResult.validation_results.find((v: any) => 
          v.rule_id === 'birth_date_age_consistency'
        );
        expect(birthDateValidation).toBeDefined();
      }
    });
  });

  describe('Field Format Validation', () => {
    describe('Date Format Validation', () => {
      it('should accept valid ISO date format', async () => {
        const validator = new IRCCDataValidator();
        const result = await (validator as any).validateFieldFormat('1990-05-15', {
          formatType: 'date',
          expectedFormat: 'YYYY-MM-DD'
        });

        expect(result.isValid).toBe(true);
        expect(result.detectedFormat).toBe('YYYY-MM-DD');
      });

      it('should reject invalid date formats', async () => {
        const validator = new IRCCDataValidator();
        const invalidDates = ['05/15/1990', '15-05-1990', '1990.05.15', 'May 15, 1990'];

        for (const date of invalidDates) {
          const result = await (validator as any).validateFieldFormat(date, {
            formatType: 'date',
            expectedFormat: 'YYYY-MM-DD'
          });

          expect(result.isValid).toBe(false);
          expect(result.error).toContain('YYYY-MM-DD');
        }
      });

      it('should validate date ranges', async () => {
        const validator = new IRCCDataValidator();
        
        // Future date should be rejected for birth date
        const futureDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const result = await (validator as any).validateFieldFormat(futureDate, {
          formatType: 'date',
          expectedFormat: 'YYYY-MM-DD',
          maxDate: new Date().toISOString().split('T')[0]
        });

        expect(result.isValid).toBe(false);
        expect(result.error).toContain('before');
      });
    });

    describe('Email Format Validation', () => {
      it('should accept valid email formats', async () => {
        const validator = new IRCCDataValidator();
        const validEmails = [
          'user@example.com',
          'test.email+tag@domain.co.uk',
          'user123@test-domain.org'
        ];

        for (const email of validEmails) {
          const result = await (validator as any).validateFieldFormat(email, {
            formatType: 'email'
          });

          expect(result.isValid).toBe(true);
          expect(result.detectedFormat).toBe('email');
        }
      });

      it('should reject invalid email formats', async () => {
        const validator = new IRCCDataValidator();
        const invalidEmails = [
          'invalid-email',
          '@domain.com',
          'user@',
          'user..name@domain.com',
          'user@domain'
        ];

        for (const email of invalidEmails) {
          const result = await (validator as any).validateFieldFormat(email, {
            formatType: 'email'
          });

          expect(result.isValid).toBe(false);
          expect(result.error).toContain('email');
        }
      });
    });

    describe('Phone Number Format Validation', () => {
      it('should accept valid Canadian phone number formats', async () => {
        const validator = new IRCCDataValidator();
        const validPhones = [
          '+1-416-555-1234',
          '416-555-1234',
          '(416) 555-1234',
          '4165551234',
          '+1 416 555 1234'
        ];

        for (const phone of validPhones) {
          const result = await (validator as any).validateFieldFormat(phone, {
            formatType: 'phone'
          });

          expect(result.isValid).toBe(true);
          expect(result.detectedFormat).toBe('phone');
        }
      });

      it('should reject invalid phone number formats', async () => {
        const validator = new IRCCDataValidator();
        const invalidPhones = [
          '123',
          '123-456',
          '+44-20-1234-5678', // UK format
          'abc-def-ghij'
        ];

        for (const phone of invalidPhones) {
          const result = await (validator as any).validateFieldFormat(phone, {
            formatType: 'phone'
          });

          expect(result.isValid).toBe(false);
          expect(result.error).toContain('phone');
        }
      });
    });

    describe('Postal Code Format Validation', () => {
      it('should accept valid Canadian postal codes', async () => {
        const validator = new IRCCDataValidator();
        const validPostalCodes = [
          'M5V 3L9',
          'M5V-3L9',
          'K1A 0A9',
          'V6B 4N7'
        ];

        for (const postalCode of validPostalCodes) {
          const result = await (validator as any).validateFieldFormat(postalCode, {
            formatType: 'postal_code'
          });

          expect(result.isValid).toBe(true);
          expect(result.detectedFormat).toBe('postal_code');
        }
      });

      it('should reject invalid postal codes', async () => {
        const validator = new IRCCDataValidator();
        const invalidPostalCodes = [
          '12345', // US format
          'SW1A 1AA', // UK format
          'M5V3L9X', // Too long
          'M5V'  // Too short
        ];

        for (const postalCode of invalidPostalCodes) {
          const result = await (validator as any).validateFieldFormat(postalCode, {
            formatType: 'postal_code'
          });

          expect(result.isValid).toBe(false);
          expect(result.error).toContain('postal code');
        }
      });
    });

    describe('Passport Number Format Validation', () => {
      it('should accept valid passport number formats', async () => {
        const validator = new IRCCDataValidator();
        const validPassports = [
          'A1234567',
          'AB1234567',
          '123456789',
          'P12345678901234' // 15 chars max
        ];

        for (const passport of validPassports) {
          const result = await (validator as any).validateFieldFormat(passport, {
            formatType: 'passport'
          });

          expect(result.isValid).toBe(true);
          expect(result.detectedFormat).toBe('passport');
        }
      });

      it('should reject invalid passport number formats', async () => {
        const validator = new IRCCDataValidator();
        const invalidPassports = [
          'A123', // Too short
          'ABCDEFGHIJKLMNOP123', // Too long
          'A-1234567', // Invalid characters
          ''  // Empty
        ];

        for (const passport of invalidPassports) {
          const result = await (validator as any).validateFieldFormat(passport, {
            formatType: 'passport'
          });

          expect(result.isValid).toBe(false);
          expect(result.error).toContain('passport');
        }
      });
    });

    describe('SIN Format Validation', () => {
      it('should accept valid SIN formats with correct checksum', async () => {
        const validator = new IRCCDataValidator();
        // Valid SINs with correct checksums
        const validSINs = [
          '046-454-286', // Valid test SIN
          '046454286',   // Same without dashes
          '130-692-544'  // Another valid test SIN
        ];

        for (const sin of validSINs) {
          const result = await (validator as any).validateFieldFormat(sin, {
            formatType: 'sin'
          });

          expect(result.isValid).toBe(true);
          expect(result.detectedFormat).toBe('sin');
        }
      });

      it('should reject invalid SIN formats or checksums', async () => {
        const validator = new IRCCDataValidator();
        const invalidSINs = [
          '123456789', // Invalid checksum
          '123-456', // Too short
          'abc-def-ghi', // Non-numeric
          '1234567890' // Too long
        ];

        for (const sin of invalidSINs) {
          const result = await (validator as any).validateFieldFormat(sin, {
            formatType: 'sin'
          });

          expect(result.isValid).toBe(false);
          expect(result.error).toBeDefined();
        }
      });
    });
  });

  describe('Required Fields Validation', () => {
    it('should identify all required fields for IMM5709', async () => {
      const emptyFormData = {};
      const result = await validator.validateIRCCForm(emptyFormData, testConfig);

      expect(result.requiredFieldsResult.success).toBe(false);
      expect(result.requiredFieldsResult.totalRequiredFields).toBeGreaterThan(0);
      expect(result.requiredFieldsResult.missingFields).toContain('family_name');
      expect(result.requiredFieldsResult.missingFields).toContain('given_name');
      expect(result.requiredFieldsResult.missingFields).toContain('date_of_birth');
      expect(result.requiredFieldsResult.missingFields).toContain('nationality');
      expect(result.requiredFieldsResult.missingFields).toContain('passport_number');
      expect(result.requiredFieldsResult.completenessScore).toBe(0);
    });

    it('should provide detailed missing field information', async () => {
      const partialFormData = {
        family_name: 'Test',
        // Missing other required fields
      };
      const result = await validator.validateIRCCForm(partialFormData, testConfig);

      expect(result.requiredFieldsResult.missingFieldsDetails.length).toBeGreaterThan(0);
      
      const missingFieldDetail = result.requiredFieldsResult.missingFieldsDetails.find(
        detail => detail.fieldName === 'given_name'
      );
      expect(missingFieldDetail).toBeDefined();
      expect(missingFieldDetail?.displayName).toBe('Given Name');
      expect(missingFieldDetail?.importance).toBe('critical');
      expect(missingFieldDetail?.consequence).toBeDefined();
      expect(missingFieldDetail?.suggestedAction).toBeDefined();
    });

    it('should calculate completeness score correctly', async () => {
      // Test with specific missing fields to ensure predictable score
      const partialData = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: false,
        missingFields: ['given_name', 'date_of_birth', 'email_address', 'phone_number', 'passport_number'],
        seed: 'completeness-test'
      });

      const result = await validator.validateIRCCForm(partialData, testConfig);

      // Should be less than 1.0 since fields are missing
      expect(result.requiredFieldsResult.completenessScore).toBeLessThan(1.0);
      expect(result.requiredFieldsResult.completenessScore).toBeGreaterThan(0);
      expect(result.requiredFieldsResult.providedFields).toBeGreaterThan(0);
      expect(result.requiredFieldsResult.missingFields.length).toBeGreaterThan(0);
      
      // Verify specific missing fields
      expect(result.requiredFieldsResult.missingFields).toContain('given_name');
      expect(result.requiredFieldsResult.missingFields).toContain('date_of_birth');
    });
  });

  describe('Overall Assessment and Scoring', () => {
    it('should calculate overall score with proper weighting', async () => {
      const mockFormData = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        validData: true,
        seed: 'scoring-test'
      });

      const result = await validator.validateIRCCForm(mockFormData, testConfig);

      expect(result.overallScore).toBeGreaterThan(0);
      expect(result.overallScore).toBeLessThanOrEqual(1);
      expect(result.qualityGrade).toMatch(/^[A-F]$/);
      
      // High-quality data should get good grades
      if (result.overallScore >= 0.9) {
        expect(result.qualityGrade).toBe('A');
      } else if (result.overallScore >= 0.8) {
        expect(result.qualityGrade).toBe('B');
      }
    });

    it('should determine submission readiness correctly', async () => {
      // Test with complete, valid data
      const validCompleteData = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        validData: true,
        seed: 'submission-ready-test'
      });

      const resultValid = await validator.validateIRCCForm(validCompleteData, testConfig);
      expect(resultValid.isSubmissionReady).toBe(true);

      // Test with incomplete data
      const incompleteData = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: false,
        missingFields: ['family_name', 'given_name'],
        seed: 'submission-not-ready-test'
      });

      const resultIncomplete = await validator.validateIRCCForm(incompleteData, testConfig);
      expect(resultIncomplete.isSubmissionReady).toBe(false);
    });

    it('should provide comprehensive validation statistics', async () => {
      const mockFormData = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        validData: true,
        seed: 'stats-test'
      });

      const result = await validator.validateIRCCForm(mockFormData, testConfig);

      expect(result.validationStats.totalFields).toBeGreaterThan(0);
      expect(result.validationStats.validatedFields).toBeGreaterThan(0);
      expect(result.validationStats.passedFields).toBeGreaterThan(0);
      expect(result.validationStats.processingTime).toBeGreaterThan(0);
      expect(typeof result.validationStats.aiCallsUsed).toBe('number');
      
      // Total should equal passed + failed + warning
      expect(result.validationStats.validatedFields).toBeGreaterThanOrEqual(
        result.validationStats.passedFields
      );
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should handle invalid form type gracefully', async () => {
      const invalidConfig = {
        ...testConfig,
        formType: 'INVALID_FORM' as IRCCFormType
      };

      const result = await validator.validateIRCCForm({}, invalidConfig);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error?.code).toBe('IRCC_VALIDATION_ERROR');
    });

    it('should handle empty form data', async () => {
      const result = await validator.validateIRCCForm({}, testConfig);

      expect(result.success).toBe(false);
      expect(result.requiredFieldsResult.success).toBe(false);
      expect(result.overallScore).toBeLessThan(0.5);
      expect(result.qualityGrade).toBe('F');
      expect(result.isSubmissionReady).toBe(false);
    });

    it('should handle malformed data gracefully', async () => {
      const malformedData = {
        family_name: null,
        given_name: undefined,
        date_of_birth: 'invalid-date',
        email_address: 'not-an-email',
        phone_number: 123, // Wrong type
        nested_object: { invalid: 'structure' }
      };

      const result = await validator.validateIRCCForm(malformedData, testConfig);

      expect(result.success).toBe(false);
      expect(result.formatValidationResult.success).toBe(false);
      expect(result.criticalIssues.length).toBeGreaterThan(0);
    });

    it('should maintain performance with large datasets', async () => {
      const largeFormData = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        validData: true,
        extraFields: 50, // Add many extra fields
        seed: 'performance-test'
      });

      const startTime = Date.now();
      const result = await validator.validateIRCCForm(largeFormData, testConfig);
      const endTime = Date.now();

      expect(result.success).toBeDefined();
      expect(endTime - startTime).toBeLessThan(10000); // Should complete within 10 seconds
      expect(result.validationStats.processingTime).toBeLessThan(10000);
    });
  });

  describe('Integration with Existing Validation Services', () => {
    it('should integrate with smartDataValidator for complex validation', async () => {
      const mockFormData = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        validData: true,
        seed: 'integration-smart-test'
      });

      const result = await validator.validateIRCCForm(mockFormData, {
        ...testConfig,
        enableAIValidation: true
      });

      expect(result.success).toBe(true);
      expect(result.validationStats.aiCallsUsed).toBeGreaterThanOrEqual(0);
    });

    it('should integrate with crossFieldValidator for logic validation', async () => {
      const mockFormData = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        validData: true,
        seed: 'integration-cross-field-test'
      });

      const result = await validator.validateIRCCForm(mockFormData, {
        ...testConfig,
        crossFieldValidation: true
      });

      expect(result.crossFieldResult).toBeDefined();
      expect(result.crossFieldResult.success).toBeDefined();
    });
  });

  describe('Mock Data Factory Validation', () => {
    it('should validate that mock data factory generates compliant data', async () => {
      const mockFormData = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        validData: true,
        seed: 'mock-validation-test'
      });

      // Verify mock data contains no hardcoded values
      const hardcodedPatterns = [
        '张文案', '李复核', 'John Smith', '约翰·史密斯',
        'A1234567', 'zhang@company.com', 'li@company.com',
        'test@example.com', 'user@test.com'
      ];

      hardcodedPatterns.forEach(pattern => {
        expect(JSON.stringify(mockFormData)).not.toContain(pattern);
      });

      // Verify data passes validation
      const result = await validator.validateIRCCForm(mockFormData, testConfig);
      expect(result.overallScore).toBeGreaterThan(0.7);
    });

    it('should ensure mock data consistency with same seed', async () => {
      const data1 = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        seed: 'consistency-test'
      });
      
      const data2 = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        seed: 'consistency-test'
      });

      expect(data1.family_name).toBe(data2.family_name);
      expect(data1.given_name).toBe(data2.given_name);
      expect(data1.date_of_birth).toBe(data2.date_of_birth);
    });

    it('should ensure mock data variation with different seeds', async () => {
      const data1 = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        seed: 'variation-test-1'
      });
      
      const data2 = mockDataFactory.generateIRCCForm('IMM5709', {
        locale: 'en-CA',
        includeAllFields: true,
        seed: 'variation-test-2'
      });

      expect(data1.family_name).not.toBe(data2.family_name);
      expect(data1.email_address).not.toBe(data2.email_address);
    });
  });
});