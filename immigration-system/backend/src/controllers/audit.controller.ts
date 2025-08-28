import { Request, Response } from 'express';
import { AuditService } from '../services/audit.service';
import { VersionTrackingService } from '../services/versionTracking.service';
import { AppDataSource } from '../config/database';

/**
 * 审计日志控制器
 * 提供审计日志查询、完整性验证和统计信息的API接口
 */
export class AuditController {
  /**
   * 查询审计日志
   * GET /api/audit/logs
   */
  static async getAuditLogs(req: Request, res: Response): Promise<void> {
    try {
      const {
        userId,
        action,
        resource,
        startDate,
        endDate,
        success,
        page = 1,
        limit = 50
      } = req.query;

      const query = {
        userId: userId as string,
        action: action as string,
        resource: resource as string,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        success: success !== undefined ? success === 'true' : undefined,
        offset: (parseInt(page as string) - 1) * parseInt(limit as string),
        limit: parseInt(limit as string)
      };

      const result = await AuditService.queryAuditLogs(query);
      
      res.json({
        success: true,
        data: result.logs,
        pagination: {
          page: parseInt(page as string),
          limit: parseInt(limit as string),
          total: result.total,
          pages: Math.ceil(result.total / parseInt(limit as string))
        }
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({
        success: false,
        message: '查询审计日志失败',
        error: errorMessage
      });
    }
  }

  /**
   * 获取用户活动统计
   * GET /api/audit/user-activity/:userId
   */
  static async getUserActivity(req: Request, res: Response): Promise<void> {
    try {
      const { userId } = req.params;
      const { days = 7 } = req.query;

      const stats = await AuditService.getUserActivityStats(
        userId,
        parseInt(days as string)
      );

      res.json({
        success: true,
        data: stats
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({
        success: false,
        message: '获取用户活动统计失败',
        error: errorMessage
      });
    }
  }

  /**
   * 获取安全报告
   * GET /api/audit/security-report
   */
  static async getSecurityReport(req: Request, res: Response): Promise<void> {
    try {
      const { days = 30 } = req.query;

      const report = await AuditService.getSecurityReport(
        parseInt(days as string)
      );

      res.json({
        success: true,
        data: report
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({
        success: false,
        message: '获取安全报告失败',
        error: errorMessage
      });
    }
  }

  /**
   * 验证审计完整性
   * POST /api/audit/verify-integrity
   */
  static async verifyIntegrity(req: Request, res: Response): Promise<void> {
    try {
      const { tableName, startTime, endTime } = req.body;

      if (!tableName || !startTime || !endTime) {
        res.status(400).json({
          success: false,
          message: '缺少必需参数：tableName, startTime, endTime'
        });
        return;
      }

      const result = await AuditService.verifyAuditIntegrity(
        tableName,
        new Date(startTime),
        new Date(endTime)
      );

      res.json({
        success: true,
        data: result
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: '验证审计完整性失败',
        error: (error instanceof Error ? error.message : "Unknown error")
      });
    }
  }

  /**
   * 生成完整性报告
   * GET /api/audit/integrity-report
   */
  static async generateIntegrityReport(req: Request, res: Response): Promise<void> {
    try {
      const { days = 7 } = req.query;

      const report = await AuditService.generateIntegrityReport(
        parseInt(days as string)
      );

      res.json({
        success: true,
        data: report
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: '生成完整性报告失败',
        error: (error instanceof Error ? error.message : "Unknown error")
      });
    }
  }

  /**
   * 获取审计统计信息
   * GET /api/audit/statistics
   */
  static async getStatistics(req: Request, res: Response): Promise<void> {
    try {
      const { days = 30 } = req.query;

      const stats = await AuditService.getAuditStatistics(
        parseInt(days as string)
      );

      res.json({
        success: true,
        data: stats
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: '获取审计统计信息失败',
        error: (error instanceof Error ? error.message : "Unknown error")
      });
    }
  }

  /**
   * 获取版本历史
   * GET /api/audit/versions/:resourceType/:resourceId
   */
  static async getVersionHistory(req: Request, res: Response): Promise<void> {
    try {
      const { resourceType, resourceId } = req.params;

      const versions = await VersionTrackingService.getVersionHistory(
        resourceType,
        resourceId
      );

      res.json({
        success: true,
        data: versions
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: '获取版本历史失败',
        error: (error instanceof Error ? error.message : "Unknown error")
      });
    }
  }

  /**
   * 获取版本快照
   * GET /api/audit/versions/:resourceType/:resourceId/:version
   */
  static async getVersionSnapshot(req: Request, res: Response): Promise<void> {
    try {
      const { resourceType, resourceId, version } = req.params;

      const snapshot = await VersionTrackingService.getVersionSnapshot(
        resourceType,
        resourceId,
        parseInt(version)
      );

      if (!snapshot) {
        res.status(404).json({
          success: false,
          message: '未找到指定版本的快照'
        });
        return;
      }

      res.json({
        success: true,
        data: snapshot
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: '获取版本快照失败',
        error: (error instanceof Error ? error.message : "Unknown error")
      });
    }
  }

  /**
   * 比较版本差异
   * POST /api/audit/versions/compare
   */
  static async compareVersions(req: Request, res: Response): Promise<void> {
    try {
      const { resourceType, resourceId, fromVersion, toVersion } = req.body;

      if (!resourceType || !resourceId || fromVersion === undefined || toVersion === undefined) {
        res.status(400).json({
          success: false,
          message: '缺少必需参数：resourceType, resourceId, fromVersion, toVersion'
        });
        return;
      }

      const comparison = await VersionTrackingService.compareVersions(
        resourceType,
        resourceId,
        parseInt(fromVersion),
        parseInt(toVersion)
      );

      res.json({
        success: true,
        data: comparison
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: '比较版本差异失败',
        error: (error instanceof Error ? error.message : "Unknown error")
      });
    }
  }

  /**
   * 验证版本完整性
   * POST /api/audit/versions/verify-integrity
   */
  static async verifyVersionIntegrity(req: Request, res: Response): Promise<void> {
    try {
      const { resourceType, resourceId } = req.body;

      if (!resourceType) {
        res.status(400).json({
          success: false,
          message: '缺少必需参数：resourceType'
        });
        return;
      }

      const result = await VersionTrackingService.verifyVersionIntegrity(
        resourceType,
        resourceId
      );

      res.json({
        success: true,
        data: result
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: '验证版本完整性失败',
        error: (error instanceof Error ? error.message : "Unknown error")
      });
    }
  }

  /**
   * 获取表操作日志
   * GET /api/audit/table-operations
   */
  static async getTableOperations(req: Request, res: Response): Promise<void> {
    try {
      const {
        tableName,
        operationType,
        userId,
        startDate,
        endDate,
        page = 1,
        limit = 50
      } = req.query;

      // 构建查询条件
      const whereConditions = [];
      const queryParams = [];
      let paramIndex = 1;

      if (tableName) {
        whereConditions.push(`table_name = $${paramIndex++}`);
        queryParams.push(tableName);
      }

      if (operationType) {
        whereConditions.push(`operation_type = $${paramIndex++}`);
        queryParams.push(operationType);
      }

      if (userId) {
        whereConditions.push(`user_id = $${paramIndex++}`);
        queryParams.push(userId);
      }

      if (startDate) {
        whereConditions.push(`timestamp >= $${paramIndex++}`);
        queryParams.push(new Date(startDate as string));
      }

      if (endDate) {
        whereConditions.push(`timestamp <= $${paramIndex++}`);
        queryParams.push(new Date(endDate as string));
      }

      const whereClause = whereConditions.length > 0 ? 
        `WHERE ${whereConditions.join(' AND ')}` : '';

      // 查询总数
      const countQuery = `SELECT COUNT(*) as total FROM table_operation_logs ${whereClause}`;
      const countResult = await AppDataSource.query(countQuery, queryParams) as [{ total: string }];

      // 查询数据
      const offset = (parseInt(page as string) - 1) * parseInt(limit as string);
      const dataQuery = `
        SELECT * FROM table_operation_logs 
        ${whereClause} 
        ORDER BY timestamp DESC 
        LIMIT $${paramIndex++} OFFSET $${paramIndex++}
      `;
      
      queryParams.push(parseInt(limit as string), offset);
      const dataResult = await AppDataSource.query(dataQuery, queryParams) as any[];

      res.json({
        success: true,
        data: dataResult,
        pagination: {
          page: parseInt(page as string),
          limit: parseInt(limit as string),
          total: parseInt(countResult[0].total),
          pages: Math.ceil(parseInt(countResult[0].total) / parseInt(limit as string))
        }
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: '获取表操作日志失败',
        error: (error instanceof Error ? error.message : "Unknown error")
      });
    }
  }

  /**
   * 获取用户操作日志
   * GET /api/audit/user-operations
   */
  static async getUserOperations(req: Request, res: Response): Promise<void> {
    try {
      const {
        userId,
        operationCategory,
        riskLevel,
        success,
        startDate,
        endDate,
        page = 1,
        limit = 50
      } = req.query;

      // 构建查询条件
      const whereConditions = [];
      const queryParams = [];
      let paramIndex = 1;

      if (userId) {
        whereConditions.push(`user_id = $${paramIndex++}`);
        queryParams.push(userId);
      }

      if (operationCategory) {
        whereConditions.push(`operation_category = $${paramIndex++}`);
        queryParams.push(operationCategory);
      }

      if (riskLevel) {
        whereConditions.push(`risk_level = $${paramIndex++}`);
        queryParams.push(riskLevel);
      }

      if (success !== undefined) {
        whereConditions.push(`success = $${paramIndex++}`);
        queryParams.push(success === 'true');
      }

      if (startDate) {
        whereConditions.push(`created_at >= $${paramIndex++}`);
        queryParams.push(new Date(startDate as string));
      }

      if (endDate) {
        whereConditions.push(`created_at <= $${paramIndex++}`);
        queryParams.push(new Date(endDate as string));
      }

      const whereClause = whereConditions.length > 0 ? 
        `WHERE ${whereConditions.join(' AND ')}` : '';

      // 查询总数
      const countQuery = `SELECT COUNT(*) as total FROM user_operation_logs ${whereClause}`;
      const countResult = await AppDataSource.query(countQuery, queryParams) as [{ total: string }];

      // 查询数据
      const offset = (parseInt(page as string) - 1) * parseInt(limit as string);
      const dataQuery = `
        SELECT * FROM user_operation_logs 
        ${whereClause} 
        ORDER BY created_at DESC 
        LIMIT $${paramIndex++} OFFSET $${paramIndex++}
      `;
      
      queryParams.push(parseInt(limit as string), offset);
      const dataResult = await AppDataSource.query(dataQuery, queryParams) as any[];

      res.json({
        success: true,
        data: dataResult,
        pagination: {
          page: parseInt(page as string),
          limit: parseInt(limit as string),
          total: parseInt(countResult[0].total),
          pages: Math.ceil(parseInt(countResult[0].total) / parseInt(limit as string))
        }
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: '获取用户操作日志失败',
        error: (error instanceof Error ? error.message : "Unknown error")
      });
    }
  }
}