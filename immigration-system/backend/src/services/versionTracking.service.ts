import { Request } from 'express';
import { AuditService } from './audit.service';

/**
 * 版本跟踪服务
 * 为所有需要版本控制的实体提供统一的版本跟踪功能
 */
export class VersionTrackingService {
  /**
   * 记录实体创建版本
   */
  static async trackCreation(
    resourceType: string,
    resourceId: string,
    createdBy: string,
    newData: any,
    req?: Request
  ): Promise<void> {
    const versionNumber = 1;
    
    await AuditService.logVersionChange(
      resourceType,
      resourceId,
      versionNumber,
      null, // 没有前一个版本
      'create',
      createdBy,
      `创建${resourceType}，初始版本`,
      {
        action: 'create',
        fieldsCreated: Object.keys(newData),
        totalFields: Object.keys(newData).length
      },
      newData,
      req
    );
  }

  /**
   * 记录实体更新版本
   */
  static async trackUpdate(
    resourceType: string,
    resourceId: string,
    updatedBy: string,
    oldData: any,
    newData: any,
    req?: Request
  ): Promise<void> {
    // 计算版本号（通常从数据库查询当前最高版本）
    const versionNumber = await this.getNextVersion(resourceType, resourceId);
    const previousVersion = versionNumber - 1;
    
    // 计算字段变更
    const fieldChanges = this.calculateFieldChanges(oldData, newData);
    const changeSummary = this.generateChangeSummary(fieldChanges);
    
    await AuditService.logVersionChange(
      resourceType,
      resourceId,
      versionNumber,
      previousVersion,
      'update',
      updatedBy,
      changeSummary,
      fieldChanges,
      {
        previousData: oldData,
        currentData: newData,
        timestamp: new Date()
      },
      req
    );
  }

  /**
   * 记录实体删除版本
   */
  static async trackDeletion(
    resourceType: string,
    resourceId: string,
    deletedBy: string,
    deletedData: any,
    req?: Request
  ): Promise<void> {
    const versionNumber = await this.getNextVersion(resourceType, resourceId);
    const previousVersion = versionNumber - 1;
    
    await AuditService.logVersionChange(
      resourceType,
      resourceId,
      versionNumber,
      previousVersion,
      'delete',
      deletedBy,
      `删除${resourceType}，保存最终快照`,
      {
        action: 'delete',
        fieldsDeleted: Object.keys(deletedData),
        deletionReason: 'user_initiated'
      },
      deletedData,
      req
    );
  }

  /**
   * 记录实体恢复版本
   */
  static async trackRestore(
    resourceType: string,
    resourceId: string,
    restoredBy: string,
    restoredData: any,
    restoreFromVersion: number,
    req?: Request
  ): Promise<void> {
    const versionNumber = await this.getNextVersion(resourceType, resourceId);
    
    await AuditService.logVersionChange(
      resourceType,
      resourceId,
      versionNumber,
      restoreFromVersion,
      'restore',
      restoredBy,
      `从版本${restoreFromVersion}恢复${resourceType}`,
      {
        action: 'restore',
        sourceVersion: restoreFromVersion,
        fieldsRestored: Object.keys(restoredData)
      },
      restoredData,
      req
    );
  }

  /**
   * 批量跟踪表格操作
   */
  static async trackTableOperations(
    tableName: string,
    operations: Array<{
      operationType: 'INSERT' | 'UPDATE' | 'DELETE';
      recordId: string;
      userId: string;
      oldData?: any;
      newData?: any;
    }>,
    req?: Request
  ): Promise<void> {
    for (const operation of operations) {
      await AuditService.logTableOperation(
        operation.userId,
        tableName,
        operation.operationType,
        operation.recordId,
        operation.oldData,
        operation.newData,
        req
      );

      // 同时记录版本变更
      if (operation.operationType === 'INSERT') {
        await this.trackCreation(
          tableName.slice(0, -1), // 移除表名的复数形式，如 'cases' -> 'case'
          operation.recordId,
          operation.userId,
          operation.newData,
          req
        );
      } else if (operation.operationType === 'UPDATE') {
        await this.trackUpdate(
          tableName.slice(0, -1),
          operation.recordId,
          operation.userId,
          operation.oldData,
          operation.newData,
          req
        );
      } else if (operation.operationType === 'DELETE') {
        await this.trackDeletion(
          tableName.slice(0, -1),
          operation.recordId,
          operation.userId,
          operation.oldData,
          req
        );
      }
    }
  }

