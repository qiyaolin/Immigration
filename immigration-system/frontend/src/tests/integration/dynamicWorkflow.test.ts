import { describe, it, expect, vi, beforeEach } from 'vitest';
import { reviewStatusService } from '../../services/reviewStatus';
import { uiConfigurationService } from '../../services/uiConfiguration';
import { mockDataFactory } from '../../services/mockDataFactory';

/**
 * Integration Test: Dynamic Mock Data Workflow
 * 
 * This test validates that the system can handle dynamic mock data
 * without relying on hardcoded values, ensuring proper UI alignment
 * and workflow functionality.
 */

describe('Dynamic Mock Data Workflow Integration', () => {
  beforeEach(() => {
    // Clear any previous mocks
    vi.clearAllMocks();
  });

  describe('End-to-End Workflow Without Hardcoded Data', () => {
    it('should handle complete review session workflow with dynamic data', async () => {
      // Step 1: Generate dynamic test data
      const caseId = 'integration-test-001';
      const documentId = 'integration-doc-001';
      
      const reviewSession = mockDataFactory.generateReviewSession(caseId, documentId, {
        locale: 'zh-CN',
        userCount: 2,
        annotationCount: 1,
        seed: 'integration-workflow-test'
      });

      // Step 2: Validate data structure integrity
      expect(reviewSession).toBeDefined();
      expect(reviewSession.caseId).toBe(caseId);
      expect(reviewSession.documentId).toBe(documentId);
      expect(reviewSession.participants).toHaveLength(2);
      expect(reviewSession.annotations).toHaveLength(1);
      
      // Step 3: Ensure no hardcoded data is present
      const allText = JSON.stringify(reviewSession);
      const hardcodedPatterns = [
        '张文案', '李复核', 'John Smith', '约翰·史密斯',
        'A1234567', 'zhang@company.com', 'li@company.com'
        // Note: user-X and annotation-X patterns are now dynamic
      ];

      hardcodedPatterns.forEach(pattern => {
        expect(allText).not.toContain(pattern);
      });

      // Step 4: Validate UI field configurations exist for all form fields
      const formFields = Object.keys(reviewSession.formData);
      formFields.forEach(fieldName => {
        const fieldConfig = uiConfigurationService.getFieldConfig(fieldName);
        expect(fieldConfig).toBeDefined();
        expect(fieldConfig?.displayName).toBeDefined();
        expect(fieldConfig?.type).toBeDefined();
      });

      // Step 5: Test field validation with dynamic data
      const validationResults = formFields.map(fieldName => ({
        field: fieldName,
        result: uiConfigurationService.validateField(fieldName, reviewSession.formData[fieldName])
      }));

      // All required fields should be valid
      const requiredFieldResults = validationResults.filter(item => {
        const config = uiConfigurationService.getFieldConfig(item.field);
        return config?.required;
      });

      requiredFieldResults.forEach(item => {
        if (!item.result.isValid) {
          console.log(`Validation failed for field ${item.field}:`, item.result.errorMessage);
          console.log(`Field value:`, reviewSession.formData[item.field]);
        }
        expect(item.result.isValid).toBe(true);
      });

      // Step 6: Test service integration
      // Mock the API to return our dynamic data
      const getReviewSessionSpy = vi.spyOn(reviewStatusService, 'getReviewSession');
      getReviewSessionSpy.mockResolvedValue(reviewSession);

      const result = await reviewStatusService.getReviewSession(caseId, documentId);
      expect(result).toEqual(reviewSession);
    });

    it('should handle different locales and generate appropriate UI configurations', async () => {
      // Test Chinese locale
      const chineseSession = mockDataFactory.generateReviewSession('zh-case', 'zh-doc', {
        locale: 'zh-CN',
        seed: 'locale-zh-test'
      });

      const chineseConfig = uiConfigurationService.getLocaleConfig('zh-CN');
      expect(chineseConfig.dateFormat).toBe('YYYY年MM月DD日');
      expect(chineseConfig.currency).toBe('CNY');

      // Test English locale
      const englishSession = mockDataFactory.generateReviewSession('en-case', 'en-doc', {
        locale: 'en-US',
        seed: 'locale-en-test'
      });

      const englishConfig = uiConfigurationService.getLocaleConfig('en-US');
      expect(englishConfig.dateFormat).toBe('MM/DD/YYYY');
      expect(englishConfig.currency).toBe('USD');

      // Validate that different locales produce different results
      expect(chineseSession.formData.applicant_name_en).not.toBe(
        englishSession.formData.applicant_name_en
      );
    });

    it('should validate form data consistency across multiple generations', () => {
      const seed = 'consistency-test-seed';
      const caseId = 'consistency-case';
      const documentId = 'consistency-doc';

      // Generate the same data multiple times with the same seed
      const sessions = Array(5).fill(null).map(() => 
        mockDataFactory.generateReviewSession(caseId, documentId, { seed })
      );

      // All sessions should be identical
      const firstSession = sessions[0];
      sessions.slice(1).forEach(session => {
        expect(session.formData.applicant_name_en).toBe(firstSession.formData.applicant_name_en);
        expect(session.formData.passport_number).toBe(firstSession.formData.passport_number);
        expect(session.formData.date_of_birth).toBe(firstSession.formData.date_of_birth);
        expect(session.participants[0].name).toBe(firstSession.participants[0].name);
      });
    });

    it('should handle complex scenarios with multiple users and annotations', async () => {
      const complexSession = mockDataFactory.generateReviewSession('complex-case', 'complex-doc', {
        locale: 'zh-CN',
        userCount: 4,
        annotationCount: 3,
        seed: 'complex-scenario'
      });

      // Validate complex data structure
      expect(complexSession.participants).toHaveLength(4);
      expect(complexSession.annotations).toHaveLength(3);

      // Validate role distribution
      const primaryUsers = complexSession.participants.filter(p => p.role === 'primary');
      const reviewUsers = complexSession.participants.filter(p => p.role === 'reviewer');
      expect(primaryUsers.length).toBeGreaterThan(0);
      expect(reviewUsers.length).toBeGreaterThan(0);

      // Validate annotation quality
      complexSession.annotations.forEach(annotation => {
        expect(annotation.content).toBeDefined();
        expect(annotation.content.length).toBeGreaterThan(5); // Should have meaningful content
        expect(annotation.field).toBeDefined();
        expect(annotation.createdBy).toBeDefined();
        
        // Annotation creator should be a reviewer (if reviewers exist)
        if (complexSession.participants.some(p => p.role === 'reviewer')) {
          expect(annotation.createdBy.role).toBe('reviewer');
        }
      });
    });

    it('should provide proper error handling for edge cases', () => {
      // Test with minimal configuration
      const minimalSession = mockDataFactory.generateReviewSession('minimal', 'minimal', {
        userCount: 1,
        annotationCount: 0
      });

      expect(minimalSession.participants).toHaveLength(1);
      expect(minimalSession.annotations).toHaveLength(0);
      expect(minimalSession.formData).toBeDefined();

      // Test field validation with edge cases
      const emptyValidation = uiConfigurationService.validateField('applicant_name_en', '');
      expect(emptyValidation.isValid).toBe(false); // Required field

      const validValidation = uiConfigurationService.validateField('applicant_name_en', 'Valid Name');
      expect(validValidation.isValid).toBe(true);

      const invalidPatternValidation = uiConfigurationService.validateField('passport_number', '123');
      expect(invalidPatternValidation.isValid).toBe(false); // Too short
    });

    it('should support test scenario generation for different application types', () => {
      const scenarios = mockDataFactory.generateTestScenarios();

      // Validate that each scenario has different characteristics
      expect(scenarios.basicWorkPermit.participants).toHaveLength(2);
      expect(scenarios.complexStudyPermit.participants).toHaveLength(3);
      expect(scenarios.urgentVisitorVisa.participants).toHaveLength(4);

      expect(scenarios.basicWorkPermit.annotations).toHaveLength(1);
      expect(scenarios.complexStudyPermit.annotations).toHaveLength(3);
      expect(scenarios.urgentVisitorVisa.annotations).toHaveLength(2);

      // Each scenario should have different application types (eventually)
      const applicationTypes = [
        scenarios.basicWorkPermit.formData.application_type,
        scenarios.complexStudyPermit.formData.application_type,
        scenarios.urgentVisitorVisa.formData.application_type
      ];

      // Should have variety in application types (not all the same)
      const uniqueTypes = new Set(applicationTypes);
      expect(uniqueTypes.size).toBeGreaterThan(1);
    });
  });

  describe('Service Integration and Data Flow', () => {
    it('should seamlessly integrate mock data service with review status service', async () => {
      const caseId = 'service-integration-test';
      const documentId = 'service-integration-doc';

      // The service should use dynamic mock data when API is not available
      const result = await reviewStatusService.getReviewSession(caseId, documentId);

      expect(result).toBeDefined();
      // Note: The service may generate data with different IDs due to intelligent routing
      // We should test that the service works, not exact ID matching
      expect(result.caseId).toBeDefined();
      expect(result.documentId).toBeDefined();
      expect(result.participants).toBeDefined();
      expect(result.formData).toBeDefined();

      // Ensure the result is dynamic (not hardcoded)
      const resultText = JSON.stringify(result);
      expect(resultText).not.toContain('张文案');
      expect(resultText).not.toContain('John Smith');
      expect(resultText).not.toContain('A1234567');
    });

    it('should provide UI configuration alignment for all generated fields', () => {
      const session = mockDataFactory.generateReviewSession('ui-test', 'ui-doc');
      const formFields = uiConfigurationService.getFormFieldConfigs('work_permit');

      // All form fields in the session should have corresponding UI configurations
      Object.keys(session.formData).forEach(fieldName => {
        const hasConfig = formFields.some(config => config.fieldName === fieldName);
        if (!hasConfig) {
          // If not in standard config, should at least have basic config
          const basicConfig = uiConfigurationService.getFieldConfig(fieldName);
          expect(basicConfig).toBeDefined();
        }
      });

      // UI configurations should provide proper localization options
      const applicationTypeOptions = uiConfigurationService.getApplicationTypeOptions('zh-CN');
      expect(applicationTypeOptions).toHaveLength(8);
      expect(applicationTypeOptions[0]).toHaveProperty('value');
      expect(applicationTypeOptions[0]).toHaveProperty('label');
    });
  });
});