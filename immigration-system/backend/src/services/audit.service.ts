import { Request } from 'express';
import { AppDataSource } from '../config/database';
import { QueryRunner } from 'typeorm';

export interface AuditLogEntry {
  id?: string;
  userId: string;
  userRole: string;
  action: string;
  resource: string;
  resourceId?: string;
  details?: any;
  ipAddress: string;
  userAgent?: string;
  success: boolean;
  errorMessage?: string;
  timestamp: Date;
  sessionId?: string;
}

export interface AuditLogQuery {
  userId?: string;
  action?: string;
  resource?: string;
  startDate?: Date;
  endDate?: Date;
  success?: boolean;
  limit?: number;
  offset?: number;
}

export class AuditService {
  private static auditLogs: AuditLogEntry[] = []; // 临时内存存储，生产环境会写入数据库

  /**
   * 记录敏感操作审计日志
   */
  static async logAction(
    userId: string,
    userRole: string,
    action: string,
    resource: string,
    req: Request | null,
    options: {
      resourceId?: string;
      details?: any;
      success?: boolean;
      errorMessage?: string;
      tableName?: string;
      recordId?: string;
      oldValues?: any;
      newValues?: any;
    } = {}
  ): Promise<void> {
    const logEntry: AuditLogEntry = {
      id: this.generateLogId(),
      userId,
      userRole,
      action,
      resource,
      resourceId: options.resourceId,
      details: options.details,
      ipAddress: this.getClientIP(req),
      userAgent: req?.headers['user-agent'],
      success: options.success !== false, // 默认为成功
      errorMessage: options.errorMessage,
      timestamp: new Date(),
      sessionId: this.extractSessionId(req)
    };

    // 内存存储（向后兼容）
    this.auditLogs.push(logEntry);

    // 写入数据库
    await this.persistAuditLog(logEntry, options);

    // 对于高风险操作，立即同步到外部审计系统
    if (this.isHighRiskAction(action)) {
      await this.persistImmediately(logEntry);
    }

    console.log(`[AUDIT] ${userRole} ${userId} performed ${action} on ${resource}${options.resourceId ? ` (${options.resourceId})` : ''} - ${options.success !== false ? 'SUCCESS' : 'FAILED'}`);
  }

  /**
   * 记录登录操作
   */
  static async logLogin(
    userId: string,
    userRole: string,
    req: Request,
    success: boolean,
    errorMessage?: string
  ): Promise<void> {
    await this.logAction(userId, userRole, 'LOGIN', 'auth', req, {
      success,
      errorMessage,
      details: {
        loginTime: new Date().toISOString(),
        ipAddress: this.getClientIP(req)
      }
    });
  }

  /**
   * 记录登出操作
   */
  static async logLogout(userId: string, userRole: string, req: Request): Promise<void> {
    await this.logAction(userId, userRole, 'LOGOUT', 'auth', req, {
      details: {
        logoutTime: new Date().toISOString()
      }
    });
  }

  /**
   * 记录数据访问操作
   */
  static async logDataAccess(
    userId: string,
    userRole: string,
    resource: string,
    resourceId: string,
    action: 'READ' | 'create' | 'update' | 'delete',
    req: Request,
    options: { details?: any; success?: boolean; errorMessage?: string } = {}
  ): Promise<void> {
    await this.logAction(userId, userRole, action.toUpperCase(), resource, req, {
      resourceId,
      ...options
    });
  }

  /**
   * 记录权限检查失败
   */
  static async logPermissionDenied(
    userId: string,
    userRole: string,
    action: string,
    resource: string,
    req: Request,
    requiredPermission: string
  ): Promise<void> {
    await this.logAction(userId, userRole, action, resource, req, {
      success: false,
      errorMessage: 'Permission denied',
      details: {
        requiredPermission,
        deniedAt: new Date().toISOString()
      }
    });
  }

  /**
   * 记录敏感数据查看
   */
  static async logSensitiveDataAccess(
    userId: string,
    userRole: string,
    resource: string,
    resourceId: string,
    sensitiveFields: string[],
    req: Request
  ): Promise<void> {
    await this.logAction(userId, userRole, 'VIEW_SENSITIVE', resource, req, {
      resourceId,
      details: {
        sensitiveFields,
        accessTime: new Date().toISOString()
      }
    });
  }

