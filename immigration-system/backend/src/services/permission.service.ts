import { PERMISSIONS, ROLE_PERMISSIONS, hasPermission } from '../config/permissions';

export interface PermissionCheck {
  hasPermission: boolean;
  reason?: string;
}

export interface UserPermissions {
  role: string;
  permissions: string[];
  canCreate: boolean;
  canRead: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}

export class PermissionService {
  
  /**
   * 检查用户是否具有特定权限
   */
  static checkPermission(userRole: string, permission: string): PermissionCheck {
    if (!userRole) {
      return {
        hasPermission: false,
        reason: 'User role not defined'
      };
    }

    if (!Object.keys(ROLE_PERMISSIONS).includes(userRole)) {
      return {
        hasPermission: false,
        reason: `Invalid role: ${userRole}`
      };
    }

    const hasAccess = hasPermission(userRole, permission);
    return {
      hasPermission: hasAccess,
      reason: hasAccess ? undefined : `Role ${userRole} does not have permission ${permission}`
    };
  }

  /**
   * 检查用户是否具有任意一个权限
   */
  static checkAnyPermission(userRole: string, permissions: string[]): PermissionCheck {
    if (!userRole) {
      return {
        hasPermission: false,
        reason: 'User role not defined'
      };
    }

    const hasAny = permissions.some(permission => hasPermission(userRole, permission));
    return {
      hasPermission: hasAny,
      reason: hasAny ? undefined : `Role ${userRole} does not have any of permissions: ${permissions.join(', ')}`
    };
  }

  /**
   * 获取用户的所有权限
   */
  static getUserPermissions(userRole: string): UserPermissions {
    const rolePermissions = ROLE_PERMISSIONS[userRole as keyof typeof ROLE_PERMISSIONS] || [];
    
    return {
      role: userRole,
      permissions: rolePermissions,
      canCreate: rolePermissions.some(p => p.includes(':create') && !p.includes('annotation:create')),
      canRead: rolePermissions.some(p => p.includes(':read')),
      canUpdate: rolePermissions.some(p => p.includes(':update')),
      canDelete: rolePermissions.some(p => p.includes(':delete'))
    };
  }

  /**
   * 获取资源的权限要求
   */
  static getResourcePermissions(resource: string): string[] {
    const resourcePermissions = Object.values(PERMISSIONS).filter(permission => 
      permission.startsWith(resource.toUpperCase() + ':')
    );
    return resourcePermissions;
  }

  /**
   * 验证用户对特定资源的操作权限
   */
  static validateResourceAccess(
    userRole: string, 
    resource: string, 
    action: 'create' | 'read' | 'update' | 'delete'
  ): PermissionCheck {
    const permission = `${resource}:${action}`;
    return this.checkPermission(userRole, permission);
  }

  /**
   * 获取用户可访问的资源列表
   */
  static getAccessibleResources(userRole: string): string[] {
    const userPermissions = this.getUserPermissions(userRole);
    const resources = new Set<string>();
    
    userPermissions.permissions.forEach(permission => {
      const [resource] = permission.split(':');
      resources.add(resource.toLowerCase());
    });
    
    return Array.from(resources);
  }

  /**
   * 生成权限报告
   */
  static generatePermissionReport(userRole: string): {
    role: string;
    totalPermissions: number;
    permissionsByResource: Record<string, string[]>;
    accessLevel: 'full' | 'limited' | 'minimal';
  } {
    const userPermissions = this.getUserPermissions(userRole);
    const permissionsByResource: Record<string, string[]> = {};
    
    userPermissions.permissions.forEach(permission => {
      const [resource, action] = permission.split(':');
      if (!permissionsByResource[resource]) {
        permissionsByResource[resource] = [];
      }
      permissionsByResource[resource].push(action);
    });

    let accessLevel: 'full' | 'limited' | 'minimal' = 'minimal';
    if (userPermissions.permissions.length >= Object.values(PERMISSIONS).length * 0.8) {
      accessLevel = 'full';
    } else if (userPermissions.permissions.length >= Object.values(PERMISSIONS).length * 0.4) {
      accessLevel = 'limited';
    }

    return {
      role: userRole,
      totalPermissions: userPermissions.permissions.length,
      permissionsByResource,
      accessLevel
    };
  }

  /**
   * 批量权限检查
   */
  static batchCheckPermissions(
    userRole: string, 
    permissions: string[]
  ): Record<string, PermissionCheck> {
    const results: Record<string, PermissionCheck> = {};
    
    permissions.forEach(permission => {
      results[permission] = this.checkPermission(userRole, permission);
    });
    
    return results;
  }

  /**
   * 获取用户可访问的案件过滤条件
   */
  static getCaseAccessFilter(userId: string, userRole: string): any {
    switch (userRole) {
      case 'admin':
      case 'manager':
        // 管理员和经理可以查看所有案件
        return {};
      
      case 'consultant':
        // 顾问只能查看分配给自己或自己创建的案件
        return {
          $or: [
            { assigned_consultant: userId },
            { created_by: userId }
          ]
        };
      
      case 'document_processor':
        // 文档处理员只能查看分配给自己处理的案件
        return {
          $or: [
            { assigned_processor: userId },
            { reviewer_processor: userId }
          ]
        };
      
      case 'customer':
        // 客户只能查看自己的案件
        return { customer_id: userId };
      
      default:
        // 未知角色，拒绝所有访问
        return { id: null };
    }
  }

