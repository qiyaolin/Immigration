import { AppDataSource } from '../config/database';
import { Case } from '../models/Case';
import { User } from '../models/User';
import { Document } from '../models/Document';
import { logger } from '../config/logging';
import { 
  ReviewSession, 
  FieldLock
} from '../types/socket';
import { Repository } from 'typeorm';

export interface OperationHistory {
  id: string;
  caseId: string;
  userId: string;
  operation: 'field_update' | 'field_lock' | 'field_unlock' | 'session_join' | 'session_leave';
  fieldName?: string;
  oldValue?: any;
  newValue?: any;
  timestamp: Date;
  metadata?: any;
}

export interface CollaborationConflict {
  id: string;
  caseId: string;
  fieldName: string;
  conflictType: 'concurrent_edit' | 'version_mismatch' | 'lock_timeout';
  participants: string[];
  serverValue: any;
  clientValues: { userId: string; value: any }[];
  detectedAt: Date;
  resolvedAt?: Date;
  resolution?: 'auto_resolved' | 'manual_resolution' | 'pending';
  resolvedBy?: string;
}

export class CollaborationService {
  private caseRepository: Repository<Case>;
  private userRepository: Repository<User>;
  private documentRepository: Repository<Document>;
  
  // In-memory storage for operation history and conflicts
  private operationHistory: Map<string, OperationHistory[]> = new Map();
  private activeConflicts: Map<string, CollaborationConflict[]> = new Map();
  private versionCache: Map<string, { fieldName: string; version: number; lastUpdate: Date }[]> = new Map();

  constructor() {
    this.caseRepository = AppDataSource.getRepository(Case);
    this.userRepository = AppDataSource.getRepository(User);
    this.documentRepository = AppDataSource.getRepository(Document);
  }

  /**
   * Validate field lock request
   */
  async validateFieldLock(
    caseId: string, 
    userId: string, 
    fieldName: string, 
    _lockType: 'edit' | 'review' = 'edit'
  ): Promise<{ success: boolean; reason?: string; existingLock?: FieldLock }> {
    try {
      // Check if user has permission to access the case
      const hasPermission = await this.verifyUserCaseAccess(userId, caseId);
      if (!hasPermission) {
        return { 
          success: false, 
          reason: 'User does not have permission to access this case' 
        };
      }

      // Check if field is already locked by another user
      const sessions = this.getActiveSessions();
      for (const session of sessions) {
        if (session.caseId === caseId) {
          const existingLock = session.lockedFields.get(fieldName);
          if (existingLock && existingLock.userId !== userId) {
            // Check if lock has expired
            if (new Date() < existingLock.expiresAt) {
              return { 
                success: false, 
                reason: 'Field is already locked by another user',
                existingLock 
              };
            }
          }
        }
      }

      return { success: true };
    } catch (error) {
      logger.error('Error validating field lock:', error);
      return { 
        success: false, 
        reason: 'Internal server error during validation' 
      };
    }
  }

  /**
   * Create field lock with expiration
   */
  createFieldLock(
    userId: string, 
    fieldName: string, 
    lockType: 'edit' | 'review' = 'edit',
    durationMinutes: number = 15
  ): FieldLock {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + (durationMinutes * 60 * 1000));

