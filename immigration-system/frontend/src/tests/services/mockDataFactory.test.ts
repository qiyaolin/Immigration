import { describe, it, expect } from 'vitest';
import { mockDataFactory } from '../../services/mockDataFactory';
import type { ReviewSession } from '../../types/review';

describe('MockDataFactory', () => {
  describe('generateReviewSession', () => {
    it('should generate consistent data with same seed', () => {
      const caseId = 'test-case-001';
      const documentId = 'doc-001';
      const seed = 'consistent-test';

      const session1 = mockDataFactory.generateReviewSession(caseId, documentId, { seed });
      const session2 = mockDataFactory.generateReviewSession(caseId, documentId, { seed });

      expect(session1.formData.applicant_name_en).toBe(session2.formData.applicant_name_en);
      expect(session1.formData.passport_number).toBe(session2.formData.passport_number);
      expect(session1.participants[0].name).toBe(session2.participants[0].name);
    });

    it('should generate different data with different seeds', () => {
      const caseId = 'test-case-002';
      const documentId = 'doc-002';

      const session1 = mockDataFactory.generateReviewSession(caseId, documentId, { seed: 'seed1' });
      const session2 = mockDataFactory.generateReviewSession(caseId, documentId, { seed: 'seed2' });

      expect(session1.formData.applicant_name_en).not.toBe(session2.formData.applicant_name_en);
      expect(session1.formData.passport_number).not.toBe(session2.formData.passport_number);
    });

    it('should generate data without hardcoded values', () => {
      const session = mockDataFactory.generateReviewSession('case-001', 'doc-001');

      // Check that no hardcoded names are present
      const hasHardcodedNames = [
        session.formData.applicant_name_en,
        session.formData.applicant_name_zh,
        session.participants.map(p => p.name).join(','),
        session.participants.map(p => p.email).join(',')
      ].some(value => 
        value?.includes('张文案') || 
        value?.includes('李复核') || 
        value?.includes('John Smith') ||
        value?.includes('约翰·史密斯')
      );

      expect(hasHardcodedNames).toBe(false);
    });

    it('should respect locale configuration', () => {
      const chineseSession = mockDataFactory.generateReviewSession('case-zh', 'doc-zh', {
        locale: 'zh-CN',
        seed: 'locale-test'
      });

      const englishSession = mockDataFactory.generateReviewSession('case-en', 'doc-en', {
        locale: 'en-US',
        seed: 'locale-test'
      });

      // Chinese session should have Chinese characters in names
      const hasChineseChar = /[\u4e00-\u9fff]/.test(chineseSession.participants[0].name);
      expect(hasChineseChar).toBe(true);

      // English session should have English names
      const hasEnglishName = /^[A-Za-z\s]+$/.test(englishSession.participants[0].name);
      expect(hasEnglishName).toBe(true);
    });

    it('should generate correct number of users and annotations', () => {
      const session = mockDataFactory.generateReviewSession('case-003', 'doc-003', {
        userCount: 3,
        annotationCount: 2,
        seed: 'count-test'
      });

      expect(session.participants).toHaveLength(3);
      expect(session.annotations).toHaveLength(2);
    });

    it('should generate valid data structure', () => {
      const session = mockDataFactory.generateReviewSession('case-004', 'doc-004');

      // Check required fields
      expect(session.id).toBeDefined();
      expect(session.caseId).toBe('case-004');
      expect(session.documentId).toBe('doc-004');
      expect(session.status).toBeDefined();
      expect(session.participants).toBeInstanceOf(Array);
      expect(session.formData).toBeDefined();
      expect(session.annotations).toBeInstanceOf(Array);
      expect(session.createdAt).toBeInstanceOf(Date);
      expect(session.updatedAt).toBeInstanceOf(Date);

      // Check participant structure
      if (session.participants.length > 0) {
        const participant = session.participants[0];
        expect(participant.id).toBeDefined();
        expect(participant.name).toBeDefined();
        expect(participant.email).toBeDefined();
        expect(['primary', 'reviewer']).toContain(participant.role);
        expect(typeof participant.isOnline).toBe('boolean');
        expect(typeof participant.isCurrentUser).toBe('boolean');
        expect(participant.lastActive).toBeInstanceOf(Date);
      }
    });

    it('should generate realistic form data', () => {
      const session = mockDataFactory.generateReviewSession('case-005', 'doc-005');

      // Check form data structure
      expect(session.formData.applicant_name_en).toBeDefined();
      expect(session.formData.date_of_birth).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(session.formData.passport_number).toBeDefined();
      expect(session.formData.application_type).toBeDefined();
      expect(session.formData.priority).toBeDefined();
      expect(session.formData.description).toBeDefined();

      // Check passport number format (alphanumeric, 6-15 characters)
      expect(session.formData.passport_number).toMatch(/^[A-Z0-9]{6,15}$/);
    });

    it('should generate valid annotations when requested', () => {
      const session = mockDataFactory.generateReviewSession('case-006', 'doc-006', {
        annotationCount: 2,
        seed: 'annotation-test'
      });

      expect(session.annotations).toHaveLength(2);

      session.annotations.forEach(annotation => {
        expect(annotation.id).toBeDefined();
        expect(['required', 'suggestion', 'question', 'info']).toContain(annotation.type);
        expect(annotation.content).toBeDefined();
        expect(annotation.field).toBeDefined();
        expect(['low', 'medium', 'high']).toContain(annotation.severity);
        expect(annotation.status).toBe('active');
        expect(annotation.createdBy).toBeDefined();
        expect(annotation.createdAt).toBeInstanceOf(Date);
      });
    });

    it('should handle edge cases', () => {
      // Test with zero users (should still work)
      const emptySession = mockDataFactory.generateReviewSession('empty-case', 'empty-doc', {
        userCount: 0,
        annotationCount: 0
      });

      expect(emptySession.participants).toHaveLength(0);
      expect(emptySession.annotations).toHaveLength(0);
      expect(emptySession.formData).toBeDefined(); // Form data should still exist
    });
  });

  describe('generateTestScenarios', () => {
    it('should generate multiple different test scenarios', () => {
      const scenarios = mockDataFactory.generateTestScenarios();

      expect(scenarios.basicWorkPermit).toBeDefined();
      expect(scenarios.complexStudyPermit).toBeDefined();
      expect(scenarios.urgentVisitorVisa).toBeDefined();

      // Each scenario should be different
      expect(scenarios.basicWorkPermit.caseId).not.toBe(scenarios.complexStudyPermit.caseId);
      expect(scenarios.basicWorkPermit.formData.application_type).not.toBe(
        scenarios.complexStudyPermit.formData.application_type
      );
    });
  });
});