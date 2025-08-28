import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middlewares/auth';
import multer from 'multer';
import { documentService, DocumentSearchFilters, UpdateDocumentDto } from '../services/document.service';
import { DocumentStatus, DocumentCategory, Priority } from '../models/Document';
import { uploadProgressService } from '../services/uploadProgress.service';
import { v4 as uuidv4 } from 'uuid';

// 配置Multer用于文件上传
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB
    files: 10 // 最多10个文件
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      'application/pdf',
      'application/msword', 
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png',
      'image/gif',
      'text/plain'
    ];

    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${file.mimetype}`));
    }
  }
});

export class DocumentController {
  /**
   * 单文件上传
   * POST /api/v1/documents/upload
   */
  static uploadSingle = [
    upload.single('file'),
    async (req: AuthRequest, res: Response, _next: NextFunction) => {
      const uploadId = uuidv4();
      
      try {
        if (!req.file) {
          return res.status(400).json({
            success: false,
            error: 'No file provided'
          });
        }

        const {
          caseId,
          documentType,
          documentCategory,
          priority,
          isRequired,
          isSensitive,
          expiryDate,
          metadata
        } = req.body;

        // 验证必需字段
        if (!caseId || !documentType || !documentCategory) {
          return res.status(400).json({
            success: false,
            error: 'Missing required fields: caseId, documentType, documentCategory'
          });
        }

        // 开始跟踪上传进度
        uploadProgressService.startTracking(
          uploadId,
          req.file.originalname,
          req.file.size
        );

        // 模拟进度更新（实际上文件已在内存中）
        uploadProgressService.updateProgress(uploadId, req.file.size);
        uploadProgressService.setProcessing(uploadId);

        const uploadData = {
          caseId,
          uploadedBy: req.user?.id!, // 从认证中间件获取
          documentType,
          documentCategory: documentCategory as DocumentCategory,
          mimeType: req.file.mimetype,
          priority: (priority as Priority) || 'normal',
          isRequired: isRequired === 'true',
          isSensitive: isSensitive === 'true',
          expiryDate: expiryDate ? new Date(expiryDate) : undefined,
          metadata: metadata ? JSON.parse(metadata) : {}
        };

        const result = await documentService.uploadDocument(
          req.file.buffer,
          req.file.originalname,
          uploadData
        );

        // 完成上传进度跟踪
        uploadProgressService.completeUpload(uploadId);

        res.status(201).json({
          success: true,
          data: {
            uploadId,
            document: result.document,
            isDuplicate: result.isDuplicate,
            duplicateDocuments: result.duplicateDocuments
          },
          message: result.isDuplicate ? 
            'File uploaded but similar documents found' : 
            'Document uploaded successfully'
        });
      } catch (error) {
        console.error('Upload error:', error);
        
        // 标记上传失败
        uploadProgressService.failUpload(
          uploadId, 
          error instanceof Error ? error.message : 'Upload failed'
        );
        
        res.status(500).json({
          success: false,
          error: error instanceof Error ? error.message : 'Upload failed'
        });
      }
    }
  ];

  /**
   * 批量文件上传
   * POST /api/v1/documents/upload-batch
   */
  static uploadBatch = [
    upload.array('files', 10),
    async (req: AuthRequest, res: Response, _next: NextFunction) => {
      try {
        const files = req.files as Express.Multer.File[];
        
        if (!files || files.length === 0) {
          return res.status(400).json({
            success: false,
            error: 'No files provided'
          });
        }

        const {
          caseId,
          documentType,
          documentCategory,
          priority,
          isRequired,
          isSensitive
        } = req.body;

        if (!caseId || !documentType || !documentCategory) {
          return res.status(400).json({
            success: false,
            error: 'Missing required fields: caseId, documentType, documentCategory'
          });
        }

        const results = [];
        const errors = [];

        for (const file of files) {
          try {
            const uploadData = {
              caseId,
              uploadedBy: req.user?.id!,
              documentType,
              documentCategory: documentCategory as DocumentCategory,
              mimeType: file.mimetype,
              priority: (priority as Priority) || 'normal',
              isRequired: isRequired === 'true',
              isSensitive: isSensitive === 'true'
            };

            const result = await documentService.uploadDocument(
              file.buffer,
              file.originalname,
              uploadData
            );

            results.push({
              fileName: file.originalname,
              document: result.document,
              isDuplicate: result.isDuplicate
            });
          } catch (error) {
            errors.push({
              fileName: file.originalname,
              error: error instanceof Error ? error.message : 'Upload failed'
            });
          }
        }

        res.status(201).json({
          success: true,
          data: {
            successful: results,
            failed: errors,
            successCount: results.length,
            failCount: errors.length
          },
          message: `Processed ${files.length} files: ${results.length} successful, ${errors.length} failed`
        });
      } catch (error) {
        console.error('Batch upload error:', error);
        res.status(500).json({
          success: false,
          error: error instanceof Error ? error.message : 'Batch upload failed'
        });
      }
    }
  ];

  /**
   * 获取文档列表（带搜索和过滤）
   * GET /api/v1/documents
   */
  static getDocuments = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const filters: DocumentSearchFilters = {
        caseId: req.query.caseId as string,
        uploadedBy: req.query.uploadedBy as string,
        documentType: req.query.documentType as string,
        documentCategory: req.query.documentCategory as DocumentCategory,
        status: req.query.status as DocumentStatus,
        priority: req.query.priority as Priority,
        isRequired: req.query.isRequired ? req.query.isRequired === 'true' : undefined,
        isSensitive: req.query.isSensitive ? req.query.isSensitive === 'true' : undefined,
        dateFrom: req.query.dateFrom ? new Date(req.query.dateFrom as string) : undefined,
        dateTo: req.query.dateTo ? new Date(req.query.dateTo as string) : undefined,
        searchText: req.query.search as string,
        page: req.query.page ? parseInt(req.query.page as string) : 1,
        limit: req.query.limit ? parseInt(req.query.limit as string) : 20
      };

      const result = await documentService.searchDocuments(filters, req.user?.id!);

      res.json({
        success: true,
        data: result,
        message: 'Documents retrieved successfully'
      });
    } catch (error) {
      console.error('Get documents error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retrieve documents'
      });
    }
  };

  /**
   * 获取文档详情
   * GET /api/v1/documents/:id
   */
  static getDocument = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const { id } = req.params;
      const document = await documentService.getDocument(id, req.user?.id!);

      res.json({
        success: true,
        data: document,
        message: 'Document retrieved successfully'
      });
    } catch (error) {
      console.error('Get document error:', error);
      res.status(error instanceof Error && error.message === 'Document not found' ? 404 : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retrieve document'
      });
    }
  };

  /**
   * 更新文档信息
   * PUT /api/v1/documents/:id
   */
  static updateDocument = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const { id } = req.params;
      const updateData: UpdateDocumentDto = req.body;

      const document = await documentService.updateDocument(id, updateData, req.user?.id!);

      res.json({
        success: true,
        data: document,
        message: 'Document updated successfully'
      });
    } catch (error) {
      console.error('Update document error:', error);
      res.status(error instanceof Error && error.message === 'Document not found' ? 404 : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to update document'
      });
    }
  };

  /**
   * 更新文档状态
   * PUT /api/v1/documents/:id/status
   */
  static updateDocumentStatus = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const { id } = req.params;
      const { status, reviewNotes } = req.body;

      if (!status) {
        return res.status(400).json({
          success: false,
          error: 'Status is required'
        });
      }

      const document = await documentService.updateDocumentStatus(
        id, 
        status as DocumentStatus, 
        req.user?.id!,
        reviewNotes
      );

      res.json({
        success: true,
        data: document,
        message: `Document status updated to ${status}`
      });
    } catch (error) {
      console.error('Update document status error:', error);
      res.status(error instanceof Error && error.message === 'Document not found' ? 404 : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to update document status'
      });
    }
  };

  /**
   * 下载文档
   * GET /api/v1/documents/:id/download
   */
  static downloadDocument = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const { id } = req.params;
      const result = await documentService.downloadDocument(id, req.user?.id!);

      // 设置响应头
      res.setHeader('Content-Type', result.document.mime_type);
      res.setHeader('Content-Disposition', `attachment; filename="${result.document.original_file_name}"`);
      res.setHeader('Content-Length', result.document.file_size);

      // 流式传输文件
      result.stream.pipe(res);
    } catch (error) {
      console.error('Download document error:', error);
      res.status(error instanceof Error && error.message === 'Document not found' ? 404 : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to download document'
      });
    }
  };

  /**
   * 生成文档下载链接
   * GET /api/v1/documents/:id/download-url
   */
  static getDownloadUrl = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const { id } = req.params;
      const expiresIn = req.query.expiresIn ? parseInt(req.query.expiresIn as string) : 3600;

      const url = await documentService.generateDownloadUrl(id, req.user?.id!, expiresIn);

      res.json({
        success: true,
        data: { url, expiresIn },
        message: 'Download URL generated successfully'
      });
    } catch (error) {
      console.error('Generate download URL error:', error);
      res.status(error instanceof Error && error.message === 'Document not found' ? 404 : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to generate download URL'
      });
    }
  };

  /**
   * 删除文档（软删除）
   * DELETE /api/v1/documents/:id
   */
  static deleteDocument = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const { id } = req.params;
      await documentService.deleteDocument(id, req.user?.id!);

      res.json({
        success: true,
        message: 'Document deleted successfully'
      });
    } catch (error) {
      console.error('Delete document error:', error);
      res.status(error instanceof Error && error.message === 'Document not found' ? 404 : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to delete document'
      });
    }
  };

  /**
   * 归档文档
   * PUT /api/v1/documents/:id/archive
   */
  static archiveDocument = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const { id } = req.params;
      const document = await documentService.archiveDocument(id, req.user?.id!);

      res.json({
        success: true,
        data: document,
        message: 'Document archived successfully'
      });
    } catch (error) {
      console.error('Archive document error:', error);
      res.status(error instanceof Error && error.message === 'Document not found' ? 404 : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to archive document'
      });
    }
  };

  /**
   * 获取文档版本历史
   * GET /api/v1/documents/:id/versions
   */
  static getDocumentVersions = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const { id } = req.params;
      const versions = await documentService.getDocumentVersions(id);

      res.json({
        success: true,
        data: versions,
        message: 'Document versions retrieved successfully'
      });
    } catch (error) {
      console.error('Get document versions error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retrieve document versions'
      });
    }
  };

  /**
   * 获取案件的所有文档
   * GET /api/v1/documents/case/:caseId
   */
  static getCaseDocuments = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const { caseId } = req.params;
      const documents = await documentService.getCaseDocuments(caseId, req.user?.id!);

      res.json({
        success: true,
        data: documents,
        message: 'Case documents retrieved successfully'
      });
    } catch (error) {
      console.error('Get case documents error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retrieve case documents'
      });
    }
  };

  /**
   * 获取文档统计信息
   * GET /api/v1/documents/statistics
   */
  static getDocumentStatistics = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const caseId = req.query.caseId as string;
      const statistics = await documentService.getDocumentStatistics(caseId);

      res.json({
        success: true,
        data: statistics,
        message: 'Document statistics retrieved successfully'
      });
    } catch (error) {
      console.error('Get document statistics error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retrieve document statistics'
      });
    }
  };

  /**
   * 检查重复文档
   * POST /api/v1/documents/check-duplicate
   */
  static checkDuplicate = [
    upload.single('file'),
    async (req: AuthRequest, res: Response, _next: NextFunction) => {
      try {
        if (!req.file) {
          return res.status(400).json({
            success: false,
            error: 'No file provided'
          });
        }

        const crypto = require('crypto');
        const fileHash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
        const duplicates = await documentService.findDuplicateDocuments(fileHash);

        res.json({
          success: true,
          data: {
            isDuplicate: duplicates.length > 0,
            duplicateCount: duplicates.length,
            duplicateDocuments: duplicates
          },
          message: duplicates.length > 0 ? 
            `Found ${duplicates.length} duplicate documents` : 
            'No duplicate documents found'
        });
      } catch (error) {
        console.error('Check duplicate error:', error);
        res.status(500).json({
          success: false,
          error: error instanceof Error ? error.message : 'Failed to check for duplicates'
        });
      }
    }
  ];

  /**
   * 获取上传进度
   * GET /api/v1/documents/upload-progress/:uploadId
   */
  static getUploadProgress = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const { uploadId } = req.params;
      const progress = uploadProgressService.getProgress(uploadId);

      if (!progress) {
        return res.status(404).json({
          success: false,
          error: 'Upload progress not found'
        });
      }

      res.json({
        success: true,
        data: progress,
        message: 'Upload progress retrieved successfully'
      });
    } catch (error) {
      console.error('Get upload progress error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get upload progress'
      });
    }
  };

  /**
   * 获取所有活跃上传
   * GET /api/v1/documents/active-uploads
   */
  static getActiveUploads = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const activeUploads = uploadProgressService.getAllActiveUploads();

      res.json({
        success: true,
        data: activeUploads,
        message: `Found ${activeUploads.length} active uploads`
      });
    } catch (error) {
      console.error('Get active uploads error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get active uploads'
      });
    }
  };

  /**
   * 取消上传
   * POST /api/v1/documents/cancel-upload/:uploadId
   */
  static cancelUpload = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const { uploadId } = req.params;
      const success = uploadProgressService.cancelUpload(uploadId);

      if (!success) {
        return res.status(404).json({
          success: false,
          error: 'Upload not found or cannot be cancelled'
        });
      }

      res.json({
        success: true,
        message: 'Upload cancelled successfully'
      });
    } catch (error) {
      console.error('Cancel upload error:', error);
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to cancel upload'
      });
    }
  };

  /**
   * 比较文档版本
   * GET /api/v1/documents/:id/versions/compare?version1=1&version2=2
   */
  static compareVersions = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const { id } = req.params;
      const { version1, version2 } = req.query;

      if (!version1 || !version2) {
        return res.status(400).json({
          success: false,
          error: 'Both version1 and version2 are required'
        });
      }

      const comparison = await documentService.compareDocumentVersions(
        id,
        parseInt(version1 as string),
        parseInt(version2 as string)
      );

      res.json({
        success: true,
        data: comparison,
        message: `Compared versions ${version1} and ${version2} successfully`
      });
    } catch (error) {
      console.error('Compare versions error:', error);
      res.status(error instanceof Error && error.message.includes('not found') ? 404 : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to compare versions'
      });
    }
  };

  /**
   * 文档版本回滚
   * POST /api/v1/documents/:id/rollback
   */
  static rollbackVersion = async (req: AuthRequest, res: Response, _next: NextFunction) => {
    try {
      const { id } = req.params;
      const { targetVersion } = req.body;

      if (!targetVersion) {
        return res.status(400).json({
          success: false,
          error: 'targetVersion is required'
        });
      }

      const rolledBackDoc = await documentService.rollbackDocumentVersion(
        id,
        parseInt(targetVersion),
        req.user?.id!
      );

      res.json({
        success: true,
        data: rolledBackDoc,
        message: `Document rolled back to version ${targetVersion} successfully`
      });
    } catch (error) {
      console.error('Rollback version error:', error);
      res.status(error instanceof Error && error.message.includes('not found') ? 404 : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to rollback version'
      });
    }
  };
}