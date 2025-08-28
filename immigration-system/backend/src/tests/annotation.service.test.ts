import { Repository } from 'typeorm';
import { AppDataSource } from '../config/database';
import { AnnotationService, CreateAnnotationDto, UpdateAnnotationDto } from '../services/annotation.service';
import { Annotation, AnnotationType, AnnotationSeverity, AnnotationStatus } from '../models/Annotation';
import { Document } from '../models/Document';
import { User } from '../models/User';
import { Case } from '../models/Case';
import { createMockRepository, createMockQueryBuilder } from './utils/mockQueryBuilder';

// Mock the database
jest.mock('../config/database', () => ({
  AppDataSource: {
    getRepository: jest.fn()
  }
}));

// Mock audit service
jest.mock('../services/audit.service', () => ({
  AuditService: jest.fn().mockImplementation(() => ({
    log: jest.fn().mockResolvedValue(undefined)
  }))
}));

// Mock notification service
jest.mock('../services/annotationNotification.service', () => ({
  annotationNotificationService: {
    notifyAnnotationCreated: jest.fn(),
    notifyAnnotationUpdated: jest.fn(),
    notifyAnnotationResolved: jest.fn(),
    notifyAnnotationDeleted: jest.fn()
  }
}));

describe('AnnotationService', () => {
  let annotationService: AnnotationService;
  let mockAnnotationRepository: jest.Mocked<Repository<Annotation>>;
  let mockDocumentRepository: jest.Mocked<Repository<Document>>;
  let mockUserRepository: jest.Mocked<Repository<User>>;

  // Mock data
  const mockUser: User = {
    id: 'user-123',
    email: 'test@example.com',
    password_hash: 'hashed',
    role: 'document_processor' as any,
    status: 'active' as any,
    created_at: new Date(),
    updated_at: new Date()
  } as User;

  const mockCase: Case = {
    id: 'case-123',
    case_number: 'CASE001',
    customer_id: 'customer-123',
    case_type: 'study_permit' as any,
    status: 'consultation' as any,
    assigned_consultant: 'consultant-123',
    priority: 'normal' as any,
    created_at: new Date(),
    updated_at: new Date()
  } as Case;

  const mockDocument: Document = {
    id: 'doc-123',
    case_id: 'case-123',
    uploaded_by: 'user-123',
    document_type: 'passport',
    document_category: 'identity' as any,
    file_name: 'passport.pdf',
    original_file_name: 'passport.pdf',
    file_path: '/path/to/passport.pdf',
    file_size: 1024,
    mime_type: 'application/pdf',
    file_hash: 'hash123',
    status: 'uploaded' as any,
    version: 1,
    parent_document_id: null,
    is_current_version: true,
    metadata: {},
    ocr_extracted_text: null,
    language: null,
    page_count: null,
    is_sensitive: false,
    encryption_key: null,
    access_level: 'normal' as any,
    expiry_date: null,
    is_required: false,
    priority: 'normal' as any,
    reviewed_by: null,
    reviewed_at: null,
    review_notes: null,
    created_at: new Date(),
    updated_at: new Date(),
    case: mockCase
  } as Document;

  const mockAnnotation: Annotation = {
    id: 'annotation-123',
    document_id: 'doc-123',
    review_task_id: null,
    created_by: 'user-123',
    annotation_type: 'required' as AnnotationType,
    severity: 'high' as AnnotationSeverity,
    page_number: 1,
    position_x: 100,
    position_y: 200,
    selection_text: 'Selected text',
    title: 'Test Annotation',
    content: 'This is a test annotation',
    suggested_text: null,
    status: 'active' as AnnotationStatus,
    resolved_by: null,
    resolved_at: null,
    resolution_comment: null,
    created_at: new Date(),
    updated_at: new Date(),
    document: mockDocument,
    creator: mockUser,
    resolver: null
  } as Annotation;

  beforeEach(() => {
    // Reset mocks
    jest.clearAllMocks();

    // Create mock repositories using the factory
    mockAnnotationRepository = createMockRepository({
      findOne: mockAnnotation,
      find: [mockAnnotation],
      create: mockAnnotation,
      save: mockAnnotation,
      remove: mockAnnotation,
      count: 1,
      queryBuilderData: [mockAnnotation],
      queryBuilderSingle: mockAnnotation,
      queryBuilderCount: 1,
      updateAffected: 3
    }) as any;

    mockDocumentRepository = createMockRepository({
      findOne: mockDocument
    }) as any;

    mockUserRepository = createMockRepository({}) as any;

    // Setup AppDataSource.getRepository mock
    (AppDataSource.getRepository as jest.Mock).mockImplementation((entity) => {
      if (entity === Annotation) return mockAnnotationRepository;
      if (entity === Document) return mockDocumentRepository;
      if (entity === User) return mockUserRepository;
      return {};
    });

    annotationService = new AnnotationService();
  });

  describe('createAnnotation', () => {
    const createAnnotationDto: CreateAnnotationDto = {
      document_id: 'doc-123',
      annotation_type: 'required',
      severity: 'high',
      page_number: 1,
      position_x: 100,
      position_y: 200,
      selection_text: 'Selected text',
      title: 'Test Annotation',
      content: 'This is a test annotation'
    };

    it('should create annotation successfully', async () => {
      // Setup mocks
      mockDocumentRepository.findOne.mockResolvedValue(mockDocument);
      mockAnnotationRepository.create.mockReturnValue(mockAnnotation);
      mockAnnotationRepository.save.mockResolvedValue(mockAnnotation);
      mockAnnotationRepository.findOne.mockResolvedValue(mockAnnotation);

      const result = await annotationService.createAnnotation(createAnnotationDto, 'user-123');

      expect(mockDocumentRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'doc-123' },
        relations: ['case']
      });
      expect(mockAnnotationRepository.create).toHaveBeenCalledWith({
        ...createAnnotationDto,
        created_by: 'user-123',
        severity: 'high',
        status: 'active'
      });
      expect(mockAnnotationRepository.save).toHaveBeenCalledWith(mockAnnotation);
      expect(result).toEqual(mockAnnotation);
    });

    it('should throw error if document not found', async () => {
      mockDocumentRepository.findOne.mockResolvedValue(null);

      await expect(
        annotationService.createAnnotation(createAnnotationDto, 'user-123')
      ).rejects.toThrow('Document not found');
    });

    it('should set default severity if not provided', async () => {
      const dtoWithoutSeverity = { ...createAnnotationDto };
      delete dtoWithoutSeverity.severity;

      mockDocumentRepository.findOne.mockResolvedValue(mockDocument);
      mockAnnotationRepository.create.mockReturnValue(mockAnnotation);
      mockAnnotationRepository.save.mockResolvedValue(mockAnnotation);
      mockAnnotationRepository.findOne.mockResolvedValue(mockAnnotation);

      await annotationService.createAnnotation(dtoWithoutSeverity, 'user-123');

      expect(mockAnnotationRepository.create).toHaveBeenCalledWith({
        ...dtoWithoutSeverity,
        created_by: 'user-123',
        severity: 'medium',
        status: 'active'
      });
    });
  });

  describe('getAnnotationById', () => {
    it('should return annotation by ID', async () => {
      mockAnnotationRepository.findOne.mockResolvedValue(mockAnnotation);

      const result = await annotationService.getAnnotationById('annotation-123');

      expect(mockAnnotationRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'annotation-123' },
        relations: ['document', 'creator', 'resolver']
      });
      expect(result).toEqual(mockAnnotation);
    });

    it('should return null if annotation not found', async () => {
      mockAnnotationRepository.findOne.mockResolvedValue(null);

      const result = await annotationService.getAnnotationById('non-existent');

      expect(result).toBeNull();
    });
  });

  describe('updateAnnotation', () => {
    const updateDto: UpdateAnnotationDto = {
      content: 'Updated content',
      severity: 'critical'
    };

    it('should update annotation successfully', async () => {
      const updatedAnnotation = { ...mockAnnotation, ...updateDto };
      mockAnnotationRepository.findOne.mockResolvedValue(mockAnnotation);
      mockAnnotationRepository.save.mockResolvedValue(updatedAnnotation);

      const result = await annotationService.updateAnnotation('annotation-123', updateDto, 'user-123');

      expect(mockAnnotationRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'annotation-123' },
        relations: ['document', 'creator', 'resolver']
      });
      expect(mockAnnotationRepository.save).toHaveBeenCalledWith(updatedAnnotation);
      expect(result).toEqual(updatedAnnotation);
    });

    it('should throw error if annotation not found', async () => {
      mockAnnotationRepository.findOne.mockResolvedValue(null);

      await expect(
        annotationService.updateAnnotation('non-existent', updateDto, 'user-123')
      ).rejects.toThrow('Annotation not found');
    });
  });

  describe('resolveAnnotation', () => {
    const resolveDto = {
      resolution_comment: 'Resolved successfully'
    };

    it('should resolve annotation successfully', async () => {
      const resolvedAnnotation = {
        ...mockAnnotation,
        status: 'resolved' as AnnotationStatus,
        resolved_by: 'user-123',
        resolved_at: new Date(),
        resolution_comment: 'Resolved successfully'
      };

      mockAnnotationRepository.findOne.mockResolvedValue(mockAnnotation);
      mockAnnotationRepository.save.mockResolvedValue(resolvedAnnotation);

      const result = await annotationService.resolveAnnotation('annotation-123', resolveDto, 'user-123');

      expect(result.status).toBe('resolved');
      expect(result.resolved_by).toBe('user-123');
      expect(result.resolution_comment).toBe('Resolved successfully');
    });

    it('should throw error if annotation not found', async () => {
      mockAnnotationRepository.findOne.mockResolvedValue(null);

      await expect(
        annotationService.resolveAnnotation('non-existent', resolveDto, 'user-123')
      ).rejects.toThrow('Annotation not found');
    });

    it('should throw error if annotation already resolved', async () => {
      const resolvedAnnotation = { ...mockAnnotation, status: 'resolved' as AnnotationStatus };
      mockAnnotationRepository.findOne.mockResolvedValue(resolvedAnnotation);

      await expect(
        annotationService.resolveAnnotation('annotation-123', resolveDto, 'user-123')
      ).rejects.toThrow('Annotation is already resolved');
    });
  });

  describe('deleteAnnotation', () => {
    it('should delete annotation successfully', async () => {
      mockAnnotationRepository.findOne.mockResolvedValue(mockAnnotation);
      mockAnnotationRepository.remove.mockResolvedValue(mockAnnotation);

      await annotationService.deleteAnnotation('annotation-123', 'user-123');

      expect(mockAnnotationRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'annotation-123' }
      });
      expect(mockAnnotationRepository.remove).toHaveBeenCalledWith(mockAnnotation);
    });

    it('should throw error if annotation not found', async () => {
      mockAnnotationRepository.findOne.mockResolvedValue(null);

      await expect(
        annotationService.deleteAnnotation('non-existent', 'user-123')
      ).rejects.toThrow('Annotation not found');
    });
  });

  describe('getAnnotationsByDocument', () => {
    it('should return annotations for a document', async () => {
      // Use the already configured query builder from the mock repository
      const result = await annotationService.getAnnotationsByDocument('doc-123');

      expect(mockAnnotationRepository.createQueryBuilder).toHaveBeenCalledWith('annotation');
      expect(result).toEqual([mockAnnotation]);
    });

    it('should filter by status when provided', async () => {
      // Use the already configured query builder from the mock repository
      await annotationService.getAnnotationsByDocument('doc-123', 'active');

      expect(mockAnnotationRepository.createQueryBuilder).toHaveBeenCalledWith('annotation');
    });
  });

  describe('bulkResolveAnnotations', () => {
    it('should resolve multiple annotations', async () => {
      // Use the already configured query builder from the mock repository
      const result = await annotationService.bulkResolveAnnotations(
        ['annotation-1', 'annotation-2', 'annotation-3'],
        'Bulk resolution',
        'user-123'
      );

      expect(result).toBe(3);
      expect(mockAnnotationRepository.createQueryBuilder).toHaveBeenCalled();
    });
  });

  describe('getAnnotationTemplates', () => {
    it('should return annotation templates', () => {
      const templates = annotationService.getAnnotationTemplates();

      expect(templates).toHaveLength(6);
      expect(templates[0]).toHaveProperty('type', 'required');
      expect(templates[0]).toHaveProperty('severity', 'high');
      expect(templates[0]).toHaveProperty('title');
      expect(templates[0]).toHaveProperty('content');
    });
  });

  describe('getAnnotationStatistics', () => {
    it('should calculate annotation statistics', async () => {
      // Configure specialized mock for statistics queries
      const statsBuilder = createMockRepository({
        queryBuilderCount: 10
      });
      
      let callCount = 0;
      statsBuilder.createQueryBuilder.mockImplementation(() => {
        callCount++;
        const baseBuilder = createMockQueryBuilder();
        
        if (callCount === 1) {
          // Total count query
          baseBuilder.getCount = jest.fn().mockResolvedValue(10);
        } else {
          // Statistics queries
          baseBuilder.getRawMany = jest.fn().mockResolvedValue([
            { type: 'required', count: '5' },
            { type: 'suggestion', count: '3' },
            { type: 'question', count: '2' }
          ]);
          baseBuilder.getRawOne = jest.fn().mockResolvedValue({ avg_hours: '24.5' });
        }
        
        return baseBuilder;
      });

      // Temporarily replace annotation repository for this test
      (AppDataSource.getRepository as jest.Mock).mockImplementation((entity) => {
        if (entity === Annotation) return statsBuilder;
        if (entity === Document) return mockDocumentRepository;
        if (entity === User) return mockUserRepository;
        return {};
      });

      const statistics = await annotationService.getAnnotationStatistics();

      expect(statistics.total_annotations).toBe(10);
      expect(statistics.by_type.required).toBe(5);
      expect(statistics.avg_resolution_time_hours).toBe(24.5);
    });
  });
});