  /**
   * 获取用户可访问的任务过滤条件
   */
  static getTaskAccessFilter(userId: string, userRole: string): any {
    switch (userRole) {
      case 'admin':
      case 'manager':
        return {};
      
      case 'consultant':
      case 'document_processor':
        return {
          $or: [
            { assigned_to: userId },
            { assigned_by: userId }
          ]
        };
      
      case 'customer':
        // 客户可以查看与自己案件相关的任务
        return { 'case.customer_id': userId };
      
      default:
        return { id: null };
    }
  }

  /**
   * 检查用户是否可以访问特定案件
   */
  static canAccessCase(userId: string, userRole: string, caseData: any): boolean {
    switch (userRole) {
      case 'admin':
      case 'manager':
        return true;
      
      case 'consultant':
        return caseData.assigned_consultant === userId || caseData.created_by === userId;
      
      case 'document_processor':
        return caseData.assigned_processor === userId || caseData.reviewer_processor === userId;
      
      case 'customer':
        return caseData.customer_id === userId;
      
      default:
        return false;
    }
  }

  /**
   * 检查用户是否可以访问特定任务
   */
  static canAccessTask(userId: string, userRole: string, taskData: any): boolean {
    if (!userId || !userRole || !taskData) {
      return false;
    }
    
    switch (userRole) {
      case 'admin':
      case 'manager':
        return true;
      
      case 'consultant':
      case 'document_processor':
        return taskData.assigned_to === userId || taskData.assigned_by === userId;
      
      case 'customer':
        // 需要检查任务关联的案件
        return taskData.case?.customer_id === userId;
      
      default:
        return false;
    }
  }

  /**
   * 获取敏感字段脱敏规则
   */
  static getSensitiveFieldMask(userRole: string): Record<string, boolean> {
    const canViewSensitive = this.checkPermission(userRole, PERMISSIONS.CUSTOMER_SENSITIVE_READ);
    
    if (canViewSensitive.hasPermission) {
      return {}; // 不需要脱敏
    }

    return {
      passport_number: true,
      phone: true,
      current_address: true,
      date_of_birth: true,
      wechat: true
    };
  }

  /**
   * 应用数据脱敏
   */
  static applySensitiveDataMask(data: any, userRole: string): any {
    const maskRules = this.getSensitiveFieldMask(userRole);
    
    if (Object.keys(maskRules).length === 0) {
      return data;
    }

    const maskedData = { ...data };
    
    Object.keys(maskRules).forEach(field => {
      if (maskedData[field]) {
        maskedData[field] = this.maskSensitiveValue(maskedData[field], field);
      }
    });

    return maskedData;
  }

  /**
   * 脱敏具体值
   */
  private static maskSensitiveValue(value: string, fieldType: string): string {
    switch (fieldType) {
      case 'passport_number':
        return value.length > 4 ? `${value.substring(0, 2)}****${value.substring(value.length - 2)}` : '****';
      
      case 'phone':
        return value.length > 6 ? `${value.substring(0, 3)}****${value.substring(value.length - 3)}` : '****';
      
      case 'current_address':
        return '****';
      
      case 'date_of_birth':
        return value.substring(0, 4) + '-**-**';
      
      case 'wechat':
        return value.length > 4 ? `${value.substring(0, 2)}****` : '****';
      
      default:
        return '****';
    }
  }

  /**
   * 检查表格字段编辑权限
   */
  static checkTableFieldEditPermission(
    userRole: string, 
    fieldName: string, 
    formType: string
  ): PermissionCheck {
    // 检查基本表格编辑权限
    const basePermission = this.checkPermission(userRole, PERMISSIONS.TABLE_FIELD_EDIT);
    if (!basePermission.hasPermission) {
      return basePermission;
    }

    // 定义受限字段 - 只有特定角色可以编辑
    const restrictedFields = {
      'admin_only': ['case_id', 'status', 'priority', 'assigned_to'],
      'manager_only': ['validation_status', 'approved_by', 'reviewed_by'],
      'processor_only': ['processing_notes', 'internal_comments']
    };

    // 管理员可以编辑所有字段
    if (userRole === 'admin') {
      return { hasPermission: true };
    }

    // 经理可以编辑除admin_only外的字段
    if (userRole === 'manager') {
      if (restrictedFields.admin_only.includes(fieldName)) {
        return {
          hasPermission: false,
          reason: `Field ${fieldName} requires admin permissions`
        };
      }
      return { hasPermission: true };
    }

    // 文档处理员可以编辑指定字段
    if (userRole === 'document_processor') {
      const allowedFields = [
        'form_data', 'validation_errors', 'processing_notes',
        'completion_percentage', ...restrictedFields.processor_only
      ];
      if (allowedFields.includes(fieldName)) {
        return { hasPermission: true };
      }
      return {
        hasPermission: false,
        reason: `Document processor cannot edit field ${fieldName}`
      };
    }

    // 顾问和客户只能编辑表格数据字段
    if (userRole === 'consultant' || userRole === 'customer') {
      if (fieldName === 'form_data' || fieldName.startsWith('form_data.')) {
        return { hasPermission: true };
      }
      return {
        hasPermission: false,
        reason: `${userRole} can only edit form data fields`
      };
    }

    return {
      hasPermission: false,
      reason: `Unknown role: ${userRole}`
    };
  }

