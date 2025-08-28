import { PermissionService } from '../services/permission.service';
import { PERMISSIONS, ROLE_PERMISSIONS } from '../config/permissions';

describe('Permission Service', () => {
  describe('checkPermission', () => {
    test('should grant permission for admin role', () => {
      const result = PermissionService.checkPermission('admin', PERMISSIONS.USER_DELETE);
      expect(result.hasPermission).toBe(true);
      expect(result.reason).toBeUndefined();
    });

    test('should deny permission for customer role', () => {
      const result = PermissionService.checkPermission('customer', PERMISSIONS.USER_DELETE);
      expect(result.hasPermission).toBe(false);
      expect(result.reason).toContain('does not have permission');
    });

    test('should handle invalid role', () => {
      const result = PermissionService.checkPermission('invalid_role', PERMISSIONS.USER_READ);
      expect(result.hasPermission).toBe(false);
      expect(result.reason).toContain('Invalid role');
    });

    test('should handle undefined role', () => {
      const result = PermissionService.checkPermission('', PERMISSIONS.USER_READ);
      expect(result.hasPermission).toBe(false);
      expect(result.reason).toContain('User role not defined');
    });
  });

  describe('checkAnyPermission', () => {
    test('should grant access if user has any of the required permissions', () => {
      const result = PermissionService.checkAnyPermission('consultant', [
        PERMISSIONS.USER_DELETE,
        PERMISSIONS.CASE_READ
      ]);
      expect(result.hasPermission).toBe(true);
    });

    test('should deny access if user has none of the required permissions', () => {
      const result = PermissionService.checkAnyPermission('customer', [
        PERMISSIONS.USER_DELETE,
        PERMISSIONS.SYSTEM_CONFIG
      ]);
      expect(result.hasPermission).toBe(false);
    });
  });

  describe('getUserPermissions', () => {
    test('should return correct permissions for consultant role', () => {
      const permissions = PermissionService.getUserPermissions('consultant');
      expect(permissions.role).toBe('consultant');
      expect(permissions.permissions).toEqual(ROLE_PERMISSIONS.consultant);
      expect(permissions.canCreate).toBe(true);
      expect(permissions.canRead).toBe(true);
      expect(permissions.canUpdate).toBe(true);
      expect(permissions.canDelete).toBe(false);
    });

    test('should return correct permissions for customer role', () => {
      const permissions = PermissionService.getUserPermissions('customer');
      expect(permissions.role).toBe('customer');
      expect(permissions.permissions).toEqual(ROLE_PERMISSIONS.customer);
      expect(permissions.canCreate).toBe(false);
      expect(permissions.canRead).toBe(true);
      expect(permissions.canUpdate).toBe(false);
      expect(permissions.canDelete).toBe(false);
    });

    test('should return empty permissions for invalid role', () => {
      const permissions = PermissionService.getUserPermissions('invalid_role');
      expect(permissions.role).toBe('invalid_role');
      expect(permissions.permissions).toEqual([]);
      expect(permissions.canCreate).toBe(false);
      expect(permissions.canRead).toBe(false);
      expect(permissions.canUpdate).toBe(false);
      expect(permissions.canDelete).toBe(false);
    });
  });

  describe('validateResourceAccess', () => {
    test('should validate user access to resources', () => {
      const result = PermissionService.validateResourceAccess('consultant', 'case', 'create');
      expect(result.hasPermission).toBe(true);
    });

    test('should deny invalid resource access', () => {
      const result = PermissionService.validateResourceAccess('customer', 'user', 'delete');
      expect(result.hasPermission).toBe(false);
    });
  });

  describe('getAccessibleResources', () => {
    test('should return accessible resources for consultant', () => {
      const resources = PermissionService.getAccessibleResources('consultant');
      expect(resources).toContain('case');
      expect(resources).toContain('document');
      expect(resources).toContain('user');
    });

    test('should return limited resources for customer', () => {
      const resources = PermissionService.getAccessibleResources('customer');
      expect(resources).toContain('case');
      expect(resources).toContain('document');
      expect(resources).not.toContain('system');
    });
  });

  describe('generatePermissionReport', () => {
    test('should generate correct report for admin', () => {
      const report = PermissionService.generatePermissionReport('admin');
      expect(report.role).toBe('admin');
      expect(report.accessLevel).toBe('full');
      expect(report.totalPermissions).toBe(Object.values(PERMISSIONS).length);
    });

    test('should generate correct report for customer', () => {
      const report = PermissionService.generatePermissionReport('customer');
      expect(report.role).toBe('customer');
      expect(report.accessLevel).toBe('minimal');
      expect(report.totalPermissions).toBe(ROLE_PERMISSIONS.customer.length);
    });
  });

  describe('batchCheckPermissions', () => {
    test('should check multiple permissions at once', () => {
      const permissions = [PERMISSIONS.USER_READ, PERMISSIONS.USER_DELETE, PERMISSIONS.CASE_CREATE];
      const results = PermissionService.batchCheckPermissions('consultant', permissions);
      
      expect(results[PERMISSIONS.USER_READ].hasPermission).toBe(true);
      expect(results[PERMISSIONS.USER_DELETE].hasPermission).toBe(false);
      expect(results[PERMISSIONS.CASE_CREATE].hasPermission).toBe(true);
    });
  });
});

