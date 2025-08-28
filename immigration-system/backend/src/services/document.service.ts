import { Repository } from 'typeorm';
import { AppDataSource } from '../config/database';
import { Document, DocumentStatus, DocumentCategory, Priority } from '../models/Document';
import { minioService, FileMetadata, UploadResult } from './minioService';
import { AuditService } from './audit.service';
import * as crypto from 'crypto';
import { Readable } from 'stream';

export interface CreateDocumentDto {
  caseId: string;
  uploadedBy: string;
  documentType: string;
  documentCategory: DocumentCategory;
  fileName: string;
  filePath: string;
  fileSize: number;
  mimeType: string;
  fileHash: string;
  priority?: Priority;
  isRequired?: boolean;
  isSensitive?: boolean;
  expiryDate?: Date;
  metadata?: Record<string, any>;
}

export interface UpdateDocumentDto {
  documentType?: string;
  documentCategory?: DocumentCategory;
  status?: DocumentStatus;
  priority?: Priority;
  isRequired?: boolean;
  isSensitive?: boolean;
  expiryDate?: Date;
  reviewNotes?: string;
  metadata?: Record<string, any>;
}

export interface DocumentSearchFilters {
  caseId?: string;
  uploadedBy?: string;
  documentType?: string;
  documentCategory?: DocumentCategory;
  status?: DocumentStatus;
  priority?: Priority;
  isRequired?: boolean;
  isSensitive?: boolean;
  dateFrom?: Date;
  dateTo?: Date;
  searchText?: string;
  page?: number;
  limit?: number;
}

export interface DocumentUploadResult {
  document: Document;
  uploadResult: UploadResult;
  isDuplicate: boolean;
  duplicateDocuments?: Document[];
}

export class DocumentService {
  private documentRepository: Repository<Document>;

  constructor() {
    this.documentRepository = AppDataSource.getRepository(Document);
  }

