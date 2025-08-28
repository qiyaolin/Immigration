import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import ReviewStatusService from '../services/reviewStatusService';
import { logger } from '../config/logging';
import { validationResult } from 'express-validator';

export class ReviewStatusController {
  private reviewStatusService: ReviewStatusService;

  constructor(reviewStatusService: ReviewStatusService) {
    this.reviewStatusService = reviewStatusService;
  }

  /**
   * Update review status
   * PUT /api/v1/review-status/cases/:caseId/status
   */
  public updateReviewStatus = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation error',
          errors: errors.array()
        });
        return;
      }

      const { caseId } = req.params;
      const { status, reason, reviewTaskId, documentId, metadata } = req.body;
      const updatedBy = req.user?.id;

      if (!updatedBy) {
        res.status(401).json({
          success: false,
          message: 'User authentication required'
        });
        return;
      }

      const result = await this.reviewStatusService.updateReviewStatus(
        caseId,
        status,
        updatedBy,
        {
          reason,
          reviewTaskId,
          documentId,
          metadata
        }
      );

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error || 'Failed to update status'
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: {
          caseId,
          status,
          updatedBy,
          updatedAt: new Date()
        }
      });

      logger.info(`Review status updated for case ${caseId} to ${status} by user ${updatedBy}`);
    } catch (error) {
      logger.error('Error updating review status:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to update review status',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Get review status history
   * GET /api/v1/review-status/cases/:caseId/history
   */
  public getReviewStatusHistory = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const { caseId } = req.params;
      const { limit = '50', offset = '0', statusType } = req.query;

      const history = this.reviewStatusService.getReviewStatusHistory(caseId, {
        limit: parseInt(limit as string),
        offset: parseInt(offset as string),
        statusType: statusType as 'case' | 'task' | 'document'
      });

      res.status(200).json({
        success: true,
        data: {
          caseId,
          history,
          pagination: {
            limit: parseInt(limit as string),
            offset: parseInt(offset as string),
            total: history.length
          }
        }
      });

      logger.info(`Review status history retrieved for case ${caseId} by user ${req.user?.id}`);
    } catch (error) {
      logger.error('Error getting review status history:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve review status history',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Get user notifications
   * GET /api/v1/review-status/notifications
   */
  public getUserNotifications = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({
          success: false,
          message: 'User authentication required'
        });
        return;
      }

      const { 
        unreadOnly = 'false', 
        limit = '50', 
        offset = '0', 
        type 
      } = req.query;

      const notifications = this.reviewStatusService.getUserNotifications(userId, {
        unreadOnly: unreadOnly === 'true',
        limit: parseInt(limit as string),
        offset: parseInt(offset as string),
        type: type as any
      });

      res.status(200).json({
        success: true,
        data: {
          notifications,
          unreadCount: this.reviewStatusService.getUserNotifications(userId, {
            unreadOnly: true
          }).length,
          pagination: {
            limit: parseInt(limit as string),
            offset: parseInt(offset as string),
            total: notifications.length
          }
        }
      });

      logger.info(`Notifications retrieved for user ${userId}`);
    } catch (error) {
      logger.error('Error getting user notifications:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve notifications',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Mark notification as read
   * PUT /api/v1/review-status/notifications/:notificationId/read
   */
  public markNotificationAsRead = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const { notificationId } = req.params;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: 'User authentication required'
        });
        return;
      }

      const success = this.reviewStatusService.markNotificationAsRead(userId, notificationId);

      if (!success) {
        res.status(404).json({
          success: false,
          message: 'Notification not found or already read'
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: {
          notificationId,
          readAt: new Date()
        }
      });

      logger.info(`Notification ${notificationId} marked as read by user ${userId}`);
    } catch (error) {
      logger.error('Error marking notification as read:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to mark notification as read',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Mark all notifications as read
   * PUT /api/v1/review-status/notifications/read-all
   */
  public markAllNotificationsAsRead = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: 'User authentication required'
        });
        return;
      }

      const markedCount = this.reviewStatusService.markAllNotificationsAsRead(userId);

      res.status(200).json({
        success: true,
        data: {
          markedCount,
          markedAt: new Date()
        }
      });

      logger.info(`All notifications marked as read for user ${userId}: ${markedCount} notifications`);
    } catch (error) {
      logger.error('Error marking all notifications as read:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to mark all notifications as read',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Create custom notification
   * POST /api/v1/review-status/notifications
   */
  public createNotification = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation error',
          errors: errors.array()
        });
        return;
      }

      const { 
        targetUserId, 
        type, 
        caseId, 
        title, 
        message, 
        priority = 'normal',
        actionRequired = false,
        actionUrl,
        data 
      } = req.body;

      const createdBy = req.user?.id;
      if (!createdBy) {
        res.status(401).json({
          success: false,
          message: 'User authentication required'
        });
        return;
      }

      const notificationId = await this.reviewStatusService.createNotification(
        targetUserId,
        type,
        caseId,
        title,
        message,
        {
          priority,
          actionRequired,
          actionUrl,
          data: { ...data, createdBy }
        }
      );

      res.status(201).json({
        success: true,
        data: {
          notificationId,
          targetUserId,
          type,
          caseId,
          title,
          createdAt: new Date()
        }
      });

      logger.info(`Custom notification created by user ${createdBy} for user ${targetUserId}`);
    } catch (error) {
      logger.error('Error creating notification:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to create notification',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Get deadline warnings for a case
   * GET /api/v1/review-status/cases/:caseId/deadline-warnings
   */
  public getDeadlineWarnings = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const { caseId } = req.params;

      const warnings = this.reviewStatusService.getDeadlineWarnings(caseId);

      res.status(200).json({
        success: true,
        data: {
          caseId,
          warnings,
          totalWarnings: warnings.length,
          criticalWarnings: warnings.filter(w => w.warningLevel === 'critical' || w.warningLevel === 'overdue').length
        }
      });

      logger.info(`Deadline warnings retrieved for case ${caseId} by user ${req.user?.id}`);
    } catch (error) {
      logger.error('Error getting deadline warnings:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve deadline warnings',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Get review status statistics
   * GET /api/v1/review-status/statistics
   */
  public getStatistics = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const stats = this.reviewStatusService.getStatistics();

      res.status(200).json({
        success: true,
        data: {
          ...stats,
          generatedAt: new Date()
        }
      });

      logger.info(`Review status statistics retrieved by user ${req.user?.id}`);
    } catch (error) {
      logger.error('Error getting review status statistics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve statistics',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Manual cleanup of old data
   * POST /api/v1/review-status/cleanup
   */
  public manualCleanup = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const cleanupResult = this.reviewStatusService.cleanupOldData();

      res.status(200).json({
        success: true,
        data: {
          ...cleanupResult,
          cleanupAt: new Date()
        }
      });

      logger.info(`Review status manual cleanup performed by user ${req.user?.id}: 
        ${cleanupResult.statusUpdatesCleared} status updates, 
        ${cleanupResult.notificationsCleared} notifications, 
        ${cleanupResult.warningsCleared} warnings`);
    } catch (error) {
      logger.error('Error performing manual cleanup:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to perform cleanup',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Get notification dashboard data
   * GET /api/v1/review-status/dashboard
   */
  public getDashboardData = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({
          success: false,
          message: 'User authentication required'
        });
        return;
      }

      // Get recent notifications
      const recentNotifications = this.reviewStatusService.getUserNotifications(userId, {
        limit: 10
      });

      // Get unread count
      const unreadCount = this.reviewStatusService.getUserNotifications(userId, {
        unreadOnly: true
      }).length;

      // Get notifications by type
      const notificationsByType = {
        status_change: this.reviewStatusService.getUserNotifications(userId, {
          type: 'status_change',
          limit: 5
        }).length,
        assignment: this.reviewStatusService.getUserNotifications(userId, {
          type: 'assignment',
          limit: 5
        }).length,
        deadline_warning: this.reviewStatusService.getUserNotifications(userId, {
          type: 'deadline_warning',
          limit: 5
        }).length,
        approval_required: this.reviewStatusService.getUserNotifications(userId, {
          type: 'approval_required',
          limit: 5
        }).length
      };

      // Get urgent notifications (requiring action)
      const urgentNotifications = this.reviewStatusService.getUserNotifications(userId, {
        unreadOnly: true,
        limit: 50
      }).filter(n => n.priority === 'urgent' || n.actionRequired);

      res.status(200).json({
        success: true,
        data: {
          recentNotifications,
          unreadCount,
          notificationsByType,
          urgentNotifications,
          urgentCount: urgentNotifications.length,
          generatedAt: new Date()
        }
      });

      logger.info(`Dashboard data retrieved for user ${userId}`);
    } catch (error) {
      logger.error('Error getting dashboard data:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve dashboard data',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };
}

export default ReviewStatusController;