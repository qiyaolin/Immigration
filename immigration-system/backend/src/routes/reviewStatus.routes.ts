import { Router } from 'express';
import { body, param, query } from 'express-validator';
import ReviewStatusController from '../controllers/reviewStatus.controller';
import { authMiddleware, roleMiddleware } from '../middlewares/auth';
import { auditMiddleware } from '../middlewares/audit';
import { createRateLimit } from '../middlewares/rateLimit';
import ReviewStatusService from '../services/reviewStatusService';
import CollaborationService from '../services/collaborationService';

const router = Router();

// Initialize services and controller
const collaborationService = new CollaborationService();
const reviewStatusService = new ReviewStatusService(collaborationService);
const reviewStatusController = new ReviewStatusController(reviewStatusService);

// Apply common middlewares
router.use(authMiddleware);
router.use(auditMiddleware);

// Rate limiting for review status endpoints
const reviewStatusRateLimit = createRateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  maxRequests: 60, // 60 requests per minute
  message: 'Too many review status requests, please try again later'
});

router.use(reviewStatusRateLimit);

/**
 * @route PUT /api/v1/review-status/cases/:caseId/status
 * @desc Update review status for a case
 * @access Private (document_processor, manager, admin, consultant)
 */
router.put(
  '/cases/:caseId/status',
  [
    param('caseId').isUUID().withMessage('Invalid case ID format'),
    body('status')
      .isString()
      .isLength({ min: 1, max: 50 })
      .withMessage('Status must be 1-50 characters'),
    body('reason')
      .optional()
      .isString()
      .isLength({ max: 500 })
      .withMessage('Reason must be 500 characters or less'),
    body('reviewTaskId')
      .optional()
      .isUUID()
      .withMessage('Invalid review task ID format'),
    body('documentId')
      .optional()
      .isUUID()
      .withMessage('Invalid document ID format'),
    body('metadata')
      .optional()
      .isObject()
      .withMessage('Metadata must be a valid object')
  ],
  roleMiddleware('document_processor', 'manager', 'admin', 'consultant'),
  reviewStatusController.updateReviewStatus
);

/**
 * @route GET /api/v1/review-status/cases/:caseId/history
 * @desc Get review status history for a case
 * @access Private (document_processor, manager, admin, consultant)
 */
router.get(
  '/cases/:caseId/history',
  [
    param('caseId').isUUID().withMessage('Invalid case ID format'),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 200 })
      .withMessage('Limit must be between 1 and 200'),
    query('offset')
      .optional()
      .isInt({ min: 0 })
      .withMessage('Offset must be 0 or greater'),
    query('statusType')
      .optional()
      .isIn(['case', 'task', 'document'])
      .withMessage('Status type must be one of: case, task, document')
  ],
  roleMiddleware('document_processor', 'manager', 'admin', 'consultant'),
  reviewStatusController.getReviewStatusHistory
);

/**
 * @route GET /api/v1/review-status/notifications
 * @desc Get notifications for the authenticated user
 * @access Private (All authenticated users)
 */
router.get(
  '/notifications',
  [
    query('unreadOnly')
      .optional()
      .isBoolean()
      .withMessage('unreadOnly must be a boolean'),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('Limit must be between 1 and 100'),
    query('offset')
      .optional()
      .isInt({ min: 0 })
      .withMessage('Offset must be 0 or greater'),
    query('type')
      .optional()
      .isIn(['status_change', 'assignment', 'deadline_warning', 'completion', 'conflict', 'approval_required'])
      .withMessage('Invalid notification type')
  ],
  reviewStatusController.getUserNotifications
);

/**
 * @route PUT /api/v1/review-status/notifications/:notificationId/read
 * @desc Mark a notification as read
 * @access Private (All authenticated users)
 */
router.put(
  '/notifications/:notificationId/read',
  [
    param('notificationId').isString().isLength({ min: 1 }).withMessage('Invalid notification ID')
  ],
  reviewStatusController.markNotificationAsRead
);

/**
 * @route PUT /api/v1/review-status/notifications/read-all
 * @desc Mark all notifications as read for the authenticated user
 * @access Private (All authenticated users)
 */
router.put(
  '/notifications/read-all',
  reviewStatusController.markAllNotificationsAsRead
);

/**
 * @route POST /api/v1/review-status/notifications
 * @desc Create a custom notification
 * @access Private (manager, admin, consultant)
 */
router.post(
  '/notifications',
  [
    body('targetUserId').isUUID().withMessage('Invalid target user ID format'),
    body('type')
      .isIn(['status_change', 'assignment', 'deadline_warning', 'completion', 'conflict', 'approval_required'])
      .withMessage('Invalid notification type'),
    body('caseId').isUUID().withMessage('Invalid case ID format'),
    body('title')
      .isString()
      .isLength({ min: 1, max: 200 })
      .withMessage('Title must be 1-200 characters'),
    body('message')
      .isString()
      .isLength({ min: 1, max: 1000 })
      .withMessage('Message must be 1-1000 characters'),
    body('priority')
      .optional()
      .isIn(['low', 'normal', 'high', 'urgent'])
      .withMessage('Priority must be one of: low, normal, high, urgent'),
    body('actionRequired')
      .optional()
      .isBoolean()
      .withMessage('actionRequired must be a boolean'),
    body('actionUrl')
      .optional()
      .isString()
      .isLength({ max: 500 })
      .withMessage('Action URL must be 500 characters or less'),
    body('data')
      .optional()
      .isObject()
      .withMessage('Data must be a valid object')
  ],
  roleMiddleware('manager', 'admin', 'consultant'),
  reviewStatusController.createNotification
);

/**
 * @route GET /api/v1/review-status/cases/:caseId/deadline-warnings
 * @desc Get deadline warnings for a case
 * @access Private (document_processor, manager, admin, consultant)
 */
router.get(
  '/cases/:caseId/deadline-warnings',
  [
    param('caseId').isUUID().withMessage('Invalid case ID format')
  ],
  roleMiddleware('document_processor', 'manager', 'admin', 'consultant'),
  reviewStatusController.getDeadlineWarnings
);

/**
 * @route GET /api/v1/review-status/dashboard
 * @desc Get notification dashboard data for the authenticated user
 * @access Private (All authenticated users)
 */
router.get(
  '/dashboard',
  reviewStatusController.getDashboardData
);

/**
 * @route GET /api/v1/review-status/statistics
 * @desc Get review status and notification statistics
 * @access Private (manager, admin)
 */
router.get(
  '/statistics',
  roleMiddleware('manager', 'admin'),
  reviewStatusController.getStatistics
);

/**
 * @route POST /api/v1/review-status/cleanup
 * @desc Manual cleanup of old review status data
 * @access Private (admin)
 */
router.post(
  '/cleanup',
  roleMiddleware('admin'),
  reviewStatusController.manualCleanup
);

export { reviewStatusService, collaborationService };
export { router as reviewStatusRoutes };