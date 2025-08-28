import { documentService } from '../services/document.service';
import { AppDataSource } from '../config/database';
import { Document } from '../models/Document';
import { Repository } from 'typeorm';
import { minioService } from '../services/minioService';

describe('Document Version Control', () => {
  let documentRepository: Repository<Document>;
  let testDocument: Document;
  let testUserId: string;

  beforeAll(async () => {
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }
    documentRepository = AppDataSource.getRepository(Document);
    testUserId = 'test-user-123';
  });

  beforeEach(async () => {
    // 清理测试数据
    await documentRepository.clear();
    
    // 创建测试文档
    const testBuffer = Buffer.from('Test document content version 1', 'utf-8');
    const mockUploadData = {
      caseId: 'test-case-123',
      uploadedBy: testUserId,
      documentType: 'passport',
      documentCategory: 'identity' as any,
      mimeType: 'text/plain',
      priority: 'normal' as any,
      isRequired: true,
      isSensitive: false,
      metadata: { test: 'metadata' }
    };

    const result = await documentService.uploadDocument(
      testBuffer,
      'test-document.txt',
      mockUploadData
    );
    testDocument = result.document;
  });

  afterAll(async () => {
    await documentRepository.clear();
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });

  describe('getDocumentVersions', () => {
    test('should retrieve document version history', async () => {
      const versions = await documentService.getDocumentVersions(testDocument.id);
      
      expect(versions).toBeDefined();
      expect(versions.length).toBe(1);
      expect(versions[0].id).toBe(testDocument.id);
      expect(versions[0].version).toBe(1);
      expect(versions[0].is_current_version).toBe(true);
    });

    test('should return empty array for non-existent document', async () => {
      const versions = await documentService.getDocumentVersions('non-existent-id');
      expect(versions).toEqual([]);
    });
  });

  describe('compareDocumentVersions', () => {
    let version2Document: Document;

    beforeEach(async () => {
      // 创建第二个版本（模拟文档更新）
      const testBuffer2 = Buffer.from('Test document content version 2 - updated', 'utf-8');
      const mockUploadData2 = {
        caseId: testDocument.case_id,
        uploadedBy: testUserId,
        documentType: 'passport',
        documentCategory: 'identity' as any,
        mimeType: 'text/plain',
        priority: 'high' as any, // 更改优先级
        isRequired: true,
        isSensitive: false,
        metadata: { test: 'metadata', updated: true } // 更改元数据
      };

      // 先设置当前版本为非当前
      await documentRepository.update(
        { id: testDocument.id },
        { is_current_version: false }
      );

      // 创建新版本
      version2Document = documentRepository.create({
        ...testDocument,
        id: 'test-doc-v2-123',
        file_path: 'test/path/v2.txt',
        file_hash: 'different-hash-v2',
        version: 2,
        parent_document_id: testDocument.id,
        is_current_version: true,
        priority: 'high' as any,
        metadata: { test: 'metadata', updated: true }
      });

      await documentRepository.save(version2Document);
    });

    test('should successfully compare two document versions', async () => {
      const comparison = await documentService.compareDocumentVersions(
        testDocument.id,
        1,
        2
      );

      expect(comparison).toBeDefined();
      expect(comparison.document1).toBeDefined();
      expect(comparison.document2).toBeDefined();
      expect(comparison.differences).toBeDefined();

      // 检查差异
      expect(comparison.differences.hashDifferent).toBe(true);
      expect(comparison.differences.statusChanged).toBe(false); // 状态应该相同
      expect(comparison.differences.metadataChanges).toBeDefined();
      expect(comparison.differences.metadataChanges.updated).toEqual({
        old: undefined,
        new: true
      });
    });

    test('should throw error for non-existent versions', async () => {
      await expect(
        documentService.compareDocumentVersions(testDocument.id, 1, 999)
      ).rejects.toThrow('One or both versions not found');
    });

    test('should detect metadata changes correctly', async () => {
      const comparison = await documentService.compareDocumentVersions(
        testDocument.id,
        1,
        2
      );

      expect(comparison.differences.metadataChanges).toHaveProperty('updated');
      expect(comparison.differences.metadataChanges.updated.old).toBeUndefined();
      expect(comparison.differences.metadataChanges.updated.new).toBe(true);
    });
  });

  describe('rollbackDocumentVersion', () => {
    let version2Document: Document;

    beforeEach(async () => {
      // 模拟MinIO服务
      jest.spyOn(minioService, 'getObject' as any).mockResolvedValue(
        new (require('stream').Readable)({
          read() {
            this.push(Buffer.from('Test document content version 1', 'utf-8'));
            this.push(null);
          }
        })
      );

      jest.spyOn(minioService, 'uploadFile').mockResolvedValue({
        fileName: 'rollback.txt',
        filePath: 'test/rollback/path.txt',
        fileSize: 45,
        etag: 'mock-etag',
        bucket: 'documents'
      });

      // 创建第二个版本
      await documentRepository.update(
        { id: testDocument.id },
        { is_current_version: false }
      );

      version2Document = documentRepository.create({
        ...testDocument,
        id: 'test-doc-v2-123',
        file_path: 'test/path/v2.txt',
        file_hash: 'different-hash-v2',
        version: 2,
        parent_document_id: testDocument.id,
        is_current_version: true,
        status: 'approved' as any
      });

      await documentRepository.save(version2Document);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    test('should successfully rollback to previous version', async () => {
      const rolledBackDoc = await documentService.rollbackDocumentVersion(
        testDocument.id,
        1,
        testUserId
      );

      expect(rolledBackDoc).toBeDefined();
      expect(rolledBackDoc.version).toBe(3); // 应该是新的版本号
      expect(rolledBackDoc.is_current_version).toBe(true);
      expect(rolledBackDoc.status).toBe('uploaded'); // 回滚后需要重新审核
      expect(rolledBackDoc.metadata.rollback_info).toBeDefined();
      expect(rolledBackDoc.metadata.rollback_info.from_version).toBe(2);
      expect(rolledBackDoc.metadata.rollback_info.to_version).toBe(1);

      // 检查旧的当前版本是否被设为非当前版本
      const oldCurrentVersion = await documentRepository.findOne({
        where: { id: version2Document.id }
      });
      expect(oldCurrentVersion?.is_current_version).toBe(false);
    });

    test('should throw error for non-existent target version', async () => {
      await expect(
        documentService.rollbackDocumentVersion(testDocument.id, 999, testUserId)
      ).rejects.toThrow('Version 999 not found');
    });

    test('should throw error when current version not found', async () => {
      // 设置所有版本为非当前版本
      await documentRepository.update(
        {},
        { is_current_version: false }
      );

      await expect(
        documentService.rollbackDocumentVersion(testDocument.id, 1, testUserId)
      ).rejects.toThrow('Current version not found');
    });

    test('should include rollback information in metadata', async () => {
      const rolledBackDoc = await documentService.rollbackDocumentVersion(
        testDocument.id,
        1,
        testUserId
      );

      const rollbackInfo = rolledBackDoc.metadata.rollback_info;
      expect(rollbackInfo).toBeDefined();
      expect(rollbackInfo.from_version).toBe(2);
      expect(rollbackInfo.to_version).toBe(1);
      expect(rollbackInfo.rolled_back_by).toBe(testUserId);
      expect(rollbackInfo.rolled_back_at).toBeDefined();
      expect(rollbackInfo.reason).toBe('Version rollback operation');
    });
  });

  describe('Integration Tests', () => {
    test('should maintain version history integrity after multiple operations', async () => {
      // 创建多个版本
      const versions = [];
      
      for (let i = 2; i <= 4; i++) {
        await documentRepository.update(
          { is_current_version: true },
          { is_current_version: false }
        );

        const newVersion = documentRepository.create({
          ...testDocument,
          id: `test-doc-v${i}-123`,
          file_path: `test/path/v${i}.txt`,
          file_hash: `hash-v${i}`,
          version: i,
          parent_document_id: testDocument.id,
          is_current_version: true,
          metadata: { version: i }
        });

        const saved = await documentRepository.save(newVersion);
        versions.push(saved);
      }

      // 检查版本历史
      const versionHistory = await documentService.getDocumentVersions(testDocument.id);
      expect(versionHistory.length).toBe(4); // 原始版本 + 3个新版本
      expect(versionHistory[0].version).toBe(4); // 最新版本在前
      expect(versionHistory[3].version).toBe(1); // 最旧版本在后

      // 比较最新版本和最旧版本
      const comparison = await documentService.compareDocumentVersions(
        testDocument.id,
        1,
        4
      );
      expect(comparison.differences.metadataChanges.version).toEqual({
        old: { test: 'metadata' },
        new: { version: 4 }
      });
    });
  });
});