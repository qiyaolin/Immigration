import { AppDataSource } from '../config/database';
import { Case } from '../models/Case';
import { ReviewTask } from '../models/ReviewTask';
import { Document } from '../models/Document';
import { User } from '../models/User';
import { logger } from '../config/logging';
import { Repository } from 'typeorm';
import CollaborationService from './collaborationService';

export interface ReviewStatusUpdate {
  id: string;
  caseId: string;
  reviewTaskId?: string;
  documentId?: string;
  oldStatus: string;
  newStatus: string;
  updatedBy: string;
  timestamp: Date;
  reason?: string;
  metadata?: any;
}

export interface ReviewNotification {
  id: string;
  type: 'status_change' | 'assignment' | 'deadline_warning' | 'completion' | 'conflict' | 'approval_required';
  caseId: string;
  targetUserId: string;
  title: string;
  message: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  data?: any;
  createdAt: Date;
  readAt?: Date;
  actionRequired: boolean;
  actionUrl?: string;
}

export interface DeadlineWarning {
  caseId: string;
  reviewTaskId: string;
  dueDate: Date;
  timeRemaining: number; // in milliseconds
  warningLevel: 'info' | 'warning' | 'critical' | 'overdue';
  assignedUserId: string;
}

export class ReviewStatusService {
  private caseRepository: Repository<Case>;
  private reviewTaskRepository: Repository<ReviewTask>;
  private documentRepository: Repository<Document>;
  private userRepository: Repository<User>;
  private collaborationService: CollaborationService;
  
  // In-memory storage for status updates and notifications
  private statusUpdates: Map<string, ReviewStatusUpdate[]> = new Map();
  private notifications: Map<string, ReviewNotification[]> = new Map();
  private deadlineWarnings: Map<string, DeadlineWarning[]> = new Map();

  constructor(collaborationService: CollaborationService) {
    this.caseRepository = AppDataSource.getRepository(Case);
    this.reviewTaskRepository = AppDataSource.getRepository(ReviewTask);
    this.documentRepository = AppDataSource.getRepository(Document);
    this.userRepository = AppDataSource.getRepository(User);
    this.collaborationService = collaborationService;

    // Set up periodic deadline monitoring
    this.startDeadlineMonitoring();
  }

