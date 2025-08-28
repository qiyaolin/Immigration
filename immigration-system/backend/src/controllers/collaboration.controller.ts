import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import CollaborationService from '../services/collaborationService';
import { SocketServer } from '../websocket/socketServer';
import { logger } from '../config/logging';
import { validationResult } from 'express-validator';

export class CollaborationController {
  private collaborationService: CollaborationService;
  private socketServer: SocketServer;

  constructor(socketServer: SocketServer) {
    this.collaborationService = new CollaborationService();
    this.socketServer = socketServer;
  }

  /**
   * Get operation history for a case
   * GET /api/v1/collaboration/cases/:caseId/history
   */
  public getOperationHistory = async (req: AuthRequest, res: Response): Promise<void> => {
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
      const { 
        limit = '50', 
        offset = '0', 
        fieldName, 
        userId: filterUserId 
      } = req.query;

      const history = this.collaborationService.getOperationHistory(
        caseId,
        parseInt(limit as string),
        parseInt(offset as string),
        fieldName as string,
        filterUserId as string
      );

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

      logger.info(`Operation history retrieved for case ${caseId} by user ${req.user?.id}`);
    } catch (error) {
      logger.error('Error getting operation history:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve operation history',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Get active conflicts for a case
   * GET /api/v1/collaboration/cases/:caseId/conflicts
   */
  public getActiveConflicts = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const { caseId } = req.params;

      const conflicts = this.collaborationService.getActiveConflicts(caseId);

      res.status(200).json({
        success: true,
        data: {
          caseId,
          conflicts,
          totalConflicts: conflicts.length
        }
      });

      logger.info(`Active conflicts retrieved for case ${caseId} by user ${req.user?.id}`);
    } catch (error) {
      logger.error('Error getting active conflicts:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve active conflicts',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Resolve a conflict
   * POST /api/v1/collaboration/conflicts/:conflictId/resolve
   */
  public resolveConflict = async (req: AuthRequest, res: Response): Promise<void> => {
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

      const { conflictId } = req.params;
      const { resolution, mergedValue } = req.body;
      const resolvedBy = req.user?.id;

      if (!resolvedBy) {
        res.status(401).json({
          success: false,
          message: 'User authentication required'
        });
        return;
      }

      const result = await this.collaborationService.resolveConflict(
        conflictId,
        resolution,
        resolvedBy,
        mergedValue
      );

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error || 'Failed to resolve conflict'
        });
        return;
      }

      // Notify other users about conflict resolution via WebSocket
      // Note: We would need the caseId to broadcast this properly
      // This could be improved by storing conflict-to-case mapping

      res.status(200).json({
        success: true,
        data: {
          conflictId,
          resolution,
          finalValue: result.finalValue,
          resolvedBy,
          resolvedAt: new Date()
        }
      });

      logger.info(`Conflict ${conflictId} resolved by user ${resolvedBy}`);
    } catch (error) {
      logger.error('Error resolving conflict:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to resolve conflict',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Synchronize data for a case
   * POST /api/v1/collaboration/cases/:caseId/sync
   */
  public synchronizeData = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const { caseId } = req.params;
      const { fields } = req.body;

      const syncResult = await this.collaborationService.synchronizeData(
        caseId,
        fields as string[]
      );

      if (!syncResult.success) {
        res.status(500).json({
          success: false,
          message: syncResult.error || 'Failed to synchronize data'
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: {
          caseId,
          fields: syncResult.data,
          conflicts: syncResult.conflicts,
          syncedAt: new Date()
        }
      });

      logger.info(`Data synchronized for case ${caseId} by user ${req.user?.id}`);
    } catch (error) {
      logger.error('Error synchronizing data:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to synchronize data',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Get review session information
   * GET /api/v1/collaboration/cases/:caseId/session
   */
  public getSessionInfo = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const { caseId } = req.params;

      const sessionInfo = this.socketServer.getSessionInfo(caseId);

      if (!sessionInfo) {
        res.status(404).json({
          success: false,
          message: 'No active review session found for this case'
        });
        return;
      }

      const responseData = {
        caseId,
        sessionId: `session-${caseId}`,
        status: sessionInfo.status,
        participants: {
          primary: sessionInfo.participants.primary ? {
            userId: sessionInfo.participants.primary.userId,
            role: sessionInfo.participants.primary.role,
            socketId: sessionInfo.participants.primary.socketId
          } : null,
          reviewer: sessionInfo.participants.reviewer ? {
            userId: sessionInfo.participants.reviewer.userId,
            role: sessionInfo.participants.reviewer.role,
            socketId: sessionInfo.participants.reviewer.socketId
          } : null
        },
        lockedFields: Array.from(sessionInfo.lockedFields.entries()).map(([fieldName, lock]) => ({
          fieldName,
          lockedBy: lock.userId,
          lockType: lock.lockType || 'edit',
          timestamp: lock.timestamp,
          expiresAt: lock.expiresAt || new Date(lock.timestamp.getTime() + (15 * 60 * 1000))
        })),
        lastActivity: sessionInfo.lastActivity
      };

      res.status(200).json({
        success: true,
        data: responseData
      });

      logger.info(`Session info retrieved for case ${caseId} by user ${req.user?.id}`);
    } catch (error) {
      logger.error('Error getting session info:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve session information',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Create a collaboration session
   * POST /api/v1/collaboration/cases/:caseId/session
   */
  public createSession = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const { caseId } = req.params;
      const { reviewType = 'case', documentId, formId } = req.body;
      const initiatorId = req.user?.id;

      if (!initiatorId) {
        res.status(401).json({
          success: false,
          message: 'User authentication required'
        });
        return;
      }

      // Check if session already exists
      const existingSession = this.socketServer.getSessionInfo(caseId);
      if (existingSession && existingSession.status === 'active') {
        res.status(409).json({
          success: false,
          message: 'An active review session already exists for this case'
        });
        return;
      }

      // Record session creation in operation history
      this.collaborationService.recordOperation(caseId, initiatorId, 'session_join', {
        metadata: {
          sessionType: 'created',
          reviewType,
          documentId,
          formId
        }
      });

      res.status(201).json({
        success: true,
        data: {
          caseId,
          sessionId: `session-${caseId}`,
          initiatorId,
          reviewType,
          documentId,
          formId,
          createdAt: new Date(),
          message: 'Session created successfully. Use WebSocket to join the session.'
        }
      });

      // Notify relevant users via WebSocket
      this.socketServer.broadcastToCase(caseId, 'review-session-created', {
        caseId,
        sessionId: `session-${caseId}`,
        initiatorId,
        reviewType,
        createdAt: new Date()
      });

      logger.info(`Collaboration session created for case ${caseId} by user ${initiatorId}`);
    } catch (error) {
      logger.error('Error creating collaboration session:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to create collaboration session',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * End a collaboration session
   * DELETE /api/v1/collaboration/cases/:caseId/session
   */
  public endSession = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const { caseId } = req.params;
      const { reason = 'manual' } = req.body;
      const endedBy = req.user?.id;

      if (!endedBy) {
        res.status(401).json({
          success: false,
          message: 'User authentication required'
        });
        return;
      }

      const sessionInfo = this.socketServer.getSessionInfo(caseId);
      if (!sessionInfo) {
        res.status(404).json({
          success: false,
          message: 'No active review session found for this case'
        });
        return;
      }

      // Record session end in operation history
      this.collaborationService.recordOperation(caseId, endedBy, 'session_leave', {
        metadata: {
          sessionType: 'ended',
          reason
        }
      });

      // Notify participants via WebSocket
      this.socketServer.broadcastToCase(caseId, 'review-session-ended', {
        caseId,
        endedBy,
        reason,
        endedAt: new Date()
      });

      res.status(200).json({
        success: true,
        data: {
          caseId,
          endedBy,
          reason,
          endedAt: new Date()
        }
      });

      logger.info(`Collaboration session ended for case ${caseId} by user ${endedBy}`);
    } catch (error) {
      logger.error('Error ending collaboration session:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to end collaboration session',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Get collaboration statistics
   * GET /api/v1/collaboration/statistics
   */
  public getStatistics = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const stats = this.collaborationService.getStatistics();
      const activeSessionsCount = this.socketServer.getActiveSessionsCount();

      res.status(200).json({
        success: true,
        data: {
          operations: stats.totalOperations,
          activeConflicts: stats.activeConflicts,
          casesWithHistory: stats.casesWithHistory,
          activeSessions: activeSessionsCount,
          generatedAt: new Date()
        }
      });

      logger.info(`Collaboration statistics retrieved by user ${req.user?.id}`);
    } catch (error) {
      logger.error('Error getting collaboration statistics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve collaboration statistics',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };

  /**
   * Manual cleanup of expired resources
   * POST /api/v1/collaboration/cleanup
   */
  public manualCleanup = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      const cleanupResult = this.collaborationService.cleanupExpiredResources();

      res.status(200).json({
        success: true,
        data: {
          locksCleared: cleanupResult.locksCleared,
          conflictsExpired: cleanupResult.conflictsExpired,
          cleanupAt: new Date()
        }
      });

      logger.info(`Manual cleanup performed by user ${req.user?.id}: ${cleanupResult.locksCleared} locks, ${cleanupResult.conflictsExpired} conflicts`);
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
   * Test field lock validation (for development/testing)
   * POST /api/v1/collaboration/test/field-lock
   */
  public testFieldLock = async (req: AuthRequest, res: Response): Promise<void> => {
    try {
      if (process.env.NODE_ENV === 'production') {
        res.status(404).json({
          success: false,
          message: 'Endpoint not available in production'
        });
        return;
      }

      const { caseId, fieldName, lockType = 'edit' } = req.body;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: 'User authentication required'
        });
        return;
      }

      const validation = await this.collaborationService.validateFieldLock(
        caseId,
        userId,
        fieldName,
        lockType
      );

      res.status(200).json({
        success: true,
        data: validation
      });

    } catch (error) {
      logger.error('Error testing field lock:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to test field lock',
        error: process.env.NODE_ENV === 'development' ? error : undefined
      });
    }
  };
}

export default CollaborationController;