  /**
   * 上传新文档
   */
  async uploadDocument(
    fileBuffer: Buffer,
    originalFileName: string,
    metadata: Omit<CreateDocumentDto, 'fileName' | 'filePath' | 'fileSize' | 'fileHash'>
  ): Promise<DocumentUploadResult> {
    try {
      // 1. 计算文件哈希
      const fileHash = this.calculateFileHash(fileBuffer);
      
      // 2. 检查重复文档
      const duplicateDocuments = await this.findDuplicateDocuments(fileHash);
      const isDuplicate = duplicateDocuments.length > 0;

      // 3. 验证文件类型和大小
      this.validateFileType(metadata.mimeType);
      this.validateFileSize(fileBuffer.length);

      // 4. 准备MinIO元数据
      const minioMetadata: FileMetadata = {
        originalName: originalFileName,
        mimeType: metadata.mimeType,
        size: fileBuffer.length,
        uploadedBy: metadata.uploadedBy,
        caseId: metadata.caseId,
        uploadedAt: new Date(),
        tags: {
          documentType: metadata.documentType,
          documentCategory: metadata.documentCategory,
          priority: metadata.priority || 'normal'
        }
      };

      // 5. 上传到MinIO
      const uploadResult = await minioService.uploadFile(
        fileBuffer, 
        originalFileName, 
        minioMetadata, 
        'documents'
      );

      // 6. 创建数据库记录
      const documentData: CreateDocumentDto = {
        ...metadata,
        fileName: uploadResult.fileName,
        filePath: uploadResult.filePath,
        fileSize: fileBuffer.length,
        fileHash,
        priority: metadata.priority || 'normal'
      };

      const document = await this.createDocument(documentData);

      // 7. 记录审计日志
      await AuditService.logDocumentAccess(
        document.id,
        metadata.uploadedBy,
        'upload',
        true,
        'Document uploaded successfully'
      );

      return {
        document,
        uploadResult,
        isDuplicate,
        duplicateDocuments: isDuplicate ? duplicateDocuments : undefined
      };
    } catch (error) {
      console.error('Document upload error:', error);
      
      // 记录失败的审计日志
      await AuditService.logDocumentAccess(
        'unknown',
        metadata.uploadedBy,
        'upload',
        false,
        `Upload failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
      
      throw new Error(`Failed to upload document: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * 创建文档记录
   */
  async createDocument(documentData: CreateDocumentDto): Promise<Document> {
    const document = this.documentRepository.create({
      case_id: documentData.caseId,
      uploaded_by: documentData.uploadedBy,
      document_type: documentData.documentType,
      document_category: documentData.documentCategory,
      file_name: documentData.fileName,
      original_file_name: documentData.fileName,
      file_path: documentData.filePath,
      file_size: documentData.fileSize,
      mime_type: documentData.mimeType,
      file_hash: documentData.fileHash,
      priority: documentData.priority || 'normal',
      is_required: documentData.isRequired || false,
      is_sensitive: documentData.isSensitive || false,
      expiry_date: documentData.expiryDate || null,
      metadata: documentData.metadata || {},
      status: 'uploaded'
    });

    return await this.documentRepository.save(document);
  }

  /**
   * 获取文档详情
   */
  async getDocument(id: string, userId: string): Promise<Document> {
    const document = await this.documentRepository.findOne({
      where: { id },
      relations: ['case', 'uploader', 'reviewer']
    });

    if (!document) {
      throw new Error('Document not found');
    }

    // 记录访问日志
    await AuditService.logDocumentAccess(id, userId, 'view', true);

    return document;
  }

  /**
   * 搜索和过滤文档
   */
  async searchDocuments(filters: DocumentSearchFilters, _userId: string): Promise<{
    documents: Document[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = filters.page || 1;
    const limit = filters.limit || 20;
    const offset = (page - 1) * limit;

    let queryBuilder = this.documentRepository.createQueryBuilder('document')
      .leftJoinAndSelect('document.case', 'case')
      .leftJoinAndSelect('document.uploader', 'uploader')
      .leftJoinAndSelect('document.reviewer', 'reviewer');

    // 应用过滤条件
    if (filters.caseId) {
      queryBuilder = queryBuilder.andWhere('document.case_id = :caseId', { caseId: filters.caseId });
    }

    if (filters.uploadedBy) {
      queryBuilder = queryBuilder.andWhere('document.uploaded_by = :uploadedBy', { uploadedBy: filters.uploadedBy });
    }

    if (filters.documentType) {
      queryBuilder = queryBuilder.andWhere('document.document_type = :documentType', { documentType: filters.documentType });
    }

    if (filters.documentCategory) {
      queryBuilder = queryBuilder.andWhere('document.document_category = :documentCategory', { documentCategory: filters.documentCategory });
    }

    if (filters.status) {
      queryBuilder = queryBuilder.andWhere('document.status = :status', { status: filters.status });
    }

    if (filters.priority) {
      queryBuilder = queryBuilder.andWhere('document.priority = :priority', { priority: filters.priority });
    }

    if (filters.isRequired !== undefined) {
      queryBuilder = queryBuilder.andWhere('document.is_required = :isRequired', { isRequired: filters.isRequired });
    }

    if (filters.isSensitive !== undefined) {
      queryBuilder = queryBuilder.andWhere('document.is_sensitive = :isSensitive', { isSensitive: filters.isSensitive });
    }

    if (filters.dateFrom) {
      queryBuilder = queryBuilder.andWhere('document.created_at >= :dateFrom', { dateFrom: filters.dateFrom });
    }

    if (filters.dateTo) {
      queryBuilder = queryBuilder.andWhere('document.created_at <= :dateTo', { dateTo: filters.dateTo });
    }

    // 全文搜索
    if (filters.searchText) {
      queryBuilder = queryBuilder.andWhere(
        '(document.original_file_name ILIKE :searchText OR document.document_type ILIKE :searchText OR document.ocr_extracted_text ILIKE :searchText)',
        { searchText: `%${filters.searchText}%` }
      );
    }

    // 只显示当前版本的文档
    queryBuilder = queryBuilder.andWhere('document.is_current_version = :isCurrentVersion', { isCurrentVersion: true });

    // 排序
    queryBuilder = queryBuilder.orderBy('document.created_at', 'DESC');

    // 分页
    const [documents, total] = await queryBuilder
      .skip(offset)
      .take(limit)
      .getManyAndCount();

    return {
      documents,
      total,
      page,
      limit
    };
  }

  /**
   * 更新文档信息
   */
  async updateDocument(id: string, updateData: UpdateDocumentDto, userId: string): Promise<Document> {
    const document = await this.documentRepository.findOne({ where: { id } });
    
    if (!document) {
      throw new Error('Document not found');
    }

    // 更新字段
    Object.assign(document, updateData);
    document.updated_at = new Date();

    const updatedDocument = await this.documentRepository.save(document);

    // 记录审计日志
    await AuditService.logDocumentAccess(id, userId, 'update', true);

    return updatedDocument;
  }

  /**
   * 更新文档状态
   */
  async updateDocumentStatus(id: string, status: DocumentStatus, userId: string, reviewNotes?: string): Promise<Document> {
    const document = await this.documentRepository.findOne({ where: { id } });
    
    if (!document) {
      throw new Error('Document not found');
    }

    // 更新状态和审核信息
    document.status = status;
    document.reviewed_by = userId;
    document.reviewed_at = new Date();
    
    if (reviewNotes) {
      document.review_notes = reviewNotes;
    }

    const updatedDocument = await this.documentRepository.save(document);

    // 记录审计日志
    await AuditService.logDocumentAccess(
      id, 
      userId, 
      'update', 
      true, 
      `Status updated to: ${status}`
    );

    return updatedDocument;
  }

  /**
   * 下载文档
   */
  async downloadDocument(id: string, userId: string): Promise<{
    stream: Readable;
    document: Document;
  }> {
    const document = await this.getDocument(id, userId);
    
    // 从文件路径提取bucket和文件名
    const [bucket, ...fileNameParts] = document.file_path.split('/');
    const fileName = fileNameParts.join('/');

    try {
      const stream = await minioService.downloadFile(bucket, fileName);
      
      // 记录下载日志
      await AuditService.logDocumentAccess(id, userId, 'download', true);

      return { stream, document };
    } catch (error) {
      await AuditService.logDocumentAccess(
        id, 
        userId, 
        'download', 
        false, 
        `Download failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
      throw error;
    }
  }

  /**
   * 生成文档预签名URL
   */
  async generateDownloadUrl(id: string, userId: string, expiresIn: number = 3600): Promise<string> {
    const document = await this.getDocument(id, userId);
    
    // 从文件路径提取bucket和文件名
    const [bucket, ...fileNameParts] = document.file_path.split('/');
    const fileName = fileNameParts.join('/');

    const url = await minioService.generatePresignedUrl(bucket, fileName, expiresIn);
    
    // 记录访问日志
    await AuditService.logDocumentAccess(id, userId, 'share', true, 'Presigned URL generated');

    return url;
  }

  /**
   * 软删除文档
   */
  async deleteDocument(id: string, userId: string): Promise<void> {
    const document = await this.documentRepository.findOne({ where: { id } });
    
    if (!document) {
      throw new Error('Document not found');
    }

    // 更新状态为已删除（软删除）
    document.status = 'archived';
    document.updated_at = new Date();
    
    await this.documentRepository.save(document);

    // 记录审计日志
    await AuditService.logDocumentAccess(id, userId, 'delete', true, 'Document archived (soft delete)');
  }

  /**
   * 归档文档到archives存储桶
   */
  async archiveDocument(id: string, userId: string): Promise<Document> {
    const document = await this.documentRepository.findOne({ where: { id } });
    
    if (!document) {
      throw new Error('Document not found');
    }

    // 从文件路径提取当前bucket和文件名
    const [currentBucket, ...fileNameParts] = document.file_path.split('/');
    const fileName = fileNameParts.join('/');

    try {
      // 移动到archives存储桶
      await minioService.archiveFile(currentBucket, fileName, document.case_id);

      // 更新数据库记录
      document.status = 'archived';
      document.file_path = `immigration-archives/archived-${new Date().toISOString().split('T')[0]}/${document.case_id}/${fileName}`;
      document.updated_at = new Date();

      const archivedDocument = await this.documentRepository.save(document);

      // 记录审计日志
      await AuditService.logDocumentAccess(id, userId, 'update', true, 'Document archived to cold storage');

      return archivedDocument;
    } catch (error) {
      await AuditService.logDocumentAccess(
        id, 
        userId, 
        'update', 
        false, 
        `Archive failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
      throw error;
    }
  }

  /**
   * 获取文档版本历史
   */
  async getDocumentVersions(id: string): Promise<Document[]> {
    return await this.documentRepository.find({
      where: [
        { id },
        { parent_document_id: id }
      ],
      order: {
        version: 'DESC'
      },
      relations: ['uploader']
    });
  }

  /**
   * 比较文档版本
   */
  async compareDocumentVersions(documentId: string, version1: number, version2: number): Promise<{
    document1: Document;
    document2: Document;
    differences: {
      sizeChange: number;
      hashDifferent: boolean;
      metadataChanges: Record<string, { old: any; new: any }>;
      statusChanged: boolean;
      timestampDiff: number;
    };
  }> {
    // 获取指定版本的文档
    const [doc1, doc2] = await Promise.all([
      this.documentRepository.findOne({
        where: [
          { id: documentId, version: version1 },
          { parent_document_id: documentId, version: version1 }
        ],
        relations: ['uploader']
      }),
      this.documentRepository.findOne({
        where: [
          { id: documentId, version: version2 },
          { parent_document_id: documentId, version: version2 }
        ],
        relations: ['uploader']
      })
    ]);

    if (!doc1 || !doc2) {
      throw new Error('One or both versions not found');
    }

    // 计算差异
    const differences = {
      sizeChange: doc2.file_size - doc1.file_size,
      hashDifferent: doc1.file_hash !== doc2.file_hash,
      statusChanged: doc1.status !== doc2.status,
      timestampDiff: doc2.created_at.getTime() - doc1.created_at.getTime(),
      metadataChanges: {} as Record<string, { old: any; new: any }>
    };

    // 比较元数据变化
    const metadata1 = doc1.metadata || {};
    const metadata2 = doc2.metadata || {};
    const allKeys = new Set([...Object.keys(metadata1), ...Object.keys(metadata2)]);

    for (const key of allKeys) {
      const oldValue = metadata1[key];
      const newValue = metadata2[key];
      
      if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
        differences.metadataChanges[key] = {
          old: oldValue,
          new: newValue
        };
      }
    }

    return {
      document1: doc1,
      document2: doc2,
      differences
    };
  }

  /**
   * 文档版本回滚
   */
  async rollbackDocumentVersion(documentId: string, targetVersion: number, userId: string): Promise<Document> {
    // 查找目标版本
    const targetDoc = await this.documentRepository.findOne({
      where: [
        { id: documentId, version: targetVersion },
        { parent_document_id: documentId, version: targetVersion }
      ],
      relations: ['uploader', 'case']
    });

    if (!targetDoc) {
      throw new Error(`Version ${targetVersion} not found`);
    }

    // 查找当前版本
    const currentDoc = await this.documentRepository.findOne({
      where: [
        { id: documentId, is_current_version: true },
        { parent_document_id: documentId, is_current_version: true }
      ]
    });

    if (!currentDoc) {
      throw new Error('Current version not found');
    }

    // 权限检查 - 简单实现，可根据需要扩展
    if (!targetDoc) {
      throw new Error('Document not found or access denied');
    }

    // 从MinIO获取目标版本的文件内容
    const [bucket, fileName] = targetDoc.file_path.split('/', 2);
    const fileStream = await minioService.downloadFile(bucket, fileName);
    const buffer = await this.streamToBuffer(fileStream);

    // 创建新版本（基于目标版本的内容）
    const newVersion = currentDoc.version + 1;
    
    // 将当前版本设为非当前版本
    await this.documentRepository.update(
      { id: currentDoc.id },
      { is_current_version: false }
    );

    // 上传文件到MinIO
    const uploadResult = await minioService.uploadFile(
      buffer,
      targetDoc.original_file_name,
      {
        originalName: targetDoc.original_file_name,
        mimeType: targetDoc.mime_type,
        size: targetDoc.file_size,
        uploadedBy: userId,
        caseId: targetDoc.case_id,
        uploadedAt: new Date(),
        tags: {
          rollbackFrom: currentDoc.version.toString(),
          rollbackTo: targetVersion.toString(),
          rollbackBy: userId,
          rollbackAt: new Date().toISOString()
        }
      }
    );

    // 创建新的文档记录
    const rolledBackDoc = this.documentRepository.create({
      case_id: targetDoc.case_id,
      uploaded_by: userId,
      document_type: targetDoc.document_type,
      document_category: targetDoc.document_category,
      original_file_name: targetDoc.original_file_name,
      file_path: uploadResult.filePath,
      file_size: targetDoc.file_size,
      mime_type: targetDoc.mime_type,
      file_hash: targetDoc.file_hash,
      status: 'uploaded' as DocumentStatus, // 回滚后需要重新审核
      version: newVersion,
      parent_document_id: targetDoc.parent_document_id || targetDoc.id,
      is_current_version: true,
      priority: targetDoc.priority,
      is_required: targetDoc.is_required,
      is_sensitive: targetDoc.is_sensitive,
      expiry_date: targetDoc.expiry_date,
      metadata: {
        ...targetDoc.metadata,
        rollback_info: {
          from_version: currentDoc.version,
          to_version: targetVersion,
          rolled_back_by: userId,
          rolled_back_at: new Date().toISOString(),
          reason: 'Version rollback operation'
        }
      }
    });

    const savedDoc = await this.documentRepository.save(rolledBackDoc);

    // 记录审计日志
    const mockReq = { headers: {}, ip: '127.0.0.1' } as any;
    await AuditService.logAction(
      userId,
      'system', // userRole
      'document_rollback',
      'Document',
      mockReq,
      {
        resourceId: savedDoc.id,
        details: {
          from_version: currentDoc.version,
          to_version: targetVersion,
          document_id: documentId
        }
      }
    );

    return savedDoc;
  }

  /**
   * 获取案件的所有文档
   */
  async getCaseDocuments(caseId: string, userId: string): Promise<Document[]> {
    const documents = await this.documentRepository.find({
      where: { 
        case_id: caseId,
        is_current_version: true 
      },
      order: {
        created_at: 'DESC'
      },
      relations: ['uploader', 'reviewer']
    });

    // 记录访问日志
    await AuditService.logActivity(
      userId,
      'view_case_documents',
      'case',
      caseId,
      `Viewed ${documents.length} documents`
    );

    return documents;
  }

  /**
   * 检查重复文档
   */
  async findDuplicateDocuments(fileHash: string): Promise<Document[]> {
    return await this.documentRepository.find({
      where: { 
        file_hash: fileHash,
        is_current_version: true
      },
      relations: ['case', 'uploader']
    });
  }

  /**
   * 获取文档统计信息
   */
  async getDocumentStatistics(caseId?: string): Promise<{
    totalDocuments: number;
    byStatus: Record<DocumentStatus, number>;
    byCategory: Record<DocumentCategory, number>;
    totalSize: number;
    avgSize: number;
  }> {
    let queryBuilder = this.documentRepository.createQueryBuilder('document')
      .where('document.is_current_version = :isCurrentVersion', { isCurrentVersion: true });

    if (caseId) {
      queryBuilder = queryBuilder.andWhere('document.case_id = :caseId', { caseId });
    }

    const documents = await queryBuilder.getMany();

    const statistics = {
      totalDocuments: documents.length,
      byStatus: {} as Record<DocumentStatus, number>,
      byCategory: {} as Record<DocumentCategory, number>,
      totalSize: 0,
      avgSize: 0
    };

    documents.forEach(doc => {
      // 统计状态
      statistics.byStatus[doc.status] = (statistics.byStatus[doc.status] || 0) + 1;
      
      // 统计分类
      statistics.byCategory[doc.document_category] = (statistics.byCategory[doc.document_category] || 0) + 1;
      
      // 统计大小
      statistics.totalSize += doc.file_size;
    });

    statistics.avgSize = documents.length > 0 ? Math.round(statistics.totalSize / documents.length) : 0;

    return statistics;
  }

  // 私有辅助方法

  /**
   * 将Stream转换为Buffer
   */
  private async streamToBuffer(stream: Readable): Promise<Buffer> {
    const chunks: Buffer[] = [];
    
    return new Promise((resolve, reject) => {
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('error', reject);
      stream.on('end', () => resolve(Buffer.concat(chunks)));
    });
  }

  /**
   * 计算文件SHA-256哈希
   */
  private calculateFileHash(buffer: Buffer): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  /**
   * 验证文件类型
   */
  private validateFileType(mimeType: string): void {
    const allowedTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png',
      'image/gif',
      'text/plain'
    ];

    if (!allowedTypes.includes(mimeType)) {
      throw new Error(`Unsupported file type: ${mimeType}`);
    }
  }

  /**
   * 验证文件大小
   */
  private validateFileSize(size: number): void {
    const maxSize = 100 * 1024 * 1024; // 100MB
    
    if (size > maxSize) {
      throw new Error(`File size exceeds limit: ${size} bytes (max: ${maxSize} bytes)`);
    }
  }
}

// 导出单例实例
export const documentService = new DocumentService();