  /**
   * Update review status and create notifications
   */
  async updateReviewStatus(
    caseId: string,
    newStatus: string,
    updatedBy: string,
    options: {
      reviewTaskId?: string;
      documentId?: string;
      reason?: string;
      metadata?: any;
    } = {}
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const { reviewTaskId, documentId, reason, metadata } = options;

      // Get current status
      let currentEntity: Case | ReviewTask | Document | null = null;
      let oldStatus = '';

      if (reviewTaskId) {
        currentEntity = await this.reviewTaskRepository.findOne({
          where: { id: reviewTaskId },
          relations: ['case', 'assignedTo', 'createdBy']
        });
        oldStatus = currentEntity?.status || '';
      } else if (documentId) {
        currentEntity = await this.documentRepository.findOne({
          where: { id: documentId },
          relations: ['case']
        });
        oldStatus = currentEntity?.status || '';
      } else {
        currentEntity = await this.caseRepository.findOne({
          where: { id: caseId },
          relations: ['assignedProcessor', 'reviewerProcessor', 'assignedConsultant']
        });
        oldStatus = currentEntity?.status || '';
      }

      if (!currentEntity) {
        return { success: false, error: 'Entity not found' };
      }

      // Validate status transition
      const isValidTransition = await this.validateStatusTransition(
        currentEntity,
        oldStatus,
        newStatus,
        updatedBy
      );

      if (!isValidTransition.valid) {
        return { success: false, error: isValidTransition.reason };
      }

      // Update entity status
      await this.updateEntityStatus(currentEntity, newStatus, updatedBy);

      // Create status update record
      const statusUpdate: ReviewStatusUpdate = {
        id: this.generateId(),
        caseId,
        reviewTaskId,
        documentId,
        oldStatus,
        newStatus,
        updatedBy,
        timestamp: new Date(),
        reason,
        metadata
      };

      this.recordStatusUpdate(caseId, statusUpdate);

      // Create notifications for relevant users
      await this.createStatusChangeNotifications(statusUpdate, currentEntity);

      // Record in collaboration service
      this.collaborationService.recordOperation(caseId, updatedBy, 'field_update', {
        fieldName: 'status',
        oldValue: oldStatus,
        newValue: newStatus,
        metadata: { reason, reviewTaskId, documentId }
      });

      logger.info(`Status updated for case ${caseId}: ${oldStatus} → ${newStatus} by ${updatedBy}`);

      return { success: true };
    } catch (error) {
      logger.error('Error updating review status:', error);
      return { success: false, error: 'Internal server error' };
    }
  }

  /**
   * Get review status history for a case
   */
  getReviewStatusHistory(
    caseId: string,
    options: {
      limit?: number;
      offset?: number;
      statusType?: 'case' | 'task' | 'document';
    } = {}
  ): ReviewStatusUpdate[] {
    const { limit = 50, offset = 0, statusType } = options;
    let updates = this.statusUpdates.get(caseId) || [];

    // Filter by status type if specified
    if (statusType) {
      updates = updates.filter(update => {
        if (statusType === 'case') return !update.reviewTaskId && !update.documentId;
        if (statusType === 'task') return !!update.reviewTaskId;
        if (statusType === 'document') return !!update.documentId;
        return true;
      });
    }

    return updates
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
      .slice(offset, offset + limit);
  }

  /**
   * Create notification for user
   */
  async createNotification(
    targetUserId: string,
    type: ReviewNotification['type'],
    caseId: string,
    title: string,
    message: string,
    options: {
      priority?: ReviewNotification['priority'];
      data?: any;
      actionRequired?: boolean;
      actionUrl?: string;
    } = {}
  ): Promise<string> {
    const {
      priority = 'normal',
      data,
      actionRequired = false,
      actionUrl
    } = options;

    const notification: ReviewNotification = {
      id: this.generateId(),
      type,
      caseId,
      targetUserId,
      title,
      message,
      priority,
      data,
      createdAt: new Date(),
      actionRequired,
      actionUrl
    };

    // Store notification
    const userNotifications = this.notifications.get(targetUserId) || [];
    userNotifications.push(notification);
    
    // Keep only last 1000 notifications per user
    if (userNotifications.length > 1000) {
      userNotifications.splice(0, userNotifications.length - 1000);
    }
    
    this.notifications.set(targetUserId, userNotifications);

    logger.info(`Notification created for user ${targetUserId}: ${title}`);

    return notification.id;
  }

  /**
   * Get notifications for user
   */
  getUserNotifications(
    userId: string,
    options: {
      unreadOnly?: boolean;
      limit?: number;
      offset?: number;
      type?: ReviewNotification['type'];
    } = {}
  ): ReviewNotification[] {
    const { unreadOnly = false, limit = 50, offset = 0, type } = options;
    let notifications = this.notifications.get(userId) || [];

    // Apply filters
    if (unreadOnly) {
      notifications = notifications.filter(n => !n.readAt);
    }

    if (type) {
      notifications = notifications.filter(n => n.type === type);
    }

    return notifications
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(offset, offset + limit);
  }

  /**
   * Mark notification as read
   */
  markNotificationAsRead(userId: string, notificationId: string): boolean {
    const notifications = this.notifications.get(userId) || [];
    const notification = notifications.find(n => n.id === notificationId);

    if (notification && !notification.readAt) {
      notification.readAt = new Date();
      return true;
    }

    return false;
  }

  /**
   * Mark all notifications as read for user
   */
  markAllNotificationsAsRead(userId: string): number {
    const notifications = this.notifications.get(userId) || [];
    let markedCount = 0;

    notifications.forEach(notification => {
      if (!notification.readAt) {
        notification.readAt = new Date();
        markedCount++;
      }
    });

    return markedCount;
  }

  /**
   * Monitor deadlines and create warnings
   */
  private startDeadlineMonitoring(): void {
    // Check for approaching deadlines every 5 minutes
    setInterval(async () => {
      await this.checkDeadlines();
    }, 5 * 60 * 1000);

    logger.info('Deadline monitoring started');
  }

  private async checkDeadlines(): Promise<void> {
    try {
      // Get active review tasks with deadlines
      const activeTasks = await this.reviewTaskRepository
        .createQueryBuilder('task')
        .leftJoinAndSelect('task.assignedTo', 'user')
        .where('task.status IN (:...statuses)', { statuses: ['pending', 'in_progress'] })
        .andWhere('task.due_date IS NOT NULL')
        .andWhere('task.due_date > NOW()')
        .getMany();

      const now = new Date();

      for (const task of activeTasks) {
        if (!task.due_date || !task.assigned_to) continue;

        const timeRemaining = task.due_date.getTime() - now.getTime();
        const hoursRemaining = timeRemaining / (1000 * 60 * 60);

        let warningLevel: DeadlineWarning['warningLevel'];
        
        if (timeRemaining <= 0) {
          warningLevel = 'overdue';
        } else if (hoursRemaining <= 2) {
          warningLevel = 'critical';
        } else if (hoursRemaining <= 24) {
          warningLevel = 'warning';
        } else if (hoursRemaining <= 72) {
          warningLevel = 'info';
        } else {
          continue; // No warning needed yet
        }

        // Check if we already sent this warning level
        const existingWarnings = this.deadlineWarnings.get(task.case_id) || [];
        const existingWarning = existingWarnings.find(w => 
          w.reviewTaskId === task.id && w.warningLevel === warningLevel
        );

        if (!existingWarning) {
          await this.createDeadlineWarning(task, warningLevel, timeRemaining);
        }
      }
    } catch (error) {
      logger.error('Error checking deadlines:', error);
    }
  }

  private async createDeadlineWarning(
    task: ReviewTask,
    warningLevel: DeadlineWarning['warningLevel'],
    timeRemaining: number
  ): Promise<void> {
    const warning: DeadlineWarning = {
      caseId: task.case_id,
      reviewTaskId: task.id,
      dueDate: task.due_date!,
      timeRemaining,
      warningLevel,
      assignedUserId: task.assigned_to
    };

    // Store warning
    const caseWarnings = this.deadlineWarnings.get(task.case_id) || [];
    caseWarnings.push(warning);
    this.deadlineWarnings.set(task.case_id, caseWarnings);

    // Create notification
    const priorityMap = {
      'info': 'normal' as const,
      'warning': 'high' as const,
      'critical': 'urgent' as const,
      'overdue': 'urgent' as const
    };

    let title: string;
    let message: string;

    if (warningLevel === 'overdue') {
      title = `Task Overdue: ${task.task_type}`;
      message = `Review task "${task.task_type}" is overdue and requires immediate attention.`;
    } else {
      const hoursRemaining = Math.floor(timeRemaining / (1000 * 60 * 60));
      title = `Deadline Approaching: ${task.task_type}`;
      message = `Review task "${task.task_type}" is due in ${hoursRemaining} hours.`;
    }

    await this.createNotification(
      task.assigned_to,
      'deadline_warning',
      task.case_id,
      title,
      message,
      {
        priority: priorityMap[warningLevel],
        actionRequired: warningLevel === 'critical' || warningLevel === 'overdue',
        actionUrl: `/cases/${task.case_id}/tasks/${task.id}`,
        data: {
          reviewTaskId: task.id,
          dueDate: task.due_date,
          warningLevel,
          timeRemaining
        }
      }
    );

    logger.warn(`Deadline warning created for task ${task.id}: ${warningLevel}`);
  }

  private async validateStatusTransition(
    entity: Case | ReviewTask | Document,
    oldStatus: string,
    newStatus: string,
    updatedBy: string
  ): Promise<{ valid: boolean; reason?: string }> {
    // Implement business rules for status transitions
    // This is a simplified version - real implementation would be more complex
    
    if (oldStatus === newStatus) {
      return { valid: false, reason: 'Status is already set to this value' };
    }

    // Check user permissions for status changes
    const user = await this.userRepository.findOne({ where: { id: updatedBy } });
    if (!user) {
      return { valid: false, reason: 'User not found' };
    }

    // Admin and managers can change any status
    if (['admin', 'manager'].includes(user.role)) {
      return { valid: true };
    }

    // Additional business logic would go here based on entity type and user role
    
    return { valid: true };
  }

  private async updateEntityStatus(
    entity: Case | ReviewTask | Document,
    newStatus: string,
    _updatedBy: string
  ): Promise<void> {
    (entity as any).status = newStatus;
    entity.updated_at = new Date();

    if (entity instanceof Case) {
      await this.caseRepository.save(entity);
    } else if (entity instanceof ReviewTask) {
      await this.reviewTaskRepository.save(entity);
    } else if (entity instanceof Document) {
      await this.documentRepository.save(entity);
    }
  }

  private recordStatusUpdate(caseId: string, statusUpdate: ReviewStatusUpdate): void {
    const caseUpdates = this.statusUpdates.get(caseId) || [];
    caseUpdates.push(statusUpdate);

    // Keep only last 500 updates per case
    if (caseUpdates.length > 500) {
      caseUpdates.splice(0, caseUpdates.length - 500);
    }

    this.statusUpdates.set(caseId, caseUpdates);
  }

  private async createStatusChangeNotifications(
    statusUpdate: ReviewStatusUpdate,
    entity: Case | ReviewTask | Document
  ): Promise<void> {
    const relevantUsers: string[] = [];

    // Determine who should be notified based on entity type
    if (entity instanceof Case) {
      if (entity.assigned_processor) relevantUsers.push(entity.assigned_processor);
      if (entity.reviewer_processor) relevantUsers.push(entity.reviewer_processor);
      if (entity.assigned_consultant) relevantUsers.push(entity.assigned_consultant);
    } else if (entity instanceof ReviewTask) {
      if (entity.assigned_to) relevantUsers.push(entity.assigned_to);
      if (entity.assigned_by) relevantUsers.push(entity.assigned_by);
    } else if (entity instanceof Document) {
      if (entity.uploaded_by) relevantUsers.push(entity.uploaded_by);
      // Get case-related users
      const caseEntity = await this.caseRepository.findOne({
        where: { id: entity.case_id },
        select: ['assigned_processor', 'reviewer_processor', 'assigned_consultant']
      });
      if (caseEntity?.assigned_processor) relevantUsers.push(caseEntity.assigned_processor);
      if (caseEntity?.reviewer_processor) relevantUsers.push(caseEntity.reviewer_processor);
    }

    // Remove duplicates and the user who made the change
    const uniqueUsers = [...new Set(relevantUsers)].filter(userId => userId !== statusUpdate.updatedBy);

    // Create notifications
    for (const userId of uniqueUsers) {
      const entityType = entity instanceof Case ? 'Case' :
                        entity instanceof ReviewTask ? 'Review Task' : 'Document';

      await this.createNotification(
        userId,
        'status_change',
        statusUpdate.caseId,
        `${entityType} Status Changed`,
        `${entityType} status changed from "${statusUpdate.oldStatus}" to "${statusUpdate.newStatus}"`,
        {
          priority: 'normal',
          data: {
            statusUpdate,
            entityType: entityType.toLowerCase().replace(' ', '_')
          }
        }
      );
    }
  }

  private generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  // Public methods for external services

  public getDeadlineWarnings(caseId: string): DeadlineWarning[] {
    return this.deadlineWarnings.get(caseId) || [];
  }

  public getStatistics(): {
    totalStatusUpdates: number;
    totalNotifications: number;
    unreadNotifications: number;
    activeWarnings: number;
  } {
    let totalUpdates = 0;
    let totalNotifications = 0;
    let unreadNotifications = 0;
    let activeWarnings = 0;

    for (const updates of this.statusUpdates.values()) {
      totalUpdates += updates.length;
    }

    for (const notifications of this.notifications.values()) {
      totalNotifications += notifications.length;
      unreadNotifications += notifications.filter(n => !n.readAt).length;
    }

    for (const warnings of this.deadlineWarnings.values()) {
      activeWarnings += warnings.filter(w => 
        w.warningLevel !== 'info' && w.timeRemaining > 0
      ).length;
    }

    return {
      totalStatusUpdates: totalUpdates,
      totalNotifications,
      unreadNotifications,
      activeWarnings
    };
  }

  public cleanupOldData(): { 
    statusUpdatesCleared: number; 
    notificationsCleared: number; 
    warningsCleared: number 
  } {
    let statusUpdatesCleared = 0;
    let notificationsCleared = 0;
    let warningsCleared = 0;

    const thirtyDaysAgo = new Date(Date.now() - (30 * 24 * 60 * 60 * 1000));

    // Clean old status updates
    for (const [caseId, updates] of this.statusUpdates.entries()) {
      const recentUpdates = updates.filter(update => update.timestamp > thirtyDaysAgo);
      statusUpdatesCleared += updates.length - recentUpdates.length;
      
      if (recentUpdates.length === 0) {
        this.statusUpdates.delete(caseId);
      } else {
        this.statusUpdates.set(caseId, recentUpdates);
      }
    }

    // Clean old notifications (keep read notifications for 7 days, unread for 30 days)
    const sevenDaysAgo = new Date(Date.now() - (7 * 24 * 60 * 60 * 1000));

    for (const [userId, notifications] of this.notifications.entries()) {
      const recentNotifications = notifications.filter(notification => 
        notification.readAt ? notification.readAt > sevenDaysAgo : notification.createdAt > thirtyDaysAgo
      );
      notificationsCleared += notifications.length - recentNotifications.length;
      
      if (recentNotifications.length === 0) {
        this.notifications.delete(userId);
      } else {
        this.notifications.set(userId, recentNotifications);
      }
    }

    // Clean old warnings (keep for 7 days)
    for (const [caseId, warnings] of this.deadlineWarnings.entries()) {
      const recentWarnings = warnings.filter(warning => {
        const warningAge = Date.now() - warning.dueDate.getTime();
        return warningAge < (7 * 24 * 60 * 60 * 1000);
      });
      warningsCleared += warnings.length - recentWarnings.length;
      
      if (recentWarnings.length === 0) {
        this.deadlineWarnings.delete(caseId);
      } else {
        this.deadlineWarnings.set(caseId, recentWarnings);
      }
    }

    return { statusUpdatesCleared, notificationsCleared, warningsCleared };
  }
}

export default ReviewStatusService;