// 协作审核相关类型定义

export interface ReviewSession {
  id: string;
  caseId: string;
  documentId: string;
  documentName: string;
  status: 'active' | 'completed' | 'paused';
  participants: CollaborativeUser[];
  formData: Record<string, any>;
  annotations: Annotation[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CollaborativeUser {
  id: string;
  name: string;
  email: string;
  role: 'primary' | 'reviewer';
  isOnline: boolean;
  isCurrentUser: boolean;
  avatar?: string;
  lastActive: Date;
}

export interface Annotation {
  id: string;
  type: AnnotationType;
  content: string;
  field: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  position: AnnotationPosition;
  status: 'active' | 'resolved' | 'deleted';
  createdBy: CollaborativeUser;
  createdAt: Date;
  updatedAt?: Date;
  resolvedAt?: Date;
  resolvedBy?: CollaborativeUser;
}

export type AnnotationType = 'required' | 'suggestion' | 'question' | 'info' | 'resolved';

export interface AnnotationPosition {
  field: string;
  selector?: string;
  coordinates?: {
    x: number;
    y: number;
  };
  page?: number;
}

export interface FormFieldValue {
  fieldName: string;
  value: any;
  type: 'text' | 'select' | 'date' | 'number' | 'textarea' | 'checkbox';
  required: boolean;
  validation?: FieldValidation;
}

export interface FieldValidation {
  pattern?: RegExp;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  custom?: (value: any) => boolean | string;
}

export interface FieldLockStatus {
  fieldName: string;
  isLocked: boolean;
  lockedBy?: CollaborativeUser;
  lockedAt?: Date;
  lockDuration?: number; // 毫秒
}

export interface RealtimeEvent {
  type: RealtimeEventType;
  userId: string;
  timestamp: Date;
  data: any;
}

export type RealtimeEventType = 
  | 'user_joined'
  | 'user_left' 
  | 'field_locked'
  | 'field_unlocked'
  | 'field_updated'
  | 'annotation_created'
  | 'annotation_updated'
  | 'annotation_resolved'
  | 'annotation_deleted'
  | 'save_requested'
  | 'save_completed'
  | 'conflict_detected'
  | 'sync_requested';

export interface WebSocketMessage {
  event: string;
  payload: any;
  timestamp: number;
  userId?: string;
}

export interface CollaborationConflict {
  id: string;
  fieldName: string;
  users: CollaborativeUser[];
  values: {
    userId: string;
    value: any;
    timestamp: Date;
  }[];
  status: 'active' | 'resolved';
  createdAt: Date;
  resolvedAt?: Date;
}

// 操作历史记录
export interface OperationHistoryItem {
  id: string;
  type: 'field_update' | 'annotation_create' | 'annotation_resolve' | 'user_join' | 'user_leave' | 'save' | 'sync';
  user: CollaborativeUser;
  field?: string;
  timestamp: Date;
  data?: any;
  description: string;
}

// 自动保存配置
export interface AutoSaveConfig {
  enabled: boolean;
  interval: number; // 毫秒
  maxRetries: number;
  retryDelay: number;
}

// 协作设置
export interface CollaborationSettings {
  autoSave: AutoSaveConfig;
  fieldLockTimeout: number; // 字段锁定超时时间
  conflictResolution: 'manual' | 'last_writer_wins' | 'merge';
  notifications: {
    userJoined: boolean;
    userLeft: boolean;
    annotationCreated: boolean;
    conflictDetected: boolean;
  };
}

// 审核任务状态
export interface ReviewTaskStatus {
  id: string;
  caseId: string;
  documentId: string;
  assignedTo: CollaborativeUser;
  assignedBy: CollaborativeUser;
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  deadline?: Date;
  progress: number; // 0-100
  annotations: Annotation[];
  notes?: string;
}

// 文档预览相关
export interface DocumentPreview {
  id: string;
  name: string;
  type: 'pdf' | 'image' | 'word' | 'excel' | 'text';
  url: string;
  thumbnailUrl?: string;
  pages?: number;
  size: number;
  uploadedAt: Date;
  metadata?: DocumentMetadata;
}

export interface DocumentMetadata {
  author?: string;
  title?: string;
  subject?: string;
  creator?: string;
  producer?: string;
  creationDate?: Date;
  modificationDate?: Date;
  keywords?: string[];
  language?: string;
}

// 表单模板
export interface FormTemplate {
  id: string;
  name: string;
  description: string;
  version: string;
  fields: FormFieldDefinition[];
  validationRules: ValidationRule[];
  createdAt: Date;
  updatedAt: Date;
}

export interface FormFieldDefinition {
  name: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  placeholder?: string;
  defaultValue?: any;
  options?: SelectOption[];
  validation?: FieldValidation;
  dependencies?: FieldDependency[];
  position: {
    row: number;
    col: number;
    width: number;
  };
}

export type FormFieldType = 
  | 'text'
  | 'textarea'
  | 'select'
  | 'multiselect'
  | 'date'
  | 'datetime'
  | 'number'
  | 'email'
  | 'phone'
  | 'url'
  | 'checkbox'
  | 'radio'
  | 'file';

export interface SelectOption {
  value: string | number;
  label: string;
  disabled?: boolean;
  group?: string;
}

export interface FieldDependency {
  field: string;
  condition: 'equals' | 'not_equals' | 'contains' | 'greater_than' | 'less_than';
  value: any;
  action: 'show' | 'hide' | 'enable' | 'disable' | 'require';
}

export interface ValidationRule {
  field: string;
  rules: {
    type: 'required' | 'min_length' | 'max_length' | 'pattern' | 'custom';
    value?: any;
    message: string;
    validator?: (value: any, formData: Record<string, any>) => boolean;
  }[];
}

// API 响应类型
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
  timestamp: Date;
}

export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

// 搜索和过滤
export interface SearchFilters {
  keyword?: string;
  status?: string[];
  type?: string[];
  assignedTo?: string[];
  dateRange?: {
    start: Date;
    end: Date;
  };
  priority?: string[];
}

export interface SortOptions {
  field: string;
  direction: 'asc' | 'desc';
}

// 导出选项
export interface ExportOptions {
  format: 'pdf' | 'excel' | 'csv' | 'json';
  includeAnnotations: boolean;
  includeHistory: boolean;
  dateRange?: {
    start: Date;
    end: Date;
  };
  fields?: string[];
}