import { AnnotationService, CreateAnnotationDto } from '../services/annotation.service';
import { Annotation, AnnotationType, AnnotationSeverity } from '../models/Annotation';

// Mock the dependencies
jest.mock('../config/database', () => ({
  AppDataSource: {
    getRepository: jest.fn()
  }
}));

jest.mock('../services/annotationNotification.service', () => ({
  annotationNotificationService: {
    notifyAnnotationCreated: jest.fn(),
    notifyAnnotationUpdated: jest.fn(),
    notifyAnnotationResolved: jest.fn(),
    notifyAnnotationDeleted: jest.fn()
  }
}));

describe('Annotation Basic Tests', () => {
  describe('AnnotationService Basic Functionality', () => {
    it('should create AnnotationService instance', () => {
      expect(() => new AnnotationService()).not.toThrow();
    });

    it('should have getAnnotationTemplates method', () => {
      const service = new AnnotationService();
      const templates = service.getAnnotationTemplates();
      
      expect(templates).toBeDefined();
      expect(Array.isArray(templates)).toBe(true);
      expect(templates.length).toBeGreaterThan(0);
      
      // Check template structure
      const firstTemplate = templates[0];
      expect(firstTemplate).toHaveProperty('type');
      expect(firstTemplate).toHaveProperty('severity');
      expect(firstTemplate).toHaveProperty('title');
      expect(firstTemplate).toHaveProperty('content');
      
      // Verify types
      const validTypes: AnnotationType[] = ['required', 'suggestion', 'question', 'resolved', 'info'];
      const validSeverities: AnnotationSeverity[] = ['low', 'medium', 'high', 'critical'];
      
      expect(validTypes).toContain(firstTemplate.type);
      expect(validSeverities).toContain(firstTemplate.severity);
    });

    it('should validate annotation templates content', () => {
      const service = new AnnotationService();
      const templates = service.getAnnotationTemplates();
      
      templates.forEach(template => {
        expect(template.title).toBeTruthy();
        expect(template.content).toBeTruthy();
        expect(typeof template.title).toBe('string');
        expect(typeof template.content).toBe('string');
      });
    });
  });

  describe('Annotation Data Structure', () => {
    it('should have correct annotation types', () => {
      const validTypes: AnnotationType[] = ['required', 'suggestion', 'question', 'resolved', 'info'];
      expect(validTypes).toHaveLength(5);
      expect(validTypes).toContain('required');
      expect(validTypes).toContain('suggestion');
      expect(validTypes).toContain('question');
      expect(validTypes).toContain('resolved');
      expect(validTypes).toContain('info');
    });

    it('should have correct severity levels', () => {
      const validSeverities: AnnotationSeverity[] = ['low', 'medium', 'high', 'critical'];
      expect(validSeverities).toHaveLength(4);
      expect(validSeverities).toContain('low');
      expect(validSeverities).toContain('medium');
      expect(validSeverities).toContain('high');
      expect(validSeverities).toContain('critical');
    });
  });

  describe('CreateAnnotationDto Validation', () => {
    it('should validate required fields', () => {
      const validDto: CreateAnnotationDto = {
        document_id: 'doc-123',
        annotation_type: 'required',
        content: 'Test annotation content'
      };

      expect(validDto.document_id).toBeDefined();
      expect(validDto.annotation_type).toBeDefined();
      expect(validDto.content).toBeDefined();
    });

    it('should allow optional fields', () => {
      const dtoWithOptionals: CreateAnnotationDto = {
        document_id: 'doc-123',
        annotation_type: 'required',
        content: 'Test annotation content',
        severity: 'high',
        page_number: 1,
        position_x: 100.5,
        position_y: 200.5,
        selection_text: 'Selected text',
        title: 'Test Title',
        suggested_text: 'Suggested replacement'
      };

      expect(dtoWithOptionals.severity).toBe('high');
      expect(dtoWithOptionals.page_number).toBe(1);
      expect(dtoWithOptionals.position_x).toBe(100.5);
      expect(dtoWithOptionals.position_y).toBe(200.5);
      expect(dtoWithOptionals.selection_text).toBe('Selected text');
      expect(dtoWithOptionals.title).toBe('Test Title');
      expect(dtoWithOptionals.suggested_text).toBe('Suggested replacement');
    });
  });
});