  /**
   * 获取用户可编辑的表格字段列表
   */
  static getEditableTableFields(userRole: string, formType: string): string[] {
    switch (userRole) {
      case 'admin':
        return ['*']; // 可以编辑所有字段
      
      case 'manager':
        return [
          'form_data', 'template_config', 'field_metadata',
          'validation_status', 'validation_errors', 'priority',
          'completion_percentage', 'due_date'
        ];
      
      case 'document_processor':
        return [
          'form_data', 'validation_errors', 'processing_notes',
          'completion_percentage', 'internal_comments'
        ];
      
      case 'consultant':
        return [
          'form_data', 'field_metadata', 'completion_percentage'
        ];
      
      case 'customer':
        return [
          'form_data' // 只能编辑表格数据
        ];
      
      default:
        return [];
    }
  }

  /**
   * 检查批注操作权限
   */
  static checkAnnotationPermission(
    userRole: string,
    action: 'create' | 'read' | 'update' | 'delete' | 'resolve' | 'assign' | 'moderate',
    annotationData?: any,
    userId?: string
  ): PermissionCheck {
    // 首先检查角色级业务规则
    switch (action) {
      case 'resolve':
        // 只有文档处理员、经理、管理员可以解决批注
        if (!['document_processor', 'manager', 'admin'].includes(userRole)) {
          return {
            hasPermission: false,
            reason: 'Only document processors, managers and admins can resolve annotations'
          };
        }
        break;
      
      case 'assign':
      case 'moderate':
        // 只有经理和管理员可以分配和管理批注
        if (!['manager', 'admin'].includes(userRole)) {
          return {
            hasPermission: false,
            reason: 'Only managers and admins can assign or moderate annotations'
          };
        }
        break;
    }

    const permission = `annotation:${action}`;
    const basePermission = this.checkPermission(userRole, permission);
    
    if (!basePermission.hasPermission) {
      return basePermission;
    }

    // 额外的所有权检查
    if (annotationData && userId) {
      switch (action) {
        case 'update':
        case 'delete':
          // 只能修改/删除自己创建的批注，除非是管理员或经理
          if (userRole !== 'admin' && userRole !== 'manager' && 
              annotationData.created_by !== userId) {
            return {
              hasPermission: false,
              reason: 'Can only modify own annotations'
            };
          }
          break;
      }
    }

    return { hasPermission: true };
  }

  /**
   * 获取用户的批注权限范围
   */
  static getAnnotationPermissionScope(userRole: string): {
    canCreate: boolean;
    canReadAll: boolean;
    canUpdateOwn: boolean;
    canUpdateAny: boolean;
    canResolve: boolean;
    canDelete: boolean;
    canModerate: boolean;
  } {
    return {
      canCreate: hasPermission(userRole, PERMISSIONS.ANNOTATION_CREATE),
      canReadAll: hasPermission(userRole, PERMISSIONS.ANNOTATION_VIEW_ALL),
      canUpdateOwn: hasPermission(userRole, PERMISSIONS.ANNOTATION_UPDATE),
      canUpdateAny: ['admin', 'manager'].includes(userRole),
      canResolve: hasPermission(userRole, PERMISSIONS.ANNOTATION_RESOLVE),
      canDelete: hasPermission(userRole, PERMISSIONS.ANNOTATION_DELETE),
      canModerate: ['document_processor', 'manager', 'admin'].includes(userRole)
    };
  }

  /**
   * 获取批注查询过滤器
   */
  static getAnnotationAccessFilter(userId: string, userRole: string): any {
    switch (userRole) {
      case 'admin':
      case 'manager':
        // 管理员和经理可以查看所有批注
        return {};
      
      case 'document_processor':
        // 文档处理员可以查看分配给自己的文档的批注
        return {
          $or: [
            { 'document.assigned_processor': userId },
            { 'document.reviewer_processor': userId },
            { created_by: userId }
          ]
        };
      
      case 'consultant':
        // 顾问可以查看自己案件相关的批注
        return {
          $or: [
            { 'document.case.assigned_consultant': userId },
            { 'document.case.created_by': userId },
            { created_by: userId }
          ]
        };
      
      case 'customer':
        // 客户只能查看自己案件的批注
        return {
          $or: [
            { 'document.case.customer_id': userId },
            { created_by: userId }
          ]
        };
      
      default:
        return { id: null }; // 拒绝访问
    }
  }
}