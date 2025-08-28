import request from 'supertest';
import { AppDataSource } from '../config/database';
import { mockDataFactory } from '../services/mockDataFactory';
import { AuditService } from '../services/audit.service';
import { VersionTrackingService } from '../services/versionTracking.service';

// Mock Express app for testing
const express = require('express');
const app = express();
app.use(express.json());

// Import routes
import auditRoutes from '../routes/audit.routes';
app.use('/api/v1/audit', auditRoutes);

describe('审计系统集成测试', () => {
  let testUser: any;
  let authToken: string;
  let queryRunner: any;

  beforeAll(async () => {
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }
    queryRunner = AppDataSource.createQueryRunner();
    await queryRunner.connect();

    // 生成测试用户数据
    testUser = mockDataFactory.generateUser('audit-integration-test');
    
    // Mock authentication token
    authToken = 'mock-jwt-token';
  });

  afterAll(async () => {
    if (queryRunner) {
      await queryRunner.release();
    }
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });

  beforeEach(async () => {
    // 清理测试数据
    await queryRunner.query('DELETE FROM audit_logs WHERE user_id = $1', [testUser.id]);
    await queryRunner.query('DELETE FROM table_operation_logs WHERE user_id = $1', [testUser.id]);
    await queryRunner.query('DELETE FROM version_changes WHERE changed_by = $1', [testUser.id]);
    await queryRunner.query('DELETE FROM user_operation_logs WHERE user_id = $1', [testUser.id]);
    await queryRunner.query('DELETE FROM audit_integrity_checks');
  });

  describe('审计日志记录和查询', () => {
    test('应该能够记录和查询API操作审计日志', async () => {
      const mockRequest = {
        headers: { 'user-agent': 'test-client' },
        ip: '127.0.0.1',
        sessionID: 'test-session-123'
      } as any;

      // 记录一些审计日志
      await AuditService.logAction(
        testUser.id,
        testUser.role,
        'CREATE',
        'case',
        mockRequest,
        { resourceId: 'test-case-123', success: true }
      );

      await AuditService.logAction(
        testUser.id,
        testUser.role,
        'UPDATE',
        'case',
        mockRequest,
        { resourceId: 'test-case-123', success: true }
      );

      // 验证记录是否正确保存
      const result = await queryRunner.query(
        'SELECT COUNT(*) as count FROM audit_logs WHERE user_id = $1',
        [testUser.id]
      );

      expect(parseInt(result[0].count)).toBe(2);
    });

    test('应该能够记录表操作日志', async () => {
      // 记录表操作
      await AuditService.logTableOperation(
        testUser.id,
        'cases',
        'INSERT',
        'test-case-456',
        null,
        { case_type: 'work_permit', status: 'pending' }
      );

      await AuditService.logTableOperation(
        testUser.id,
        'cases',
        'UPDATE',
        'test-case-456',
        { status: 'pending' },
        { status: 'in_progress' }
      );

      // 验证表操作日志
      const operations = await queryRunner.query(
        'SELECT * FROM table_operation_logs WHERE user_id = $1 ORDER BY timestamp',
        [testUser.id]
      );

      expect(operations).toHaveLength(2);
      expect(operations[0].operation_type).toBe('INSERT');
      expect(operations[0].new_values).toBeDefined();
      expect(operations[1].operation_type).toBe('UPDATE');
      expect(operations[1].old_values).toBeDefined();
      expect(operations[1].new_values).toBeDefined();
    });
  });

  describe('版本跟踪功能', () => {
    test('应该能够跟踪实体版本变更', async () => {
      const entityId = 'test-entity-789';
      const initialData = { name: 'Test Entity', status: 'active' };
      const updatedData = { name: 'Updated Entity', status: 'active', description: 'New description' };

      // 跟踪创建
      await VersionTrackingService.trackCreation('test_entity', entityId, testUser.id, initialData);

      // 跟踪更新
      await VersionTrackingService.trackUpdate('test_entity', entityId, testUser.id, initialData, updatedData);

      // 获取版本历史
      const versions = await VersionTrackingService.getVersionHistory('test_entity', entityId);

      expect(versions).toHaveLength(2);
      expect(versions[0].version).toBe(2); // 最新版本在前
      expect(versions[0].changeType).toBe('update');
      expect(versions[1].version).toBe(1);
      expect(versions[1].changeType).toBe('create');

      // 获取版本快照
      const v1Snapshot = await VersionTrackingService.getVersionSnapshot('test_entity', entityId, 1);
      const v2Snapshot = await VersionTrackingService.getVersionSnapshot('test_entity', entityId, 2);

      expect(v1Snapshot).toEqual(initialData);
      expect(v2Snapshot.currentData).toEqual(updatedData);

      // 比较版本差异
      const comparison = await VersionTrackingService.compareVersions('test_entity', entityId, 1, 2);
      
      expect(comparison.differences.modified.name).toEqual({
        from: 'Test Entity',
        to: 'Updated Entity'
      });
      expect(comparison.differences.added.description).toBe('New description');
    });

    test('应该能够验证版本完整性', async () => {
      const entityId = 'test-entity-integrity';
      const data1 = { version: 1 };
      const data2 = { version: 2 };

      // 创建完整的版本序列
      await VersionTrackingService.trackCreation('test_entity', entityId, testUser.id, data1);
      await VersionTrackingService.trackUpdate('test_entity', entityId, testUser.id, data1, data2);

      const integrity = await VersionTrackingService.verifyVersionIntegrity('test_entity', entityId);

      expect(integrity.isValid).toBe(true);
      expect(integrity.issues).toHaveLength(0);
      expect(integrity.totalVersions).toBe(2);
    });
  });

  describe('用户操作日志', () => {
    test('应该能够记录用户操作', async () => {
      const mockRequest = {
        headers: { 'user-agent': 'test-browser' },
        ip: '192.168.1.100'
      } as any;

      await AuditService.logUserOperation(
        testUser.id,
        'data_access',
        'view_sensitive_data',
        { resourceId: 'case-123', action: 'view' },
        { feature: 'case_details', source: 'web_ui' },
        'MEDIUM',
        mockRequest,
        {
          durationMs: 250,
          success: true,
          sensitiveDataAccessed: ['passport_number', 'personal_info']
        }
      );

      const operations = await queryRunner.query(
        'SELECT * FROM user_operation_logs WHERE user_id = $1',
        [testUser.id]
      );

      expect(operations).toHaveLength(1);
      expect(operations[0].operation_category).toBe('data_access');
      expect(operations[0].risk_level).toBe('MEDIUM');
      expect(operations[0].duration_ms).toBe(250);
      expect(operations[0].sensitive_data_accessed).toContain('passport_number');
    });
  });

  describe('完整性验证', () => {
    test('应该能够验证审计完整性', async () => {
      const startTime = new Date();

      // 记录一些操作
      await AuditService.logTableOperation(testUser.id, 'cases', 'INSERT', 'case-001');
      await AuditService.logTableOperation(testUser.id, 'cases', 'UPDATE', 'case-001');

      const endTime = new Date();

      // 验证完整性
      const integrity = await AuditService.verifyAuditIntegrity('cases', startTime, endTime);

      expect(integrity).toBeDefined();
      expect(typeof integrity.isValid).toBe('boolean');
      expect(typeof integrity.expectedCount).toBe('number');
      expect(typeof integrity.actualCount).toBe('number');
      expect(integrity.details).toBeDefined();
    });

    test('应该能够生成完整性报告', async () => {
      // 记录一些测试数据
      await AuditService.logTableOperation(testUser.id, 'cases', 'INSERT', 'case-report-test');
      await AuditService.logTableOperation(testUser.id, 'documents', 'INSERT', 'doc-report-test');

      const report = await AuditService.generateIntegrityReport(1);

      expect(report.overallStatus).toBeOneOf(['VALID', 'WARNING', 'CRITICAL']);
      expect(Array.isArray(report.tableChecks)).toBe(true);
      expect(report.summary.totalTables).toBeGreaterThan(0);

      // 验证包含监控的表
      const tableNames = report.tableChecks.map(check => check.tableName);
      expect(tableNames).toContain('cases');
      expect(tableNames).toContain('users');
      expect(tableNames).toContain('documents');
    });

    test('应该能够获取审计统计信息', async () => {
      const mockRequest = { headers: {}, ip: '127.0.0.1' } as any;

      // 创建各种类型的审计记录
      await AuditService.logAction(testUser.id, testUser.role, 'CREATE', 'case', mockRequest, { success: true });
      await AuditService.logAction(testUser.id, testUser.role, 'READ', 'document', mockRequest, { success: true });
      await AuditService.logAction(testUser.id, testUser.role, 'UPDATE', 'case', mockRequest, { success: false });

      // 记录高风险操作
      await AuditService.logUserOperation(
        testUser.id,
        'system_config',
        'critical_operation',
        {},
        {},
        'CRITICAL',
        mockRequest,
        { success: true }
      );

      const stats = await AuditService.getAuditStatistics(30);

      expect(stats.totalLogs).toBeGreaterThanOrEqual(3);
      expect(Object.keys(stats.logsByAction).length).toBeGreaterThan(0);
      expect(Object.keys(stats.logsByResource).length).toBeGreaterThan(0);
      expect(Object.keys(stats.logsByUser).length).toBeGreaterThan(0);
      expect(stats.successRate).toBeGreaterThanOrEqual(0);
      expect(stats.successRate).toBeLessThanOrEqual(100);
      expect(stats.highRiskOperations).toBeGreaterThanOrEqual(1);
      expect(stats.integrityStatus).toBeOneOf(['VALID', 'WARNING', 'CRITICAL']);
    });
  });

  describe('错误处理', () => {
    test('应该能够处理无效的版本查询', async () => {
      const nonExistentId = 'non-existent-entity-123';

      const versions = await VersionTrackingService.getVersionHistory('test_entity', nonExistentId);
      expect(versions).toHaveLength(0);

      const snapshot = await VersionTrackingService.getVersionSnapshot('test_entity', nonExistentId, 1);
      expect(snapshot).toBeNull();

      const comparison = await VersionTrackingService.compareVersions('test_entity', nonExistentId, 1, 2);
      expect(comparison.fromSnapshot).toBeNull();
      expect(comparison.toSnapshot).toBeNull();
    });

    test('应该能够处理数据库连接错误', async () => {
      // 暂时关闭数据库连接以模拟错误
      if (queryRunner && queryRunner.isReleased === false) {
        await queryRunner.release();
      }

      // 尝试操作应该不会抛出异常
      await expect(AuditService.logTableOperation(
        testUser.id,
        'test_table',
        'INSERT',
        'test-id'
      )).resolves.not.toThrow();

      // 重新连接数据库
      queryRunner = AppDataSource.createQueryRunner();
      await queryRunner.connect();
    });
  });

  describe('批量操作测试', () => {
    test('应该能够处理批量审计记录', async () => {
      const operations = [];
      const batchSize = 50;

      // 准备批量操作
      for (let i = 0; i < batchSize; i++) {
        operations.push({
          operationType: 'UPDATE' as const,
          recordId: `batch-test-${i}`,
          userId: testUser.id,
          oldData: { status: 'old' },
          newData: { status: 'new', index: i }
        });
      }

      const startTime = Date.now();

      // 执行批量跟踪
      await VersionTrackingService.trackTableOperations('test_entities', operations);

      const endTime = Date.now();
      const duration = endTime - startTime;

      // 验证性能（批量操作应该在合理时间内完成）
      expect(duration).toBeLessThan(5000); // 5秒内完成

      // 验证记录数量
      const result = await queryRunner.query(
        'SELECT COUNT(*) as count FROM table_operation_logs WHERE user_id = $1 AND record_id LIKE $2',
        [testUser.id, 'batch-test-%']
      );

      expect(parseInt(result[0].count)).toBe(batchSize);
    });
  });
});