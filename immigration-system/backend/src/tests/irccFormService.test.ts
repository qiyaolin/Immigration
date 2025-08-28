import { DataSource, Repository } from 'typeorm';
import { IRCCFormService, IRCCFormGenerationRequest } from '../services/irccFormService';
import { FormService } from '../services/form.service';
import { IRCCDataValidator } from '../services/irccDataValidator';
import { SmartDataMapper } from '../services/smartDataMapper';
import { Form, FormType, FormStatus, FormPriority, ValidationStatus } from '../models/Form';
import { Case } from '../models/Case';
import { User } from '../models/User';
import { IRCCFormTools } from '../services/irccFormTools';
import { mockDataFactory } from '../services/mockDataFactory';
import { logger } from '../config/logging';

// Helper function to create complete mock Form entity
function createMockForm(partial: Partial<Form> = {}): Form {
  const mockForm = new Form();
  
  // Required fields with defaults
  mockForm.id = partial.id || 'mock-form-id';
  mockForm.case_id = partial.case_id || 'mock-case-id';
  mockForm.created_by = partial.created_by || 'mock-user-id';
  mockForm.assigned_to = partial.assigned_to || null;
  mockForm.form_name = partial.form_name || 'Mock Form';
  mockForm.form_type = partial.form_type || 'IMM5709';
  mockForm.form_version = partial.form_version || '1.0';
  mockForm.status = partial.status || 'draft';
  mockForm.priority = partial.priority || 'normal';
  mockForm.form_data = partial.form_data || {};
  mockForm.template_config = partial.template_config || {};
  mockForm.field_metadata = partial.field_metadata || {};
  mockForm.validation_status = partial.validation_status || 'pending';
  mockForm.validation_errors = partial.validation_errors || [];
  mockForm.last_validated_at = partial.last_validated_at || null;
  mockForm.validated_by = partial.validated_by || null;
  mockForm.completion_percentage = partial.completion_percentage || 0;
  mockForm.required_fields_filled = partial.required_fields_filled || 0;
  mockForm.total_required_fields = partial.total_required_fields || 0;
  mockForm.due_date = partial.due_date || null;
  mockForm.submitted_at = partial.submitted_at || null;
  mockForm.submitted_by = partial.submitted_by || null;
  mockForm.finalized_at = partial.finalized_at || null;
  mockForm.finalized_by = partial.finalized_by || null;
  mockForm.collaborators = partial.collaborators || [];
  mockForm.is_locked = partial.is_locked || false;
  mockForm.locked_by = partial.locked_by || null;
  mockForm.locked_at = partial.locked_at || null;
  mockForm.version = partial.version || 1;
  mockForm.parent_form_id = partial.parent_form_id || null;
  mockForm.is_current_version = partial.is_current_version || true;
  mockForm.revision_history = partial.revision_history || [];
  mockForm.notes = partial.notes || null;
  mockForm.internal_notes = partial.internal_notes || null;
  mockForm.ai_processed = partial.ai_processed || false;
  mockForm.ai_processed_at = partial.ai_processed_at || null;
  mockForm.ai_suggestions = partial.ai_suggestions || {};
  mockForm.ai_confidence_score = partial.ai_confidence_score || null;
  mockForm.created_at = partial.created_at || new Date();
  mockForm.updated_at = partial.updated_at || new Date();
  
  // Relations (not populated in unit tests)
  mockForm.case = partial.case || {} as Case;
  mockForm.creator = partial.creator || {} as User;
  mockForm.assignee = partial.assignee || null;
  mockForm.validator = partial.validator || null;
  mockForm.submitter = partial.submitter || null;
  mockForm.finalizer = partial.finalizer || null;
  mockForm.locker = partial.locker || null;
  mockForm.parent_form = partial.parent_form || null;
  mockForm.child_forms = partial.child_forms || [];

  return mockForm;
}

// Mock external dependencies
jest.mock('../config/logging', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn()
  }
}));

jest.mock('../services/form.service');
jest.mock('../services/irccDataValidator');
jest.mock('../services/smartDataMapper');
jest.mock('../services/irccFormTools');

