export const PERMISSIONS = {
  // 案件管理权限
  CASE_CREATE: 'case:create',
  CASE_READ: 'case:read',
  CASE_UPDATE: 'case:update',
  CASE_DELETE: 'case:delete',
  CASE_ASSIGN: 'case:assign',
  CASE_STATUS_UPDATE: 'case:status_update',
  CASE_PRIORITY_UPDATE: 'case:priority_update',
  
  // 案件访问控制
  CASE_READ_ALL: 'case:read_all',        // 查看所有案件
  CASE_READ_ASSIGNED: 'case:read_assigned', // 只能查看分配给自己的案件
  CASE_READ_OWN: 'case:read_own',         // 只能查看自己创建的案件
  
  // 任务管理权限
  TASK_CREATE: 'task:create',
  TASK_READ: 'task:read',
  TASK_UPDATE: 'task:update',
  TASK_DELETE: 'task:delete',
  TASK_ASSIGN: 'task:assign',
  TASK_COMPLETE: 'task:complete',
  
  // 用户管理权限
  USER_CREATE: 'user:create',
  USER_READ: 'user:read',
  USER_UPDATE: 'user:update',
  USER_DELETE: 'user:delete',
  USER_ROLE_UPDATE: 'user:role_update',
  
  // 客户信息权限
  CUSTOMER_CREATE: 'customer:create',
  CUSTOMER_READ: 'customer:read',
  CUSTOMER_UPDATE: 'customer:update',
  CUSTOMER_DELETE: 'customer:delete',
  CUSTOMER_SENSITIVE_READ: 'customer:sensitive_read', // 查看敏感信息
  
  // 文档管理权限
  DOCUMENT_UPLOAD: 'document:upload',
  DOCUMENT_REVIEW: 'document:review',
  DOCUMENT_APPROVE: 'document:approve',
  DOCUMENT_DELETE: 'document:delete',
  DOCUMENT_DOWNLOAD: 'document:download',
  
  // 审计和日志权限
  AUDIT_LOG_READ: 'audit:read',
  AUDIT_LOG_EXPORT: 'audit:export',
  
  // 系统权限
  SYSTEM_CONFIG: 'system:config',
  ANALYTICS_VIEW: 'analytics:view',
  REPORTS_GENERATE: 'reports:generate',
  KPI_VIEW: 'kpi:view',
  
  // 通知权限
  NOTIFICATION_SEND: 'notification:send',
  NOTIFICATION_ADMIN: 'notification:admin',
  
  // 表格管理权限
  FORM_CREATE: 'form:create',
  FORM_READ: 'form:read',
  FORM_UPDATE: 'form:update',
  FORM_DELETE: 'form:delete',
  FORM_VALIDATE: 'form:validate',
  FORM_FINALIZE: 'form:finalize',
  FORM_SUBMIT: 'form:submit',
  FORM_APPROVE: 'form:approve',
  FORM_REJECT: 'form:reject',
  
  // 表格编辑权限
  TABLE_FIELD_EDIT: 'table:field_edit',
  TABLE_STRUCTURE_EDIT: 'table:structure_edit',
  TABLE_READ_ONLY: 'table:read_only',
  TABLE_BULK_EDIT: 'table:bulk_edit',
  TABLE_IMPORT_DATA: 'table:import_data',
  TABLE_EXPORT_DATA: 'table:export_data',
  
  // 批注管理权限
  ANNOTATION_CREATE: 'annotation:create',
  ANNOTATION_READ: 'annotation:read', 
  ANNOTATION_UPDATE: 'annotation:update',
  ANNOTATION_DELETE: 'annotation:delete',
  ANNOTATION_RESOLVE: 'annotation:resolve',
  ANNOTATION_ASSIGN: 'annotation:assign',
  ANNOTATION_BULK_RESOLVE: 'annotation:bulk_resolve',
  ANNOTATION_VIEW_ALL: 'annotation:view_all',
  ANNOTATION_MODERATE: 'annotation:moderate'
};

