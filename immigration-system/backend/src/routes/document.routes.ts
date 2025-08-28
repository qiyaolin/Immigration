import { Router } from 'express';
import { DocumentController } from '../controllers/document.controller';
import { authenticateToken } from '../middlewares/auth';
import { validateFileUpload, validateDocumentAccess, logDocumentAccess } from '../middlewares/document.middleware';

const router = Router();

// 所有路由都需要认证
router.use(authenticateToken);

/**
 * 文档上传路由
 */
// 单文件上传
router.post(
  '/upload',
  validateFileUpload,
  logDocumentAccess('upload'),
  DocumentController.uploadSingle
);

// 批量文件上传
router.post(
  '/upload-batch',
  validateFileUpload,
  logDocumentAccess('upload'),
  DocumentController.uploadBatch
);

// 检查重复文档
router.post(
  '/check-duplicate',
  validateFileUpload,
  DocumentController.checkDuplicate
);

// 获取上传进度
router.get('/upload-progress/:uploadId', DocumentController.getUploadProgress);

// 获取所有活跃上传
router.get('/active-uploads', DocumentController.getActiveUploads);

// 取消上传
router.post('/cancel-upload/:uploadId', DocumentController.cancelUpload);

/**
 * 文档查询路由
 */
// 获取文档列表（支持搜索和过滤）
router.get('/', DocumentController.getDocuments);

// 获取文档统计信息
router.get('/statistics', DocumentController.getDocumentStatistics);

// 获取案件的所有文档
router.get('/case/:caseId', DocumentController.getCaseDocuments);

// 获取文档详情
router.get('/:id', validateDocumentAccess, DocumentController.getDocument);

// 获取文档版本历史
router.get('/:id/versions', validateDocumentAccess, DocumentController.getDocumentVersions);

// 比较文档版本
router.get('/:id/versions/compare', validateDocumentAccess, DocumentController.compareVersions);

// 生成文档下载URL
router.get(
  '/:id/download-url',
  validateDocumentAccess,
  logDocumentAccess('share'),
  DocumentController.getDownloadUrl
);

/**
 * 文档下载路由
 */
// 下载文档
router.get(
  '/:id/download',
  validateDocumentAccess,
  logDocumentAccess('download'),
  DocumentController.downloadDocument
);

/**
 * 文档管理路由
 */
// 更新文档信息
router.put('/:id', validateDocumentAccess, DocumentController.updateDocument);

// 更新文档状态
router.put('/:id/status', validateDocumentAccess, DocumentController.updateDocumentStatus);

// 归档文档
router.put('/:id/archive', validateDocumentAccess, DocumentController.archiveDocument);

// 删除文档（软删除）
router.delete('/:id', validateDocumentAccess, DocumentController.deleteDocument);

/**
 * 文档版本控制路由
 */
// 文档版本回滚
router.post('/:id/rollback', validateDocumentAccess, DocumentController.rollbackVersion);

export { router as documentRoutes };