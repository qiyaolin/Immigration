import { describe, beforeAll, beforeEach, afterAll, it, expect, jest } from '@jest/globals';
import request from 'supertest';
import { Express } from 'express';
import { AppDataSource } from '../config/database';
import { User } from '../models/User';
import { Case } from '../models/Case';
import { Document } from '../models/Document';
import app from '../app';
import { minioService } from '../services/minioService';
import { uploadProgressService } from '../services/uploadProgress.service';
import fs from 'fs';
import path from 'path';

// Mock MinIO服务
jest.mock('../services/minioService');
const mockMinioService = jest.mocked(minioService);

describe('Document Upload Integration Tests', () => {
  let testApp: Express;
  let authToken: string;
  let testUser: User;
  let testCase: Case;

  beforeAll(async () => {
    // 初始化测试应用
    testApp = app;

    // 初始化数据库连接
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }

    // Mock MinIO服务
    mockMinioService.uploadFile.mockImplementation(async (buffer, fileName) => ({
      fileName: `test-${fileName}`,
      filePath: `documents/test-${fileName}`,
      fileSize: Buffer.isBuffer(buffer) ? buffer.length : 0,
      contentType: 'application/octet-stream',
      etag: 'mock-etag-123',
      bucket: 'documents'
    }));

    mockMinioService.downloadFile.mockImplementation(async () => {
      const { Readable } = require('stream');
      return Readable.from('test file content');
    });
  });

  afterAll(async () => {
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });

  beforeEach(async () => {
    // 清理数据
    const documentRepository = AppDataSource.getRepository(Document);
    const caseRepository = AppDataSource.getRepository(Case);
    const userRepository = AppDataSource.getRepository(User);

    await documentRepository.delete({});
    await caseRepository.delete({});
    await userRepository.delete({});

    // 创建测试用户
    testUser = userRepository.create({
      email: 'test@example.com',
      password_hash: 'hashedpassword',
      role: 'consultant',
      status: 'active'
    });
    await userRepository.save(testUser);

    // 创建测试案件
    testCase = caseRepository.create({
      case_number: 'TEST-2024-001',
      customer_id: testUser.id,
      case_type: 'work_permit',
      status: 'document_preparation',
      assigned_consultant: testUser.id,
      priority: 'normal'
    });
    await caseRepository.save(testCase);

    // 生成认证token（简化实现）
    authToken = 'Bearer test-token';

    // 清理进度追踪
    jest.clearAllMocks();
  });

  describe('POST /api/v1/documents/upload - 单文件上传', () => {
    it('应该成功上传PDF文件', async () => {
      // 创建测试PDF内容
      const pdfBuffer = Buffer.from('%PDF-1.4 test content');

      const response = await request(testApp)
        .post('/api/v1/documents/upload')
        .set('Authorization', authToken)
        .field('caseId', testCase.id)
        .field('documentType', '工作许可申请')
        .field('documentCategory', 'government_form')
        .field('priority', 'high')
        .field('isRequired', 'true')
        .attach('file', pdfBuffer, 'test.pdf');

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.document).toBeDefined();
      expect(response.body.data.uploadId).toBeDefined();
      expect(response.body.data.document.original_file_name).toBe('test.pdf');
      expect(response.body.data.document.document_category).toBe('government_form');
      expect(response.body.data.document.priority).toBe('high');
    });

    it('应该拒绝不支持的文件类型', async () => {
      const exeBuffer = Buffer.from('MZ test executable');

      const response = await request(testApp)
        .post('/api/v1/documents/upload')
        .set('Authorization', authToken)
        .field('caseId', testCase.id)
        .field('documentType', '测试文档')
        .field('documentCategory', 'other')
        .attach('file', exeBuffer, 'test.exe');

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Unsupported file type');
    });

    it('应该验证必需字段', async () => {
      const pdfBuffer = Buffer.from('%PDF-1.4 test content');

      const response = await request(testApp)
        .post('/api/v1/documents/upload')
        .set('Authorization', authToken)
        .field('documentType', '测试文档')
        // 缺少 caseId 和 documentCategory
        .attach('file', pdfBuffer, 'test.pdf');

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Missing required fields');
    });

    it('应该检测重复文档', async () => {
      const pdfBuffer = Buffer.from('%PDF-1.4 identical content');

      // 第一次上传
      const firstResponse = await request(testApp)
        .post('/api/v1/documents/upload')
        .set('Authorization', authToken)
        .field('caseId', testCase.id)
        .field('documentType', '测试文档')
        .field('documentCategory', 'other')
        .attach('file', pdfBuffer, 'test1.pdf');

      expect(firstResponse.status).toBe(201);
      expect(firstResponse.body.data.isDuplicate).toBe(false);

      // 第二次上传相同内容
      const secondResponse = await request(testApp)
        .post('/api/v1/documents/upload')
        .set('Authorization', authToken)
        .field('caseId', testCase.id)
        .field('documentType', '测试文档2')
        .field('documentCategory', 'other')
        .attach('file', pdfBuffer, 'test2.pdf');

      expect(secondResponse.status).toBe(201);
      expect(secondResponse.body.data.isDuplicate).toBe(true);
      expect(secondResponse.body.data.duplicateDocuments).toHaveLength(1);
    });
  });

  describe('POST /api/v1/documents/upload-batch - 批量文件上传', () => {
    it('应该成功批量上传多个文件', async () => {
      const files = [
        { buffer: Buffer.from('%PDF-1.4 test content 1'), name: 'test1.pdf' },
        { buffer: Buffer.from('%PDF-1.4 test content 2'), name: 'test2.pdf' },
        { buffer: Buffer.from('PNG test content'), name: 'test.png' }
      ];

      const request_builder = request(testApp)
        .post('/api/v1/documents/upload-batch')
        .set('Authorization', authToken)
        .field('caseId', testCase.id)
        .field('documentType', '测试文档批量')
        .field('documentCategory', 'supporting');

      // 添加多个文件
      files.forEach(file => {
        request_builder.attach('files', file.buffer, file.name);
      });

      const response = await request_builder;

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.successful).toHaveLength(3);
      expect(response.body.data.failed).toHaveLength(0);
      expect(response.body.data.successCount).toBe(3);
    });

    it('应该处理部分失败的批量上传', async () => {
      const files = [
        { buffer: Buffer.from('%PDF-1.4 valid content'), name: 'valid.pdf' },
        { buffer: Buffer.from(''), name: 'empty.pdf' }, // 空文件应该失败
        { buffer: Buffer.from('%PDF-1.4 valid content 2'), name: 'valid2.pdf' }
      ];

      const request_builder = request(testApp)
        .post('/api/v1/documents/upload-batch')
        .set('Authorization', authToken)
        .field('caseId', testCase.id)
        .field('documentType', '测试文档批量')
        .field('documentCategory', 'supporting');

      files.forEach(file => {
        request_builder.attach('files', file.buffer, file.name);
      });

      const response = await request_builder;

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.successCount).toBeGreaterThan(0);
      // 可能有失败的文件
    });
  });

  describe('上传进度跟踪', () => {
    it('应该跟踪上传进度', async () => {
      const pdfBuffer = Buffer.from('%PDF-1.4 test content for progress');

      const uploadResponse = await request(testApp)
        .post('/api/v1/documents/upload')
        .set('Authorization', authToken)
        .field('caseId', testCase.id)
        .field('documentType', '进度测试')
        .field('documentCategory', 'other')
        .attach('file', pdfBuffer, 'progress-test.pdf');

      expect(uploadResponse.status).toBe(201);
      
      const uploadId = uploadResponse.body.data.uploadId;
      expect(uploadId).toBeDefined();

      // 查询上传进度
      const progressResponse = await request(testApp)
        .get(`/api/v1/documents/upload-progress/${uploadId}`)
        .set('Authorization', authToken);

      expect(progressResponse.status).toBe(200);
      expect(progressResponse.body.data.status).toBe('completed');
      expect(progressResponse.body.data.percentage).toBe(100);
    });

    it('应该返回活跃上传列表', async () => {
      const response = await request(testApp)
        .get('/api/v1/documents/active-uploads')
        .set('Authorization', authToken);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });

  describe('文档管理API', () => {
    let uploadedDocument: Document;

    beforeEach(async () => {
      // 创建测试文档
      const documentRepository = AppDataSource.getRepository(Document);
      uploadedDocument = documentRepository.create({
        case_id: testCase.id,
        uploaded_by: testUser.id,
        document_type: '测试文档',
        document_category: 'identity',
        file_name: 'test-document.pdf',
        original_file_name: 'test-document.pdf',
        file_path: 'documents/test-document.pdf',
        file_size: 1024,
        mime_type: 'application/pdf',
        file_hash: 'test-hash-123',
        status: 'uploaded',
        priority: 'normal',
        is_required: true,
        is_sensitive: false
      });
      await documentRepository.save(uploadedDocument);
    });

    it('应该获取文档列表', async () => {
      const response = await request(testApp)
        .get('/api/v1/documents')
        .set('Authorization', authToken)
        .query({ caseId: testCase.id });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.documents).toHaveLength(1);
      expect(response.body.data.documents[0].id).toBe(uploadedDocument.id);
    });

    it('应该获取文档详情', async () => {
      const response = await request(testApp)
        .get(`/api/v1/documents/${uploadedDocument.id}`)
        .set('Authorization', authToken);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.id).toBe(uploadedDocument.id);
      expect(response.body.data.original_file_name).toBe('test-document.pdf');
    });

    it('应该更新文档状态', async () => {
      const response = await request(testApp)
        .put(`/api/v1/documents/${uploadedDocument.id}/status`)
        .set('Authorization', authToken)
        .send({
          status: 'approved',
          reviewNotes: '文档审核通过'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toBe('approved');
    });

    it('应该获取文档统计信息', async () => {
      const response = await request(testApp)
        .get('/api/v1/documents/statistics')
        .set('Authorization', authToken)
        .query({ caseId: testCase.id });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.totalDocuments).toBe(1);
      expect(response.body.data.byStatus).toBeDefined();
      expect(response.body.data.byCategory).toBeDefined();
    });
  });

  describe('错误处理', () => {
    it('应该处理文件过大的情况', async () => {
      // 创建超大缓冲区 (101MB)
      const largeBuffer = Buffer.alloc(101 * 1024 * 1024);

      const response = await request(testApp)
        .post('/api/v1/documents/upload')
        .set('Authorization', authToken)
        .field('caseId', testCase.id)
        .field('documentType', '大文件测试')
        .field('documentCategory', 'other')
        .attach('file', largeBuffer, 'large-file.pdf')
        .expect(413); // Payload Too Large

      expect(response.body.success).toBe(false);
    });

    it('应该处理无效的案件ID', async () => {
      const pdfBuffer = Buffer.from('%PDF-1.4 test content');

      const response = await request(testApp)
        .post('/api/v1/documents/upload')
        .set('Authorization', authToken)
        .field('caseId', 'invalid-uuid')
        .field('documentType', '测试文档')
        .field('documentCategory', 'other')
        .attach('file', pdfBuffer, 'test.pdf');

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.error).toContain('Invalid case ID format');
    });

    it('应该处理未认证的请求', async () => {
      const pdfBuffer = Buffer.from('%PDF-1.4 test content');

      const response = await request(testApp)
        .post('/api/v1/documents/upload')
        // 不设置 Authorization header
        .field('caseId', testCase.id)
        .field('documentType', '测试文档')
        .field('documentCategory', 'other')
        .attach('file', pdfBuffer, 'test.pdf');

      expect(response.status).toBe(401);
    });
  });

  describe('文件完整性验证', () => {
    it('应该验证PDF文件魔数', async () => {
      // 错误的PDF魔数
      const invalidPdfBuffer = Buffer.from('Invalid PDF content');

      const response = await request(testApp)
        .post('/api/v1/documents/upload')
        .set('Authorization', authToken)
        .field('caseId', testCase.id)
        .field('documentType', '无效PDF测试')
        .field('documentCategory', 'other')
        .attach('file', invalidPdfBuffer, { filename: 'invalid.pdf', contentType: 'application/pdf' });

      expect(response.status).toBe(400);
      expect(response.body.error).toContain('invalid file format');
    });
  });
});