describe('Role Permission Matrix', () => {
  test('admin should have all permissions', () => {
    const adminPermissions = ROLE_PERMISSIONS.admin;
    const allPermissions = Object.values(PERMISSIONS);
    expect(adminPermissions).toEqual(allPermissions);
  });

  test('customer should have minimal permissions', () => {
    const customerPermissions = ROLE_PERMISSIONS.customer;
    expect(customerPermissions).toContain(PERMISSIONS.CASE_READ);
    expect(customerPermissions).toContain(PERMISSIONS.DOCUMENT_UPLOAD);
    expect(customerPermissions).not.toContain(PERMISSIONS.USER_DELETE);
    expect(customerPermissions).not.toContain(PERMISSIONS.SYSTEM_CONFIG);
  });

  test('consultant should have case and document permissions', () => {
    const consultantPermissions = ROLE_PERMISSIONS.consultant;
    expect(consultantPermissions).toContain(PERMISSIONS.CASE_CREATE);
    expect(consultantPermissions).toContain(PERMISSIONS.CASE_READ);
    expect(consultantPermissions).toContain(PERMISSIONS.CASE_UPDATE);
    expect(consultantPermissions).toContain(PERMISSIONS.DOCUMENT_UPLOAD);
    expect(consultantPermissions).toContain(PERMISSIONS.USER_READ);
  });

  test('document_processor should have document review permissions', () => {
    const processorPermissions = ROLE_PERMISSIONS.document_processor;
    expect(processorPermissions).toContain(PERMISSIONS.CASE_READ);
    expect(processorPermissions).toContain(PERMISSIONS.DOCUMENT_REVIEW);
    expect(processorPermissions).toContain(PERMISSIONS.DOCUMENT_APPROVE);
    expect(processorPermissions).not.toContain(PERMISSIONS.USER_DELETE);
  });

  test('manager should have supervisory permissions', () => {
    const managerPermissions = ROLE_PERMISSIONS.manager;
    expect(managerPermissions).toContain(PERMISSIONS.CASE_READ);
    expect(managerPermissions).toContain(PERMISSIONS.CASE_UPDATE);
    expect(managerPermissions).toContain(PERMISSIONS.USER_READ);
    expect(managerPermissions).toContain(PERMISSIONS.USER_UPDATE);
    expect(managerPermissions).toContain(PERMISSIONS.ANALYTICS_VIEW);
    expect(managerPermissions).not.toContain(PERMISSIONS.USER_DELETE);
  });
});