  /**
   * 查询审计日志
   */
  static async queryAuditLogs(query: AuditLogQuery): Promise<{
    logs: AuditLogEntry[];
    total: number;
  }> {
    let filteredLogs = [...this.auditLogs];

    // 应用过滤条件
    if (query.userId) {
      filteredLogs = filteredLogs.filter(log => log.userId === query.userId);
    }
    if (query.action) {
      filteredLogs = filteredLogs.filter(log => log.action === query.action);
    }
    if (query.resource) {
      filteredLogs = filteredLogs.filter(log => log.resource === query.resource);
    }
    if (query.startDate) {
      filteredLogs = filteredLogs.filter(log => log.timestamp >= query.startDate!);
    }
    if (query.endDate) {
      filteredLogs = filteredLogs.filter(log => log.timestamp <= query.endDate!);
    }
    if (query.success !== undefined) {
      filteredLogs = filteredLogs.filter(log => log.success === query.success);
    }

    // 排序（最新的在前）
    filteredLogs.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

    const total = filteredLogs.length;

    // 应用分页
    const offset = query.offset || 0;
    const limit = query.limit || 50;
    const logs = filteredLogs.slice(offset, offset + limit);

    return { logs, total };
  }

  /**
   * 获取用户操作统计
   */
  static async getUserActivityStats(userId: string, days: number = 7): Promise<{
    totalActions: number;
    successfulActions: number;
    failedActions: number;
    actionsByType: Record<string, number>;
    recentActivity: AuditLogEntry[];
  }> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const userLogs = this.auditLogs.filter(log => 
      log.userId === userId && log.timestamp >= startDate
    );

    const actionsByType: Record<string, number> = {};
    let successfulActions = 0;
    let failedActions = 0;

    userLogs.forEach(log => {
      if (log.success) {
        successfulActions++;
      } else {
        failedActions++;
      }

      actionsByType[log.action] = (actionsByType[log.action] || 0) + 1;
    });

