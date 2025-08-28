import request from 'supertest';
import { Application } from 'express';
import jwt from 'jsonwebtoken';
import { AppDataSource } from '../config/database';
import { User } from '../models/User';
import { Document } from '../models/Document';
import { Annotation } from '../models/Annotation';
import { Case } from '../models/Case';
import { createMockRepository } from './utils/mockQueryBuilder';

// Mock the database initialization
jest.mock('../config/database', () => ({
  AppDataSource: {
    initialize: jest.fn(),
    getRepository: jest.fn()
  },
  initializeDatabase: jest.fn()
}));

// Mock Redis
jest.mock('../config/redis', () => ({
  initializeRedis: jest.fn()
}));

// Mock MinIO
jest.mock('../config/minio', () => ({
  initializeMinio: jest.fn()
}));

// Mock WebSocket
jest.mock('../websocket/socketServer', () => ({
  SocketServer: jest.fn().mockImplementation(() => ({
    getIO: jest.fn().mockReturnValue({
      to: jest.fn().mockReturnValue({
        emit: jest.fn()
      })
    })
  }))
}));

describe('Annotation API Integration Tests', () => {
  let app: Application;
  let authToken: string;
  let testUser: User;
  let testDocument: Document;
  let testAnnotation: Annotation;

  // Mock user data
  const mockUser = {
    id: 'user-123',
    email: 'test@example.com',
    role: 'document_processor',
    status: 'active'
  };

  // Mock document data
  const mockDocument = {
    id: 'doc-123',
    case_id: 'case-123',
    uploaded_by: 'user-123',
    document_type: 'passport',
    document_category: 'identity',
    file_name: 'passport.pdf',
    original_file_name: 'passport.pdf',
    file_path: '/path/to/passport.pdf',
    file_size: 1024,
    mime_type: 'application/pdf',
    file_hash: 'hash123',
    status: 'uploaded',
    version: 1,
    is_current_version: true,
    created_at: new Date(),
    updated_at: new Date()
  };

  beforeAll(async () => {
    // Import the app after mocking
    const appModule = await import('../app');
    app = appModule.default;

    // Create JWT token for authentication
    authToken = jwt.sign(
      { 
        id: mockUser.id,
        email: mockUser.email,
        role: mockUser.role
      },
      process.env.JWT_SECRET || 'test-secret',
      { expiresIn: '1h' }
    );
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/annotations', () => {
    const annotationData = {
      document_id: 'doc-123',
      annotation_type: 'required',
      severity: 'high',
      page_number: 1,
      position_x: 100.5,
      position_y: 200.5,
      selection_text: 'Selected text',
      title: 'Test Annotation',
      content: 'This document needs revision'
    };

    it('should create annotation successfully with valid data', async () => {
      // Mock repository methods
      const mockDocumentRepo = {
        findOne: jest.fn().mockResolvedValue(mockDocument)
      };
      const mockAnnotationRepo = {
        create: jest.fn().mockReturnValue({ id: 'annotation-123', ...annotationData }),
        save: jest.fn().mockResolvedValue({ id: 'annotation-123', ...annotationData }),
        findOne: jest.fn().mockResolvedValue({
          id: 'annotation-123',
          ...annotationData,
          created_by: mockUser.id,
          status: 'active',
          created_at: new Date(),
          updated_at: new Date(),
          document: mockDocument,
          creator: mockUser,
          resolver: null
        })
      };

      (AppDataSource.getRepository as jest.Mock).mockImplementation((entity) => {
        if (entity === Document) return mockDocumentRepo;
        if (entity === Annotation) return mockAnnotationRepo;
        return {};
      });

      const response = await request(app)
        .post('/api/v1/annotations')
        .set('Authorization', `Bearer ${authToken}`)
        .send(annotationData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Annotation created successfully');
      expect(response.body.data).toHaveProperty('id');
      expect(response.body.data.annotation_type).toBe('required');
    });

    it('should return 400 for missing required fields', async () => {
      const incompleteData = {
        document_id: 'doc-123'
        // Missing annotation_type and content
      };

      const response = await request(app)
        .post('/api/v1/annotations')
        .set('Authorization', `Bearer ${authToken}`)
        .send(incompleteData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Missing required fields');
    });

    it('should return 400 for invalid annotation type', async () => {
      const invalidData = {
        ...annotationData,
        annotation_type: 'invalid_type'
      };

      const response = await request(app)
        .post('/api/v1/annotations')
        .set('Authorization', `Bearer ${authToken}`)
        .send(invalidData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid annotation type');
    });

    it('should return 401 without authentication', async () => {
      const response = await request(app)
        .post('/api/v1/annotations')
        .send(annotationData)
        .expect(401);

      expect(response.body.success).toBe(false);
    });
  });

  describe('GET /api/v1/annotations', () => {
    it('should get annotations with filters and pagination', async () => {
      const mockAnnotations = [
        {
          id: 'annotation-1',
          document_id: 'doc-123',
          annotation_type: 'required',
          severity: 'high',
          content: 'Test annotation 1',
          created_at: new Date()
        },
        {
          id: 'annotation-2',
          document_id: 'doc-123',
          annotation_type: 'suggestion',
          severity: 'medium',
          content: 'Test annotation 2',
          created_at: new Date()
        }
      ];

      const mockAnnotationRepo = createMockRepository({
        queryBuilderData: mockAnnotations,
        queryBuilderCount: 2
      });

      (AppDataSource.getRepository as jest.Mock).mockImplementation((entity) => {
        if (entity === Annotation) return mockAnnotationRepo;
        return {};
      });

      const response = await request(app)
        .get('/api/v1/annotations')
        .set('Authorization', `Bearer ${authToken}`)
        .query({
          document_id: 'doc-123',
          annotation_type: 'required',
          page: '1',
          limit: '10'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.annotations).toHaveLength(2);
      expect(response.body.data.total).toBe(2);
      expect(response.body.data.page).toBe(1);
    });
  });

  describe('GET /api/v1/annotations/:id', () => {
    it('should get annotation by ID', async () => {
      const mockAnnotation = {
        id: 'annotation-123',
        document_id: 'doc-123',
        annotation_type: 'required',
        severity: 'high',
        content: 'Test annotation',
        document: mockDocument,
        creator: mockUser,
        resolver: null
      };

      const mockAnnotationRepo = {
        findOne: jest.fn().mockResolvedValue(mockAnnotation)
      };

      (AppDataSource.getRepository as jest.Mock).mockImplementation((entity) => {
        if (entity === Annotation) return mockAnnotationRepo;
        return {};
      });

      const response = await request(app)
        .get('/api/v1/annotations/annotation-123')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.id).toBe('annotation-123');
    });

    it('should return 404 for non-existent annotation', async () => {
      const mockAnnotationRepo = {
        findOne: jest.fn().mockResolvedValue(null)
      };

      (AppDataSource.getRepository as jest.Mock).mockImplementation((entity) => {
        if (entity === Annotation) return mockAnnotationRepo;
        return {};
      });

      const response = await request(app)
        .get('/api/v1/annotations/non-existent')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Annotation not found');
    });
  });

  describe('PUT /api/v1/annotations/:id', () => {
    it('should update annotation successfully', async () => {
      const updateData = {
        content: 'Updated annotation content',
        severity: 'critical'
      };

      const originalAnnotation = {
        id: 'annotation-123',
        document_id: 'doc-123',
        annotation_type: 'required',
        severity: 'high',
        content: 'Original content',
        document: mockDocument,
        creator: mockUser,
        resolver: null
      };

      const updatedAnnotation = {
        ...originalAnnotation,
        ...updateData
      };

      const mockAnnotationRepo = {
        findOne: jest.fn().mockResolvedValue(originalAnnotation),
        save: jest.fn().mockResolvedValue(updatedAnnotation)
      };

      (AppDataSource.getRepository as jest.Mock).mockImplementation((entity) => {
        if (entity === Annotation) return mockAnnotationRepo;
        return {};
      });

      const response = await request(app)
        .put('/api/v1/annotations/annotation-123')
        .set('Authorization', `Bearer ${authToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.content).toBe('Updated annotation content');
      expect(response.body.data.severity).toBe('critical');
    });
  });

  describe('POST /api/v1/annotations/:id/resolve', () => {
    it('should resolve annotation successfully', async () => {
      const resolveData = {
        resolution_comment: 'Issue has been resolved'
      };

      const activeAnnotation = {
        id: 'annotation-123',
        document_id: 'doc-123',
        status: 'active',
        document: mockDocument,
        creator: mockUser,
        resolver: null
      };

      const resolvedAnnotation = {
        ...activeAnnotation,
        status: 'resolved',
        resolved_by: mockUser.id,
        resolved_at: new Date(),
        resolution_comment: 'Issue has been resolved'
      };

      const mockAnnotationRepo = {
        findOne: jest.fn().mockResolvedValue(activeAnnotation),
        save: jest.fn().mockResolvedValue(resolvedAnnotation)
      };

      (AppDataSource.getRepository as jest.Mock).mockImplementation((entity) => {
        if (entity === Annotation) return mockAnnotationRepo;
        return {};
      });

      const response = await request(app)
        .post('/api/v1/annotations/annotation-123/resolve')
        .set('Authorization', `Bearer ${authToken}`)
        .send(resolveData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toBe('resolved');
      expect(response.body.data.resolution_comment).toBe('Issue has been resolved');
    });

    it('should return 400 if annotation already resolved', async () => {
      const resolvedAnnotation = {
        id: 'annotation-123',
        status: 'resolved',
        document: mockDocument,
        creator: mockUser,
        resolver: mockUser
      };

      const mockAnnotationRepo = {
        findOne: jest.fn().mockResolvedValue(resolvedAnnotation)
      };

      (AppDataSource.getRepository as jest.Mock).mockImplementation((entity) => {
        if (entity === Annotation) return mockAnnotationRepo;
        return {};
      });

      const response = await request(app)
        .post('/api/v1/annotations/annotation-123/resolve')
        .set('Authorization', `Bearer ${authToken}`)
        .send({ resolution_comment: 'Already resolved' })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Annotation is already resolved');
    });
  });

  describe('DELETE /api/v1/annotations/:id', () => {
    it('should delete annotation successfully', async () => {
      const annotationToDelete = {
        id: 'annotation-123',
        document_id: 'doc-123',
        document: mockDocument
      };

      const mockAnnotationRepo = {
        findOne: jest.fn().mockResolvedValue(annotationToDelete),
        remove: jest.fn().mockResolvedValue(annotationToDelete)
      };

      (AppDataSource.getRepository as jest.Mock).mockImplementation((entity) => {
        if (entity === Annotation) return mockAnnotationRepo;
        return {};
      });

      const response = await request(app)
        .delete('/api/v1/annotations/annotation-123')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Annotation deleted successfully');
    });
  });

  describe('GET /api/v1/annotations/document/:documentId', () => {
    it('should get annotations by document ID', async () => {
      const mockAnnotations = [
        {
          id: 'annotation-1',
          document_id: 'doc-123',
          page_number: 1,
          position_y: 100,
          content: 'Page 1 annotation'
        },
        {
          id: 'annotation-2',
          document_id: 'doc-123',
          page_number: 2,
          position_y: 200,
          content: 'Page 2 annotation'
        }
      ];

      const mockAnnotationRepo = createMockRepository({
        queryBuilderData: mockAnnotations
      });

      (AppDataSource.getRepository as jest.Mock).mockImplementation((entity) => {
        if (entity === Annotation) return mockAnnotationRepo;
        return {};
      });

      const response = await request(app)
        .get('/api/v1/annotations/document/doc-123')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveLength(2);
    });
  });

  describe('GET /api/v1/annotations/statistics', () => {
    it('should get annotation statistics', async () => {
      // Create specialized mock for statistics with proper return values
      const statsQueryBuilder = createMockRepository({
        queryBuilderCount: 25
      });
      
      // Configure complex getRawMany behavior for statistics
      let callCount = 0;
      statsQueryBuilder.createQueryBuilder.mockReturnValue({
        ...statsQueryBuilder.createQueryBuilder(),
        getRawMany: jest.fn().mockImplementation(() => {
          callCount++;
          if (callCount === 1) {
            return Promise.resolve([
              { type: 'required', count: '10' },
              { type: 'suggestion', count: '8' },
              { type: 'question', count: '7' }
            ]);
          } else if (callCount === 2) {
            return Promise.resolve([
              { severity: 'high', count: '12' },
              { severity: 'medium', count: '8' },
              { severity: 'low', count: '5' }
            ]);
          } else {
            return Promise.resolve([
              { status: 'active', count: '18' },
              { status: 'resolved', count: '7' }
            ]);
          }
        }),
        getRawOne: jest.fn().mockResolvedValue({ avg_hours: '18.5' })
      });

      (AppDataSource.getRepository as jest.Mock).mockImplementation((entity) => {
        if (entity === Annotation) return statsQueryBuilder;
        return {};
      });

      const response = await request(app)
        .get('/api/v1/annotations/statistics')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.total_annotations).toBe(25);
      expect(response.body.data.by_type).toHaveProperty('required', 10);
      expect(response.body.data.by_severity).toHaveProperty('high', 12);
      expect(response.body.data.avg_resolution_time_hours).toBe(18.5);
    });
  });

  describe('GET /api/v1/annotations/templates', () => {
    it('should get annotation templates', async () => {
      const response = await request(app)
        .get('/api/v1/annotations/templates')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeInstanceOf(Array);
      expect(response.body.data.length).toBeGreaterThan(0);
      expect(response.body.data[0]).toHaveProperty('type');
      expect(response.body.data[0]).toHaveProperty('severity');
      expect(response.body.data[0]).toHaveProperty('title');
      expect(response.body.data[0]).toHaveProperty('content');
    });
  });

  describe('POST /api/v1/annotations/bulk-resolve', () => {
    it('should bulk resolve annotations', async () => {
      const bulkResolveData = {
        annotation_ids: ['annotation-1', 'annotation-2', 'annotation-3'],
        resolution_comment: 'Bulk resolution test'
      };

      const mockQueryBuilder = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 3 })
      };

      const mockAnnotationRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder)
      };

      (AppDataSource.getRepository as jest.Mock).mockImplementation((entity) => {
        if (entity === Annotation) return mockAnnotationRepo;
        return {};
      });

      const response = await request(app)
        .post('/api/v1/annotations/bulk-resolve')
        .set('Authorization', `Bearer ${authToken}`)
        .send(bulkResolveData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.resolved_count).toBe(3);
      expect(response.body.message).toBe('Successfully resolved 3 annotations');
    });

    it('should return 400 for invalid bulk resolve data', async () => {
      const invalidData = {
        annotation_ids: [], // Empty array
        resolution_comment: 'Test'
      };

      const response = await request(app)
        .post('/api/v1/annotations/bulk-resolve')
        .set('Authorization', `Bearer ${authToken}`)
        .send(invalidData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('annotation_ids must be a non-empty array');
    });
  });
});