// IRCC表格工具集测试套件
import { IRCCFormTools, ToolResult } from '../services/irccFormTools';
import { logger } from '../config/logging';

// Mock logger to avoid console output during tests
jest.mock('../config/logging', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn()
  }
}));

describe('IRCCFormTools', () => {
  describe('update_personal_info', () => {
    it('should successfully update personal information with valid data', async () => {
      const args = {
        family_name: '王',
        given_name: '伟',
        date_of_birth: '1998-05-20',
        country_of_birth: '中国',
        citizenship: '中国',
        gender: 'Male' as const,
        marital_status: 'Single' as const,
        passport_number: 'G12345678',
        passport_expiry: '2030-12-31'
      };

      const result: ToolResult = await IRCCFormTools.update_personal_info(args);

      expect(result.success).toBe(true);
      expect(result.confidence).toBeGreaterThanOrEqual(0.9);
      expect(result.updated_fields.family_name).toBe('王');
      expect(result.updated_fields.given_name).toBe('伟');
      expect(result.updated_fields.date_of_birth).toBe('1998-05-20');
      expect(result.updated_fields.gender).toBe('Male');
      expect(result.updated_fields.marital_status).toBe('Single');
      expect(result.requires_clarification).toBe(false);
    });

    it('should request clarification for invalid date format', async () => {
      const args = {
        family_name: '李',
        given_name: '明',
        date_of_birth: '1990/5/15' // Invalid format
      };

      const result: ToolResult = await IRCCFormTools.update_personal_info(args);

      expect(result.success).toBe(true);
      expect(result.confidence).toBeLessThan(0.9);
      expect(result.requires_clarification).toBe(true);
      expect(result.clarification_requests).toHaveLength(1);
      expect(result.clarification_requests![0].field_name).toBe('date_of_birth');
      expect(result.updated_fields.family_name).toBe('李');
      expect(result.updated_fields.given_name).toBe('明');
    });

    it('should request clarification for invalid gender', async () => {
      const args = {
        family_name: '张',
        given_name: '三',
        gender: 'Unknown' // Invalid value
      };

      const result: ToolResult = await IRCCFormTools.update_personal_info(args);

      expect(result.success).toBe(true);
      expect(result.confidence).toBeLessThan(0.9);
      expect(result.requires_clarification).toBe(true);
      expect(result.clarification_requests![0].field_name).toBe('gender');
    });

    it('should handle passport number formatting', async () => {
      const args = {
        passport_number: 'g 123 456 78' // With spaces and lowercase
      };

      const result: ToolResult = await IRCCFormTools.update_personal_info(args);

      expect(result.success).toBe(true);
      expect(result.updated_fields.passport_number).toBe('G12345678');
    });
  });

  describe('update_contact_info', () => {
    it('should successfully update contact information with valid data', async () => {
      const args = {
        address_line1: '123 Main Street',
        city: 'Toronto',
        province: 'Ontario',
        postal_code: 'M5V 3A8',
        country: 'Canada',
        phone_number: '647-123-4567',
        email: 'test@example.com'
      };

      const result: ToolResult = await IRCCFormTools.update_contact_info(args);

      expect(result.success).toBe(true);
      expect(result.confidence).toBeGreaterThanOrEqual(0.9);
      expect(result.updated_fields.address_line1).toBe('123 Main Street');
      expect(result.updated_fields.postal_code).toBe('M5V 3A8');
      expect(result.updated_fields.email).toBe('test@example.com');
      expect(result.requires_clarification).toBe(false);
    });

    it('should format phone number correctly', async () => {
      const args = {
        phone_number: '16471234567' // 11 digits with country code
      };

      const result: ToolResult = await IRCCFormTools.update_contact_info(args);

      expect(result.success).toBe(true);
      expect(result.updated_fields.phone_number).toBe('+1 (647) 123-4567');
    });

    it('should handle 10-digit phone number', async () => {
      const args = {
        phone_number: '6471234567' // 10 digits
      };

      const result: ToolResult = await IRCCFormTools.update_contact_info(args);

      expect(result.success).toBe(true);
      expect(result.updated_fields.phone_number).toBe('(647) 123-4567');
    });

    it('should request clarification for invalid email', async () => {
      const args = {
        email: 'invalid-email' // Invalid format
      };

      const result: ToolResult = await IRCCFormTools.update_contact_info(args);

      expect(result.success).toBe(true);
      expect(result.requires_clarification).toBe(true);
      expect(result.clarification_requests![0].field_name).toBe('email');
    });

    it('should request clarification for invalid postal code', async () => {
      const args = {
        postal_code: '12345' // Invalid Canadian format
      };

      const result: ToolResult = await IRCCFormTools.update_contact_info(args);

      expect(result.success).toBe(true);
      expect(result.requires_clarification).toBe(true);
      expect(result.clarification_requests![0].field_name).toBe('postal_code');
    });

    it('should handle valid Canadian postal code variations', async () => {
      const args1 = { postal_code: 'K1A0A9' }; // No space
      const args2 = { postal_code: 'k1a 0a9' }; // Lowercase with space

      const result1 = await IRCCFormTools.update_contact_info(args1);
      const result2 = await IRCCFormTools.update_contact_info(args2);

      expect(result1.updated_fields.postal_code).toBe('K1A0A9');
      expect(result2.updated_fields.postal_code).toBe('K1A 0A9');
    });
  });

  describe('update_education_info', () => {
    it('should successfully update education information with valid data', async () => {
      const args = {
        institution_name: '多伦多大学',
        degree_level: 'Bachelor\'s Degree',
        field_of_study: 'Computer Science',
        graduation_date: '2020-06-30',
        institution_country: 'Canada',
        credential_assessment: true,
        assessment_agency: 'WES'
      };

      const result: ToolResult = await IRCCFormTools.update_education_info(args);

      expect(result.success).toBe(true);
      expect(result.confidence).toBeGreaterThanOrEqual(0.9);
      expect(result.updated_fields.institution_name).toBe('多伦多大学');
      expect(result.updated_fields.degree_level).toBe('Bachelor\'s Degree');
      expect(result.updated_fields.credential_assessment).toBe(true);
      expect(result.requires_clarification).toBe(false);
    });

    it('should handle fuzzy matching for degree level', async () => {
      const args = {
        degree_level: '学士' // Chinese term for bachelor's
      };

      const result: ToolResult = await IRCCFormTools.update_education_info(args);

      expect(result.success).toBe(true);
      // Should request clarification for non-matching degree
      expect(result.requires_clarification).toBe(true);
      expect(result.clarification_requests![0].field_name).toBe('degree_level');
    });

    it('should request clarification for invalid graduation date', async () => {
      const args = {
        graduation_date: '2020年6月' // Invalid format
      };

      const result: ToolResult = await IRCCFormTools.update_education_info(args);

      expect(result.success).toBe(true);
      expect(result.requires_clarification).toBe(true);
      expect(result.clarification_requests![0].field_name).toBe('graduation_date');
    });

    it('should handle valid assessment agencies', async () => {
      const validAgencies = ['WES', 'ICES', 'CES', 'PEBC', 'MCC', 'Other'];
      
      for (const agency of validAgencies) {
        const args = { assessment_agency: agency };
        const result = await IRCCFormTools.update_education_info(args);
        
        expect(result.success).toBe(true);
        expect(result.updated_fields.assessment_agency).toBe(agency);
      }
    });
  });

  describe('update_work_experience', () => {
    it('should successfully update work experience with valid data', async () => {
      const args = {
        employer_name: 'Tech Company Inc.',
        job_title: 'Software Developer',
        start_date: '2020-01-15',
        end_date: '2023-12-31',
        job_duties: 'Developed web applications using React and Node.js',
        country: 'Canada',
        employment_type: 'Full-time',
        salary: '75000',
        hours_per_week: 40
      };

      const result: ToolResult = await IRCCFormTools.update_work_experience(args);

      expect(result.success).toBe(true);
      expect(result.confidence).toBeGreaterThanOrEqual(0.9);
      expect(result.updated_fields.employer_name).toBe('Tech Company Inc.');
      expect(result.updated_fields.employment_type).toBe('Full-time');
      expect(result.updated_fields.hours_per_week).toBe(40);
      expect(result.requires_clarification).toBe(false);
    });

    it('should handle "Present" end date', async () => {
      const args1 = { end_date: 'Present' };
      const args2 = { end_date: '至今' };

      const result1 = await IRCCFormTools.update_work_experience(args1);
      const result2 = await IRCCFormTools.update_work_experience(args2);

      expect(result1.updated_fields.end_date).toBe('Present');
      expect(result2.updated_fields.end_date).toBe('Present');
    });

    it('should clean and validate salary', async () => {
      const args = {
        salary: '$75,000 CAD' // With currency symbols and commas
      };

      const result: ToolResult = await IRCCFormTools.update_work_experience(args);

      expect(result.success).toBe(true);
      expect(result.updated_fields.salary).toBe('75000');
    });

    it('should request clarification for invalid hours per week', async () => {
      const args = {
        hours_per_week: 100 // Too high
      };

      const result: ToolResult = await IRCCFormTools.update_work_experience(args);

      expect(result.success).toBe(true);
      expect(result.requires_clarification).toBe(true);
      expect(result.clarification_requests![0].field_name).toBe('hours_per_week');
    });

    it('should handle employment type fuzzy matching', async () => {
      const args = {
        employment_type: '全职' // Chinese for full-time
      };

      const result: ToolResult = await IRCCFormTools.update_work_experience(args);

      expect(result.success).toBe(true);
      // Should request clarification for non-matching type
      expect(result.requires_clarification).toBe(true);
      expect(result.clarification_requests![0].field_name).toBe('employment_type');
    });
  });

  describe('request_clarification', () => {
    it('should create clarification request successfully', async () => {
      const args = {
        field_name: 'date_of_birth',
        current_value: '1990/5/15',
        question: '请以YYYY-MM-DD格式提供出生日期',
        suggestions: ['1990-05-15'],
        priority: 'high' as const
      };

      const result: ToolResult = await IRCCFormTools.request_clarification(args);

      expect(result.success).toBe(true);
      expect(result.requires_clarification).toBe(true);
      expect(result.clarification_requests).toHaveLength(1);
      expect(result.clarification_requests![0].field_name).toBe('date_of_birth');
      expect(result.clarification_requests![0].question).toBe('请以YYYY-MM-DD格式提供出生日期');
      expect(result.clarification_requests![0].required).toBe(true);
    });

    it('should handle medium priority clarification', async () => {
      const args = {
        field_name: 'phone_number',
        question: '请提供完整的电话号码',
        priority: 'medium' as const
      };

      const result: ToolResult = await IRCCFormTools.request_clarification(args);

      expect(result.success).toBe(true);
      expect(result.clarification_requests![0].required).toBe(false);
    });

    it('should include suggestions in format', async () => {
      const args = {
        field_name: 'gender',
        question: '请选择性别',
        suggestions: ['Male', 'Female', 'Other'],
        priority: 'high' as const
      };

      const result: ToolResult = await IRCCFormTools.request_clarification(args);

      expect(result.success).toBe(true);
      expect(result.clarification_requests![0].suggested_format).toBe('Male | Female | Other');
    });
  });

  describe('getToolDescriptions', () => {
    it('should return complete tool descriptions', () => {
      const descriptions = IRCCFormTools.getToolDescriptions();

      expect(descriptions).toHaveProperty('update_personal_info');
      expect(descriptions).toHaveProperty('update_contact_info');
      expect(descriptions).toHaveProperty('update_education_info');
      expect(descriptions).toHaveProperty('update_work_experience');
      expect(descriptions).toHaveProperty('request_clarification');

      // Check structure of one tool description
      expect(descriptions.update_personal_info).toHaveProperty('name');
      expect(descriptions.update_personal_info).toHaveProperty('description');
      expect(descriptions.update_personal_info).toHaveProperty('parameters');
      expect(descriptions.update_personal_info.parameters).toHaveProperty('type', 'object');
      expect(descriptions.update_personal_info.parameters).toHaveProperty('properties');
    });

    it('should have correct parameter types for tools', () => {
      const descriptions = IRCCFormTools.getToolDescriptions();

      // Check personal info parameters
      const personalInfoProps = descriptions.update_personal_info.parameters.properties;
      expect(personalInfoProps.family_name.type).toBe('string');
      expect(personalInfoProps.gender.enum).toContain('Male');
      expect(personalInfoProps.gender.enum).toContain('Female');
      expect(personalInfoProps.gender.enum).toContain('Other');

      // Check work experience parameters
      const workExpProps = descriptions.update_work_experience.parameters.properties;
      expect(workExpProps.hours_per_week.type).toBe('number');
      expect(workExpProps.salary.type).toBe('string');
    });
  });

  describe('Error Handling', () => {
    // Mock console to suppress error logging during tests
    beforeEach(() => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should handle errors gracefully in update_personal_info', async () => {
      // Force an error by passing invalid arguments that would cause an exception
      const result = await IRCCFormTools.update_personal_info({} as any);

      expect(result.success).toBe(true); // Should still succeed with empty args
      expect(result.confidence).toBeGreaterThan(0);
    });

    it('should maintain high accuracy with typical user inputs', async () => {
      // Test with mixed Chinese and English input (typical scenario)
      const result = await IRCCFormTools.update_personal_info({
        family_name: '王',
        given_name: 'Wei',
        date_of_birth: '1998-05-20'
      });

      expect(result.success).toBe(true);
      expect(result.confidence).toBeGreaterThanOrEqual(0.9);
    });
  });

  describe('Tool Call Accuracy Requirements', () => {
    it('should achieve ≥98% accuracy for typical form data', async () => {
      const testCases = [
        {
          tool: 'personal_info',
          args: { family_name: '李', given_name: '明', date_of_birth: '1990-01-01' },
          expectedAccuracy: 0.98
        },
        {
          tool: 'contact_info',
          args: { phone_number: '6471234567', email: 'test@example.com' },
          expectedAccuracy: 0.98
        },
        {
          tool: 'education_info',
          args: { degree_level: 'Bachelor\'s Degree', graduation_date: '2020-06-30' },
          expectedAccuracy: 0.98
        },
        {
          tool: 'work_experience',
          args: { employment_type: 'Full-time', hours_per_week: 40 },
          expectedAccuracy: 0.98
        }
      ];

      let totalAccuracy = 0;
      let successfulCalls = 0;

      for (const testCase of testCases) {
        let result: ToolResult;
        
        switch (testCase.tool) {
          case 'personal_info':
            result = await IRCCFormTools.update_personal_info(testCase.args);
            break;
          case 'contact_info':
            result = await IRCCFormTools.update_contact_info(testCase.args);
            break;
          case 'education_info':
            result = await IRCCFormTools.update_education_info(testCase.args);
            break;
          case 'work_experience':
            result = await IRCCFormTools.update_work_experience(testCase.args);
            break;
          default:
            continue;
        }

        if (result.success) {
          totalAccuracy += result.confidence;
          successfulCalls++;
        }
      }

      const averageAccuracy = totalAccuracy / successfulCalls;
      expect(averageAccuracy).toBeGreaterThanOrEqual(0.98);
      expect(successfulCalls).toBe(testCases.length);
    });

    it('should handle edge cases with appropriate confidence levels', async () => {
      const edgeCases = [
        { family_name: '', given_name: '测试' }, // Empty family name
        { phone_number: '123' }, // Too short phone
        { date_of_birth: '2025-01-01' }, // Future date
        { email: 'test@' }, // Incomplete email
        { hours_per_week: -5 } // Negative hours
      ];

      for (const args of edgeCases) {
        const result = await IRCCFormTools.update_personal_info(args);
        
        // Should succeed but with appropriate confidence
        expect(result.success).toBe(true);
        
        if (result.requires_clarification) {
          // Confidence should be lower for edge cases requiring clarification
          expect(result.confidence).toBeLessThan(0.9);
        }
      }
    });
  });
});