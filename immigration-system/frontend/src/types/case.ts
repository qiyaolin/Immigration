/**
 * 案件管理相关类型定义
 * Case Management Type Definitions
 */

// 案件类型枚举
export type CaseType = 'study_permit' | 'work_permit' | 'pr_skilled' | 'pr_experience' | 'pr_family' | 'citizenship';

// 案件状态枚举
export type CaseStatus = 'consultation' | 'document_preparation' | 'submitted' | 'processing' | 'approved' | 'rejected' | 'closed';

// 案件优先级枚举
export type CasePriority = 'low' | 'normal' | 'high' | 'urgent';

// 案件基本信息接口
export interface Case {
  id: string;
  case_number: string;
  customer_id: string;
  case_type: CaseType;
  status: CaseStatus;
  assigned_consultant?: string;
  assigned_processor?: string;
  reviewer_processor?: string;
  priority: CasePriority;
  deadline?: Date;
  notes?: string;
  created_at: Date;
  updated_at: Date;
  
  // 关联数据
  customer?: {
    id: string;
    email: string;
    first_name?: string;
    last_name?: string;
    chinese_name?: string;
  };
  consultant?: {
    id: string;
    email: string;
    first_name?: string;
    last_name?: string;
  };
  processor?: {
    id: string;
    email: string;
    first_name?: string;
    last_name?: string;
  };
  
  // 计算属性
  progress_percentage?: number;
  is_overdue?: boolean;
  days_remaining?: number | null;
}

// 案件列表查询参数
export interface CaseQueryParams {
  page?: number;
  limit?: number;
  status?: CaseStatus;
  case_type?: CaseType;
  priority?: CasePriority;
  assigned_consultant?: string;
  assigned_processor?: string;
  customer_id?: string;
  search?: string;
  sort_by?: 'created_at' | 'updated_at' | 'deadline' | 'case_number';
  sort_order?: 'asc' | 'desc';
  date_from?: string;
  date_to?: string;
}

// 案件列表响应接口
export interface CaseListResponse {
  cases: Case[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

// 创建案件接口
export interface CreateCaseDto {
  customer_id: string;
  case_type: CaseType;
  assigned_consultant?: string;
  assigned_processor?: string;
  priority?: CasePriority;
  deadline?: string;
  notes?: string;
}

// 更新案件接口
export interface UpdateCaseDto {
  case_type?: CaseType;
  status?: CaseStatus;
  assigned_consultant?: string;
  assigned_processor?: string;
  reviewer_processor?: string;
  priority?: CasePriority;
  deadline?: string;
  notes?: string;
}

// 案件状态更新接口
export interface UpdateCaseStatusDto {
  status: CaseStatus;
  notes?: string;
}

// 案件统计信息接口
export interface CaseStats {
  total: number;
  by_status: Record<CaseStatus, number>;
  by_type: Record<CaseType, number>;
  by_priority: Record<CasePriority, number>;
  overdue_count: number;
  completed_this_month: number;
  avg_processing_time: number;
}

// 案件时间线事件接口
export interface CaseTimelineEvent {
  id: string;
  case_id: string;
  event_type: 'status_change' | 'assignment' | 'note' | 'document' | 'task';
  title: string;
  description?: string;
  created_by: string;
  created_at: Date;
  metadata?: Record<string, any>;
  creator?: {
    id: string;
    email: string;
    first_name?: string;
    last_name?: string;
  };
}

// 案件类型选项
export const CASE_TYPE_OPTIONS = [
  { value: 'study_permit', label: '学习许可', color: '#1890ff' },
  { value: 'work_permit', label: '工作许可', color: '#52c41a' },
  { value: 'pr_skilled', label: '技术移民', color: '#fa8c16' },
  { value: 'pr_experience', label: '经验类移民', color: '#eb2f96' },
  { value: 'pr_family', label: '家庭团聚', color: '#722ed1' },
  { value: 'citizenship', label: '入籍申请', color: '#13c2c2' }
] as const;

// 案件状态选项
export const CASE_STATUS_OPTIONS = [
  { value: 'consultation', label: '咨询阶段', color: '#d9d9d9' },
  { value: 'document_preparation', label: '文档准备', color: '#1890ff' },
  { value: 'submitted', label: '已提交', color: '#52c41a' },
  { value: 'processing', label: '处理中', color: '#fa8c16' },
  { value: 'approved', label: '已批准', color: '#52c41a' },
  { value: 'rejected', label: '已拒绝', color: '#ff4d4f' },
  { value: 'closed', label: '已关闭', color: '#8c8c8c' }
] as const;

// 案件优先级选项
export const CASE_PRIORITY_OPTIONS = [
  { value: 'low', label: '低', color: '#52c41a' },
  { value: 'normal', label: '普通', color: '#1890ff' },
  { value: 'high', label: '高', color: '#fa8c16' },
  { value: 'urgent', label: '紧急', color: '#ff4d4f' }
] as const;

// 工具函数：获取案件类型标签
export const getCaseTypeLabel = (type: CaseType): string => {
  const option = CASE_TYPE_OPTIONS.find(opt => opt.value === type);
  return option?.label || type;
};

// 工具函数：获取案件状态标签
export const getCaseStatusLabel = (status: CaseStatus): string => {
  const option = CASE_STATUS_OPTIONS.find(opt => opt.value === status);
  return option?.label || status;
};

// 工具函数：获取案件优先级标签
export const getCasePriorityLabel = (priority: CasePriority): string => {
  const option = CASE_PRIORITY_OPTIONS.find(opt => opt.value === priority);
  return option?.label || priority;
};

// 工具函数：获取案件类型颜色
export const getCaseTypeColor = (type: CaseType): string => {
  const option = CASE_TYPE_OPTIONS.find(opt => opt.value === type);
  return option?.color || '#1890ff';
};

// 工具函数：获取案件状态颜色
export const getCaseStatusColor = (status: CaseStatus): string => {
  const option = CASE_STATUS_OPTIONS.find(opt => opt.value === status);
  return option?.color || '#1890ff';
};

// 工具函数：获取案件优先级颜色
export const getCasePriorityColor = (priority: CasePriority): string => {
  const option = CASE_PRIORITY_OPTIONS.find(opt => opt.value === priority);
  return option?.color || '#1890ff';
};

// 案件进度摘要接口
export interface CaseProgressSummary {
  case_id: string;
  case_number: string;
  overall_progress: number;
  tasks_progress: {
    total: number;
    completed: number;
    in_progress: number;
    pending: number;
    cancelled: number;
    completion_rate: number;
  };
  forms_progress: {
    total: number;
    completed: number;
    in_progress: number;
    draft: number;
    completion_rate: number;
  };
  documents_progress: {
    total: number;
    approved: number;
    under_review: number;
    uploaded: number;
    approval_rate: number;
  };
  status_sync: {
    is_synchronized: boolean;
    recommended_status: CaseStatus;
    current_status: CaseStatus;
    sync_issues: string[];
  };
}

// 表格关联信息接口
export interface FormAssociation {
  id: string;
  form_name: string;
  form_type: string;
  status: string;
  completion_percentage: number;
  associated_task_id?: string;
  last_updated: Date;
}

// 案件表格关联响应接口
export interface CaseTableAssociations {
  forms: FormAssociation[];
  total_associations: number;
  active_associations: number;
}