    return {
      userId,
      fieldName,
      timestamp: now,
      lockType,
      expiresAt
    };
  }

  /**
   * Detect conflicts during field updates
   */
  async detectConflicts(
    caseId: string, 
    fieldName: string, 
    newValue: any, 
    userId: string,
    clientVersion?: number
  ): Promise<CollaborationConflict | null> {
    try {
      // Get current server value and version
      const currentData = await this.getCurrentFieldData(caseId, fieldName);
      if (!currentData) {
        return null;
      }

      // Version-based conflict detection
      if (clientVersion && currentData.version > clientVersion) {
        const conflict: CollaborationConflict = {
          id: this.generateId(),
          caseId,
          fieldName,
          conflictType: 'version_mismatch',
          participants: [userId],
          serverValue: currentData.value,
          clientValues: [{ userId, value: newValue }],
          detectedAt: new Date(),
          resolution: 'pending'
        };

        this.addConflict(caseId, conflict);
        return conflict;
      }

      // Concurrent edit detection (if multiple users are editing the same field)
      const recentHistory = this.getRecentOperations(caseId, fieldName, 60000); // Last minute
      const concurrentEdits = recentHistory.filter(op => 
        op.userId !== userId && 
        op.operation === 'field_update' &&
        (new Date().getTime() - op.timestamp.getTime()) < 30000 // Last 30 seconds
      );

      if (concurrentEdits.length > 0) {
        const conflict: CollaborationConflict = {
          id: this.generateId(),
          caseId,
          fieldName,
          conflictType: 'concurrent_edit',
          participants: [userId, ...concurrentEdits.map(op => op.userId)],
          serverValue: currentData.value,
          clientValues: [
            { userId, value: newValue },
            ...concurrentEdits.map(op => ({ userId: op.userId, value: op.newValue }))
          ],
          detectedAt: new Date(),
          resolution: 'pending'
        };

        this.addConflict(caseId, conflict);
        return conflict;
      }

      return null;
    } catch (error) {
      logger.error('Error detecting conflicts:', error);
      return null;
    }
  }

  /**
   * Record operation in history
   */
  recordOperation(
    caseId: string,
    userId: string,
    operation: OperationHistory['operation'],
    data: Partial<OperationHistory>
  ): void {
    const operationRecord: OperationHistory = {
      id: this.generateId(),
      caseId,
      userId,
      operation,
      timestamp: new Date(),
      ...data
    };

    const caseHistory = this.operationHistory.get(caseId) || [];
    caseHistory.push(operationRecord);
    
    // Keep only last 1000 operations per case
    if (caseHistory.length > 1000) {
      caseHistory.splice(0, caseHistory.length - 1000);
    }
    
    this.operationHistory.set(caseId, caseHistory);

    logger.debug(`Recorded operation: ${operation} by user ${userId} for case ${caseId}`);
  }

  /**
   * Get operation history for a case
   */
  getOperationHistory(
    caseId: string, 
    limit: number = 100, 
    offset: number = 0,
    filterByField?: string,
    filterByUser?: string
  ): OperationHistory[] {
    let history = this.operationHistory.get(caseId) || [];
    
    // Apply filters
    if (filterByField) {
      history = history.filter(op => op.fieldName === filterByField);
    }
    
    if (filterByUser) {
      history = history.filter(op => op.userId === filterByUser);
    }
    
    // Sort by timestamp (newest first) and apply pagination
    return history
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
      .slice(offset, offset + limit);
  }

  /**
   * Get recent operations for conflict detection
   */
  private getRecentOperations(
    caseId: string, 
    fieldName: string, 
    timeWindowMs: number
  ): OperationHistory[] {
    const history = this.operationHistory.get(caseId) || [];
    const cutoffTime = new Date(Date.now() - timeWindowMs);
    
    return history.filter(op => 
      op.fieldName === fieldName && 
      op.timestamp > cutoffTime
    );
  }

  /**
   * Resolve conflict automatically or mark for manual resolution
   */
  async resolveConflict(
    conflictId: string, 
    resolution: 'server_wins' | 'client_wins' | 'manual_merge',
    resolvedBy: string,
    mergedValue?: any
  ): Promise<{ success: boolean; finalValue?: any; error?: string }> {
    try {
      // Find conflict across all cases
      let targetConflict: CollaborationConflict | null = null;
      let caseId: string | null = null;

      for (const [case_id, conflicts] of this.activeConflicts.entries()) {
        const conflict = conflicts.find(c => c.id === conflictId);
        if (conflict) {
          targetConflict = conflict;
          caseId = case_id;
          break;
        }
      }

      if (!targetConflict || !caseId) {
        return { success: false, error: 'Conflict not found' };
      }

      let finalValue: any;

      switch (resolution) {
        case 'server_wins':
          finalValue = targetConflict.serverValue;
          break;
        case 'client_wins': {
          // Use the most recent client value
          const latestClient = targetConflict.clientValues
            .sort((a, b) => b.userId.localeCompare(a.userId))[0];
          finalValue = latestClient.value;
          break;
        }
        case 'manual_merge':
          if (mergedValue === undefined) {
            return { success: false, error: 'Merged value required for manual resolution' };
          }
          finalValue = mergedValue;
          break;
      }

      // Update conflict status
      targetConflict.resolvedAt = new Date();
      targetConflict.resolution = resolution === 'manual_merge' ? 'manual_resolution' : 'auto_resolved';
      targetConflict.resolvedBy = resolvedBy;

      // Update field data
      await this.updateFieldData(caseId, targetConflict.fieldName, finalValue, resolvedBy);

      // Record resolution in operation history
      this.recordOperation(caseId, resolvedBy, 'field_update', {
        fieldName: targetConflict.fieldName,
        oldValue: targetConflict.serverValue,
        newValue: finalValue,
        metadata: { 
          conflictResolution: true, 
          resolutionType: resolution,
          conflictId: conflictId
        }
      });

      // Remove resolved conflict from active conflicts
      const conflicts = this.activeConflicts.get(caseId) || [];
      const updatedConflicts = conflicts.filter(c => c.id !== conflictId);
      this.activeConflicts.set(caseId, updatedConflicts);

      logger.info(`Conflict ${conflictId} resolved by ${resolvedBy} using ${resolution}`);

      return { success: true, finalValue };
    } catch (error) {
      logger.error('Error resolving conflict:', error);
      return { success: false, error: 'Internal server error during conflict resolution' };
    }
  }

  /**
   * Get active conflicts for a case
   */
  getActiveConflicts(caseId: string): CollaborationConflict[] {
    return this.activeConflicts.get(caseId) || [];
  }

  /**
   * Real-time data synchronization
   */
  async synchronizeData(
    caseId: string, 
    requestedFields?: string[]
  ): Promise<{
    success: boolean;
    data?: { [fieldName: string]: { value: any; version: number; lastUpdate: Date } };
    conflicts?: CollaborationConflict[];
    error?: string;
  }> {
    try {
      const result: { [fieldName: string]: { value: any; version: number; lastUpdate: Date } } = {};

      if (requestedFields && requestedFields.length > 0) {
        // Sync specific fields
        for (const fieldName of requestedFields) {
          const fieldData = await this.getCurrentFieldData(caseId, fieldName);
          if (fieldData) {
            result[fieldName] = fieldData;
          }
        }
      } else {
        // Sync all available fields
        const allFields = await this.getAllCaseFields(caseId);
        for (const [fieldName, fieldData] of allFields.entries()) {
          result[fieldName] = fieldData;
        }
      }

      const conflicts = this.getActiveConflicts(caseId);

      return {
        success: true,
        data: result,
        conflicts
      };
    } catch (error) {
      logger.error('Error synchronizing data:', error);
      return {
        success: false,
        error: 'Failed to synchronize data'
      };
    }
  }

  /**
   * Clean up expired locks and sessions
   */
  cleanupExpiredResources(): { locksCleared: number; conflictsExpired: number } {
    const locksCleared = 0;
    let conflictsExpired = 0;
    const now = new Date();

    try {
      // Clean up expired field locks (handled by SocketServer)
      
      // Clean up old conflicts (older than 24 hours)
      const oneDayAgo = new Date(now.getTime() - (24 * 60 * 60 * 1000));
      
      for (const [caseId, conflicts] of this.activeConflicts.entries()) {
        const activeConflicts = conflicts.filter(conflict => 
          conflict.detectedAt > oneDayAgo || conflict.resolution === 'pending'
        );
        
        conflictsExpired += conflicts.length - activeConflicts.length;
        
        if (activeConflicts.length === 0) {
          this.activeConflicts.delete(caseId);
        } else {
          this.activeConflicts.set(caseId, activeConflicts);
        }
      }

      // Clean up old operation history (keep only last 30 days)
      const thirtyDaysAgo = new Date(now.getTime() - (30 * 24 * 60 * 60 * 1000));
      
      for (const [caseId, history] of this.operationHistory.entries()) {
        const recentHistory = history.filter(op => op.timestamp > thirtyDaysAgo);
        
        if (recentHistory.length === 0) {
          this.operationHistory.delete(caseId);
        } else if (recentHistory.length < history.length) {
          this.operationHistory.set(caseId, recentHistory);
        }
      }

      logger.info(`Cleanup completed: ${locksCleared} locks cleared, ${conflictsExpired} conflicts expired`);
      
      return { locksCleared, conflictsExpired };
    } catch (error) {
      logger.error('Error during cleanup:', error);
      return { locksCleared: 0, conflictsExpired: 0 };
    }
  }

  // Private helper methods
  
  private async verifyUserCaseAccess(userId: string, caseId: string): Promise<boolean> {
    try {
      const user = await this.userRepository.findOne({ 
        where: { id: userId },
        select: ['id', 'role']
      });
      
      if (!user) return false;

      // Admin and managers have access to all cases
      if (['admin', 'manager'].includes(user.role)) {
        return true;
      }

      // Check if user is assigned to the case
      const caseEntity = await this.caseRepository.findOne({
        where: { id: caseId },
        select: ['id', 'assigned_processor', 'reviewer_processor', 'assigned_consultant']
      });

      if (!caseEntity) return false;

      return caseEntity.assigned_processor === userId ||
             caseEntity.reviewer_processor === userId ||
             caseEntity.assigned_consultant === userId;
    } catch (error) {
      logger.error('Error verifying user case access:', error);
      return false;
    }
  }

  private async getCurrentFieldData(
    caseId: string, 
    fieldName: string
  ): Promise<{ value: any; version: number; lastUpdate: Date } | null> {
    try {
      // This would typically fetch from database
      // For now, return mock data or cached data
      const caseFields = this.versionCache.get(caseId) || [];
      const fieldData = caseFields.find(f => f.fieldName === fieldName);
      
      if (fieldData) {
        return {
          value: null, // Would be fetched from database
          version: fieldData.version,
          lastUpdate: fieldData.lastUpdate
        };
      }

      // If not in cache, create initial version
      const newFieldData = {
        fieldName,
        version: 1,
        lastUpdate: new Date()
      };
      
      caseFields.push(newFieldData);
      this.versionCache.set(caseId, caseFields);

      return {
        value: null,
        version: 1,
        lastUpdate: newFieldData.lastUpdate
      };
    } catch (error) {
      logger.error('Error getting current field data:', error);
      return null;
    }
  }

  private async getAllCaseFields(
    caseId: string
  ): Promise<Map<string, { value: any; version: number; lastUpdate: Date }>> {
    const result = new Map();
    
    try {
      // This would typically fetch all case fields from database
      // For now, return cached field data
      const caseFields = this.versionCache.get(caseId) || [];
      
      for (const field of caseFields) {
        result.set(field.fieldName, {
          value: null, // Would be fetched from database
          version: field.version,
          lastUpdate: field.lastUpdate
        });
      }
      
      return result;
    } catch (error) {
      logger.error('Error getting all case fields:', error);
      return result;
    }
  }

  private async updateFieldData(
    caseId: string, 
    fieldName: string, 
    value: any, 
    userId: string
  ): Promise<void> {
    try {
      // Update version cache
      const caseFields = this.versionCache.get(caseId) || [];
      const fieldIndex = caseFields.findIndex(f => f.fieldName === fieldName);
      
      if (fieldIndex >= 0) {
        caseFields[fieldIndex].version++;
        caseFields[fieldIndex].lastUpdate = new Date();
      } else {
        caseFields.push({
          fieldName,
          version: 1,
          lastUpdate: new Date()
        });
      }
      
      this.versionCache.set(caseId, caseFields);

      // Here you would also update the actual database
      // await this.updateCaseField(caseId, fieldName, value);
      
      logger.debug(`Updated field ${fieldName} for case ${caseId} by user ${userId}`);
    } catch (error) {
      logger.error('Error updating field data:', error);
    }
  }

  private addConflict(caseId: string, conflict: CollaborationConflict): void {
    const conflicts = this.activeConflicts.get(caseId) || [];
    conflicts.push(conflict);
    this.activeConflicts.set(caseId, conflicts);

    logger.warn(`Conflict detected for case ${caseId}, field ${conflict.fieldName}: ${conflict.conflictType}`);
  }

  private generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  private socketServer: any; // Will be injected by SocketServer

  public setSocketServer(socketServer: any): void {
    this.socketServer = socketServer;
  }

  private getActiveSessions(): ReviewSession[] {
    if (!this.socketServer) {
      return [];
    }
    
    // Get sessions from SocketServer
    const sessions: ReviewSession[] = [];
    for (let i = 0; i < this.socketServer.getActiveSessionsCount(); i++) {
      // This would need to be implemented properly in SocketServer
      // For now, return empty array until we can access session data
    }
    return sessions;
  }

  // Public getters for statistics and monitoring
  
  public getStatistics(): {
    totalOperations: number;
    activeConflicts: number;
    casesWithHistory: number;
  } {
    let totalOperations = 0;
    let totalConflicts = 0;

    for (const history of this.operationHistory.values()) {
      totalOperations += history.length;
    }

    for (const conflicts of this.activeConflicts.values()) {
      totalConflicts += conflicts.length;
    }

    return {
      totalOperations,
      activeConflicts: totalConflicts,
      casesWithHistory: this.operationHistory.size
    };
  }
}

export default CollaborationService;