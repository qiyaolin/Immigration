import { Router } from 'express';
import { AnnotationController } from '../controllers/annotation.controller';
import { authenticateToken } from '../middlewares/auth';
import { requirePermission, requireAnyPermission } from '../middlewares/permission';
import { setAuditInfo } from '../middlewares/audit';
import { createRateLimit } from '../middlewares/rateLimit';

const router = Router();
const annotationController = new AnnotationController();

// Apply authentication to all routes
router.use(authenticateToken);

// Apply rate limiting
router.use(createRateLimit({ 
  windowMs: 15 * 60 * 1000, 
  maxRequests: 200,
  message: 'Too many annotation requests, please try again later.'
}));

// Routes

/**
 * @route POST /api/v1/annotations
 * @desc Create a new annotation
 * @access Private (authenticated users with annotation:create permission)
 */
router.post('/', 
  requirePermission('annotation:create'),
  setAuditInfo('annotation', 'create'), 
  annotationController.createAnnotation);

/**
 * @route GET /api/v1/annotations
 * @desc Get all annotations with filters and pagination
 * @access Private (authenticated users with annotation:read permission)
 * @query document_id - Filter by document ID
 * @query review_task_id - Filter by review task ID
 * @query created_by - Filter by creator user ID
 * @query annotation_type - Filter by annotation type (required|suggestion|question|resolved|info)
 * @query severity - Filter by severity (low|medium|high|critical)
 * @query status - Filter by status (active|resolved|disputed|cancelled)
 * @query page_number - Filter by page number
 * @query created_after - Filter by creation date (after)
 * @query created_before - Filter by creation date (before)
 * @query resolved_by - Filter by resolver user ID
 * @query resolved_after - Filter by resolution date (after)
 * @query resolved_before - Filter by resolution date (before)
 * @query page - Page number for pagination (default: 1)
 * @query limit - Items per page (default: 20)
 * @query sort_by - Sort field (default: created_at)
 * @query sort_order - Sort order (ASC|DESC, default: DESC)
 */
router.get('/', 
  requirePermission('annotation:read'),
  setAuditInfo('annotation', 'list'), 
  annotationController.getAnnotations);

/**
 * @route GET /api/v1/annotations/statistics
 * @desc Get annotation statistics
 * @access Private (authenticated users with annotation:read permission)
 * @query document_id - Filter statistics by document ID
 * @query created_after - Filter statistics by creation date (after)
 * @query created_before - Filter statistics by creation date (before)
 */
router.get('/statistics', 
  requirePermission('annotation:read'),
  annotationController.getAnnotationStatistics);

/**
 * @route GET /api/v1/annotations/templates
 * @desc Get annotation templates/shortcuts
 * @access Private (authenticated users with annotation:read permission)
 */
router.get('/templates', 
  requirePermission('annotation:read'),
  annotationController.getAnnotationTemplates);

/**
 * @route POST /api/v1/annotations/bulk-resolve
 * @desc Bulk resolve multiple annotations
 * @access Private (authenticated users with annotation:bulk_resolve permission)
 * @body annotation_ids - Array of annotation IDs to resolve
 * @body resolution_comment - Comment for bulk resolution
 */
router.post('/bulk-resolve', 
  requirePermission('annotation:bulk_resolve'),
  setAuditInfo('annotation', 'bulk_resolve'),
  annotationController.bulkResolveAnnotations);

/**
 * @route GET /api/v1/annotations/document/:documentId
 * @desc Get annotations by document ID
 * @access Private (authenticated users with annotation:read permission)
 * @param documentId - Document ID
 * @query status - Filter by annotation status
 */
router.get('/document/:documentId', 
  requirePermission('annotation:read'),
  annotationController.getAnnotationsByDocument);

/**
 * @route GET /api/v1/annotations/:id
 * @desc Get annotation by ID
 * @access Private (authenticated users with annotation:read permission)
 * @param id - Annotation ID
 */
router.get('/:id', 
  requirePermission('annotation:read'),
  annotationController.getAnnotationById);

/**
 * @route PUT /api/v1/annotations/:id
 * @desc Update annotation
 * @access Private (authenticated users with annotation:update permission)
 * @param id - Annotation ID
 */
router.put('/:id', 
  requirePermission('annotation:update'),
  setAuditInfo('annotation', 'update'),
  annotationController.updateAnnotation);

/**
 * @route POST /api/v1/annotations/:id/resolve
 * @desc Resolve annotation
 * @access Private (authenticated users with annotation:resolve permission)
 * @param id - Annotation ID
 * @body resolution_comment - Optional comment for resolution
 */
router.post('/:id/resolve', 
  requirePermission('annotation:resolve'),
  setAuditInfo('annotation', 'resolve'),
  annotationController.resolveAnnotation);

/**
 * @route DELETE /api/v1/annotations/:id
 * @desc Delete annotation
 * @access Private (authenticated users with annotation:delete permission)
 * @param id - Annotation ID
 */
router.delete('/:id', 
  requirePermission('annotation:delete'),
  setAuditInfo('annotation', 'delete'),
  annotationController.deleteAnnotation);

export { router as annotationRoutes };