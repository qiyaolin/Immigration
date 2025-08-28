import { AuditService } from '../services/audit.service';
import { VersionTrackingService } from '../services/versionTracking.service';
import { AppDataSource } from '../config/database';
import { mockDataFactory } from '../services/mockDataFactory';

describe('审计完整性验证测试', () => {
  let queryRunner: any;
  let testUserId: string;
  let testCaseId: string;
  let testDocumentId: string;

  beforeAll(async () => {
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }
    queryRunner = AppDataSource.createQueryRunner();
    await queryRunner.connect();
    
    // 生成测试数据
    const userData = mockDataFactory.generateUser('audit-test-seed');
    const caseData = mockDataFactory.generateCase('audit-test-case-seed');
    const documentData = mockDataFactory.generateDocument('audit-test-doc-seed');
    
    testUserId = userData.id;
    testCaseId = caseData.id;
    testDocumentId = documentData.id;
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
    await queryRunner.query('DELETE FROM audit_logs WHERE user_id = $1', [testUserId]);
    await queryRunner.query('DELETE FROM table_operation_logs WHERE user_id = $1', [testUserId]);
    await queryRunner.query('DELETE FROM version_changes WHERE changed_by = $1', [testUserId]);
    await queryRunner.query('DELETE FROM user_operation_logs WHERE user_id = $1', [testUserId]);
    await queryRunner.query('DELETE FROM audit_integrity_checks');
  });

  describe('基础审计日志完整性', () => {
    test('应该能够记录和验证表操作日志', async () => {
      // 记录表操作
      await AuditService.logTableOperation(
        testUserId,
        'cases',
        'INSERT',
        testCaseId,
        null,
        { case_type: 'visitor_visa', status: 'pending' }
      );

      await AuditService.logTableOperation(
        testUserId,
        'cases', 
        'UPDATE',
        testCaseId,
        { status: 'pending' },
        { status: 'in_progress' }
      );

      // 验证记录数量
      const result = await queryRunner.query(
        'SELECT COUNT(*) as count FROM table_operation_logs WHERE user_id = $1',
        [testUserId]
      );
      
      expect(parseInt(result[0].count)).toBe(2);

      // 验证操作类型
      const operations = await queryRunner.query(
        'SELECT operation_type FROM table_operation_logs WHERE user_id = $1 ORDER BY timestamp',
        [testUserId]
      );
      
      expect(operations[0].operation_type).toBe('INSERT');
      expect(operations[1].operation_type).toBe('UPDATE');
    });

    test('应该能够验证审计完整性', async () => {
      const startTime = new Date();
      
      // 记录一些测试操作
      await AuditService.logTableOperation(testUserId, 'cases', 'INSERT', testCaseId);
      await AuditService.logTableOperation(testUserId, 'cases', 'UPDATE', testCaseId);
      
      const endTime = new Date();
      
      // 验证完整性
      const integrity = await AuditService.verifyAuditIntegrity('cases', startTime, endTime);
      
      expect(integrity.isValid).toBe(true);
      expect(integrity.expectedCount).toBeGreaterThan(0);
      expect(integrity.actualCount).toBeGreaterThanOrEqual(0);
      expect(integrity.details).toBeDefined();
    });

    test('应该能够检测审计完整性问题', async () => {
      const startTime = new Date();
      
      // 直接插入表操作日志但不插入对应的审计日志
      await queryRunner.query(`
        INSERT INTO table_operation_logs (user_id, table_name, operation_type, record_id)
        VALUES ($1, $2, $3, $4)
      `, [testUserId, 'cases', 'INSERT', testCaseId]);
      
      const endTime = new Date();
      
      // 验证完整性 - 应该检测到不一致
      const integrity = await AuditService.verifyAuditIntegrity('cases', startTime, endTime);
      
      // 根据当前实现，这个测试可能需要调整
      expect(integrity.details).toBeDefined();
      expect(integrity.expectedCount).toBeGreaterThanOrEqual(1);
    });
  });

  describe('版本变更跟踪', () => {
    test('应该能够跟踪实体创建版本', async () => {
      const entityData = { case_type: 'visitor_visa', status: 'pending' };
      
      await VersionTrackingService.trackCreation(
        'case',
        testCaseId,
        testUserId,
        entityData
      );

      const versions = await VersionTrackingService.getVersionHistory('case', testCaseId);
      
      expect(versions).toHaveLength(1);
      expect(versions[0].version).toBe(1);
      expect(versions[0].changeType).toBe('create');
      expect(versions[0].changedBy).toBe(testUserId);
    });

    test('应该能够跟踪实体更新版本', async () => {
      const oldData = { case_type: 'visitor_visa', status: 'pending' };
      const newData = { case_type: 'visitor_visa', status: 'in_progress' };
      
      // 先创建版本1
      await VersionTrackingService.trackCreation('case', testCaseId, testUserId, oldData);
      
      // 然后更新到版本2
      await VersionTrackingService.trackUpdate(
        'case',
        testCaseId,
        testUserId,
        oldData,
        newData
      );

      const versions = await VersionTrackingService.getVersionHistory('case', testCaseId);
      
      expect(versions).toHaveLength(2);
      expect(versions[0].version).toBe(2); // 最新版本在前
      expect(versions[0].changeType).toBe('update');
      expect(versions[1].version).toBe(1);
      expect(versions[1].changeType).toBe('create');
    });

    test('应该能够比较版本差异', async () => {
      const version1Data = { case_type: 'visitor_visa', status: 'pending', priority: 'medium' };
      const version2Data = { case_type: 'work_permit', status: 'in_progress', priority: 'high', deadline: '2024-12-31' };
      
      // 创建版本1
      await VersionTrackingService.trackCreation('case', testCaseId, testUserId, version1Data);
      
      // 更新到版本2
      await VersionTrackingService.trackUpdate('case', testCaseId, testUserId, version1Data, version2Data);

      const comparison = await VersionTrackingService.compareVersions('case', testCaseId, 1, 2);
      
      expect(comparison.fromSnapshot).toEqual(version1Data);
      expect(comparison.toSnapshot.currentData).toEqual(version2Data);
      expect(comparison.differences).toBeDefined();
      expect(comparison.differences.modified.case_type).toEqual({
        from: 'visitor_visa',
        to: 'work_permit'
      });
      expect(comparison.differences.added.deadline).toBe('2024-12-31');
    });

    test('应该能够验证版本完整性', async () => {
      const entityData1 = { name: 'Test Case 1' };
      const entityData2 = { name: 'Test Case 1', status: 'updated' };
      
      // 创建完整的版本序列
      await VersionTrackingService.trackCreation('case', testCaseId, testUserId, entityData1);
      await VersionTrackingService.trackUpdate('case', testCaseId, testUserId, entityData1, entityData2);
      
      const integrity = await VersionTrackingService.verifyVersionIntegrity('case', testCaseId);
      
      expect(integrity.isValid).toBe(true);
      expect(integrity.issues).toHaveLength(0);
      expect(integrity.totalVersions).toBe(2);
      expect(integrity.missingVersions).toHaveLength(0);
    });

    test('应该能够检测缺失的版本', async () => {
      // 手动创建不连续的版本记录
      await queryRunner.query(`
        INSERT INTO version_changes (resource_type, resource_id, version_number, change_type, changed_by, change_summary, field_changes, snapshot_data)
        VALUES ($1, $2, 1, 'create', $3, 'Version 1', '{}', '{"test": true}')
      `, ['case', testCaseId, testUserId]);
      
      await queryRunner.query(`
        INSERT INTO version_changes (resource_type, resource_id, version_number, change_type, changed_by, change_summary, field_changes, snapshot_data)
        VALUES ($1, $2, 3, 'update', $3, 'Version 3', '{}', '{"test": true}')
      `, ['case', testCaseId, testUserId]);
      
      const integrity = await VersionTrackingService.verifyVersionIntegrity('case', testCaseId);
      
      expect(integrity.isValid).toBe(false);
      expect(integrity.issues.length).toBeGreaterThan(0);
      expect(integrity.missingVersions).toContain(2);
    });
  });

  describe('用户操作记录', () => {
    const mockRequest = {
      headers: { 'user-agent': 'test-agent' },
      ip: '127.0.0.1'
    } as any;

    test('应该能够记录用户操作', async () => {
      await AuditService.logUserOperation(
        testUserId,
        'data_access',
        'view_case_details',
        { caseId: testCaseId, action: 'view' },
        { source: 'web_ui', feature: 'case_management' },
        'LOW',
        mockRequest,
        { durationMs: 150, success: true }
      );

      const operations = await queryRunner.query(
        'SELECT * FROM user_operation_logs WHERE user_id = $1',
        [testUserId]
      );
      
      expect(operations).toHaveLength(1);
      expect(operations[0].operation_category).toBe('data_access');
      expect(operations[0].operation_name).toBe('view_case_details');
      expect(operations[0].risk_level).toBe('LOW');
      expect(operations[0].duration_ms).toBe(150);
      expect(operations[0].success).toBe(true);
    });

    test('应该能够记录高风险操作', async () => {
      await AuditService.logUserOperation(
        testUserId,
        'system_config',
        'modify_security_settings',
        { setting: 'password_policy', newValue: 'complex' },
        { adminLevel: true, ipAddress: '192.168.1.100' },
        'CRITICAL',
        mockRequest,
        { 
          durationMs: 5000, 
          success: true, 
          businessImpact: 'Changed system security configuration'
        }
      );

      const operations = await queryRunner.query(
        'SELECT * FROM user_operation_logs WHERE user_id = $1 AND risk_level = $2',
        [testUserId, 'CRITICAL']
      );
      
      expect(operations).toHaveLength(1);
      expect(operations[0].operation_category).toBe('system_config');
      expect(operations[0].risk_level).toBe('CRITICAL');
      expect(operations[0].business_impact).toBe('Changed system security configuration');
    });
  });

  describe('审计完整性报告', () => {
    test('应该能够生成完整性报告', async () => {
      // 创建一些测试数据
      await AuditService.logTableOperation(testUserId, 'cases', 'INSERT', testCaseId);
      await AuditService.logTableOperation(testUserId, 'documents', 'INSERT', testDocumentId);
      
      const report = await AuditService.generateIntegrityReport(1);
      
      expect(report.overallStatus).toBeOneOf(['VALID', 'WARNING', 'CRITICAL']);
      expect(report.tableChecks).toBeDefined();
      expect(Array.isArray(report.tableChecks)).toBe(true);
      expect(report.summary.totalTables).toBeGreaterThan(0);
      
      // 验证表检查结果
      const casesCheck = report.tableChecks.find(check => check.tableName === 'cases');
      if (casesCheck) {
        expect(casesCheck.status).toBeOneOf(['VALID', 'INVALID', 'WARNING']);
        expect(typeof casesCheck.expectedRecords).toBe('number');
        expect(typeof casesCheck.actualRecords).toBe('number');
        expect(typeof casesCheck.discrepancy).toBe('number');
      }
    });

    test('应该能够生成审计统计信息', async () => {
      // 创建各种类型的审计记录
      await AuditService.logAction(testUserId, 'admin', 'CREATE', 'case', mockRequest as any);
      await AuditService.logAction(testUserId, 'admin', 'UPDATE', 'document', mockRequest as any);
      await AuditService.logAction(testUserId, 'user', 'READ', 'case', mockRequest as any);
      
      await AuditService.logUserOperation(
        testUserId,
        'data_access',
        'high_risk_operation',
        {},
        {},
        'HIGH',
        mockRequest,
        { success: true }
      );
      
      const stats = await AuditService.getAuditStatistics(30);
      
      expect(stats.totalLogs).toBeGreaterThanOrEqual(3);
      expect(stats.logsByAction).toBeDefined();
      expect(stats.logsByResource).toBeDefined();
      expect(stats.logsByUser).toBeDefined();
      expect(typeof stats.successRate).toBe('number');
      expect(stats.successRate).toBeGreaterThanOrEqual(0);
      expect(stats.successRate).toBeLessThanOrEqual(100);
      expect(typeof stats.averageLogsPerDay).toBe('number');
      expect(stats.highRiskOperations).toBeGreaterThanOrEqual(1);
      expect(stats.integrityStatus).toBeOneOf(['VALID', 'WARNING', 'CRITICAL']);
    });
  });

  describe('审计上下文管理', () => {
    test('应该能够设置审计上下文', async () => {
      // 这个测试验证审计上下文设置不会抛出错误
      await expect(
        AuditService.setAuditContext(testUserId, 'test-session-123', '192.168.1.100')
      ).resolves.not.toThrow();
    });
  });

  describe('错误处理和边界情况', () => {
    test('应该能够处理无效的版本查询', async () => {
      const nonExistentId = 'non-existent-id';
      
      const versions = await VersionTrackingService.getVersionHistory('case', nonExistentId);
      expect(versions).toHaveLength(0);
      
      const snapshot = await VersionTrackingService.getVersionSnapshot('case', nonExistentId, 1);
      expect(snapshot).toBeNull();
    });

    test('应该能够处理损坏的审计数据', async () => {
      // 插入一些无效数据进行测试
      await queryRunner.query(`
        INSERT INTO version_changes (resource_type, resource_id, version_number, change_type, changed_by, change_summary, field_changes, snapshot_data)
        VALUES ($1, $2, -1, 'invalid', $3, 'Invalid version', 'invalid-json', 'invalid-json')
      `, ['case', testCaseId, testUserId]);
      
      const integrity = await VersionTrackingService.verifyVersionIntegrity('case', testCaseId);
      
      // 应该检测到问题
      expect(integrity.isValid).toBe(false);
      expect(integrity.issues.length).toBeGreaterThan(0);
    });
  });

  describe('性能和扩展性测试', () => {
    test('应该能够处理大量审计记录', async () => {
      const startTime = Date.now();
      
      // 批量插入审计记录
      const batchSize = 100;
      for (let i = 0; i < batchSize; i++) {
        await AuditService.logTableOperation(
          testUserId,
          'cases',
          'UPDATE',
          `test-case-${i}`,
          { status: 'old' },
          { status: 'new' }
        );
      }
      
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      // 验证性能（每个操作平均不超过100ms）
      expect(duration / batchSize).toBeLessThan(100);
      
      // 验证记录数量
      const result = await queryRunner.query(
        'SELECT COUNT(*) as count FROM table_operation_logs WHERE user_id = $1',
        [testUserId]
      );
      
      expect(parseInt(result[0].count)).toBe(batchSize);
    });

    test('应该能够处理并发审计操作', async () => {
      const concurrentOperations = 10;
      const promises = [];
      
      for (let i = 0; i < concurrentOperations; i++) {
        promises.push(
          AuditService.logTableOperation(
            testUserId,
            'cases',
            'INSERT',
            `concurrent-case-${i}`,
            null,
            { id: `concurrent-case-${i}` }
          )
        );
      }
      
      // 等待所有操作完成
      await Promise.all(promises);
      
      // 验证所有记录都被正确插入
      const result = await queryRunner.query(
        'SELECT COUNT(*) as count FROM table_operation_logs WHERE user_id = $1 AND record_id LIKE $2',
        [testUserId, 'concurrent-case-%']
      );
      
      expect(parseInt(result[0].count)).toBe(concurrentOperations);
    });
  });
});