  /**
   * 获取实体的版本历史
   */
  static async getVersionHistory(
    resourceType: string,
    resourceId: string
  ): Promise<Array<{
    version: number;
    changeType: string;
    changedBy: string;
    changeDate: Date;
    changeSummary: string;
    fieldChanges: any;
  }>> {
    try {
      const queryRunner = require('../config/database').AppDataSource.createQueryRunner();
      await queryRunner.connect();
      
      try {
        const versions = await queryRunner.query(`
          SELECT 
            version_number as version,
            change_type as "changeType",
            changed_by as "changedBy", 
            created_at as "changeDate",
            change_summary as "changeSummary",
            field_changes as "fieldChanges"
          FROM version_changes 
          WHERE resource_type = $1 AND resource_id = $2 
          ORDER BY version_number DESC
        `, [resourceType, resourceId]);
        
        return versions.map((v: any) => ({
          version: v.version,
          changeType: v.changeType,
          changedBy: v.changedBy,
          changeDate: v.changeDate,
          changeSummary: v.changeSummary,
          fieldChanges: v.fieldChanges
        }));
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      console.error('Failed to get version history:', error);
      return [];
    }
  }

  /**
   * 获取实体的特定版本快照
   */
  static async getVersionSnapshot(
    resourceType: string,
    resourceId: string,
    version: number
  ): Promise<any> {
    try {
      const queryRunner = require('../config/database').AppDataSource.createQueryRunner();
      await queryRunner.connect();
      
      try {
        const snapshot = await queryRunner.query(`
          SELECT snapshot_data
          FROM version_changes 
          WHERE resource_type = $1 AND resource_id = $2 AND version_number = $3
        `, [resourceType, resourceId, version]);
        
        return snapshot[0]?.snapshot_data || null;
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      console.error('Failed to get version snapshot:', error);
      return null;
    }
  }

  /**
   * 比较两个版本的差异
   */
  static async compareVersions(
    resourceType: string,
    resourceId: string,
    fromVersion: number,
    toVersion: number
  ): Promise<{
    fromSnapshot: any;
    toSnapshot: any;
    differences: any;
    summary: string;
  }> {
    const fromSnapshot = await this.getVersionSnapshot(resourceType, resourceId, fromVersion);
    const toSnapshot = await this.getVersionSnapshot(resourceType, resourceId, toVersion);
    
    const differences = this.calculateFieldChanges(fromSnapshot, toSnapshot);
    const summary = this.generateChangeSummary(differences);
    
    return {
      fromSnapshot,
      toSnapshot,
      differences,
      summary
    };
  }

  /**
   * 获取下一个版本号
   */
  private static async getNextVersion(resourceType: string, resourceId: string): Promise<number> {
    try {
      const queryRunner = require('../config/database').AppDataSource.createQueryRunner();
      await queryRunner.connect();
      
      try {
        const result = await queryRunner.query(`
          SELECT COALESCE(MAX(version_number), 0) + 1 as next_version
          FROM version_changes 
          WHERE resource_type = $1 AND resource_id = $2
        `, [resourceType, resourceId]);
        
        return result[0]?.next_version || 1;
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      console.error('Failed to get next version:', error);
      return 1;
    }
  }

  /**
   * 计算字段变更
   */
  private static calculateFieldChanges(oldData: any, newData: any): any {
    const changes: any = {
      added: {},
      modified: {},
      removed: {}
    };

    // 检查新增和修改的字段
    for (const key in newData) {
      if (!(key in oldData)) {
        changes.added[key] = newData[key];
      } else if (JSON.stringify(oldData[key]) !== JSON.stringify(newData[key])) {
        changes.modified[key] = {
          from: oldData[key],
          to: newData[key]
        };
      }
    }

    // 检查删除的字段
    for (const key in oldData) {
      if (!(key in newData)) {
        changes.removed[key] = oldData[key];
      }
    }

    return changes;
  }

  /**
   * 生成变更摘要
   */
  private static generateChangeSummary(fieldChanges: any): string {
    const parts: string[] = [];
    
    const addedCount = Object.keys(fieldChanges.added || {}).length;
    const modifiedCount = Object.keys(fieldChanges.modified || {}).length;
    const removedCount = Object.keys(fieldChanges.removed || {}).length;
    
    if (addedCount > 0) {
      parts.push(`新增${addedCount}个字段`);
    }
    
    if (modifiedCount > 0) {
      parts.push(`修改${modifiedCount}个字段`);
    }
    
    if (removedCount > 0) {
      parts.push(`删除${removedCount}个字段`);
    }
    
    if (parts.length === 0) {
      return '无变更';
    }
    
    return parts.join('，');
  }

  /**
   * 验证版本完整性
   */
  static async verifyVersionIntegrity(
    resourceType: string,
    resourceId?: string
  ): Promise<{
    isValid: boolean;
    issues: string[];
    totalVersions: number;
    missingVersions: number[];
  }> {
    try {
      const queryRunner = require('../config/database').AppDataSource.createQueryRunner();
      await queryRunner.connect();
      
      try {
        let whereClause = 'WHERE resource_type = $1';
        const queryParams = [resourceType];
        
        if (resourceId) {
          whereClause += ' AND resource_id = $2';
          queryParams.push(resourceId);
        }
        
        const versions = await queryRunner.query(`
          SELECT resource_id, version_number
          FROM version_changes 
          ${whereClause}
          ORDER BY resource_id, version_number
        `, queryParams);
        
        const issues: string[] = [];
        const missingVersions: number[] = [];
        let totalVersions = 0;
        
        // 按资源ID分组检查版本连续性
        const resourceVersions: Record<string, number[]> = {};
        
        for (const version of versions) {
          if (!resourceVersions[version.resource_id]) {
            resourceVersions[version.resource_id] = [];
          }
          resourceVersions[version.resource_id].push(version.version_number);
          totalVersions++;
        }
        
        for (const [resId, versionNumbers] of Object.entries(resourceVersions)) {
          versionNumbers.sort((a, b) => a - b);
          
          // 检查版本号连续性
          for (let i = 1; i <= Math.max(...versionNumbers); i++) {
            if (!versionNumbers.includes(i)) {
              missingVersions.push(i);
              issues.push(`资源${resId}缺少版本${i}`);
            }
          }
          
          // 检查是否从版本1开始
          if (versionNumbers[0] !== 1) {
            issues.push(`资源${resId}的版本不是从1开始`);
          }
        }
        
        return {
          isValid: issues.length === 0,
          issues,
          totalVersions,
          missingVersions
        };
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      console.error('Failed to verify version integrity:', error);
      return {
        isValid: false,
        issues: [`版本完整性检查失败: ${error.message}`],
        totalVersions: 0,
        missingVersions: []
      };
    }
  }
}