export const ROLE_PERMISSIONS = {
  admin: Object.values(PERMISSIONS),
  
  manager: [
    // 案件管理
    PERMISSIONS.CASE_READ,
    PERMISSIONS.CASE_READ_ALL,
    PERMISSIONS.CASE_UPDATE,
    PERMISSIONS.CASE_ASSIGN,
    PERMISSIONS.CASE_STATUS_UPDATE,
    PERMISSIONS.CASE_PRIORITY_UPDATE,
    PERMISSIONS.CASE_DELETE,
    
    // 任务管理
    PERMISSIONS.TASK_READ,
    PERMISSIONS.TASK_ASSIGN,
    PERMISSIONS.TASK_UPDATE,
    PERMISSIONS.TASK_DELETE,
    
    // 用户管理
    PERMISSIONS.USER_READ,
    PERMISSIONS.USER_UPDATE,
    PERMISSIONS.USER_CREATE,
    
    // 客户管理
    PERMISSIONS.CUSTOMER_READ,
    PERMISSIONS.CUSTOMER_UPDATE,
    PERMISSIONS.CUSTOMER_SENSITIVE_READ,
    
    // 文档管理
    PERMISSIONS.DOCUMENT_REVIEW,
    PERMISSIONS.DOCUMENT_APPROVE,
    PERMISSIONS.DOCUMENT_DOWNLOAD,
    
    // 表格管理
    PERMISSIONS.FORM_READ,
    PERMISSIONS.FORM_UPDATE,
    PERMISSIONS.FORM_VALIDATE,
    PERMISSIONS.FORM_FINALIZE,
    PERMISSIONS.FORM_APPROVE,
    PERMISSIONS.FORM_REJECT,
    
    // 表格编辑
    PERMISSIONS.TABLE_FIELD_EDIT,
    PERMISSIONS.TABLE_BULK_EDIT,
    PERMISSIONS.TABLE_IMPORT_DATA,
    PERMISSIONS.TABLE_EXPORT_DATA,
    
    // 批注管理
    PERMISSIONS.ANNOTATION_READ,
    PERMISSIONS.ANNOTATION_VIEW_ALL,
    PERMISSIONS.ANNOTATION_ASSIGN,
    PERMISSIONS.ANNOTATION_MODERATE,
    PERMISSIONS.ANNOTATION_BULK_RESOLVE,
    
    // 系统功能
    PERMISSIONS.ANALYTICS_VIEW,
    PERMISSIONS.REPORTS_GENERATE,
    PERMISSIONS.KPI_VIEW,
    PERMISSIONS.AUDIT_LOG_READ,
    PERMISSIONS.NOTIFICATION_SEND
  ],
  
  consultant: [
    // 案件管理
    PERMISSIONS.CASE_CREATE,
    PERMISSIONS.CASE_READ,
    PERMISSIONS.CASE_READ_ASSIGNED,
    PERMISSIONS.CASE_READ_OWN,
    PERMISSIONS.CASE_UPDATE,
    PERMISSIONS.CASE_STATUS_UPDATE,
    
    // 任务管理
    PERMISSIONS.TASK_READ,
    PERMISSIONS.TASK_UPDATE,
    PERMISSIONS.TASK_COMPLETE,
    
    // 客户管理
    PERMISSIONS.CUSTOMER_READ,
    
    // 文档管理
    PERMISSIONS.DOCUMENT_UPLOAD,
    PERMISSIONS.DOCUMENT_DOWNLOAD,
    
    // 表格管理
    PERMISSIONS.FORM_CREATE,
    PERMISSIONS.FORM_READ,
    PERMISSIONS.FORM_UPDATE,
    PERMISSIONS.FORM_SUBMIT,
    
    // 表格编辑
    PERMISSIONS.TABLE_FIELD_EDIT,
    PERMISSIONS.TABLE_READ_ONLY,
    
    // 批注权限
    PERMISSIONS.ANNOTATION_CREATE,
    PERMISSIONS.ANNOTATION_READ,
    PERMISSIONS.ANNOTATION_UPDATE,
    
    // 基础权限
    PERMISSIONS.USER_READ
  ],
  
  document_processor: [
    // 案件查看（分配给自己的）
    PERMISSIONS.CASE_READ,
    PERMISSIONS.CASE_READ_ASSIGNED,
    
    // 任务管理
    PERMISSIONS.TASK_READ,
    PERMISSIONS.TASK_UPDATE,
    PERMISSIONS.TASK_COMPLETE,
    
    // 客户信息（限制）
    PERMISSIONS.CUSTOMER_READ,
    
    // 文档管理（主要职责）
    PERMISSIONS.DOCUMENT_REVIEW,
    PERMISSIONS.DOCUMENT_APPROVE,
    PERMISSIONS.DOCUMENT_UPLOAD,
    PERMISSIONS.DOCUMENT_DOWNLOAD,
    
    // 表格管理
    PERMISSIONS.FORM_READ,
    PERMISSIONS.FORM_UPDATE,
    PERMISSIONS.FORM_VALIDATE,
    
    // 表格编辑
    PERMISSIONS.TABLE_FIELD_EDIT,
    PERMISSIONS.TABLE_READ_ONLY,
    PERMISSIONS.TABLE_EXPORT_DATA,
    
    // 批注权限
    PERMISSIONS.ANNOTATION_CREATE,
    PERMISSIONS.ANNOTATION_READ,
    PERMISSIONS.ANNOTATION_UPDATE,
    PERMISSIONS.ANNOTATION_RESOLVE,
    PERMISSIONS.ANNOTATION_BULK_RESOLVE,
    
    // 基础权限
    PERMISSIONS.USER_READ
  ],
  
  customer: [
    // 只能查看自己的案件
    PERMISSIONS.CASE_READ,
    PERMISSIONS.CASE_READ_OWN,
    
    // 文档上传
    PERMISSIONS.DOCUMENT_UPLOAD,
    PERMISSIONS.DOCUMENT_DOWNLOAD,
    
    // 基本任务查看
    PERMISSIONS.TASK_READ,
    
    // 表格权限（限制）
    PERMISSIONS.FORM_READ,
    
    // 表格编辑（限制）
    PERMISSIONS.TABLE_FIELD_EDIT, // 只能编辑允许的字段
    PERMISSIONS.TABLE_READ_ONLY,
    
    // 批注权限（限制）
    PERMISSIONS.ANNOTATION_CREATE, // 只能对自己的文档创建批注
    PERMISSIONS.ANNOTATION_READ    // 只能查看自己相关的批注
  ]
};

export const hasPermission = (userRole: string, permission: string): boolean => {
  const rolePermissions = ROLE_PERMISSIONS[userRole as keyof typeof ROLE_PERMISSIONS];
  return rolePermissions ? rolePermissions.includes(permission) : false;
};