describe('Table Editing Permission Tests', () => {
  describe('checkTableFieldEditPermission', () => {
    test('admin should be able to edit all fields', () => {
      const restrictedField = PermissionService.checkTableFieldEditPermission('admin', 'case_id', 'IMM0008');
      const regularField = PermissionService.checkTableFieldEditPermission('admin', 'form_data', 'IMM0008');
      
      expect(restrictedField.hasPermission).toBe(true);
      expect(regularField.hasPermission).toBe(true);
    });

    test('manager should not be able to edit admin-only fields', () => {
      const adminField = PermissionService.checkTableFieldEditPermission('manager', 'case_id', 'IMM0008');
      const managerField = PermissionService.checkTableFieldEditPermission('manager', 'validation_status', 'IMM0008');
      
      expect(adminField.hasPermission).toBe(false);
      expect(adminField.reason).toContain('requires admin permissions');
      expect(managerField.hasPermission).toBe(true);
    });

    test('document_processor should only edit processing fields', () => {
      const allowedField = PermissionService.checkTableFieldEditPermission('document_processor', 'form_data', 'IMM0008');
      const restrictedField = PermissionService.checkTableFieldEditPermission('document_processor', 'case_id', 'IMM0008');
      
      expect(allowedField.hasPermission).toBe(true);
      expect(restrictedField.hasPermission).toBe(false);
      expect(restrictedField.reason).toContain('cannot edit field');
    });

    test('consultant should only edit form_data fields', () => {
      const allowedField = PermissionService.checkTableFieldEditPermission('consultant', 'form_data', 'IMM0008');
      const restrictedField = PermissionService.checkTableFieldEditPermission('consultant', 'status', 'IMM0008');
      
      expect(allowedField.hasPermission).toBe(true);
      expect(restrictedField.hasPermission).toBe(false);
      expect(restrictedField.reason).toContain('can only edit form data fields');
    });

    test('customer should only edit form_data fields', () => {
      const allowedField = PermissionService.checkTableFieldEditPermission('customer', 'form_data', 'IMM0008');
      const nestedField = PermissionService.checkTableFieldEditPermission('customer', 'form_data.applicant_name', 'IMM0008');
      const restrictedField = PermissionService.checkTableFieldEditPermission('customer', 'validation_status', 'IMM0008');
      
      expect(allowedField.hasPermission).toBe(true);
      expect(nestedField.hasPermission).toBe(true);
      expect(restrictedField.hasPermission).toBe(false);
      expect(restrictedField.reason).toContain('can only edit form data fields');
    });
  });

  describe('getEditableTableFields', () => {
    test('should return correct editable fields for each role', () => {
      const adminFields = PermissionService.getEditableTableFields('admin', 'IMM0008');
      const managerFields = PermissionService.getEditableTableFields('manager', 'IMM0008');
      const consultantFields = PermissionService.getEditableTableFields('consultant', 'IMM0008');
      const customerFields = PermissionService.getEditableTableFields('customer', 'IMM0008');
      
      expect(adminFields).toContain('*');
      expect(managerFields).toContain('form_data');
      expect(managerFields).toContain('validation_status');
      expect(consultantFields).toContain('form_data');
      expect(consultantFields).not.toContain('validation_status');
      expect(customerFields).toEqual(['form_data']);
    });
  });
});

