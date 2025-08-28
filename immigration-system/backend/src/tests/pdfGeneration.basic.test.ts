import { DataSource, Repository } from 'typeorm';
import { Form, FormType, FormStatus } from '../models/Form';
import { Case, CaseType, CaseStatus } from '../models/Case';
import { User, UserRole } from '../models/User';
import { pdfGenerationService } from '../services/pdfGeneration.service';
import { mockDataFactory } from '../services/mockDataFactory';

describe('PDF Generation Basic Tests', () => {
  let testForm: Form;
  let testUser: User;
  let testCase: Case;

  beforeAll(async () => {
    const { AppDataSource } = await import('../config/database');

    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }

    // Initialize MinIO for tests
    try {
      const { initializeMinio } = await import('../config/minio');
      await initializeMinio();
    } catch (error) {
      console.warn('MinIO initialization failed, tests may fail:', error);
    }
  });

  beforeEach(async () => {
    // Generate dynamic test data using existing pattern
    const userData = mockDataFactory.generateTestUser({ 
      seed: 'pdf-test', 
      role: 'consultant',
      locale: 'en-US'
    });

    // Create test user
    const { AppDataSource } = await import('../config/database');
    const userRepository = AppDataSource.getRepository(User) as Repository<User>;
    testUser = userRepository.create({
      email: userData.user.email,
      password_hash: 'hashed_test_password',
      role: 'consultant' as UserRole,
      status: 'active'
    });
    await userRepository.save(testUser);

    // Create test case using mock data
    const caseRepository = AppDataSource.getRepository(Case) as Repository<Case>;
    testCase = caseRepository.create({
      case_number: `CASE-${Date.now()}`,
      customer_id: testUser.id,
      case_type: 'work_permit' as CaseType,
      status: 'document_preparation' as CaseStatus,
      priority: 'normal',
      assigned_consultant: testUser.id,
      notes: 'Test case for PDF generation with comprehensive documentation requirements.'
    });
    await caseRepository.save(testCase);

    // Create test form with valid data
    const formRepository = AppDataSource.getRepository(Form) as Repository<Form>;
    testForm = formRepository.create({
      case_id: testCase.id,
      created_by: testUser.id,
      form_name: 'Test IRCC Form',
      form_type: 'work_permit' as FormType,
      form_version: '2024-07',
      status: 'validated' as FormStatus,
      priority: 'normal',
      form_data: {
        family_name: userData.profile?.last_name || 'TestFamily',
        given_name: userData.profile?.first_name || 'TestGiven',
        date_of_birth: userData.profile?.birth_date || '1990-01-15',
        country_of_birth: userData.profile?.nationality || 'Canada',
        sex: 'Male',
        passport_number: userData.profile?.passport_number || 'G12345678',
        passport_country: userData.profile?.nationality || 'Canada',
        passport_expiry: '2030-12-31',
        current_address: '123 Test Street, Toronto, ON M5V 3A8',
        phone_number: userData.profile?.phone || '647-123-4567',
        email: userData.user.email,
        current_immigration_status: 'Worker',
        employer_name: 'Test Employer Inc.',
        job_title: 'Software Developer', 
        noc_code: '21231',
        application_type: 'Extend my stay as a worker'
      },
      template_config: {},
      field_metadata: {},
      validation_status: 'valid',
      completion_percentage: 100,
      required_fields_filled: 15,
      total_required_fields: 15,
      collaborators: [],
      is_locked: false,
      version: 1,
      is_current_version: true,
      revision_history: [],
      ai_processed: false,
      ai_suggestions: {}
    });
    await formRepository.save(testForm);
  });

  afterEach(async () => {
    // Clean up test data
    const { AppDataSource } = await import('../config/database');
    const formRepository = AppDataSource.getRepository(Form) as Repository<Form>;
    const caseRepository = AppDataSource.getRepository(Case) as Repository<Case>;
    const userRepository = AppDataSource.getRepository(User) as Repository<User>;

    await formRepository.delete({ id: testForm.id });
    await caseRepository.delete({ id: testCase.id });
    await userRepository.delete({ id: testUser.id });
  });

  afterAll(async () => {
    await pdfGenerationService.cleanup();
    const { AppDataSource } = await import('../config/database');
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });

  describe('PDF Generation Core Functionality', () => {
    it('should generate PDF for work permit form', async () => {
      const result = await pdfGenerationService.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      expect(result.success).toBe(true);
      expect(result.pdfBuffer).toBeDefined();
      expect(result.fileName).toMatch(/^IRCC_work_permit_/);
      expect(result.fileSize).toBeGreaterThan(1000);
      expect(result.checksum).toBeDefined();
      expect(result.metadata.formId).toBe(testForm.id);
      expect(result.metadata.formType).toBe('work_permit');
      expect(result.metadata.generatedBy).toBe(testUser.id);
    });

    it('should fail gracefully with non-existent form', async () => {
      const result = await pdfGenerationService.generateOfficialFormPDF(
        '00000000-0000-0000-0000-000000000000',
        testUser.id
      );

      expect(result.success).toBe(false);
      expect(result.errors).toContain('Form with ID 00000000-0000-0000-0000-000000000000 not found');
    });

    it('should validate PDF format correctly', async () => {
      // Generate PDF first
      const pdfResult = await pdfGenerationService.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      expect(pdfResult.success).toBe(true);
      expect(pdfResult.pdfBuffer).toBeDefined();

      // Validate the PDF
      const validation = await pdfGenerationService.validatePDFFormat(pdfResult.pdfBuffer!);

      expect(validation.isValid).toBe(true);
      expect(validation.errors).toHaveLength(0);
      expect(validation.metadata.format).toBe('PDF');
      expect(validation.metadata.fileSize).toBeGreaterThan(0);
    });

    it('should detect invalid PDF format', async () => {
      const invalidBuffer = Buffer.from('Not a PDF', 'utf-8');
      
      const validation = await pdfGenerationService.validatePDFFormat(invalidBuffer);

      expect(validation.isValid).toBe(false);
      expect(validation.errors).toContain('Invalid PDF header');
    });
  });

  describe('Template System', () => {
    it('should use IRCC template for work permit', async () => {
      const result = await pdfGenerationService.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      expect(result.success).toBe(true);
      expect(result.metadata.templateVersion).toBe('2024-07');
      
      // Check PDF contains IRCC content (check title and metadata)
      const pdfText = result.pdfBuffer!.toString('latin1');
      expect(pdfText).toContain('IRCC work_permit Form');
      expect(pdfText).toContain('HeadlessChrome'); // Confirms PDF was generated by Chrome
    });
  });

  describe('Performance Requirements', () => {
    it('should generate PDF within time requirements', async () => {
      const startTime = Date.now();

      const result = await pdfGenerationService.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      const duration = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(duration).toBeLessThan(10000); // Should complete within 10 seconds
    });
  });
});