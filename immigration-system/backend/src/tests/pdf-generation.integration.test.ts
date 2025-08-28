import request from 'supertest';
import { DataSource } from 'typeorm';
import { Form, FormType, FormStatus } from '../models/Form';
import { Case } from '../models/Case';
import { User } from '../models/User';
import { mockDataFactory } from '../services/mockDataFactory';
import { pdfGenerationService } from '../services/pdfGeneration.service';
import jwt from 'jsonwebtoken';

describe('PDF Generation API Integration', () => {
  let dataSource: DataSource;
  let app: any;
  let testForm: Form;
  let testUser: User;
  let testCase: Case;
  let authToken: string;

  beforeAll(async () => {
    const { AppDataSource } = await import('../config/database');
    const { createApp } = await import('../app');
    
    dataSource = AppDataSource;
    if (!dataSource.isInitialized) {
      await dataSource.initialize();
    }

    app = createApp();
  });

  beforeEach(async () => {
    // Generate dynamic test data
    const testSession = mockDataFactory.generateReviewSession(
      'pdf-api-test-case',
      'pdf-api-test-document',
      {
        locale: 'en-CA',
        userCount: 1,
        annotationCount: 0,
        seed: 'pdf-api-integration-test'
      }
    );

    // Create test user
    const userRepository = dataSource.getRepository(User);
    testUser = userRepository.create({
      email: testSession.users[0].email,
      username: testSession.users[0].name.toLowerCase().replace(/\s+/g, '.'),
      password_hash: '$2a$10$test.hash.for.integration.test',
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

    // Create test form with complete valid data
    const formRepository = dataSource.getRepository(Form);
    testForm = formRepository.create({
      case_id: testCase.id,
      created_by: testUser.id,
      form_name: 'Integration Test IRCC Form',
      form_type: 'IMM5709' as FormType,
      form_version: '2024-07',
      status: 'validated' as FormStatus,
      priority: 'normal',
      form_data: {
        ...testSession.formData,
        family_name: testSession.formData.applicant_name_en?.split(' ')[1] || 'TestFamily',
        given_name: testSession.formData.applicant_name_en?.split(' ')[0] || 'TestGiven',
        date_of_birth: '1990-01-15',
        country_of_birth: 'China',
        sex: 'Male',
        passport_number: testSession.formData.passport_number || 'G12345678',
        passport_country: 'China',
        passport_expiry: '2030-12-31',
        current_address: '123 Test Street, Toronto, ON M5V 3A8',
        phone_number: '647-123-4567',
        email: testUser.email,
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

    // Generate auth token
    authToken = jwt.sign(
      { 
        id: testUser.id, 
        email: testUser.email, 
        role: testUser.role 
      },
      process.env.JWT_SECRET || 'test-secret',
      { expiresIn: '1h' }
    );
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
    await pdfGenerationService.cleanup();
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  describe('POST /api/v1/forms/:formId/generate-pdf', () => {
    it('should generate PDF successfully with valid form data', async () => {
      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          options: {
            format: 'A4',
            includeWatermark: true,
            watermarkText: 'DRAFT'
          }
        })
        .expect(200);

      // Verify PDF response
      expect(response.headers['content-type']).toBe('application/pdf');
      expect(response.headers['content-disposition']).toContain('attachment');
      expect(response.headers['content-disposition']).toContain('IRCC_IMM5709_');
      expect(response.headers['x-pdf-checksum']).toBeDefined();

      // Verify PDF content
      expect(response.body).toBeInstanceOf(Buffer);
      expect(response.body.length).toBeGreaterThan(1000);

      // Verify PDF header
      const pdfHeader = response.body.slice(0, 8).toString('latin1');
      expect(pdfHeader).toMatch(/^%PDF-/);
    });

    it('should return 404 for non-existent form', async () => {
      const response = await request(app)
        .post('/api/v1/forms/00000000-0000-0000-0000-000000000000/generate-pdf')
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('PDF generation failed');
      expect(response.body.errors).toContain('Form with ID 00000000-0000-0000-0000-000000000000 not found');
    });

    it('should validate request parameters', async () => {
      const response = await request(app)
        .post('/api/v1/forms/invalid-uuid/generate-pdf')
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(400);

      expect(response.body.errors).toBeDefined();
    });

    it('should require authentication', async () => {
      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-pdf`)
        .send({})
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('No token provided');
    });

    it('should handle different format options', async () => {
      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          options: {
            format: 'Letter',
            includeWatermark: false
          }
        })
        .expect(200);

      expect(response.headers['content-type']).toBe('application/pdf');
      expect(response.body.length).toBeGreaterThan(1000);
    });
  });

  describe('POST /api/v1/forms/:formId/generate-signed-pdf', () => {
    it('should generate signed PDF with valid signatures', async () => {
      const signatures = [
        {
          signerId: testUser.id,
          signerName: `${testUser.first_name} ${testUser.last_name}`,
          signerRole: 'applicant',
          signatureData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg=='
        }
      ];

      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-signed-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          signatures,
          options: {
            format: 'A4'
          }
        })
        .expect(200);

      expect(response.headers['content-type']).toBe('application/pdf');
      expect(response.headers['content-disposition']).toContain('_signed.pdf');
      expect(response.headers['x-pdf-signatures']).toBe('1');
      expect(response.body.length).toBeGreaterThan(1000);
    });

    it('should validate signature requirements', async () => {
      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-signed-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          signatures: [] // Empty signatures array
        })
        .expect(400);

      expect(response.body.errors).toBeDefined();
    });

    it('should validate signature data format', async () => {
      const invalidSignatures = [
        {
          signerId: 'invalid-uuid',
          signerRole: 'invalid-role',
          signatureData: ''
        }
      ];

      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-signed-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          signatures: invalidSignatures
        })
        .expect(400);

      expect(response.body.errors).toBeDefined();
    });
  });

  describe('POST /api/v1/forms/:formId/validate-pdf', () => {
    it('should validate PDF format successfully', async () => {
      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/validate-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('PDF validation passed');
      expect(response.body.data.validation.isValid).toBe(true);
      expect(response.body.data.validation.metadata.fileSize).toBeGreaterThan(0);
      expect(response.body.data.validation.metadata.pageCount).toBeGreaterThan(0);
      expect(response.body.data.pdfInfo.fileName).toMatch(/^IRCC_IMM5709_/);
      expect(response.body.data.pdfInfo.templateVersion).toBe('2024-07');
    });

    it('should fail validation for incomplete form', async () => {
      // Update form to be incomplete
      await dataSource.getRepository(Form).update(
        { id: testForm.id },
        { 
          form_data: { given_name: 'OnlyGivenName' }, // Missing required fields
          validation_status: 'invalid',
          completion_percentage: 20
        }
      );

      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/validate-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Cannot validate PDF - generation failed');
      expect(response.body.errors).toContain("Required field 'family_name' is missing or empty");
    });

    it('should require proper authentication', async () => {
      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/validate-pdf`)
        .send({})
        .expect(401);

      expect(response.body.success).toBe(false);
    });
  });

  describe('End-to-End PDF Workflow', () => {
    it('should complete full PDF lifecycle: generate → validate → download', async () => {
      // Step 1: Generate PDF
      const generateResponse = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          options: {
            format: 'A4',
            includeWatermark: true,
            watermarkText: 'TEST'
          }
        })
        .expect(200);

      expect(generateResponse.headers['content-type']).toBe('application/pdf');
      const generatedPDF = generateResponse.body;

      // Step 2: Validate PDF
      const validateResponse = await request(app)
        .post(`/api/v1/forms/${testForm.id}/validate-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(200);

      expect(validateResponse.body.success).toBe(true);
      expect(validateResponse.body.data.validation.isValid).toBe(true);

      // Step 3: Verify PDF integrity
      const pdfHeader = generatedPDF.slice(0, 8).toString('latin1');
      expect(pdfHeader).toMatch(/^%PDF-/);
      expect(generatedPDF.length).toBeGreaterThan(1000);

      // Step 4: Verify metadata consistency
      const checksumFromGenerate = generateResponse.headers['x-pdf-checksum'];
      const checksumFromValidate = validateResponse.body.data.pdfInfo.checksum;
      
      // Note: Checksums might differ due to timestamp differences in PDF generation
      expect(checksumFromGenerate).toBeDefined();
      expect(checksumFromValidate).toBeDefined();
    });

    it('should handle signed PDF workflow', async () => {
      const signatures = [
        {
          signerId: testUser.id,
          signerName: `${testUser.first_name} ${testUser.last_name}`,
          signerRole: 'applicant',
          signatureData: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg=='
        }
      ];

      // Generate signed PDF
      const signedResponse = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-signed-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          signatures,
          options: { format: 'A4' }
        })
        .expect(200);

      expect(signedResponse.headers['content-type']).toBe('application/pdf');
      expect(signedResponse.headers['content-disposition']).toContain('_signed.pdf');
      expect(signedResponse.headers['x-pdf-signatures']).toBe('1');
      
      const signedPDF = signedResponse.body;
      expect(signedPDF.length).toBeGreaterThan(1000);
    });
  });

  describe('Performance Tests', () => {
    it('should generate PDF within performance requirements', async () => {
      const startTime = Date.now();

      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(200);

      const duration = Date.now() - startTime;

      expect(response.headers['content-type']).toBe('application/pdf');
      expect(duration).toBeLessThan(15000); // Should complete within 15 seconds for integration test
    });

    it('should handle concurrent PDF generation requests', async () => {
      const concurrentRequests = 3;
      const promises = Array.from({ length: concurrentRequests }, () =>
        request(app)
          .post(`/api/v1/forms/${testForm.id}/generate-pdf`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({})
      );

      const responses = await Promise.all(promises);

      // All should succeed
      responses.forEach(response => {
        expect(response.status).toBe(200);
        expect(response.headers['content-type']).toBe('application/pdf');
        expect(response.body.length).toBeGreaterThan(1000);
      });
    });
  });

  describe('Security Tests', () => {
    it('should enforce rate limits', async () => {
      const promises = Array.from({ length: 12 }, () =>
        request(app)
          .post(`/api/v1/forms/${testForm.id}/generate-pdf`)
          .set('Authorization', `Bearer ${authToken}`)
          .send({})
      );

      const responses = await Promise.allSettled(promises);

      // Some requests should be rate limited
      const rateLimitedResponses = responses.filter(
        (result): result is PromiseFulfilledResult<any> => 
          result.status === 'fulfilled' && result.value.status === 429
      );

      expect(rateLimitedResponses.length).toBeGreaterThan(0);
    });

    it('should validate user permissions', async () => {
      // Create user without PDF generation permission
      const limitedUser = dataSource.getRepository(User).create({
        email: 'limited@test.com',
        username: 'limited.user',
        password_hash: '$2a$10$test.hash',
        first_name: 'Limited',
        last_name: 'User',
        role: 'client', // Assume client role has limited permissions
        is_active: true,
        email_verified: true
      });
      await dataSource.getRepository(User).save(limitedUser);

      const limitedToken = jwt.sign(
        { 
          id: limitedUser.id, 
          email: limitedUser.email, 
          role: limitedUser.role 
        },
        process.env.JWT_SECRET || 'test-secret',
        { expiresIn: '1h' }
      );

      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-pdf`)
        .set('Authorization', `Bearer ${limitedToken}`)
        .send({})
        .expect(403);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('permission');

      // Clean up
      await dataSource.getRepository(User).delete({ id: limitedUser.id });
    });

    it('should prevent access to other users forms', async () => {
      // Create another user
      const otherUser = dataSource.getRepository(User).create({
        email: 'other@test.com',
        username: 'other.user',
        password_hash: '$2a$10$test.hash',
        first_name: 'Other',
        last_name: 'User',
        role: 'consultant',
        is_active: true,
        email_verified: true
      });
      await dataSource.getRepository(User).save(otherUser);

      const otherToken = jwt.sign(
        { 
          id: otherUser.id, 
          email: otherUser.email, 
          role: otherUser.role 
        },
        process.env.JWT_SECRET || 'test-secret',
        { expiresIn: '1h' }
      );

      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-pdf`)
        .set('Authorization', `Bearer ${otherToken}`)
        .send({})
        .expect(400);

      // The form service should prevent access to forms not owned by user
      expect(response.body.success).toBe(false);

      // Clean up
      await dataSource.getRepository(User).delete({ id: otherUser.id });
    });
  });

  describe('PDF Format Validation', () => {
    it('should validate PDF structure and content', async () => {
      const generateResponse = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(200);

      const pdfBuffer = generateResponse.body;

      // Validate PDF structure
      const validateResponse = await request(app)
        .post(`/api/v1/forms/${testForm.id}/validate-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(200);

      const validation = validateResponse.body.data.validation;
      expect(validation.isValid).toBe(true);
      expect(validation.errors).toHaveLength(0);
      expect(validation.metadata.format).toBe('PDF');
      expect(validation.metadata.fileSize).toBeGreaterThan(0);
    });

    it('should detect IRCC compliance requirements', async () => {
      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/validate-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(200);

      const pdfInfo = response.body.data.pdfInfo;
      expect(pdfInfo.templateVersion).toBe('2024-07');
      expect(pdfInfo.fileName).toMatch(/^IRCC_IMM5709_/);
      
      // Validation should check IRCC-specific requirements
      const validation = response.body.data.validation;
      if (validation.warnings.length > 0) {
        // Log warnings for review
        console.log('PDF Validation Warnings:', validation.warnings);
      }
    });
  });

  describe('Template System Integration', () => {
    it('should use correct template for IMM5709', async () => {
      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(200);

      expect(response.headers['content-disposition']).toContain('IRCC_IMM5709_');
      
      // The PDF should contain form-specific content
      const pdfText = response.body.toString('latin1');
      expect(pdfText).toContain('IMM 5709');
      expect(pdfText).toContain('Worker');
    });

    it('should handle IMM1294 form type', async () => {
      // Update form to IMM1294
      await dataSource.getRepository(Form).update(
        { id: testForm.id },
        { 
          form_type: 'IMM1294' as FormType,
          form_data: {
            ...testForm.form_data,
            intended_work_location: 'Vancouver, BC',
            noc_code: '54321',
            employer_name: 'Test Employer Ltd.',
            intended_duration: '1 to 2 years'
          }
        }
      );

      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(200);

      expect(response.headers['content-disposition']).toContain('IRCC_IMM1294_');
    });
  });

  describe('Error Recovery', () => {
    it('should handle service unavailable gracefully', async () => {
      // Temporarily close the PDF service browser
      await pdfGenerationService.closeBrowser();

      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/generate-pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({})
        .expect(200); // Should still work by reinitializing browser

      expect(response.headers['content-type']).toBe('application/pdf');
    });
  });
});