describe('Annotation Permission Tests', () => {
  const mockAnnotation = {
    id: 'annotation-1',
    created_by: 'user-123',
    document_id: 'doc-1'
  };

  describe('checkAnnotationPermission', () => {
    test('admin should have all annotation permissions', () => {
      const createResult = PermissionService.checkAnnotationPermission('admin', 'create');
      const updateResult = PermissionService.checkAnnotationPermission('admin', 'update', mockAnnotation, 'user-456');
      const resolveResult = PermissionService.checkAnnotationPermission('admin', 'resolve');
      const moderateResult = PermissionService.checkAnnotationPermission('admin', 'moderate');
      
      expect(createResult.hasPermission).toBe(true);
      expect(updateResult.hasPermission).toBe(true);
      expect(resolveResult.hasPermission).toBe(true);
      expect(moderateResult.hasPermission).toBe(true);
    });

    test('document_processor should be able to resolve but not moderate', () => {
      const resolveResult = PermissionService.checkAnnotationPermission('document_processor', 'resolve');
      const moderateResult = PermissionService.checkAnnotationPermission('document_processor', 'moderate');
      
      expect(resolveResult.hasPermission).toBe(true);
      expect(moderateResult.hasPermission).toBe(false);
      expect(moderateResult.reason).toContain('Only managers and admins');
    });

    test('consultant should not be able to resolve annotations', () => {
      const createResult = PermissionService.checkAnnotationPermission('consultant', 'create');
      const resolveResult = PermissionService.checkAnnotationPermission('consultant', 'resolve');
      
      expect(createResult.hasPermission).toBe(true);
      expect(resolveResult.hasPermission).toBe(false);
      expect(resolveResult.reason).toContain('Only document processors, managers and admins');
    });

    test('users should only update their own annotations', () => {
      const ownAnnotation = PermissionService.checkAnnotationPermission('consultant', 'update', mockAnnotation, 'user-123');
      const othersAnnotation = PermissionService.checkAnnotationPermission('consultant', 'update', mockAnnotation, 'user-456');
      
      expect(ownAnnotation.hasPermission).toBe(true);
      expect(othersAnnotation.hasPermission).toBe(false);
      expect(othersAnnotation.reason).toContain('Can only modify own annotations');
    });

    test('customer should have limited annotation permissions', () => {
      const createResult = PermissionService.checkAnnotationPermission('customer', 'create');
      const resolveResult = PermissionService.checkAnnotationPermission('customer', 'resolve');
      const deleteResult = PermissionService.checkAnnotationPermission('customer', 'delete');
      
      expect(createResult.hasPermission).toBe(true);
      expect(resolveResult.hasPermission).toBe(false);
      expect(deleteResult.hasPermission).toBe(false);
    });
  });

  describe('getAnnotationPermissionScope', () => {
    test('should return correct permission scope for each role', () => {
      const adminScope = PermissionService.getAnnotationPermissionScope('admin');
      const managerScope = PermissionService.getAnnotationPermissionScope('manager');
      const processorScope = PermissionService.getAnnotationPermissionScope('document_processor');
      const consultantScope = PermissionService.getAnnotationPermissionScope('consultant');
      const customerScope = PermissionService.getAnnotationPermissionScope('customer');
      
      // Admin should have all permissions
      expect(adminScope.canCreate).toBe(true);
      expect(adminScope.canReadAll).toBe(true);
      expect(adminScope.canUpdateAny).toBe(true);
      expect(adminScope.canResolve).toBe(true);
      expect(adminScope.canModerate).toBe(true);
      
      // Document processor should be able to resolve
      expect(processorScope.canResolve).toBe(true);
      expect(processorScope.canModerate).toBe(true);
      
      // Consultant should not be able to resolve or moderate
      expect(consultantScope.canCreate).toBe(true);
      expect(consultantScope.canResolve).toBe(false);
      expect(consultantScope.canModerate).toBe(false);
      
      // Customer should have very limited permissions
      expect(customerScope.canCreate).toBe(true);
      expect(customerScope.canReadAll).toBe(false);
      expect(customerScope.canResolve).toBe(false);
      expect(customerScope.canModerate).toBe(false);
    });
  });

  describe('getAnnotationAccessFilter', () => {
    test('admin and manager should have no filters', () => {
      const adminFilter = PermissionService.getAnnotationAccessFilter('user-123', 'admin');
      const managerFilter = PermissionService.getAnnotationAccessFilter('user-123', 'manager');
      
      expect(adminFilter).toEqual({});
      expect(managerFilter).toEqual({});
    });

    test('document_processor should have document-based filters', () => {
      const filter = PermissionService.getAnnotationAccessFilter('user-123', 'document_processor');
      
      expect(filter).toHaveProperty('$or');
      expect(filter.$or).toContainEqual({ 'document.assigned_processor': 'user-123' });
      expect(filter.$or).toContainEqual({ 'document.reviewer_processor': 'user-123' });
      expect(filter.$or).toContainEqual({ created_by: 'user-123' });
    });

    test('consultant should have case-based filters', () => {
      const filter = PermissionService.getAnnotationAccessFilter('user-123', 'consultant');
      
      expect(filter).toHaveProperty('$or');
      expect(filter.$or).toContainEqual({ 'document.case.assigned_consultant': 'user-123' });
      expect(filter.$or).toContainEqual({ 'document.case.created_by': 'user-123' });
      expect(filter.$or).toContainEqual({ created_by: 'user-123' });
    });

    test('customer should have restricted filters', () => {
      const filter = PermissionService.getAnnotationAccessFilter('user-123', 'customer');
      
      expect(filter).toHaveProperty('$or');
      expect(filter.$or).toContainEqual({ 'document.case.customer_id': 'user-123' });
      expect(filter.$or).toContainEqual({ created_by: 'user-123' });
    });

    test('unknown role should have null filter (no access)', () => {
      const filter = PermissionService.getAnnotationAccessFilter('user-123', 'unknown');
      
      expect(filter).toEqual({ id: null });
    });
  });
});