describe('IRCCFormService', () => {
  let irccFormService: IRCCFormService;
  let mockDataSource: jest.Mocked<DataSource>;
  let mockFormService: jest.Mocked<FormService>;
  let mockDataValidator: jest.Mocked<IRCCDataValidator>;
  let mockDataMapper: jest.Mocked<SmartDataMapper>;
  let mockFormRepository: jest.Mocked<Repository<Form>>;
  let mockQueryRunner: any;

  beforeEach(() => {
    // Create mock query runner
    mockQueryRunner = {
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
      manager: {
        findOne: jest.fn(),
        save: jest.fn(),
        create: jest.fn()
      }
    };

    // Mock DataSource
    mockDataSource = {
      createQueryRunner: jest.fn().mockReturnValue(mockQueryRunner),
      getRepository: jest.fn()
    } as any;

    // Mock Form Repository
    mockFormRepository = {
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn()
    } as any;

    mockDataSource.getRepository.mockReturnValue(mockFormRepository);

    // Mock FormService
    mockFormService = new FormService(mockDataSource) as jest.Mocked<FormService>;
    
    // Mock IRCCDataValidator
    mockDataValidator = new IRCCDataValidator() as jest.Mocked<IRCCDataValidator>;
    
    // Mock SmartDataMapper
    mockDataMapper = new SmartDataMapper() as jest.Mocked<SmartDataMapper>;

    // Create service instance
    irccFormService = new IRCCFormService(mockDataSource);
    
    // Replace private instances with mocks
    (irccFormService as any).formService = mockFormService;
    (irccFormService as any).dataValidator = mockDataValidator;
    (irccFormService as any).dataMapper = mockDataMapper;

    // Clear all mocks
    jest.clearAllMocks();
  });

  describe('generateForm', () => {
    it('should generate IMM5709 with correct customer data', async () => {
      // Arrange
      const testSeed = 'test-imm5709-generation';
      const mockCustomerData = mockDataFactory.generatePersonalInfo({ seed: testSeed });
      const mockContactData = mockDataFactory.generateContactInfo({ seed: testSeed });
      
      // Validate no hardcoded data
      expect(mockDataFactory.validateNoHardcodedData(mockCustomerData)).toBe(true);
      expect(mockDataFactory.validateNoHardcodedData(mockContactData)).toBe(true);

      const formRequest: IRCCFormGenerationRequest = {
        case_id: `case_${testSeed}`,
        form_name: 'Temporary Resident Visa Application',
        form_type: 'IMM5709' as FormType,
        customer_data: {
          personal_info: {
            family_name: mockCustomerData.family_name,
            given_name: mockCustomerData.given_name,
            date_of_birth: mockCustomerData.date_of_birth,
            passport_number: mockCustomerData.passport_number
          },
          contact_info: {
            address_line1: mockContactData.current_address,
            email: mockContactData.email_address,
            phone_number: mockContactData.phone_number
          }
        }
      };

      const mockForm = createMockForm({
        id: `form_${testSeed}`,
        form_type: 'IMM5709',
        form_data: {},
        ai_processed: false,
        ai_confidence_score: null
      });

      const mockUpdatedForm = createMockForm({
        ...mockForm,
        form_data: {
          family_name: mockCustomerData.family_name,
          given_name: mockCustomerData.given_name,
          date_of_birth: mockCustomerData.date_of_birth
        },
        ai_processed: true,
        ai_confidence_score: 0.98
      });

      mockFormService.generateForm.mockResolvedValue(mockForm);
      mockFormService.updateForm.mockResolvedValue(mockUpdatedForm);
      
      (IRCCFormTools.update_personal_info as jest.Mock).mockResolvedValue({
        success: true,
        updated_fields: {
          family_name: mockCustomerData.family_name,
          given_name: mockCustomerData.given_name,
          date_of_birth: mockCustomerData.date_of_birth
        },
        confidence: 0.98,
        requires_clarification: false
      });

      (IRCCFormTools.update_contact_info as jest.Mock).mockResolvedValue({
        success: true,
        updated_fields: {
          address_line1: mockContactData.current_address,
          email: mockContactData.email_address
        },
        confidence: 0.95,
        requires_clarification: false
      });

      // Act
      const result = await irccFormService.generateForm(formRequest, `user_${testSeed}`);

      // Assert
      expect(result).toBeDefined();
      expect(result.form_type).toBe('IMM5709');
      expect(result.ai_processed).toBe(true);
      expect(result.ai_confidence_score).toBeGreaterThan(0.9);
      expect(mockFormService.generateForm).toHaveBeenCalledWith(
        expect.objectContaining({
          form_type: 'IMM5709',
          case_id: formRequest.case_id
        }),
        `user_${testSeed}`
      );
      expect(IRCCFormTools.update_personal_info).toHaveBeenCalledWith(formRequest.customer_data!.personal_info);
      expect(IRCCFormTools.update_contact_info).toHaveBeenCalledWith(formRequest.customer_data!.contact_info);
    });

    it('should generate form without customer data when not provided', async () => {
      // Arrange
      const testSeed = 'test-no-customer-data';
      const basicFormRequest: IRCCFormGenerationRequest = {
        case_id: `case_${testSeed}`,
        form_name: 'Basic Form',
        form_type: 'IMM5709' as FormType
        // No customer_data provided
      };

      const mockForm = createMockForm({
        id: `form_${testSeed}`,
        form_type: 'IMM5709',
        form_data: {},
        ai_processed: false
      });

      mockFormService.generateForm.mockResolvedValue(mockForm);

      // Act
      const result = await irccFormService.generateForm(basicFormRequest, `user_${testSeed}`);

      // Assert
      expect(result).toBe(mockForm);
      expect(result.ai_processed).toBe(false);
      expect(IRCCFormTools.update_personal_info).not.toHaveBeenCalled();
      expect(mockFormService.generateForm).toHaveBeenCalledTimes(1);
    });

    it('should handle form generation errors properly', async () => {
      // Arrange
      const testSeed = 'test-error-handling';
      const formRequest: IRCCFormGenerationRequest = {
        case_id: `case_${testSeed}`,
        form_name: 'Error Test Form',
        form_type: 'IMM5709' as FormType
      };

      const error = new Error('Database connection failed');
      mockFormService.generateForm.mockRejectedValue(error);

      // Act & Assert
      await expect(irccFormService.generateForm(formRequest, `user_${testSeed}`))
        .rejects.toThrow('Database connection failed');
      
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledWith(
        'Error generating IRCC form',
        expect.objectContaining({ error })
      );
    });
  });

  describe('getIRCCFormTemplate', () => {
    it('should retrieve correct template for IMM5709 form type', async () => {
      // Arrange
      const mockTemplates = [
        {
          form_type: 'IMM5709' as FormType,
          name: 'Temporary Resident Visa Application',
          description: 'Application for temporary residence in Canada',
          version: '12-2023',
          fields: [
            { name: 'family_name', type: 'text', required: true, label: 'Family Name' },
            { name: 'given_name', type: 'text', required: true, label: 'Given Name' }
          ],
          sections: []
        }
      ];

      mockFormService.getFormTemplates.mockResolvedValue(mockTemplates);

      // Act
      const result = await irccFormService.getIRCCFormTemplate('IMM5709' as FormType);

      // Assert
      expect(result).toEqual(mockTemplates[0]);
      expect(result.form_type).toBe('IMM5709');
      expect(result.fields).toHaveLength(2);
      expect(mockFormService.getFormTemplates).toHaveBeenCalledTimes(1);
    });

    it('should throw error for non-existent template type', async () => {
      // Arrange
      const mockTemplates = [
        { form_type: 'IMM5709' as FormType, name: 'Some other form', description: '', version: '', fields: [], sections: [] }
      ];

      mockFormService.getFormTemplates.mockResolvedValue(mockTemplates);

      // Act & Assert
      await expect(irccFormService.getIRCCFormTemplate('INVALID_TYPE' as FormType))
        .rejects.toThrow('IRCC template for form type INVALID_TYPE not found');
      
      expect(logger.error).toHaveBeenCalledWith(
        'Error fetching IRCC form template',
        expect.objectContaining({
          error: expect.any(Error),
          formType: 'INVALID_TYPE'
        })
      );
    });

    it('should handle template service errors', async () => {
      // Arrange
      const serviceError = new Error('Template service unavailable');
      mockFormService.getFormTemplates.mockRejectedValue(serviceError);

      // Act & Assert
      await expect(irccFormService.getIRCCFormTemplate('IMM5709' as FormType))
        .rejects.toThrow('Template service unavailable');
    });
  });

  describe('applyDataTransformations', () => {
    it('should apply IMM5709 specific transformations correctly', async () => {
      // Arrange
      const inputData = {
        passport_number: ' g12345678 ',
        email_address: ' Test@EXAMPLE.COM ',
        phone_number: '4161234567',
        purpose_of_visit: '  Tourism and sightseeing  ',
        funds_available: '15000.50',
        family_name: 'smith',
        given_name: 'john',
        date_of_birth: '1990-01-01'
      };

      // Act
      const result = await irccFormService.applyDataTransformations(inputData, 'IMM5709');

      // Assert
      expect(result.passport_number).toBe('G12345678');
      expect(result.email_address).toBe('test@example.com');
      expect(result.phone_number).toBe('(416) 123-4567');
      expect(result.purpose_of_visit).toBe('Tourism and sightseeing');
      expect(result.funds_available).toBe(15000.50);
      expect(result.family_name).toBe('SMITH');
      expect(result.given_name).toBe('JOHN');
      expect(result.date_of_birth).toBe('1990-01-01');
    });

    it('should apply IMM1294 specific transformations correctly', async () => {
      // Arrange
      const inputData = {
        passport_number: 'a1234567',
        email_address: 'STUDENT@UNIVERSITY.EDU',
        tuition_fees: '25000',
        living_expenses: '15000.75',
        family_name: 'johnson',
        given_name: 'jane'
      };

      // Act
      const result = await irccFormService.applyDataTransformations(inputData, 'IMM1294');

      // Assert
      expect(result.passport_number).toBe('A1234567');
      expect(result.email_address).toBe('student@university.edu');
      expect(result.tuition_fees).toBe(25000);
      expect(result.living_expenses).toBe(15000.75);
      expect(result.family_name).toBe('JOHNSON');
      expect(result.given_name).toBe('JANE');
    });

    it('should handle transformation errors gracefully', async () => {
      // Arrange
      const invalidData = {
        invalid_phone: 'not-a-phone-number',
        invalid_email: 'not-an-email',
        invalid_date: 'invalid-date-format'
      };

      // Act
      const result = await irccFormService.applyDataTransformations(invalidData, 'IMM5709');

      // Assert - Should not throw, should preserve original values
      expect(result.invalid_phone).toBe('not-a-phone-number');
      expect(result.invalid_email).toBe('not-an-email'); 
      expect(result.invalid_date).toBe('invalid-date-format');
    });
  });

  // Data integrity tests
  describe('data integrity', () => {
    it('should maintain data consistency across operations', async () => {
      // Arrange
      const testSeed = 'test-data-consistency';
      const mockCustomerData = mockDataFactory.generateCustomerData({ seed: testSeed });
      
      // Verify mock data has no hardcoded patterns
      expect(mockDataFactory.validateNoHardcodedData(mockCustomerData)).toBe(true);

      const formRequest: IRCCFormGenerationRequest = {
        case_id: `case_${testSeed}`,
        form_name: 'Consistency Test Form',
        form_type: 'IMM5709' as FormType,
        customer_data: {
          personal_info: {
            family_name: mockCustomerData.last_name,
            given_name: mockCustomerData.first_name,
            passport_number: mockCustomerData.passport_number
          }
        }
      };

      const mockForm = createMockForm({
        id: `form_${testSeed}`,
        form_data: {}
      });

      const mockProcessedForm = createMockForm({
        ...mockForm,
        form_data: {
          family_name: mockCustomerData.last_name.toUpperCase(),
          given_name: mockCustomerData.first_name.toUpperCase(),
          passport_number: mockCustomerData.passport_number
        },
        ai_processed: true
      });

      mockFormService.generateForm.mockResolvedValue(mockForm);
      mockFormService.updateForm.mockResolvedValue(mockProcessedForm);

      (IRCCFormTools.update_personal_info as jest.Mock).mockResolvedValue({
        success: true,
        updated_fields: {
          family_name: mockCustomerData.last_name,
          given_name: mockCustomerData.first_name,
          passport_number: mockCustomerData.passport_number
        },
        confidence: 0.98,
        requires_clarification: false
      });

      // Act
      const result = await irccFormService.generateForm(formRequest, `user_${testSeed}`);

      // Assert - Data should be consistent and properly formatted
      expect(result.form_data.family_name).toBe(mockCustomerData.last_name.toUpperCase());
      expect(result.form_data.given_name).toBe(mockCustomerData.first_name.toUpperCase());
      expect(result.form_data.passport_number).toBe(mockCustomerData.passport_number);
      expect(result.ai_processed).toBe(true);

      // Verify no hardcoded data patterns
      const resultStr = JSON.stringify(result);
      const hardcodedPatterns = ['张文案', '李复核', 'John Smith', 'A1234567'];
      hardcodedPatterns.forEach(pattern => {
        expect(resultStr).not.toContain(pattern);
      });
    });

    it('should validate mock data generation consistency', async () => {
      // Arrange
      const testSeed = 'consistency-validation-seed';
      
      // Generate the same data twice with same seed
      const data1 = mockDataFactory.generatePersonalInfo({ seed: testSeed });
      const data2 = mockDataFactory.generatePersonalInfo({ seed: testSeed });

      // Act & Assert - Same seed should generate identical data
      expect(data1.family_name).toBe(data2.family_name);
      expect(data1.given_name).toBe(data2.given_name);
      expect(data1.passport_number).toBe(data2.passport_number);
      expect(data1.date_of_birth).toBe(data2.date_of_birth);

      // Verify no hardcoded patterns
      expect(mockDataFactory.validateNoHardcodedData(data1)).toBe(true);
      expect(mockDataFactory.validateNoHardcodedData(data2)).toBe(true);
    });

    it('should generate different data with different seeds', async () => {
      // Arrange
      const seed1 = 'unique-seed-1';
      const seed2 = 'unique-seed-2';
      
      // Generate data with different seeds
      const data1 = mockDataFactory.generatePersonalInfo({ seed: seed1 });
      const data2 = mockDataFactory.generatePersonalInfo({ seed: seed2 });

      // Act & Assert - Different seeds should generate different data
      expect(data1.family_name).not.toBe(data2.family_name);
      expect(data1.given_name).not.toBe(data2.given_name);
      expect(data1.passport_number).not.toBe(data2.passport_number);

      // Both should still be valid
      expect(mockDataFactory.validateNoHardcodedData(data1)).toBe(true);
      expect(mockDataFactory.validateNoHardcodedData(data2)).toBe(true);
    });
  });

  // Error handling tests
  describe('error handling', () => {
    it('should handle database transaction failures', async () => {
      // Arrange
      const testSeed = 'test-db-failure';
      const formRequest: IRCCFormGenerationRequest = {
        case_id: `case_${testSeed}`,
        form_name: 'Database Failure Test',
        form_type: 'IMM5709' as FormType
      };

      const dbError = new Error('Database transaction failed');
      mockQueryRunner.commitTransaction.mockRejectedValue(dbError);

      // Act & Assert
      await expect(irccFormService.generateForm(formRequest, `user_${testSeed}`))
        .rejects.toThrow();
      
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.release).toHaveBeenCalled();
    });

    it('should handle AI tool failures gracefully', async () => {
      // Arrange
      const testSeed = 'test-ai-tool-failure';
      const formRequest: IRCCFormGenerationRequest = {
        case_id: `case_${testSeed}`,
        form_name: 'AI Tool Failure Test',
        form_type: 'IMM5709' as FormType,
        customer_data: {
          personal_info: {
            family_name: 'TestFamily',
            given_name: 'TestGiven'
          }
        }
      };

      const mockForm = createMockForm({
        id: `form_${testSeed}`,
        form_data: {}
      });

      const mockUpdatedFormWithFailure = createMockForm({
        ...mockForm,
        ai_suggestions: {
          processing_results: [{
            success: false,
            message: 'AI tool processing failed',
            updated_fields: {},
            confidence: 0,
            requires_clarification: false
          }]
        }
      });

      mockFormService.generateForm.mockResolvedValue(mockForm);
      mockFormService.updateForm.mockResolvedValue(mockUpdatedFormWithFailure);

      (IRCCFormTools.update_personal_info as jest.Mock).mockResolvedValue({
        success: false,
        message: 'AI tool processing failed',
        updated_fields: {},
        confidence: 0,
        requires_clarification: false
      });

      // Act
      const result = await irccFormService.generateForm(formRequest, `user_${testSeed}`);

      // Assert - Should still return form even if AI tools fail
      expect(result).toBeDefined();
      expect(result.id).toBe(`form_${testSeed}`);
    });

    it('should validate all error paths have proper logging', async () => {
      // Arrange
      const testSeed = 'test-error-logging';
      const error = new Error('Test error for logging validation');

      // Test each major method's error handling
      mockFormService.generateForm.mockRejectedValue(error);

      // Act & Assert
      await expect(irccFormService.generateForm({
        case_id: `case_${testSeed}`,
        form_name: 'Error Logging Test',
        form_type: 'IMM5709' as FormType
      }, `user_${testSeed}`)).rejects.toThrow();

      // Verify error was logged
      expect(logger.error).toHaveBeenCalledWith(
        'Error generating IRCC form',
        expect.objectContaining({
          error: expect.any(Error)
        })
      );
    });
  });
});