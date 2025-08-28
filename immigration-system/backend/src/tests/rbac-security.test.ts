import { PermissionService } from '../services/permission.service';
import { AuditService } from '../services/audit.service';
import { PERMISSIONS, ROLE_PERMISSIONS } from '../config/permissions';

describe('RBAC Security System Tests', () => {
  
  describe('Permission Service', () => {
    
    describe('Basic Permission Checks', () => {
      test('should grant admin full permissions', () => {
        Object.values(PERMISSIONS).forEach(permission => {
          const result = PermissionService.checkPermission('admin', permission);
          expect(result.hasPermission).toBe(true);
          expect(result.reason).toBeUndefined();
        });
      });

      test('should restrict customer permissions correctly', () => {
        const result1 = PermissionService.checkPermission('customer', PERMISSIONS.CASE_READ_OWN);
        expect(result1.hasPermission).toBe(true);

        const result2 = PermissionService.checkPermission('customer', PERMISSIONS.CASE_READ_ALL);
        expect(result2.hasPermission).toBe(false);
        expect(result2.reason).toContain('does not have permission');

        const result3 = PermissionService.checkPermission('customer', PERMISSIONS.USER_DELETE);
        expect(result3.hasPermission).toBe(false);
      });

      test('should handle invalid roles correctly', () => {
        const result = PermissionService.checkPermission('invalid_role', PERMISSIONS.CASE_READ);
        expect(result.hasPermission).toBe(false);
        expect(result.reason).toContain('Invalid role');
      });

      test('should handle undefined user role', () => {
        const result = PermissionService.checkPermission('', PERMISSIONS.CASE_READ);
        expect(result.hasPermission).toBe(false);
        expect(result.reason).toContain('User role not defined');
      });
    });

    describe('Data Access Control', () => {
      test('should generate correct case access filters', () => {
        const adminFilter = PermissionService.getCaseAccessFilter('user1', 'admin');
        expect(adminFilter).toEqual({});

        const customerFilter = PermissionService.getCaseAccessFilter('user1', 'customer');
        expect(customerFilter).toEqual({ customer_id: 'user1' });

        const consultantFilter = PermissionService.getCaseAccessFilter('user1', 'consultant');
        expect(consultantFilter).toEqual({
          $or: [
            { assigned_consultant: 'user1' },
            { created_by: 'user1' }
          ]
        });
      });

      test('should check case access permissions correctly', () => {
        const caseData = {
          id: 'case1',
          customer_id: 'customer1',
          assigned_consultant: 'consultant1',
          assigned_processor: 'processor1'
        };

        expect(PermissionService.canAccessCase('admin1', 'admin', caseData)).toBe(true);
        expect(PermissionService.canAccessCase('customer1', 'customer', caseData)).toBe(true);
        expect(PermissionService.canAccessCase('customer2', 'customer', caseData)).toBe(false);
        expect(PermissionService.canAccessCase('consultant1', 'consultant', caseData)).toBe(true);
        expect(PermissionService.canAccessCase('consultant2', 'consultant', caseData)).toBe(false);
        expect(PermissionService.canAccessCase('processor1', 'document_processor', caseData)).toBe(true);
      });
    });

    describe('Sensitive Data Masking', () => {
      test('should mask sensitive data for non-privileged users', () => {
        const sensitiveData = {
          first_name: 'John',
          last_name: 'Doe',
          passport_number: 'AB1234567',
          phone: '1234567890',
          current_address: '123 Main St, City',
          date_of_birth: '1990-05-15',
          wechat: 'johndoe123'
        };

        const maskedData = PermissionService.applySensitiveDataMask(sensitiveData, 'customer');
        
        expect(maskedData.first_name).toBe('John');
        expect(maskedData.last_name).toBe('Doe');
        expect(maskedData.passport_number).toBe('AB****67');
        expect(maskedData.phone).toBe('123****890');
        expect(maskedData.current_address).toBe('****');
        expect(maskedData.date_of_birth).toBe('1990-**-**');
        expect(maskedData.wechat).toBe('jo****');
      });

      test('should not mask data for privileged users', () => {
        const sensitiveData = {
          passport_number: 'AB1234567',
          phone: '1234567890'
        };

        const unmaskedData = PermissionService.applySensitiveDataMask(sensitiveData, 'manager');
        
        expect(unmaskedData.passport_number).toBe('AB1234567');
        expect(unmaskedData.phone).toBe('1234567890');
      });
    });

    describe('Permission Analysis', () => {
      test('should generate correct permission report', () => {
        const report = PermissionService.generatePermissionReport('consultant');
        
        expect(report.role).toBe('consultant');
        expect(report.totalPermissions).toBe(ROLE_PERMISSIONS.consultant.length);
        expect(report.accessLevel).toBe('limited');
        expect(report.permissionsByResource).toHaveProperty('case');
        expect(report.permissionsByResource).toHaveProperty('task');
      });

      test('should identify accessible resources correctly', () => {
        const consultantResources = PermissionService.getAccessibleResources('consultant');
        expect(consultantResources).toContain('case');
        expect(consultantResources).toContain('task');
        expect(consultantResources).toContain('customer');
        expect(consultantResources).toContain('document');

        const customerResources = PermissionService.getAccessibleResources('customer');
        expect(customerResources).toContain('case');
        expect(customerResources).toContain('document');
        expect(customerResources).toContain('task');
        expect(customerResources).not.toContain('user');
      });
    });

    describe('Batch Permission Operations', () => {
      test('should handle batch permission checks', () => {
        const permissions = [
          PERMISSIONS.CASE_CREATE,
          PERMISSIONS.CASE_DELETE,
          PERMISSIONS.USER_CREATE
        ];

        const results = PermissionService.batchCheckPermissions('consultant', permissions);
        
        expect(results[PERMISSIONS.CASE_CREATE].hasPermission).toBe(true);
        expect(results[PERMISSIONS.CASE_DELETE].hasPermission).toBe(false);
        expect(results[PERMISSIONS.USER_CREATE].hasPermission).toBe(false);
      });
    });
  });

  describe('Audit Service', () => {
    
    beforeEach(() => {
      // 清理审计日志
      (AuditService as any).auditLogs = [];
    });

    describe('Basic Audit Logging', () => {
      test('should log actions correctly', async () => {
        const mockRequest = {
          ip: '127.0.0.1',
          headers: { 'user-agent': 'test-agent' },
          connection: { remoteAddress: '127.0.0.1' }
        } as any;

        await AuditService.logAction(
          'user1',
          'consultant',
          'CREATE',
          'case',
          mockRequest,
          {
            resourceId: 'case123',
            details: { caseType: 'work_permit' },
            success: true
          }
        );

        const logs = await AuditService.queryAuditLogs({ userId: 'user1' });
        expect(logs.logs).toHaveLength(1);
        expect(logs.logs[0].action).toBe('CREATE');
        expect(logs.logs[0].resource).toBe('case');
        expect(logs.logs[0].success).toBe(true);
      });

      test('should log login attempts', async () => {
        const mockRequest = {
          ip: '127.0.0.1',
          headers: { 'user-agent': 'test-agent' },
          connection: { remoteAddress: '127.0.0.1' }
        } as any;

        await AuditService.logLogin('user1', 'consultant', mockRequest, true);
        await AuditService.logLogin('user2', 'customer', mockRequest, false, 'Invalid credentials');

        const logs = await AuditService.queryAuditLogs({});
        expect(logs.logs).toHaveLength(2);
        
        // Find the failed login log
        const failedLogin = logs.logs.find(log => log.success === false);
        expect(failedLogin).toBeDefined();
        expect(failedLogin!.action).toBe('LOGIN');
        expect(failedLogin!.errorMessage).toBe('Invalid credentials');
      });

      test('should log permission denials', async () => {
        const mockRequest = {
          ip: '127.0.0.1',
          headers: { 'user-agent': 'test-agent' },
          connection: { remoteAddress: '127.0.0.1' }
        } as any;

        await AuditService.logPermissionDenied(
          'user1',
          'customer',
          'DELETE',
          'case',
          mockRequest,
          'case:delete'
        );

        const logs = await AuditService.queryAuditLogs({ success: false });
        expect(logs.logs).toHaveLength(1);
        expect(logs.logs[0].success).toBe(false);
        expect(logs.logs[0].errorMessage).toBe('Permission denied');
        expect(logs.logs[0].details.requiredPermission).toBe('case:delete');
      });
    });

    describe('Audit Query and Analysis', () => {
      test('should filter audit logs correctly', async () => {
        const mockRequest = {
          ip: '127.0.0.1',
          headers: { 'user-agent': 'test-agent' },
          connection: { remoteAddress: '127.0.0.1' }
        } as any;

        // Create test data
        await AuditService.logAction('user1', 'consultant', 'CREATE', 'case', mockRequest);
        await AuditService.logAction('user1', 'consultant', 'READ', 'case', mockRequest);
        await AuditService.logAction('user2', 'customer', 'READ', 'case', mockRequest);

        const user1Logs = await AuditService.queryAuditLogs({ userId: 'user1' });
        expect(user1Logs.logs).toHaveLength(2);

        const createLogs = await AuditService.queryAuditLogs({ action: 'CREATE' });
        expect(createLogs.logs).toHaveLength(1);

        const caseLogs = await AuditService.queryAuditLogs({ resource: 'case' });
        expect(caseLogs.logs).toHaveLength(3);
      });

      test('should generate user activity stats', async () => {
        const mockRequest = {
          ip: '127.0.0.1',
          headers: { 'user-agent': 'test-agent' },
          connection: { remoteAddress: '127.0.0.1' }
        } as any;

        await AuditService.logAction('user1', 'consultant', 'CREATE', 'case', mockRequest, { success: true });
        await AuditService.logAction('user1', 'consultant', 'READ', 'case', mockRequest, { success: true });
        await AuditService.logAction('user1', 'consultant', 'UPDATE', 'case', mockRequest, { success: false });

        const stats = await AuditService.getUserActivityStats('user1', 1);
        
        expect(stats.totalActions).toBe(3);
        expect(stats.successfulActions).toBe(2);
        expect(stats.failedActions).toBe(1);
        expect(stats.actionsByType.CREATE).toBe(1);
        expect(stats.actionsByType.READ).toBe(1);
        expect(stats.actionsByType.UPDATE).toBe(1);
      });

      test('should generate security report', async () => {
        const mockRequest = {
          ip: '192.168.1.100',
          headers: { 'user-agent': 'test-agent' },
          connection: { remoteAddress: '192.168.1.100' }
        } as any;

        // Simulate multiple failed login attempts
        for (let i = 0; i < 6; i++) {
          await AuditService.logLogin(`user${i}`, 'customer', mockRequest, false, 'Invalid password');
        }

        await AuditService.logAction('admin1', 'admin', 'ROLE_CHANGE', 'user', mockRequest);

        const report = await AuditService.getSecurityReport(1);
        
        expect(report.failedAttempts).toBe(6);
        expect(report.suspiciousActivities.length).toBeGreaterThan(0);
        expect(report.riskIndicators.length).toBeGreaterThan(0);
      });
    });
  });

  describe('Integration Tests', () => {
    
    test('should enforce data access control in service layer', () => {
      // 模拟顾问访问案件
      const consultantId = 'consultant1';
      const consultantRole = 'consultant';
      
      const caseData1 = {
        id: 'case1',
        assigned_consultant: consultantId,
        customer_id: 'customer1'
      };
      
      const caseData2 = {
        id: 'case2',
        assigned_consultant: 'other_consultant',
        customer_id: 'customer2'
      };

      expect(PermissionService.canAccessCase(consultantId, consultantRole, caseData1)).toBe(true);
      expect(PermissionService.canAccessCase(consultantId, consultantRole, caseData2)).toBe(false);
    });

    test('should apply proper data masking based on user role', () => {
      const customerData = {
        first_name: 'John',
        passport_number: 'AB1234567',
        phone: '5551234567'
      };

      const consultantView = PermissionService.applySensitiveDataMask(customerData, 'consultant');
      const customerView = PermissionService.applySensitiveDataMask(customerData, 'customer');
      const managerView = PermissionService.applySensitiveDataMask(customerData, 'manager');

      // 顾问应该看到部分脱敏
      expect(consultantView.passport_number).toBe('AB****67');
      
      // 客户自己应该看到脱敏（如果不是查看自己的数据）
      expect(customerView.passport_number).toBe('AB****67');
      
      // 管理员应该看到完整信息
      expect(managerView.passport_number).toBe('AB1234567');
    });

    test('should validate role permissions comprehensively', () => {
      // 测试每个角色的权限配置是否合理
      const roles = Object.keys(ROLE_PERMISSIONS);
      
      roles.forEach(role => {
        const permissions = ROLE_PERMISSIONS[role as keyof typeof ROLE_PERMISSIONS];
        
        // 确保每个角色至少有基本的读权限
        if (role !== 'admin') {
          const hasReadPermission = permissions.some(p => p.includes('read'));
          expect(hasReadPermission).toBe(true);
        }

        // 确保客户没有管理员权限
        if (role === 'customer') {
          const hasAdminPermissions = permissions.some(p => 
            p.includes('delete') || p.includes('admin') || p.includes('system')
          );
          expect(hasAdminPermissions).toBe(false);
        }

        // 确保管理员权限包含关键管理功能
        if (role === 'admin') {
          expect(permissions).toContain(PERMISSIONS.USER_CREATE);
          expect(permissions).toContain(PERMISSIONS.CASE_DELETE);
          expect(permissions).toContain(PERMISSIONS.SYSTEM_CONFIG);
        }
      });
    });
  });

  describe('Security Edge Cases', () => {
    
    test('should handle null and undefined values safely', () => {
      expect(PermissionService.checkPermission(null as any, PERMISSIONS.CASE_READ).hasPermission).toBe(false);
      expect(PermissionService.checkPermission(undefined as any, PERMISSIONS.CASE_READ).hasPermission).toBe(false);
      
      expect(PermissionService.canAccessCase(null as any, 'consultant', {})).toBe(false);
      expect(PermissionService.canAccessTask(undefined as any, 'consultant', {})).toBe(false);
    });

    test('should prevent privilege escalation attempts', () => {
      // 测试角色名称注入尝试
      const maliciousRoles = [
        'admin; DROP TABLE users;',
        'consultant\nadmin',
        'customer,admin',
        'admin" OR "1"="1'
      ];

      maliciousRoles.forEach(role => {
        const result = PermissionService.checkPermission(role, PERMISSIONS.SYSTEM_CONFIG);
        expect(result.hasPermission).toBe(false);
      });
    });

    test('should validate permission string format', () => {
      const invalidPermissions = [
        '',
        null,
        undefined,
        'invalid-permission',
        'case::read',
        'case:read:extra'
      ];

      invalidPermissions.forEach(permission => {
        const result = PermissionService.checkPermission('admin', permission as any);
        // 管理员即使有所有权限，也不应该通过无效权限检查
        expect(result.hasPermission).toBe(false);
      });
    });
  });
});