describe('Permission Boundary Tests', () => {
  describe('Role Permission Matrix Validation', () => {
    test('should validate that all new permissions are included in role definitions', () => {
      // Test that form permissions are properly assigned
      expect(ROLE_PERMISSIONS.consultant).toContain(PERMISSIONS.FORM_CREATE);
      expect(ROLE_PERMISSIONS.consultant).toContain(PERMISSIONS.FORM_UPDATE);
      expect(ROLE_PERMISSIONS.customer).toContain(PERMISSIONS.FORM_READ);
      
      // Test that table editing permissions are properly assigned  
      expect(ROLE_PERMISSIONS.manager).toContain(PERMISSIONS.TABLE_FIELD_EDIT);
      expect(ROLE_PERMISSIONS.consultant).toContain(PERMISSIONS.TABLE_FIELD_EDIT);
      
      // Test that annotation permissions are properly assigned
      expect(ROLE_PERMISSIONS.document_processor).toContain(PERMISSIONS.ANNOTATION_RESOLVE);
      expect(ROLE_PERMISSIONS.manager).toContain(PERMISSIONS.ANNOTATION_MODERATE);
      expect(ROLE_PERMISSIONS.customer).toContain(PERMISSIONS.ANNOTATION_CREATE);
    });

    test('should ensure proper permission hierarchy', () => {
      // Admin should have all permissions
      const allPermissions = Object.values(PERMISSIONS);
      expect(ROLE_PERMISSIONS.admin).toEqual(allPermissions);
      
      // Manager should have more permissions than consultant
      expect(ROLE_PERMISSIONS.manager.length).toBeGreaterThan(ROLE_PERMISSIONS.consultant.length);
      
      // Consultant should have more permissions than customer
      expect(ROLE_PERMISSIONS.consultant.length).toBeGreaterThan(ROLE_PERMISSIONS.customer.length);
    });

    test('should prevent privilege escalation through role permissions', () => {
      // Customer should not have admin/manager permissions
      expect(ROLE_PERMISSIONS.customer).not.toContain(PERMISSIONS.USER_DELETE);
      expect(ROLE_PERMISSIONS.customer).not.toContain(PERMISSIONS.SYSTEM_CONFIG);
      expect(ROLE_PERMISSIONS.customer).not.toContain(PERMISSIONS.ANNOTATION_MODERATE);
      
      // Consultant should not have user management permissions
      expect(ROLE_PERMISSIONS.consultant).not.toContain(PERMISSIONS.USER_DELETE);
      expect(ROLE_PERMISSIONS.consultant).not.toContain(PERMISSIONS.USER_ROLE_UPDATE);
      
      // Document processor should not have system permissions
      expect(ROLE_PERMISSIONS.document_processor).not.toContain(PERMISSIONS.SYSTEM_CONFIG);
      expect(ROLE_PERMISSIONS.document_processor).not.toContain(PERMISSIONS.USER_CREATE);
    });
  });

  describe('Cross-System Permission Integration', () => {
    test('should validate table editing permissions across user roles', () => {
      // Test field-level permissions for different user roles
      const roles = ['admin', 'manager', 'document_processor', 'consultant', 'customer'];
      const fields = ['form_data', 'case_id', 'validation_status', 'processing_notes'];
      
      roles.forEach(role => {
        fields.forEach(field => {
          const result = PermissionService.checkTableFieldEditPermission(role, field, 'IMM0008');
          expect(result).toHaveProperty('hasPermission');
          
          if (!result.hasPermission) {
            expect(result.reason).toBeDefined();
          }
        });
      });
    });

    test('should validate annotation permissions have proper access controls', () => {
      const actions = ['create', 'read', 'update', 'delete', 'resolve', 'assign', 'moderate'] as const;
      const roles = ['admin', 'manager', 'document_processor', 'consultant', 'customer'];
      
      roles.forEach(role => {
        actions.forEach(action => {
          const result = PermissionService.checkAnnotationPermission(role, action);
          expect(result).toHaveProperty('hasPermission');
        });
      });
    });

    test('should ensure permission consistency between middleware and service', () => {
      // Test that PERMISSIONS constants are consistent
      const formPermissions = Object.keys(PERMISSIONS).filter(key => key.startsWith('FORM_'));
      const tablePermissions = Object.keys(PERMISSIONS).filter(key => key.startsWith('TABLE_'));
      const annotationPermissions = Object.keys(PERMISSIONS).filter(key => key.startsWith('ANNOTATION_'));
      
      expect(formPermissions.length).toBeGreaterThan(0);
      expect(tablePermissions.length).toBeGreaterThan(0);
      expect(annotationPermissions.length).toBeGreaterThan(0);
      
      // Verify all permissions have corresponding values
      [...formPermissions, ...tablePermissions, ...annotationPermissions].forEach(permissionKey => {
        const permissionValue = PERMISSIONS[permissionKey as keyof typeof PERMISSIONS];
        expect(permissionValue).toBeDefined();
        expect(typeof permissionValue).toBe('string');
      });
    });
  });

  describe('Security Boundary Tests', () => {
    test('should prevent unauthorized access to sensitive operations', () => {
      const sensitiveOperations = [
        { permission: PERMISSIONS.FORM_FINALIZE, allowedRoles: ['admin', 'manager'] },
        { permission: PERMISSIONS.TABLE_STRUCTURE_EDIT, allowedRoles: ['admin'] },
        { permission: PERMISSIONS.ANNOTATION_MODERATE, allowedRoles: ['admin', 'manager'] },
        { permission: PERMISSIONS.USER_ROLE_UPDATE, allowedRoles: ['admin'] }
      ];

      sensitiveOperations.forEach(({ permission, allowedRoles }) => {
        Object.keys(ROLE_PERMISSIONS).forEach(role => {
          const hasPermission = ROLE_PERMISSIONS[role as keyof typeof ROLE_PERMISSIONS].includes(permission);
          if (allowedRoles.includes(role)) {
            expect(hasPermission).toBe(true);
          } else {
            expect(hasPermission).toBe(false);
          }
        });
      });
    });

    test('should enforce proper access control for customer role', () => {
      // Customer should not have any administrative permissions
      const adminPermissions = [
        PERMISSIONS.USER_DELETE,
        PERMISSIONS.SYSTEM_CONFIG,
        PERMISSIONS.FORM_FINALIZE,
        PERMISSIONS.ANNOTATION_MODERATE,
        PERMISSIONS.TABLE_STRUCTURE_EDIT
      ];

      adminPermissions.forEach(permission => {
        expect(ROLE_PERMISSIONS.customer).not.toContain(permission);
      });
    });

    test('should validate permission boundaries do not allow privilege escalation', () => {
      // Test that lower privilege roles cannot access higher privilege operations
      const privilegeHierarchy = {
        'customer': ['consultant', 'document_processor', 'manager', 'admin'],
        'consultant': ['document_processor', 'manager', 'admin'],
        'document_processor': ['manager', 'admin'],
        'manager': ['admin']
      };

      Object.entries(privilegeHierarchy).forEach(([lowerRole, higherRoles]) => {
        higherRoles.forEach(higherRole => {
          // Lower roles should have fewer or equal permissions, not more
          const lowerPermissions = ROLE_PERMISSIONS[lowerRole as keyof typeof ROLE_PERMISSIONS];
          const higherPermissions = ROLE_PERMISSIONS[higherRole as keyof typeof ROLE_PERMISSIONS];
          
          expect(lowerPermissions.length).toBeLessThanOrEqual(higherPermissions.length);
        });
      });
    });
  });
});