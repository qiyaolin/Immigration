/**
 * 任务管理相关类型定义
 * Task Management Type Definitions
 */

// 任务状态枚举
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

// 任务优先级枚举
export type TaskPriority = 'low' | 'normal' | 'high' | 'urgent';

// 任务类型枚举
export type TaskType = 
  | 'consultation'
  | 'document_collection'
  | 'document_review'
  | 'form_preparation'
  | 'form_review'
  | 'application_submission'
  | 'follow_up'
  | 'client_communication'
  | 'quality_check'
  | 'final_review';

// 任务基本信息接口
export interface Task {
  id: string;
  case_id: string;
  assigned_to?: string;
  assigned_by: string;
  task_type: TaskType;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_date?: Date;
  completed_at?: Date;
  completion_notes?: string;
  estimated_hours?: number;
  actual_hours?: number;
  created_at: Date;
  updated_at: Date;
  
  // 关联数据
  case?: {
    id: string;
    case_number: string;
    case_type: string;
    customer_name?: string;
  };
  assignee?: {
    id: string;
    email: string;
    first_name?: string;
    last_name?: string;
  };
  assigner?: {
    id: string;
    email: string;
    first_name?: string;
    last_name?: string;
  };
  
  // 计算属性
  progress_percentage?: number;
  is_overdue?: boolean;
  hours_remaining?: number | null;
  urgency_score?: number;
}

// 任务查询参数
export interface TaskQueryParams {
  page?: number;
  limit?: number;
  status?: TaskStatus;
  task_type?: TaskType;
  priority?: TaskPriority;
  assigned_to?: string;
  assigned_by?: string;
  case_id?: string;
  search?: string;
  sort_by?: 'created_at' | 'updated_at' | 'due_date' | 'priority';
  sort_order?: 'asc' | 'desc';
  date_from?: string;
  date_to?: string;
  overdue_only?: boolean;
}

// 任务列表响应接口
export interface TaskListResponse {
  tasks: Task[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

// 创建任务接口
export interface CreateTaskDto {
  case_id: string;
  assigned_to?: string;
  task_type: TaskType;
  title: string;
  description?: string;
  priority?: TaskPriority;
  due_date?: string;
  estimated_hours?: number;
}

// 更新任务接口
export interface UpdateTaskDto {
  assigned_to?: string;
  task_type?: TaskType;
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  due_date?: string;
  estimated_hours?: number;
}

// 完成任务接口
export interface CompleteTaskDto {
  completion_notes?: string;
  actual_hours?: number;
}

// 任务分配接口
export interface AssignTaskDto {
  assigned_to: string;
  notes?: string;
}

// 任务工作负载接口
export interface TaskWorkload {
  user_id: string;
  user_name: string;
  pending_tasks: number;
  in_progress_tasks: number;
  total_estimated_hours: number;
  overdue_tasks: number;
  completion_rate: number;
  avg_completion_time: number;
}

// 任务统计信息接口
export interface TaskStats {
  total: number;
  by_status: Record<TaskStatus, number>;
  by_type: Record<TaskType, number>;
  by_priority: Record<TaskPriority, number>;
  overdue_count: number;
  completed_today: number;
  avg_completion_time: number;
}

// 任务看板列接口
export interface TaskColumn {
  status: TaskStatus;
  title: string;
  tasks: Task[];
  count: number;
}

// 任务类型选项
export const TASK_TYPE_OPTIONS = [
  { value: 'consultation', label: '咨询沟通', color: '#1890ff' },
  { value: 'document_collection', label: '文档收集', color: '#52c41a' },
  { value: 'document_review', label: '文档审核', color: '#fa8c16' },
  { value: 'form_preparation', label: '表格准备', color: '#eb2f96' },
  { value: 'form_review', label: '表格审核', color: '#722ed1' },
  { value: 'application_submission', label: '申请提交', color: '#13c2c2' },
  { value: 'follow_up', label: '后续跟进', color: '#faad14' },
  { value: 'client_communication', label: '客户沟通', color: '#40a9ff' },
  { value: 'quality_check', label: '质量检查', color: '#f759ab' },
  { value: 'final_review', label: '最终审核', color: '#b37feb' }
] as const;

// 任务状态选项
export const TASK_STATUS_OPTIONS = [
  { value: 'pending', label: '待处理', color: '#d9d9d9' },
  { value: 'in_progress', label: '进行中', color: '#1890ff' },
  { value: 'completed', label: '已完成', color: '#52c41a' },
  { value: 'cancelled', label: '已取消', color: '#8c8c8c' }
] as const;

// 任务优先级选项
export const TASK_PRIORITY_OPTIONS = [
  { value: 'low', label: '低', color: '#52c41a' },
  { value: 'normal', label: '普通', color: '#1890ff' },
  { value: 'high', label: '高', color: '#fa8c16' },
  { value: 'urgent', label: '紧急', color: '#ff4d4f' }
] as const;

// 工具函数：获取任务类型标签
export const getTaskTypeLabel = (type: TaskType): string => {
  const option = TASK_TYPE_OPTIONS.find(opt => opt.value === type);
  return option?.label || type;
};

// 工具函数：获取任务状态标签
export const getTaskStatusLabel = (status: TaskStatus): string => {
  const option = TASK_STATUS_OPTIONS.find(opt => opt.value === status);
  return option?.label || status;
};

// 工具函数：获取任务优先级标签
export const getTaskPriorityLabel = (priority: TaskPriority): string => {
  const option = TASK_PRIORITY_OPTIONS.find(opt => opt.value === priority);
  return option?.label || priority;
};

// 工具函数：获取任务类型颜色
export const getTaskTypeColor = (type: TaskType): string => {
  const option = TASK_TYPE_OPTIONS.find(opt => opt.value === type);
  return option?.color || '#1890ff';
};

// 工具函数：获取任务状态颜色
export const getTaskStatusColor = (status: TaskStatus): string => {
  const option = TASK_STATUS_OPTIONS.find(opt => opt.value === status);
  return option?.color || '#1890ff';
};

// 工具函数：获取任务优先级颜色
export const getTaskPriorityColor = (priority: TaskPriority): string => {
  const option = TASK_PRIORITY_OPTIONS.find(opt => opt.value === priority);
  return option?.color || '#1890ff';
};