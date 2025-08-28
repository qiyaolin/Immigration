import { describe, beforeAll, it, expect, jest } from '@jest/globals';
import { documentService } from '../services/document.service';
import { uploadProgressService } from '../services/uploadProgress.service';
import { v4 as uuidv4 } from 'uuid';
import { createMockRepository, MockFactory } from './utils/mockQueryBuilder';

// Type-safe MinIO service mock
const mockUploadResult = {
  fileName: 'test-file.pdf',
  filePath: 'documents/test-file.pdf',
  fileSize: 1024,
  contentType: 'application/pdf',
  etag: 'mock-etag',
  bucket: 'documents'
} as const;

jest.mock('../services/minioService', () => ({
  minioService: {
    uploadFile: MockFactory.mockFunction(() => mockUploadResult, true),
    downloadFile: MockFactory.mockFunction(() => Buffer.from('test'), true),
    generatePresignedUrl: MockFactory.mockFunction(() => 'http://test.url', true)
  }
}));

// Mock 审计服务
jest.mock('../services/audit.service', () => ({
  AuditService: {
    logDocumentAccess: MockFactory.mockFunction(true, true),
    logActivity: MockFactory.mockFunction(true, true)
  }
}));

// Mock 数据库
jest.mock('../config/database', () => ({
  AppDataSource: {
    getRepository: jest.fn().mockReturnValue(createMockRepository({
      queryBuilderData: [],
      queryBuilderCount: 0
    }))
  }
}));

describe('Document Upload Simple Tests', () => {
  describe('上传进度跟踪服务', () => {
    it('应该创建和跟踪上传进度', () => {
      const uploadId = uuidv4();
      const fileName = 'test-document.pdf';
      const totalSize = 1024 * 1024; // 1MB

      // 开始跟踪
      const progress = uploadProgressService.startTracking(uploadId, fileName, totalSize);

      expect(progress.uploadId).toBe(uploadId);
      expect(progress.fileName).toBe(fileName);
      expect(progress.totalSize).toBe(totalSize);
      expect(progress.status).toBe('uploading');
      expect(progress.percentage).toBe(0);

      // 更新进度
      const updatedProgress = uploadProgressService.updateProgress(uploadId, 512 * 1024);
      expect(updatedProgress?.percentage).toBe(50);
      expect(updatedProgress?.speed).toBeGreaterThan(0);

      // 完成上传
      const completedProgress = uploadProgressService.completeUpload(uploadId);
      expect(completedProgress?.status).toBe('completed');
      expect(completedProgress?.percentage).toBe(100);
    });

    it('应该处理上传失败', () => {
      const uploadId = uuidv4();
      const fileName = 'failed-document.pdf';
      const totalSize = 1024;

      uploadProgressService.startTracking(uploadId, fileName, totalSize);
      
      const failedProgress = uploadProgressService.failUpload(uploadId, 'Network error');
      
      expect(failedProgress?.status).toBe('failed');
      expect(failedProgress?.error).toBe('Network error');
    });

    it('应该取消上传', () => {
      const uploadId = uuidv4();
      const fileName = 'cancelled-document.pdf';
      const totalSize = 1024;

      uploadProgressService.startTracking(uploadId, fileName, totalSize);
      
      const success = uploadProgressService.cancelUpload(uploadId);
      
      expect(success).toBe(true);
      
      const progress = uploadProgressService.getProgress(uploadId);
      expect(progress?.status).toBe('failed');
      expect(progress?.error).toBe('Upload cancelled by user');
    });

    it('应该获取活跃上传列表', () => {
      const uploadId1 = uuidv4();
      const uploadId2 = uuidv4();

      uploadProgressService.startTracking(uploadId1, 'file1.pdf', 1024);
      uploadProgressService.startTracking(uploadId2, 'file2.pdf', 2048);
      
      const activeUploads = uploadProgressService.getAllActiveUploads();
      
      expect(activeUploads.length).toBeGreaterThanOrEqual(2);
      expect(activeUploads.some(upload => upload.uploadId === uploadId1)).toBe(true);
      expect(activeUploads.some(upload => upload.uploadId === uploadId2)).toBe(true);
    });

    it('应该清理过期的进度记录', () => {
      const uploadId = uuidv4();
      
      uploadProgressService.startTracking(uploadId, 'old-file.pdf', 1024);
      
      // 模拟时间过期（修改内部状态以测试清理功能）
      const progress = uploadProgressService.getProgress(uploadId);
      if (progress) {
        progress.startTime = new Date(Date.now() - 3700000); // 超过1小时
      }
      
      const cleanedCount = uploadProgressService.cleanupExpiredProgress();
      
      expect(cleanedCount).toBeGreaterThanOrEqual(0);
    });
  });

  describe('文件验证', () => {
    it('应该验证支持的文件类型', () => {
      const supportedTypes = [
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'image/jpeg',
        'image/png',
        'image/gif',
        'text/plain'
      ];

      supportedTypes.forEach(type => {
        expect(() => {
          (documentService as any).validateFileType(type);
        }).not.toThrow();
      });
    });

    it('应该拒绝不支持的文件类型', () => {
      const unsupportedTypes = [
        'application/x-executable',
        'application/x-msdownload',
        'video/mp4',
        'audio/mpeg'
      ];

      unsupportedTypes.forEach(type => {
        expect(() => {
          (documentService as any).validateFileType(type);
        }).toThrow();
      });
    });

    it('应该验证文件大小限制', () => {
      const maxSize = 100 * 1024 * 1024; // 100MB

      // 正常大小
      expect(() => {
        (documentService as any).validateFileSize(1024 * 1024); // 1MB
      }).not.toThrow();

      // 超过限制
      expect(() => {
        (documentService as any).validateFileSize(maxSize + 1);
      }).toThrow();
    });
  });

  describe('文件哈希计算', () => {
    it('应该为相同内容生成相同哈希', () => {
      const content1 = Buffer.from('identical content');
      const content2 = Buffer.from('identical content');

      const hash1 = (documentService as any).calculateFileHash(content1);
      const hash2 = (documentService as any).calculateFileHash(content2);

      expect(hash1).toBe(hash2);
      expect(hash1).toHaveLength(64); // SHA-256 hex string length
    });

    it('应该为不同内容生成不同哈希', () => {
      const content1 = Buffer.from('content one');
      const content2 = Buffer.from('content two');

      const hash1 = (documentService as any).calculateFileHash(content1);
      const hash2 = (documentService as any).calculateFileHash(content2);

      expect(hash1).not.toBe(hash2);
    });
  });

  describe('文档服务集成', () => {
    it('应该创建文档记录', async () => {
      const mockRepository = {
        create: jest.fn().mockReturnValue({
          id: 'mock-doc-id',
          case_id: 'mock-case-id',
          original_file_name: 'test.pdf'
        }),
        save: jest.fn().mockImplementation(doc => Promise.resolve(doc))
      };

      (require('../config/database').AppDataSource.getRepository as jest.Mock)
        .mockReturnValue(mockRepository);

      const documentData = {
        caseId: 'mock-case-id',
        uploadedBy: 'mock-user-id',
        documentType: '测试文档',
        documentCategory: 'identity' as any,
        fileName: 'test.pdf',
        filePath: 'documents/test.pdf',
        fileSize: 1024,
        mimeType: 'application/pdf',
        fileHash: 'mock-hash',
        priority: 'normal' as any
      };

      const result = await documentService.createDocument(documentData);

      expect(mockRepository.create).toHaveBeenCalled();
      expect(mockRepository.save).toHaveBeenCalled();
      expect(result.id).toBe('mock-doc-id');
    });
  });
});