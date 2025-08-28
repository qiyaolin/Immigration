import { Request, Response, NextFunction } from 'express';
import { requirePermission, requireAnyPermission, AuthRequest } from '../middlewares/auth';
import { PERMISSIONS, ROLE_PERMISSIONS } from '../config/permissions';

describe('RBAC Middleware Tests', () => {
  let mockRequest: Partial<AuthRequest>;
  let mockResponse: Partial<Response>;
  let nextFunction: NextFunction;

  beforeEach(() => {
    mockRequest = {};
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis()
    };
    nextFunction = jest.fn();
  });

  describe('requirePermission middleware', () => {
    test('should allow access when user has required permission', () => {
      mockRequest.user = { id: '1', email: 'admin@test.com', role: 'admin' };
      
      const middleware = requirePermission(PERMISSIONS.USER_DELETE);
      middleware(mockRequest as AuthRequest, mockResponse as Response, nextFunction);
      
      expect(nextFunction).toHaveBeenCalled();
      expect(mockResponse.status).not.toHaveBeenCalled();
    });

    test('should deny access when user lacks required permission', () => {
      mockRequest.user = { id: '1', email: 'customer@test.com', role: 'customer' };
      
      const middleware = requirePermission(PERMISSIONS.USER_DELETE);
      middleware(mockRequest as AuthRequest, mockResponse as Response, nextFunction);
      
      expect(nextFunction).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(403);
      expect(mockResponse.json).toHaveBeenCalledWith({
        message: 'Insufficient permissions',
        required: PERMISSIONS.USER_DELETE,
        userRole: 'customer'
      });
    });

    test('should deny access when user is not authenticated', () => {
      mockRequest.user = undefined;
      
      const middleware = requirePermission(PERMISSIONS.USER_READ);
      middleware(mockRequest as AuthRequest, mockResponse as Response, nextFunction);
      
      expect(nextFunction).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({
        message: 'Authentication required'
      });
    });
  });

  describe('requireAnyPermission middleware', () => {
    test('should allow access when user has any required permission', () => {
      mockRequest.user = { id: '1', email: 'consultant@test.com', role: 'consultant' };
      
      const middleware = requireAnyPermission(PERMISSIONS.USER_DELETE, PERMISSIONS.CASE_READ);
      middleware(mockRequest as AuthRequest, mockResponse as Response, nextFunction);
      
      expect(nextFunction).toHaveBeenCalled();
      expect(mockResponse.status).not.toHaveBeenCalled();
    });

    test('should deny access when user has none of the required permissions', () => {
      mockRequest.user = { id: '1', email: 'customer@test.com', role: 'customer' };
      
      const middleware = requireAnyPermission(PERMISSIONS.USER_DELETE, PERMISSIONS.SYSTEM_CONFIG);
      middleware(mockRequest as AuthRequest, mockResponse as Response, nextFunction);
      
      expect(nextFunction).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(403);
      expect(mockResponse.json).toHaveBeenCalledWith({
        message: 'Insufficient permissions',
        required: [PERMISSIONS.USER_DELETE, PERMISSIONS.SYSTEM_CONFIG],
        userRole: 'customer'
      });
    });
  });

  describe('Permission Matrix Validation', () => {
    const roles = ['admin', 'manager', 'consultant', 'document_processor', 'customer'];
    const permissions = Object.values(PERMISSIONS);

    test.each(roles)('role %s should have valid permission assignments', (role) => {
      const rolePermissions = ROLE_PERMISSIONS[role as keyof typeof ROLE_PERMISSIONS];
      expect(Array.isArray(rolePermissions)).toBe(true);
      
      // All permissions should be valid
      rolePermissions.forEach((permission: string) => {
        expect(permissions).toContain(permission);
      });
    });

    test('admin should have the most permissions', () => {
      const adminPerms = ROLE_PERMISSIONS.admin.length;
      const managerPerms = ROLE_PERMISSIONS.manager.length;
      const customerPerms = ROLE_PERMISSIONS.customer.length;
      
      expect(adminPerms).toBeGreaterThan(managerPerms);
      expect(managerPerms).toBeGreaterThan(customerPerms);
    });

    test('customer should have the least permissions', () => {
      const customerPerms = ROLE_PERMISSIONS.customer.length;
      const otherRoles = ['admin', 'manager', 'consultant', 'document_processor'];
      
      otherRoles.forEach(role => {
        const rolePerms = ROLE_PERMISSIONS[role as keyof typeof ROLE_PERMISSIONS].length;
        expect(customerPerms).toBeLessThanOrEqual(rolePerms);
      });
    });

    test('middleware correctly enforces role-based permissions', () => {
      // Test consultant access to CASE_CREATE
      mockRequest.user = { id: '1', email: 'consultant@test.com', role: 'consultant' };
      const consultantMiddleware = requirePermission(PERMISSIONS.CASE_CREATE);
      consultantMiddleware(mockRequest as AuthRequest, mockResponse as Response, nextFunction);
      expect(nextFunction).toHaveBeenCalled();

      // Reset mocks
      jest.clearAllMocks();

      // Test customer denied access to USER_DELETE
      mockRequest.user = { id: '2', email: 'customer@test.com', role: 'customer' };
      const customerMiddleware = requirePermission(PERMISSIONS.USER_DELETE);
      customerMiddleware(mockRequest as AuthRequest, mockResponse as Response, nextFunction);
      expect(nextFunction).not.toHaveBeenCalled();
      expect(mockResponse.status).toHaveBeenCalledWith(403);
    });
  });
});