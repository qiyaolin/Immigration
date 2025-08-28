import { Router } from 'express';
import { body, param, query } from 'express-validator';
import CollaborationController from '../controllers/collaboration.controller';
import { authMiddleware } from '../middlewares/auth';
import { roleMiddleware } from '../middlewares/auth';
import { auditMiddleware } from '../middlewares/audit';
import { createRateLimit } from '../middlewares/rateLimit';
import { SocketServer } from '../websocket/socketServer';

const router = Router();

// Initialize collaboration routes factory
export const createCollaborationRoutes = (socketServer: SocketServer): Router => {
  const collaborationController = new CollaborationController(socketServer);

  // Apply common middlewares
  router.use(authMiddleware);
  router.use(auditMiddleware);

  // Rate limiting for collaboration endpoints
  const collaborationRateLimit = createRateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    maxRequests: 30, // 30 requests per minute
    message: 'Too many collaboration requests, please try again later'
  });

  // Apply rate limiting to all routes
  router.use(collaborationRateLimit);

  /**
   * @route GET /api/v1/collaboration/cases/:caseId/history
   * @desc Get operation history for a case
   * @access Private (document_processor, manager, admin, consultant)
   */
  router.get(
    '/cases/:caseId/history',
    [
      param('caseId').isUUID().withMessage('Invalid case ID format'),
      query('limit').optional().isInt({ min: 1, max: 200 }).withMessage('Limit must be between 1 and 200'),
      query('offset').optional().isInt({ min: 0 }).withMessage('Offset must be 0 or greater'),
      query('fieldName').optional().isString().isLength({ min: 1, max: 100 }).withMessage('Field name must be 1-100 characters'),
      query('userId').optional().isUUID().withMessage('Invalid user ID format')
    ],
    roleMiddleware('document_processor', 'manager', 'admin', 'consultant'),
    collaborationController.getOperationHistory
  );

  /**
   * @route GET /api/v1/collaboration/cases/:caseId/conflicts
   * @desc Get active conflicts for a case
   * @access Private (document_processor, manager, admin)
   */
  router.get(
    '/cases/:caseId/conflicts',
    [
      param('caseId').isUUID().withMessage('Invalid case ID format')
    ],
    roleMiddleware('document_processor', 'manager', 'admin'),
    collaborationController.getActiveConflicts
  );

  /**
   * @route POST /api/v1/collaboration/conflicts/:conflictId/resolve
   * @desc Resolve a collaboration conflict
   * @access Private (document_processor, manager, admin)
   */
  router.post(
    '/conflicts/:conflictId/resolve',
    [
      param('conflictId').isString().isLength({ min: 1 }).withMessage('Invalid conflict ID'),
      body('resolution')
        .isIn(['server_wins', 'client_wins', 'manual_merge'])
        .withMessage('Resolution must be one of: server_wins, client_wins, manual_merge'),
      body('mergedValue')
        .optional()
        .custom((value, { req }) => {
          if (req.body.resolution === 'manual_merge' && value === undefined) {
            throw new Error('Merged value is required for manual merge resolution');
          }
          return true;
        })
    ],
    roleMiddleware('document_processor', 'manager', 'admin'),
    collaborationController.resolveConflict
  );

  /**
   * @route POST /api/v1/collaboration/cases/:caseId/sync
   * @desc Synchronize data for a case
   * @access Private (document_processor, manager, admin, consultant)
   */
  router.post(
    '/cases/:caseId/sync',
    [
      param('caseId').isUUID().withMessage('Invalid case ID format'),
      body('fields')
        .optional()
        .isArray()
        .withMessage('Fields must be an array')
        .custom((fields) => {
          if (Array.isArray(fields)) {
            for (const field of fields) {
              if (typeof field !== 'string' || field.length === 0) {
                throw new Error('Each field must be a non-empty string');
              }
            }
          }
          return true;
        })
    ],
    roleMiddleware('document_processor', 'manager', 'admin', 'consultant'),
    collaborationController.synchronizeData
  );

  /**
   * @route GET /api/v1/collaboration/cases/:caseId/session
   * @desc Get review session information
   * @access Private (document_processor, manager, admin, consultant)
   */
  router.get(
    '/cases/:caseId/session',
    [
      param('caseId').isUUID().withMessage('Invalid case ID format')
    ],
    roleMiddleware('document_processor', 'manager', 'admin', 'consultant'),
    collaborationController.getSessionInfo
  );

  /**
   * @route POST /api/v1/collaboration/cases/:caseId/session
   * @desc Create a collaboration session
   * @access Private (document_processor, manager, admin, consultant)
   */
  router.post(
    '/cases/:caseId/session',
    [
      param('caseId').isUUID().withMessage('Invalid case ID format'),
      body('reviewType')
        .optional()
        .isIn(['document', 'form', 'case'])
        .withMessage('Review type must be one of: document, form, case'),
      body('documentId')
        .optional()
        .isUUID()
        .withMessage('Invalid document ID format'),
      body('formId')
        .optional()
        .isUUID()
        .withMessage('Invalid form ID format')
    ],
    roleMiddleware('document_processor', 'manager', 'admin', 'consultant'),
    collaborationController.createSession
  );

  /**
   * @route DELETE /api/v1/collaboration/cases/:caseId/session
   * @desc End a collaboration session
   * @access Private (document_processor, manager, admin, consultant)
   */
  router.delete(
    '/cases/:caseId/session',
    [
      param('caseId').isUUID().withMessage('Invalid case ID format'),
      body('reason')
        .optional()
        .isIn(['manual', 'timeout', 'error', 'completed'])
        .withMessage('Reason must be one of: manual, timeout, error, completed')
    ],
    roleMiddleware('document_processor', 'manager', 'admin', 'consultant'),
    collaborationController.endSession
  );

  /**
   * @route GET /api/v1/collaboration/statistics
   * @desc Get collaboration statistics
   * @access Private (manager, admin)
   */
  router.get(
    '/statistics',
    roleMiddleware('manager', 'admin'),
    collaborationController.getStatistics
  );

  /**
   * @route POST /api/v1/collaboration/cleanup
   * @desc Manual cleanup of expired resources
   * @access Private (admin)
   */
  router.post(
    '/cleanup',
    roleMiddleware('admin'),
    collaborationController.manualCleanup
  );

  // Development/Testing endpoints (only available in non-production environments)
  if (process.env.NODE_ENV !== 'production') {
    /**
     * @route POST /api/v1/collaboration/test/field-lock
     * @desc Test field lock validation (development only)
     * @access Private (document_processor, manager, admin)
     */
    router.post(
      '/test/field-lock',
      [
        body('caseId').isUUID().withMessage('Invalid case ID format'),
        body('fieldName').isString().isLength({ min: 1, max: 100 }).withMessage('Field name must be 1-100 characters'),
        body('lockType')
          .optional()
          .isIn(['edit', 'review'])
          .withMessage('Lock type must be either edit or review')
      ],
      roleMiddleware('document_processor', 'manager', 'admin'),
      collaborationController.testFieldLock
    );
  }

  return router;
};

// Export for backward compatibility and testing
export { router as collaborationRoutes };