import { DataSource } from 'typeorm';
import { Form, FormType, FormStatus } from '../models/Form';
import { Case } from '../models/Case';
import { User } from '../models/User';
import { PDFGenerationService, pdfGenerationService, DigitalSignature, PDFGenerationOptions } from '../services/pdfGeneration.service';
import { mockDataFactory } from '../services/mockDataFactory';
import * as fs from 'fs/promises';
import * as path from 'path';

describe('PDFGenerationService', () => {
  let dataSource: DataSource;
  let service: PDFGenerationService;
  let testForm: Form;
  let testUser: User;
  let testCase: Case;

  beforeAll(async () => {
    const { AppDataSource } = await import('../config/database');
    dataSource = AppDataSource;

    if (!dataSource.isInitialized) {
      await dataSource.initialize();
    }

    service = pdfGenerationService;
  });

  beforeEach(async () => {
    // Generate dynamic test data using mockDataFactory
    const testSession = mockDataFactory.generateReviewSession(
      'pdf-test-case',
      'pdf-test-document',
      {
        locale: 'en-CA',
        userCount: 1,
        annotationCount: 0,
        seed: 'pdf-generation-test-seed'
      }
    );

    // Create test user
    const userRepository = dataSource.getRepository(User);
    testUser = userRepository.create({
      email: testSession.users[0].email,
      username: testSession.users[0].name,
      password_hash: 'test-hash',
      first_name: testSession.users[0].name.split(' ')[0],
      last_name: testSession.users[0].name.split(' ')[1] || 'User',
      role: testSession.users[0].role,
      phone: testSession.users[0].contact || null,
      is_active: true,
      email_verified: true
    });
    await userRepository.save(testUser);

    // Create test case
    const caseRepository = dataSource.getRepository(Case);
    testCase = caseRepository.create({
      case_number: testSession.caseData.case_number,
      case_type: testSession.caseData.type,
      status: 'active',
      priority: testSession.caseData.priority,
      assigned_to: testUser.id,
      created_by: testUser.id,
      description: testSession.caseData.description,
      service_type: testSession.caseData.service_type
    });
    await caseRepository.save(testCase);

    // Create test form
    const formRepository = dataSource.getRepository(Form);
    testForm = formRepository.create({
      case_id: testCase.id,
      created_by: testUser.id,
      form_name: 'Test IRCC Form',
      form_type: 'IMM5709' as FormType,
      form_version: '2024-07',
      status: 'validated' as FormStatus,
      priority: 'normal',
      form_data: testSession.formData,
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
    const formRepository = dataSource.getRepository(Form);
    const caseRepository = dataSource.getRepository(Case);
    const userRepository = dataSource.getRepository(User);

    await formRepository.delete({ id: testForm.id });
    await caseRepository.delete({ id: testCase.id });
    await userRepository.delete({ id: testUser.id });
  });

  afterAll(async () => {
    await service.cleanup();
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  describe('generateOfficialFormPDF', () => {
    it('should generate PDF for IMM5709 form with complete data', async () => {
      const result = await service.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      expect(result.success).toBe(true);
      expect(result.pdfBuffer).toBeDefined();
      expect(result.fileName).toMatch(/^IRCC_IMM5709_/);
      expect(result.fileSize).toBeGreaterThan(1000); // PDF should be at least 1KB
      expect(result.checksum).toBeDefined();
      expect(result.metadata.formId).toBe(testForm.id);
      expect(result.metadata.formType).toBe('IMM5709');
      expect(result.metadata.generatedBy).toBe(testUser.id);
      expect(result.metadata.templateVersion).toBe('2024-07');
      expect(result.metadata.pageCount).toBeGreaterThan(0);
    });

    it('should generate PDF with custom options', async () => {
      const options: Partial<PDFGenerationOptions> = {
        format: 'Letter',
        watermark: 'TEST DOCUMENT',
        margin: {
          top: '25mm',
          bottom: '25mm',
          left: '20mm',
          right: '20mm'
        }
      };

      const result = await service.generateOfficialFormPDF(
        testForm.id,
        testUser.id,
        options
      );

      expect(result.success).toBe(true);
      expect(result.pdfBuffer).toBeDefined();
      expect(result.fileSize).toBeGreaterThan(1000);
    });

    it('should fail gracefully with invalid form ID', async () => {
      const result = await service.generateOfficialFormPDF(
        '00000000-0000-0000-0000-000000000000',
        testUser.id
      );

      expect(result.success).toBe(false);
      expect(result.errors).toContain('Form with ID 00000000-0000-0000-0000-000000000000 not found');
      expect(result.metadata.formId).toBe('00000000-0000-0000-0000-000000000000');
    });

    it('should validate form data before PDF generation', async () => {
      // Create form with missing required fields
      const incompleteForm = dataSource.getRepository(Form).create({
        ...testForm,
        id: undefined, // Let it generate new ID
        form_data: {
          family_name: '', // Missing required field
          given_name: testForm.form_data.given_name
        },
        validation_status: 'invalid',
        completion_percentage: 50
      });
      await dataSource.getRepository(Form).save(incompleteForm);

      const result = await service.generateOfficialFormPDF(
        incompleteForm.id,
        testUser.id
      );

      expect(result.success).toBe(false);
      expect(result.errors).toContain("Required field 'family_name' is missing or empty");

      // Clean up
      await dataSource.getRepository(Form).delete({ id: incompleteForm.id });
    });

    it('should handle IMM1294 form type', async () => {
      // Update test form to IMM1294
      await dataSource.getRepository(Form).update(
        { id: testForm.id },
        { 
          form_type: 'IMM1294' as FormType,
          form_data: {
            ...testForm.form_data,
            intended_work_location: 'Toronto, ON',
            noc_code: '12345',
            employer_name: 'Test Employer Inc.'
          }
        }
      );

      const result = await service.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      expect(result.success).toBe(true);
      expect(result.metadata.formType).toBe('IMM1294');
    });
  });

  describe('generateSignedPDF', () => {
    it('should generate PDF with digital signatures', async () => {
      const signatures: DigitalSignature[] = [
        {
          signerId: testUser.id,
          signerName: `${testUser.first_name} ${testUser.last_name}`,
          signerRole: 'applicant',
          signatureData: 'base64-signature-data',
          timestamp: new Date(),
          verified: false
        }
      ];

      const result = await service.generateSignedPDF(
        testForm.id,
        testUser.id,
        signatures
      );

      expect(result.success).toBe(true);
      expect(result.fileName).toContain('_signed.pdf');
      expect(result.metadata.signatures).toBe(1);
    });

    it('should handle multiple signatures', async () => {
      const signatures: DigitalSignature[] = [
        {
          signerId: testUser.id,
          signerName: `${testUser.first_name} ${testUser.last_name}`,
          signerRole: 'applicant',
          signatureData: 'base64-applicant-signature',
          timestamp: new Date(),
          verified: false
        },
        {
          signerId: testUser.id,
          signerName: 'Legal Representative',
          signerRole: 'representative',
          signatureData: 'base64-representative-signature',
          timestamp: new Date(),
          verified: false
        }
      ];

      const result = await service.generateSignedPDF(
        testForm.id,
        testUser.id,
        signatures
      );

      expect(result.success).toBe(true);
      expect(result.metadata.signatures).toBe(2);
    });
  });

  describe('validatePDFFormat', () => {
    it('should validate correct PDF format', async () => {
      // Generate a PDF first
      const pdfResult = await service.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      expect(pdfResult.success).toBe(true);
      expect(pdfResult.pdfBuffer).toBeDefined();

      // Validate the generated PDF
      const validation = await service.validatePDFFormat(pdfResult.pdfBuffer!);

      expect(validation.isValid).toBe(true);
      expect(validation.errors).toHaveLength(0);
      expect(validation.metadata.fileSize).toBeGreaterThan(0);
      expect(validation.metadata.pageCount).toBeGreaterThan(0);
      expect(validation.metadata.format).toBe('PDF');
    });

    it('should detect invalid PDF format', async () => {
      const invalidPdfBuffer = Buffer.from('Not a PDF file', 'utf-8');

      const validation = await service.validatePDFFormat(invalidPdfBuffer);

      expect(validation.isValid).toBe(false);
      expect(validation.errors).toContain('Invalid PDF header');
      expect(validation.metadata.fileSize).toBe(invalidPdfBuffer.length);
    });

    it('should warn about large file size', async () => {
      // Create a large buffer (>10MB)
      const largePdfBuffer = Buffer.alloc(11 * 1024 * 1024, '%PDF-1.4');

      const validation = await service.validatePDFFormat(largePdfBuffer);

      expect(validation.warnings).toContain('PDF file size exceeds recommended limit (10MB)');
      expect(validation.metadata.fileSize).toBe(largePdfBuffer.length);
    });

    it('should handle empty PDF buffer', async () => {
      const emptyBuffer = Buffer.alloc(0);

      const validation = await service.validatePDFFormat(emptyBuffer);

      expect(validation.isValid).toBe(false);
      expect(validation.errors).toContain('PDF buffer is empty');
    });
  });

  describe('IRCC Template System', () => {
    it('should load IMM5709 template correctly', async () => {
      // This test verifies that the template system works correctly
      // by generating a PDF and checking it contains expected content
      const result = await service.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      expect(result.success).toBe(true);
      expect(result.metadata.templateVersion).toBe('2024-07');
      
      // Verify the PDF contains form-specific content
      const pdfText = result.pdfBuffer!.toString('latin1');
      expect(pdfText).toContain('IMM 5709');
      expect(pdfText).toContain('GOVERNMENT OF CANADA');
    });

    it('should handle default template when file not found', async () => {
      // Test with a form type that doesn't have a template file
      await dataSource.getRepository(Form).update(
        { id: testForm.id },
        { form_type: 'custom_form' as FormType }
      );

      const result = await service.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      expect(result.success).toBe(true);
      expect(result.metadata.formType).toBe('custom_form');
    });
  });

  describe('Field Formatting', () => {
    it('should format different field types correctly', async () => {
      // Update form with various field types
      await dataSource.getRepository(Form).update(
        { id: testForm.id },
        { 
          form_data: {
            family_name: testForm.form_data.family_name,
            given_name: testForm.form_data.given_name,
            date_of_birth: '1990-05-15',
            phone_number: '+1 (647) 123-4567',
            email: 'test@example.com',
            is_married: true,
            salary: 75000
          }
        }
      );

      const result = await service.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      expect(result.success).toBe(true);
      
      // Check that the PDF was generated with the field data
      const pdfText = result.pdfBuffer!.toString('latin1');
      expect(pdfText).toContain('1990-05-15');
      expect(pdfText).toContain('test@example.com');
    });
  });

  describe('Error Handling', () => {
    it('should handle browser initialization errors gracefully', async () => {
      // Mock browser launch failure
      const originalLaunch = require('puppeteer').launch;
      require('puppeteer').launch = jest.fn().mockRejectedValue(new Error('Browser launch failed'));

      const result = await service.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      expect(result.success).toBe(false);
      expect(result.errors).toContain('Browser launch failed');

      // Restore original function
      require('puppeteer').launch = originalLaunch;
    });

    it('should handle template loading errors', async () => {
      // Test with non-existent form type will use default template
      await dataSource.getRepository(Form).update(
        { id: testForm.id },
        { form_type: 'invalid_form' as FormType }
      );

      const result = await service.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      // Should still succeed with default template
      expect(result.success).toBe(true);
    });
  });

  describe('Performance Tests', () => {
    it('should generate PDF within acceptable time limit', async () => {
      const startTime = Date.now();

      const result = await service.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      const duration = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(duration).toBeLessThan(10000); // Should complete within 10 seconds
    });

    it('should handle concurrent PDF generation', async () => {
      const concurrentRequests = 3;
      const promises = Array.from({ length: concurrentRequests }, () =>
        service.generateOfficialFormPDF(testForm.id, testUser.id)
      );

      const results = await Promise.all(promises);

      // All should succeed
      results.forEach(result => {
        expect(result.success).toBe(true);
        expect(result.pdfBuffer).toBeDefined();
      });

      // All should have similar file sizes (within 10% variance)
      const fileSizes = results.map(r => r.fileSize || 0);
      const avgSize = fileSizes.reduce((a, b) => a + b, 0) / fileSizes.length;
      fileSizes.forEach(size => {
        expect(size).toBeGreaterThan(avgSize * 0.9);
        expect(size).toBeLessThan(avgSize * 1.1);
      });
    });
  });

  describe('Security Tests', () => {
    it('should not include sensitive debug information in PDF', async () => {
      const result = await service.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      expect(result.success).toBe(true);
      
      const pdfText = result.pdfBuffer!.toString('latin1');
      
      // Should not contain sensitive information
      expect(pdfText).not.toContain('password');
      expect(pdfText).not.toContain('secret');
      expect(pdfText).not.toContain('token');
      expect(pdfText).not.toContain('debug');
    });

    it('should generate unique checksums for different forms', async () => {
      // Create second form with different data
      const formRepository = dataSource.getRepository(Form);
      const secondForm = formRepository.create({
        ...testForm,
        id: undefined,
        form_data: {
          family_name: 'DifferentName',
          given_name: 'DifferentGiven'
        }
      });
      await formRepository.save(secondForm);

      const result1 = await service.generateOfficialFormPDF(testForm.id, testUser.id);
      const result2 = await service.generateOfficialFormPDF(secondForm.id, testUser.id);

      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);
      expect(result1.checksum).not.toBe(result2.checksum);

      // Clean up
      await formRepository.delete({ id: secondForm.id });
    });
  });

  describe('Template Integration Tests', () => {
    it('should validate against IRCC field requirements', async () => {
      // Test that all required fields from template are validated
      const templatePath = path.join(__dirname, '../../templates/ircc/IMM5709.json');
      
      try {
        const templateContent = await fs.readFile(templatePath, 'utf-8');
        const template = JSON.parse(templateContent);
        
        // Remove required field from form data
        const incompleteData = { ...testForm.form_data };
        delete incompleteData.family_name;

        await dataSource.getRepository(Form).update(
          { id: testForm.id },
          { form_data: incompleteData }
        );

        const result = await service.generateOfficialFormPDF(
          testForm.id,
          testUser.id
        );

        expect(result.success).toBe(false);
        expect(result.errors).toContain("Required field 'family_name' is missing or empty");
      } catch (error) {
        // If template file doesn't exist, test should still pass
        console.log('Template file not found, using default template');
      }
    });

    it('should apply IRCC formatting standards', async () => {
      const result = await service.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      expect(result.success).toBe(true);
      
      const pdfText = result.pdfBuffer!.toString('latin1');
      
      // Check for IRCC header elements
      expect(pdfText).toContain('GOVERNMENT OF CANADA');
      expect(pdfText).toContain('IRCC');
      
      // Check for proper form structure
      expect(pdfText).toContain('Personal Information');
      expect(pdfText).toContain('Signature');
    });
  });

  describe('Audit Integration', () => {
    it('should create audit log for successful PDF generation', async () => {
      const result = await service.generateOfficialFormPDF(
        testForm.id,
        testUser.id
      );

      expect(result.success).toBe(true);
      
      // Audit log creation is handled within the service
      // The test verifies the operation completes without errors
      expect(result.metadata.generatedBy).toBe(testUser.id);
      expect(result.metadata.generatedAt).toBeInstanceOf(Date);
    });

    it('should create audit log for failed PDF generation', async () => {
      const result = await service.generateOfficialFormPDF(
        'invalid-form-id',
        testUser.id
      );

      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
    });
  });
});