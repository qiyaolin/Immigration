import { describe, beforeAll, beforeEach, afterAll, it, expect, jest } from '@jest/globals';
import { AppDataSource } from '../config/database';
import { Document } from '../models/Document';
import { User } from '../models/User';
import { Case } from '../models/Case';
import { documentService } from '../services/document.service';
import { minioService } from '../services/minioService';
import { AuditService } from '../services/audit.service';
import crypto from 'crypto';

// Mock dependencies
jest.mock('../services/minioService');
jest.mock('../services/audit.service');

const mockMinioService = jest.mocked(minioService);
const mockAuditService = jest.mocked(AuditService);

describe('DocumentService', () => {
  let testUser: User;
  let testCase: Case;
  let testDocument: Document;

  beforeAll(async () => {
    // Initialize database connection for testing
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }
  });

  afterAll(async () => {
    // Clean up database connection
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });

  beforeEach(async () => {
    // Clear all mocks
    jest.clearAllMocks();

    // Create test data
    const userRepository = AppDataSource.getRepository(User);
    const caseRepository = AppDataSource.getRepository(Case);
    const documentRepository = AppDataSource.getRepository(Document);

    // Clean up existing test data
    await documentRepository.delete({});
    await caseRepository.delete({});
    await userRepository.delete({});

    // Create test user
    testUser = userRepository.create({
      email: 'test@example.com',
      password_hash: 'hashed_password',
      role: 'customer',
      status: 'active'
    });
    await userRepository.save(testUser);

    // Create test case
    testCase = caseRepository.create({
      case_number: 'TEST-001',
      customer_id: testUser.id,
      case_type: 'study_permit',
      status: 'document_preparation',
      assigned_consultant: testUser.id,
      priority: 'normal'
    });
    await caseRepository.save(testCase);
  });

  describe('uploadDocument', () => {
    it('should successfully upload a document', async () => {
      // Arrange
      const fileBuffer = Buffer.from('test file content');
      const originalFileName = 'test-document.pdf';
      const mockUploadResult = {
        fileName: 'unique-test-document.pdf',
        filePath: 'documents/unique-test-document.pdf',
        fileSize: fileBuffer.length,
        etag: 'mock-etag',
        bucket: 'documents'
      };

      mockMinioService.uploadFile.mockResolvedValue(mockUploadResult);
      mockAuditService.logDocumentAccess.mockResolvedValue();

      const uploadMetadata = {
        caseId: testCase.id,
        uploadedBy: testUser.id,
        documentType: 'Passport Copy',
        documentCategory: 'identity' as const,
        mimeType: 'application/pdf',
        priority: 'normal' as const
      };

      // Act
      const result = await documentService.uploadDocument(
        fileBuffer,
        originalFileName,
        uploadMetadata
      );

      // Assert
      expect(result.document).toBeDefined();
      expect(result.document.file_name).toBe(mockUploadResult.fileName);
      expect(result.document.file_path).toBe(mockUploadResult.filePath);
      expect(result.document.case_id).toBe(testCase.id);
      expect(result.document.uploaded_by).toBe(testUser.id);
      expect(result.document.status).toBe('uploaded');
      expect(result.isDuplicate).toBe(false);

      expect(mockMinioService.uploadFile).toHaveBeenCalledWith(
        fileBuffer,
        originalFileName,
        expect.objectContaining({
          originalName: originalFileName,
          mimeType: 'application/pdf',
          size: fileBuffer.length,
          uploadedBy: testUser.id,
          caseId: testCase.id
        }),
        'documents'
      );

      expect(mockAuditService.logDocumentAccess).toHaveBeenCalledWith(
        result.document.id,
        testUser.id,
        'upload',
        true,
        'Document uploaded successfully'
      );
    });

    it('should detect duplicate documents', async () => {
      // Arrange
      const fileBuffer = Buffer.from('duplicate content');
      const fileHash = crypto.createHash('sha256').update(fileBuffer).digest('hex');

      // Create existing document with same hash
      const documentRepository = AppDataSource.getRepository(Document);
      const existingDoc = documentRepository.create({
        case_id: testCase.id,
        uploaded_by: testUser.id,
        document_type: 'Existing Document',
        document_category: 'identity',
        file_name: 'existing.pdf',
        original_file_name: 'existing.pdf',
        file_path: 'documents/existing.pdf',
        file_size: fileBuffer.length,
        mime_type: 'application/pdf',
        file_hash: fileHash,
        status: 'uploaded'
      });
      await documentRepository.save(existingDoc);

      const mockUploadResult = {
        fileName: 'new-document.pdf',
        filePath: 'documents/new-document.pdf',
        fileSize: fileBuffer.length,
        etag: 'mock-etag',
        bucket: 'documents'
      };

      mockMinioService.uploadFile.mockResolvedValue(mockUploadResult);
      mockAuditService.logDocumentAccess.mockResolvedValue();

      const uploadMetadata = {
        caseId: testCase.id,
        uploadedBy: testUser.id,
        documentType: 'Duplicate Test',
        documentCategory: 'identity' as const,
        mimeType: 'application/pdf'
      };

      // Act
      const result = await documentService.uploadDocument(
        fileBuffer,
        'duplicate.pdf',
        uploadMetadata
      );

      // Assert
      expect(result.isDuplicate).toBe(true);
      expect(result.duplicateDocuments).toHaveLength(1);
      expect(result.duplicateDocuments![0].id).toBe(existingDoc.id);
    });

    it('should throw error for unsupported file type', async () => {
      // Arrange
      const fileBuffer = Buffer.from('test content');
      const uploadMetadata = {
        caseId: testCase.id,
        uploadedBy: testUser.id,
        documentType: 'Test Document',
        documentCategory: 'identity' as const,
        mimeType: 'application/unsupported'
      };

      // Act & Assert
      await expect(
        documentService.uploadDocument(fileBuffer, 'test.xyz', uploadMetadata)
      ).rejects.toThrow('Unsupported file type: application/unsupported');

      expect(mockAuditService.logDocumentAccess).toHaveBeenCalledWith(
        'unknown',
        testUser.id,
        'upload',
        false,
        expect.stringContaining('Upload failed')
      );
    });

    it('should throw error for file size exceeding limit', async () => {
      // Arrange
      const largeBuffer = Buffer.alloc(101 * 1024 * 1024); // 101MB
      const uploadMetadata = {
        caseId: testCase.id,
        uploadedBy: testUser.id,
        documentType: 'Large Document',
        documentCategory: 'identity' as const,
        mimeType: 'application/pdf'
      };

      // Act & Assert
      await expect(
        documentService.uploadDocument(largeBuffer, 'large.pdf', uploadMetadata)
      ).rejects.toThrow('File size exceeds limit');
    });
  });

  describe('getDocument', () => {
    beforeEach(async () => {
      const documentRepository = AppDataSource.getRepository(Document);
      testDocument = documentRepository.create({
        case_id: testCase.id,
        uploaded_by: testUser.id,
        document_type: 'Test Document',
        document_category: 'identity',
        file_name: 'test.pdf',
        original_file_name: 'test.pdf',
        file_path: 'documents/test.pdf',
        file_size: 1024,
        mime_type: 'application/pdf',
        file_hash: 'mock-hash',
        status: 'uploaded'
      });
      await documentRepository.save(testDocument);
    });

    it('should retrieve document successfully', async () => {
      // Arrange
      mockAuditService.logDocumentAccess.mockResolvedValue();

      // Act
      const result = await documentService.getDocument(testDocument.id, testUser.id);

      // Assert
      expect(result).toBeDefined();
      expect(result.id).toBe(testDocument.id);
      expect(result.document_type).toBe('Test Document');
      expect(mockAuditService.logDocumentAccess).toHaveBeenCalledWith(
        testDocument.id,
        testUser.id,
        'view',
        true
      );
    });

    it('should throw error for non-existent document', async () => {
      // Arrange
      const nonExistentId = 'non-existent-id';

      // Act & Assert
      await expect(
        documentService.getDocument(nonExistentId, testUser.id)
      ).rejects.toThrow('Document not found');
    });
  });

  describe('searchDocuments', () => {
    beforeEach(async () => {
      // Create multiple test documents
      const documentRepository = AppDataSource.getRepository(Document);
      
      const documents = [
        {
          case_id: testCase.id,
          uploaded_by: testUser.id,
          document_type: 'Passport Copy',
          document_category: 'identity' as const,
          file_name: 'passport.pdf',
          original_file_name: 'passport.pdf',
          file_path: 'documents/passport.pdf',
          file_size: 1024,
          mime_type: 'application/pdf',
          file_hash: 'hash1',
          status: 'uploaded' as const,
          priority: 'high' as const
        },
        {
          case_id: testCase.id,
          uploaded_by: testUser.id,
          document_type: 'Bank Statement',
          document_category: 'financial' as const,
          file_name: 'bank.pdf',
          original_file_name: 'bank.pdf',
          file_path: 'documents/bank.pdf',
          file_size: 2048,
          mime_type: 'application/pdf',
          file_hash: 'hash2',
          status: 'approved' as const,
          priority: 'normal' as const
        }
      ];

      for (const docData of documents) {
        const doc = documentRepository.create(docData);
        await documentRepository.save(doc);
      }
    });

    it('should search documents with filters', async () => {
      // Act
      const result = await documentService.searchDocuments(
        {
          caseId: testCase.id,
          documentCategory: 'identity',
          status: 'uploaded',
          page: 1,
          limit: 10
        },
        testUser.id
      );

      // Assert
      expect(result.documents).toHaveLength(1);
      expect(result.documents[0].document_type).toBe('Passport Copy');
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(10);
    });

    it('should search documents with text search', async () => {
      // Act
      const result = await documentService.searchDocuments(
        {
          searchText: 'passport',
          page: 1,
          limit: 10
        },
        testUser.id
      );

      // Assert
      expect(result.documents).toHaveLength(1);
      expect(result.documents[0].document_type).toBe('Passport Copy');
    });

    it('should return paginated results', async () => {
      // Act
      const result = await documentService.searchDocuments(
        {
          caseId: testCase.id,
          page: 1,
          limit: 1
        },
        testUser.id
      );

      // Assert
      expect(result.documents).toHaveLength(1);
      expect(result.total).toBe(2);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(1);
    });
  });

  describe('updateDocumentStatus', () => {
    beforeEach(async () => {
      const documentRepository = AppDataSource.getRepository(Document);
      testDocument = documentRepository.create({
        case_id: testCase.id,
        uploaded_by: testUser.id,
        document_type: 'Test Document',
        document_category: 'identity',
        file_name: 'test.pdf',
        original_file_name: 'test.pdf',
        file_path: 'documents/test.pdf',
        file_size: 1024,
        mime_type: 'application/pdf',
        file_hash: 'mock-hash',
        status: 'uploaded'
      });
      await documentRepository.save(testDocument);
    });

    it('should update document status successfully', async () => {
      // Arrange
      mockAuditService.logDocumentAccess.mockResolvedValue();
      const newStatus = 'approved';
      const reviewNotes = 'Document looks good';

      // Act
      const result = await documentService.updateDocumentStatus(
        testDocument.id,
        newStatus,
        testUser.id,
        reviewNotes
      );

      // Assert
      expect(result.status).toBe(newStatus);
      expect(result.review_notes).toBe(reviewNotes);
      expect(result.reviewed_by).toBe(testUser.id);
      expect(result.reviewed_at).toBeDefined();

      expect(mockAuditService.logDocumentAccess).toHaveBeenCalledWith(
        testDocument.id,
        testUser.id,
        'update',
        true,
        `Status updated to: ${newStatus}`
      );
    });

    it('should throw error for non-existent document', async () => {
      // Act & Assert
      await expect(
        documentService.updateDocumentStatus('non-existent-id', 'approved', testUser.id)
      ).rejects.toThrow('Document not found');
    });
  });

  describe('downloadDocument', () => {
    beforeEach(async () => {
      const documentRepository = AppDataSource.getRepository(Document);
      testDocument = documentRepository.create({
        case_id: testCase.id,
        uploaded_by: testUser.id,
        document_type: 'Test Document',
        document_category: 'identity',
        file_name: 'test.pdf',
        original_file_name: 'test.pdf',
        file_path: 'documents/test.pdf',
        file_size: 1024,
        mime_type: 'application/pdf',
        file_hash: 'mock-hash',
        status: 'uploaded'
      });
      await documentRepository.save(testDocument);
    });

    it('should download document successfully', async () => {
      // Arrange
      const mockStream = {
        pipe: jest.fn(),
        on: jest.fn(),
        read: jest.fn()
      } as any;

      mockMinioService.downloadFile.mockResolvedValue(mockStream);
      mockAuditService.logDocumentAccess.mockResolvedValue();

      // Act
      const result = await documentService.downloadDocument(testDocument.id, testUser.id);

      // Assert
      expect(result.stream).toBe(mockStream);
      expect(result.document.id).toBe(testDocument.id);
      expect(mockMinioService.downloadFile).toHaveBeenCalledWith('documents', 'test.pdf');
      expect(mockAuditService.logDocumentAccess).toHaveBeenCalledWith(
        testDocument.id,
        testUser.id,
        'download',
        true
      );
    });

    it('should log download failure', async () => {
      // Arrange
      const errorMessage = 'Download failed';
      mockMinioService.downloadFile.mockRejectedValue(new Error(errorMessage));
      mockAuditService.logDocumentAccess.mockResolvedValue();

      // Act & Assert
      await expect(
        documentService.downloadDocument(testDocument.id, testUser.id)
      ).rejects.toThrow(errorMessage);

      expect(mockAuditService.logDocumentAccess).toHaveBeenCalledWith(
        testDocument.id,
        testUser.id,
        'download',
        false,
        `Download failed: ${errorMessage}`
      );
    });
  });

  describe('getDocumentStatistics', () => {
    beforeEach(async () => {
      // Create documents with different statuses and categories
      const documentRepository = AppDataSource.getRepository(Document);
      
      const documents = [
        {
          case_id: testCase.id,
          uploaded_by: testUser.id,
          document_type: 'Document 1',
          document_category: 'identity' as const,
          status: 'uploaded' as const,
          file_size: 1024
        },
        {
          case_id: testCase.id,
          uploaded_by: testUser.id,
          document_type: 'Document 2',
          document_category: 'identity' as const,
          status: 'approved' as const,
          file_size: 2048
        },
        {
          case_id: testCase.id,
          uploaded_by: testUser.id,
          document_type: 'Document 3',
          document_category: 'financial' as const,
          status: 'uploaded' as const,
          file_size: 3072
        }
      ];

      for (const docData of documents) {
        const doc = documentRepository.create({
          ...docData,
          file_name: `${docData.document_type.toLowerCase()}.pdf`,
          original_file_name: `${docData.document_type.toLowerCase()}.pdf`,
          file_path: `documents/${docData.document_type.toLowerCase()}.pdf`,
          mime_type: 'application/pdf',
          file_hash: `hash-${docData.document_type}`
        });
        await documentRepository.save(doc);
      }
    });

    it('should return document statistics', async () => {
      // Act
      const stats = await documentService.getDocumentStatistics(testCase.id);

      // Assert
      expect(stats.totalDocuments).toBe(3);
      expect(stats.byStatus.uploaded).toBe(2);
      expect(stats.byStatus.approved).toBe(1);
      expect(stats.byCategory.identity).toBe(2);
      expect(stats.byCategory.financial).toBe(1);
      expect(stats.totalSize).toBe(6144); // 1024 + 2048 + 3072
      expect(stats.avgSize).toBe(2048);
    });
  });
});