    return {
      totalActions: userLogs.length,
      successfulActions,
      failedActions,
      actionsByType,
      recentActivity: userLogs.slice(0, 10) // 最近10次操作
    };
  }

  /**
   * 获取系统安全报告
   */
  static async getSecurityReport(days: number = 30): Promise<{
    totalLogs: number;
    failedAttempts: number;
    suspiciousActivities: AuditLogEntry[];
    topUsers: { userId: string; actionCount: number }[];
    riskIndicators: string[];
  }> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const recentLogs = this.auditLogs.filter(log => log.timestamp >= startDate);
    const failedAttempts = recentLogs.filter(log => !log.success);
    
    // 识别可疑活动
    const suspiciousActivities = this.identifySuspiciousActivities(recentLogs);
    
    // 统计用户活动
    const userActivity: Record<string, number> = {};
    recentLogs.forEach(log => {
      userActivity[log.userId] = (userActivity[log.userId] || 0) + 1;
    });

    const topUsers = Object.entries(userActivity)
      .map(([userId, count]) => ({ userId, actionCount: count }))
      .sort((a, b) => b.actionCount - a.actionCount)
      .slice(0, 10);

    // 风险指标
    const riskIndicators = this.analyzeRiskIndicators(recentLogs);

    return {
      totalLogs: recentLogs.length,
      failedAttempts: failedAttempts.length,
      suspiciousActivities,
      topUsers,
      riskIndicators
    };
  }

  /**
   * 生成日志ID
   */
  private static generateLogId(): string {
    return `log_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * 获取客户端IP地址
   */
  private static getClientIP(req: Request | null): string {
    if (!req) return 'test';
    return (req.headers['x-forwarded-for'] as string) || 
           (req.headers['x-real-ip'] as string) || 
           req.connection?.remoteAddress || 
           'unknown';
  }

  /**
   * 提取会话ID
   */
  private static extractSessionId(req: Request | null): string | undefined {
    if (!req) return undefined;
    return req.headers['x-session-id'] as string || undefined;
  }

  /**
   * 判断是否为高风险操作
   */
  private static isHighRiskAction(action: string): boolean {
    const highRiskActions = [
      'DELETE', 'ROLE_CHANGE', 'PERMISSION_GRANT', 
      'SYSTEM_CONFIG', 'DATA_EXPORT', 'LOGIN_FAILURE'
    ];
    return highRiskActions.includes(action.toUpperCase());
  }

  /**
   * 持久化审计日志到数据库
   */
  private static async persistAuditLog(
    logEntry: AuditLogEntry, 
    options: {
      tableName?: string;
      recordId?: string;
      oldValues?: any;
      newValues?: any;
    } = {}
  ): Promise<void> {
    try {
      const queryRunner = AppDataSource.createQueryRunner() as QueryRunner;
      await queryRunner.connect();
      
      try {
        // 插入主审计日志
        await queryRunner.query(`
          INSERT INTO audit_logs (
            user_id, user_role, action, resource, resource_id, table_name, record_id,
            old_values, new_values, details, ip_address, user_agent, success, 
            error_message, session_id, timestamp
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
        `, [
          logEntry.userId, logEntry.userRole, logEntry.action, logEntry.resource,
          logEntry.resourceId, options.tableName, options.recordId,
          options.oldValues ? JSON.stringify(options.oldValues) : null,
          options.newValues ? JSON.stringify(options.newValues) : null,
          logEntry.details ? JSON.stringify(logEntry.details) : null,
          logEntry.ipAddress, logEntry.userAgent, logEntry.success,
          logEntry.errorMessage, logEntry.sessionId, logEntry.timestamp
        ]);
        
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      console.error('Failed to persist audit log:', error);
      // 不应该因为审计日志失败而影响主要业务逻辑
    }
  }

  /**
   * 立即持久化高风险操作日志
   */
  private static async persistImmediately(logEntry: AuditLogEntry): Promise<void> {
    try {
      // 在实际应用中，这里应该发送到外部审计系统或加密存储
      console.log(`[HIGH_RISK_AUDIT] Persisting immediately: ${JSON.stringify(logEntry)}`);
      
      // 可以在这里实现：
      // 1. 发送到SIEM系统
      // 2. 写入加密的审计文件
      // 3. 通知安全团队
      // 4. 触发实时监控告警
      
    } catch (error) {
      console.error('Failed to persist high-risk audit log immediately:', error);
    }
  }

  /**
   * 识别可疑活动
   */
  private static identifySuspiciousActivities(logs: AuditLogEntry[]): AuditLogEntry[] {
    const suspicious: AuditLogEntry[] = [];

    // 检查短时间内的多次失败登录
    const failedLogins = logs.filter(log => 
      log.action === 'LOGIN' && !log.success
    );
    
    const ipFailureCount: Record<string, number> = {};
    failedLogins.forEach(log => {
      ipFailureCount[log.ipAddress] = (ipFailureCount[log.ipAddress] || 0) + 1;
    });

    // 标记超过5次失败的IP
    Object.entries(ipFailureCount).forEach(([ip, count]) => {
      if (count >= 5) {
        suspicious.push(...failedLogins.filter(log => log.ipAddress === ip));
      }
    });

    // 检查异常的权限提升操作
    const permissionChanges = logs.filter(log => 
      log.action.includes('PERMISSION') || log.action.includes('ROLE')
    );
    suspicious.push(...permissionChanges);

    return suspicious;
  }

  /**
   * 分析风险指标
   */
  private static analyzeRiskIndicators(logs: AuditLogEntry[]): string[] {
    const indicators: string[] = [];

    const failureRate = logs.filter(log => !log.success).length / logs.length;
    if (failureRate > 0.1) {
      indicators.push(`高失败率: ${(failureRate * 100).toFixed(1)}%`);
    }

    const uniqueIPs = new Set(logs.map(log => log.ipAddress));
    if (uniqueIPs.size > 100) {
      indicators.push(`异常IP数量: ${uniqueIPs.size}`);
    }

    const adminActions = logs.filter(log => log.userRole === 'admin');
    if (adminActions.length > logs.length * 0.5) {
      indicators.push('管理员操作频繁');
    }

    return indicators;
  }

  /**
   * 记录文档访问日志（简化版本）
   */
  static async logDocumentAccess(
    documentId: string,
    userId: string,
    action: 'view' | 'download' | 'upload' | 'update' | 'delete' | 'share',
    success: boolean,
    errorMessage?: string
  ): Promise<void> {
    const logEntry: AuditLogEntry = {
      id: this.generateLogId(),
      userId,
      userRole: 'unknown', // 在实际应用中应该从用户信息获取
      action: `DOCUMENT_${action.toUpperCase()}`,
      resource: 'document',
      resourceId: documentId,
      ipAddress: '127.0.0.1', // 在实际应用中应该从请求获取
      success,
      errorMessage,
      timestamp: new Date()
    };

    this.auditLogs.push(logEntry);
    console.log('Document audit log:', logEntry);
  }

  /**
   * 记录一般活动日志
   */
  static async logActivity(
    userId: string,
    action: string,
    resource: string,
    resourceId: string,
    details?: string
  ): Promise<void> {
    const logEntry: AuditLogEntry = {
      id: this.generateLogId(),
      userId,
      userRole: 'unknown',
      action,
      resource,
      resourceId,
      details,
      ipAddress: '127.0.0.1',
      success: true,
      timestamp: new Date()
    };

    this.auditLogs.push(logEntry);
  }

  /**
   * 记录表操作日志
   */
  static async logTableOperation(
    userId: string,
    tableName: string,
    operationType: 'INSERT' | 'UPDATE' | 'DELETE' | 'TRUNCATE',
    recordId: string | null,
    oldValues?: any,
    newValues?: any,
    req?: Request
  ): Promise<void> {
    try {
      const queryRunner = AppDataSource.createQueryRunner() as QueryRunner;
      await queryRunner.connect();
      
      try {
        await queryRunner.query(`
          INSERT INTO table_operation_logs (
            user_id, table_name, operation_type, record_id, 
            old_values, new_values, row_count, ip_address, user_agent, session_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        `, [
          userId, tableName, operationType, recordId,
          oldValues ? JSON.stringify(oldValues) : null,
          newValues ? JSON.stringify(newValues) : null,
          1, // row_count
          req ? this.getClientIP(req) : '127.0.0.1',
          req ? req.headers['user-agent'] : null,
          req ? this.extractSessionId(req) : null
        ]);
        
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      console.error('Failed to log table operation:', error);
    }
  }

  /**
   * 记录版本变更
   */
  static async logVersionChange(
    resourceType: string,
    resourceId: string,
    versionNumber: number,
    previousVersion: number | null,
    changeType: 'create' | 'update' | 'delete' | 'restore',
    changedBy: string,
    changeSummary: string,
    fieldChanges: any,
    snapshotData: any,
    req?: Request
  ): Promise<void> {
    try {
      const queryRunner = AppDataSource.createQueryRunner() as QueryRunner;
      await queryRunner.connect();
      
      try {
        await queryRunner.query(`
          INSERT INTO version_changes (
            resource_type, resource_id, version_number, previous_version,
            change_type, changed_by, change_summary, field_changes, 
            snapshot_data, ip_address, session_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        `, [
          resourceType, resourceId, versionNumber, previousVersion,
          changeType, changedBy, changeSummary, 
          JSON.stringify(fieldChanges), JSON.stringify(snapshotData),
          req ? this.getClientIP(req) : '127.0.0.1',
          req ? this.extractSessionId(req) : null
        ]);
        
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      console.error('Failed to log version change:', error);
    }
  }

  /**
   * 记录用户操作日志
   */
  static async logUserOperation(
    userId: string,
    operationCategory: string,
    operationName: string,
    operationDetails: any,
    contextData: any,
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
    req: Request,
    options: {
      businessImpact?: string;
      sensitiveDataAccessed?: string[];
      durationMs?: number;
      success?: boolean;
      errorCode?: string;
      errorMessage?: string;
    } = {}
  ): Promise<void> {
    try {
      const queryRunner = AppDataSource.createQueryRunner() as QueryRunner;
      await queryRunner.connect();
      
      try {
        await queryRunner.query(`
          INSERT INTO user_operation_logs (
            user_id, operation_category, operation_name, operation_details,
            context_data, risk_level, business_impact, sensitive_data_accessed,
            duration_ms, ip_address, user_agent, session_id, request_id,
            success, error_code, error_message
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
        `, [
          userId, operationCategory, operationName, JSON.stringify(operationDetails),
          JSON.stringify(contextData), riskLevel, options.businessImpact,
          options.sensitiveDataAccessed ? JSON.stringify(options.sensitiveDataAccessed) : null,
          options.durationMs, this.getClientIP(req), req.headers['user-agent'],
          this.extractSessionId(req), req.headers['x-request-id'],
          options.success !== false, options.errorCode, options.errorMessage
        ]);
        
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      console.error('Failed to log user operation:', error);
    }
  }

  /**
   * 设置审计上下文（用于数据库触发器）
   */
  static async setAuditContext(
    userId: string,
    sessionId?: string,
    ipAddress?: string
  ): Promise<void> {
    try {
      const queryRunner = AppDataSource.createQueryRunner() as QueryRunner;
      await queryRunner.connect();
      
      try {
        await queryRunner.query('SELECT set_audit_context($1, $2, $3)', [
          userId, sessionId, ipAddress
        ]);
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      console.error('Failed to set audit context:', error);
    }
  }

  /**
   * 验证审计完整性
   */
  static async verifyAuditIntegrity(
    tableName: string,
    startTime: Date,
    endTime: Date
  ): Promise<{
    isValid: boolean;
    expectedCount: number;
    actualCount: number;
    hashCheck: boolean;
    details: any;
  }> {
    try {
      const queryRunner = AppDataSource.createQueryRunner() as QueryRunner;
      await queryRunner.connect();
      
      try {
        const result = await queryRunner.query(
          'SELECT * FROM verify_audit_integrity($1, $2, $3)',
          [tableName, startTime, endTime]
        );
        
        return result[0] || {
          isValid: false,
          expectedCount: 0,
          actualCount: 0,
          hashCheck: false,
          details: { error: 'No result returned' }
        };
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      console.error('Failed to verify audit integrity:', error);
      return {
        isValid: false,
        expectedCount: 0,
        actualCount: 0,
        hashCheck: false,
        details: { error: error instanceof Error ? error.message : 'Unknown error' }
      };
    }
  }

  /**
   * 生成审计完整性报告
   */
  static async generateIntegrityReport(days: number = 7): Promise<{
    overallStatus: 'VALID' | 'WARNING' | 'CRITICAL';
    tableChecks: Array<{
      tableName: string;
      status: 'VALID' | 'INVALID' | 'WARNING';
      expectedRecords: number;
      actualRecords: number;
      discrepancy: number;
      lastCheck: Date;
    }>;
    summary: {
      totalTables: number;
      validTables: number;
      invalidTables: number;
      warningTables: number;
    };
  }> {
    try {
      const queryRunner = AppDataSource.createQueryRunner() as QueryRunner;
      await queryRunner.connect();
      
      const endTime = new Date();
      const startTime = new Date(endTime.getTime() - (days * 24 * 60 * 60 * 1000));
      
      const monitoredTables = ['users', 'cases', 'tasks', 'documents', 'customer_profiles', 'review_tasks', 'annotations'];
      const tableChecks = [];
      
      try {
        for (const tableName of monitoredTables) {
          const integrity = await this.verifyAuditIntegrity(tableName, startTime, endTime);
          
          let status: 'VALID' | 'INVALID' | 'WARNING' = 'VALID';
          if (!integrity.isValid) {
            status = integrity.expectedCount - integrity.actualCount > 10 ? 'INVALID' : 'WARNING';
          }
          
          tableChecks.push({
            tableName,
            status,
            expectedRecords: integrity.expectedCount,
            actualRecords: integrity.actualCount,
            discrepancy: integrity.expectedCount - integrity.actualCount,
            lastCheck: new Date()
          });
          
          // 记录完整性检查结果
          await queryRunner.query(`
            INSERT INTO audit_integrity_checks (
              check_type, table_name, period_start, period_end,
              record_count, consistency_status, verification_details, verified_by
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          `, [
            'record_count', tableName, startTime, endTime,
            integrity.actualCount, status, JSON.stringify(integrity.details), null
          ]);
        }
        
        const summary = {
          totalTables: tableChecks.length,
          validTables: tableChecks.filter(t => t.status === 'VALID').length,
          invalidTables: tableChecks.filter(t => t.status === 'INVALID').length,
          warningTables: tableChecks.filter(t => t.status === 'WARNING').length
        };
        
        const overallStatus = summary.invalidTables > 0 ? 'CRITICAL' : 
                            summary.warningTables > 0 ? 'WARNING' : 'VALID';
        
        return { overallStatus, tableChecks, summary };
        
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      console.error('Failed to generate integrity report:', error);
      return {
        overallStatus: 'CRITICAL',
        tableChecks: [],
        summary: { totalTables: 0, validTables: 0, invalidTables: 0, warningTables: 0 }
      };
    }
  }

  /**
   * 获取审计统计信息
   */
  static async getAuditStatistics(days: number = 30): Promise<{
    totalLogs: number;
    logsByAction: Record<string, number>;
    logsByResource: Record<string, number>;
    logsByUser: Record<string, number>;
    successRate: number;
    averageLogsPerDay: number;
    highRiskOperations: number;
    integrityStatus: 'VALID' | 'WARNING' | 'CRITICAL';
  }> {
    try {
      const queryRunner = AppDataSource.createQueryRunner() as QueryRunner;
      await queryRunner.connect();
      
      try {
        const endTime = new Date();
        const startTime = new Date(endTime.getTime() - (days * 24 * 60 * 60 * 1000));
        
        // 获取基础统计
        const totalLogsResult = await queryRunner.query(
          'SELECT COUNT(*) as total FROM audit_logs WHERE timestamp BETWEEN $1 AND $2',
          [startTime, endTime]
        );
        const totalLogs = parseInt(totalLogsResult[0].total);
        
        // 按操作类型统计
        const actionStatsResult = await queryRunner.query(`
          SELECT action, COUNT(*) as count 
          FROM audit_logs 
          WHERE timestamp BETWEEN $1 AND $2 
          GROUP BY action 
          ORDER BY count DESC
        `, [startTime, endTime]);
        
        const logsByAction = actionStatsResult.reduce((acc: any, row: any) => {
          acc[row.action] = parseInt(row.count);
          return acc;
        }, {});
        
        // 按资源类型统计
        const resourceStatsResult = await queryRunner.query(`
          SELECT resource, COUNT(*) as count 
          FROM audit_logs 
          WHERE timestamp BETWEEN $1 AND $2 
          GROUP BY resource 
          ORDER BY count DESC
        `, [startTime, endTime]);
        
        const logsByResource = resourceStatsResult.reduce((acc: any, row: any) => {
          acc[row.resource] = parseInt(row.count);
          return acc;
        }, {});
        
        // 按用户统计
        const userStatsResult = await queryRunner.query(`
          SELECT user_id, COUNT(*) as count 
          FROM audit_logs 
          WHERE timestamp BETWEEN $1 AND $2 
          GROUP BY user_id 
          ORDER BY count DESC 
          LIMIT 10
        `, [startTime, endTime]);
        
        const logsByUser = userStatsResult.reduce((acc: any, row: any) => {
          acc[row.user_id] = parseInt(row.count);
          return acc;
        }, {});
        
        // 成功率统计
        const successStatsResult = await queryRunner.query(`
          SELECT 
            COUNT(*) as total,
            SUM(CASE WHEN success THEN 1 ELSE 0 END) as success_count
          FROM audit_logs 
          WHERE timestamp BETWEEN $1 AND $2
        `, [startTime, endTime]);
        
        const successRate = totalLogs > 0 ? 
          (parseInt(successStatsResult[0].success_count) / totalLogs) * 100 : 0;
        
        // 高风险操作统计
        const highRiskResult = await queryRunner.query(`
          SELECT COUNT(*) as count 
          FROM user_operation_logs 
          WHERE created_at BETWEEN $1 AND $2 AND risk_level IN ('HIGH', 'CRITICAL')
        `, [startTime, endTime]);
        
        const highRiskOperations = parseInt(highRiskResult[0].count);
        
        // 获取完整性状态
        const integrityReport = await this.generateIntegrityReport(7);
        
        return {
          totalLogs,
          logsByAction,
          logsByResource,
          logsByUser,
          successRate: Math.round(successRate * 100) / 100,
          averageLogsPerDay: Math.round(totalLogs / days),
          highRiskOperations,
          integrityStatus: integrityReport.overallStatus
        };
        
      } finally {
        await queryRunner.release();
      }
    } catch (error) {
      console.error('Failed to get audit statistics:', error);
      return {
        totalLogs: 0,
        logsByAction: {},
        logsByResource: {},
        logsByUser: {},
        successRate: 0,
        averageLogsPerDay: 0,
        highRiskOperations: 0,
        integrityStatus: 'CRITICAL'
      };
    }
  }
}