/**
 * 任务管理服务
 * Task Management Service
 */

import axios, { AxiosResponse } from 'axios';
import { 
  Task,
  TaskListResponse,
  TaskQueryParams,
  CreateTaskDto,
  UpdateTaskDto,
  CompleteTaskDto,
  AssignTaskDto,
  TaskWorkload,
  TaskStats,
  TaskColumn
} from '../types/task';

// API基础配置
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';
const API_PREFIX = '/api/v1';

// 创建axios实例
const apiClient = axios.create({
  baseURL: `${API_BASE_URL}${API_PREFIX}`,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// 添加请求拦截器，自动添加认证token
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('auth_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// 添加响应拦截器，处理错误
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Token过期，清除本地存储并跳转到登录页
      localStorage.removeItem('auth_token');
      localStorage.removeItem('auth_user');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

/**
 * 任务服务类
 */
export class TaskService {
  /**
   * 获取任务列表
   */
  static async getTasks(params: TaskQueryParams = {}): Promise<TaskListResponse> {
    try {
      const response: AxiosResponse<TaskListResponse> = await apiClient.get('/tasks', {
        params: {
          page: 1,
          limit: 20,
          ...params,
        },
      });
      return response.data;
    } catch (error) {
      console.error('获取任务列表失败:', error);
      throw new Error('获取任务列表失败');
    }
  }

  /**
   * 根据ID获取任务详情
   */
  static async getTaskById(id: string): Promise<Task> {
    try {
      const response: AxiosResponse<{ task: Task }> = await apiClient.get(`/tasks/${id}`);
      return response.data.task;
    } catch (error) {
      console.error('获取任务详情失败:', error);
      throw new Error('获取任务详情失败');
    }
  }

  /**
   * 创建新任务
   */
  static async createTask(taskData: CreateTaskDto): Promise<Task> {
    try {
      const response: AxiosResponse<{ task: Task }> = await apiClient.post('/tasks', taskData);
      return response.data.task;
    } catch (error) {
      console.error('创建任务失败:', error);
      throw new Error('创建任务失败');
    }
  }

  /**
   * 更新任务信息
   */
  static async updateTask(id: string, taskData: UpdateTaskDto): Promise<Task> {
    try {
      const response: AxiosResponse<{ task: Task }> = await apiClient.put(`/tasks/${id}`, taskData);
      return response.data.task;
    } catch (error) {
      console.error('更新任务失败:', error);
      throw new Error('更新任务失败');
    }
  }

  /**
   * 分配任务
   */
  static async assignTask(id: string, assignData: AssignTaskDto): Promise<Task> {
    try {
      const response: AxiosResponse<{ task: Task }> = await apiClient.put(`/tasks/${id}/assign`, assignData);
      return response.data.task;
    } catch (error) {
      console.error('分配任务失败:', error);
      throw new Error('分配任务失败');
    }
  }

  /**
   * 完成任务
   */
  static async completeTask(id: string, completeData: CompleteTaskDto = {}): Promise<Task> {
    try {
      const response: AxiosResponse<{ task: Task }> = await apiClient.put(`/tasks/${id}/complete`, completeData);
      return response.data.task;
    } catch (error) {
      console.error('完成任务失败:', error);
      throw new Error('完成任务失败');
    }
  }

  /**
   * 删除任务
   */
  static async deleteTask(id: string): Promise<void> {
    try {
      await apiClient.delete(`/tasks/${id}`);
    } catch (error) {
      console.error('删除任务失败:', error);
      throw new Error('删除任务失败');
    }
  }

  /**
   * 获取我的任务
   */
  static async getMyTasks(params: TaskQueryParams = {}): Promise<TaskListResponse> {
    try {
      const response: AxiosResponse<TaskListResponse> = await apiClient.get('/tasks/my', {
        params: {
          page: 1,
          limit: 50,
          ...params,
        },
      });
      return response.data;
    } catch (error) {
      console.error('获取我的任务失败:', error);
      throw new Error('获取我的任务失败');
    }
  }

  /**
   * 获取用户工作负载
   */
  static async getUserWorkload(userId: string): Promise<TaskWorkload> {
    try {
      const response: AxiosResponse<{ workload: TaskWorkload }> = await apiClient.get(`/tasks/workload/${userId}`);
      return response.data.workload;
    } catch (error) {
      console.error('获取工作负载失败:', error);
      throw new Error('获取工作负载失败');
    }
  }

  /**
   * 获取任务统计信息
   */
  static async getTaskStats(): Promise<TaskStats> {
    try {
      const response: AxiosResponse<{ stats: TaskStats }> = await apiClient.get('/tasks/stats');
      return response.data.stats;
    } catch (error) {
      console.error('获取任务统计失败:', error);
      throw new Error('获取任务统计失败');
    }
  }

  /**
   * 获取任务看板数据
   */
  static async getTaskBoard(params: Omit<TaskQueryParams, 'status'> = {}): Promise<TaskColumn[]> {
    try {
      const response: AxiosResponse<{ columns: TaskColumn[] }> = await apiClient.get('/tasks/board', {
        params,
      });
      return response.data.columns;
    } catch (error) {
      console.error('获取任务看板失败:', error);
      throw new Error('获取任务看板失败');
    }
  }

  /**
   * 批量分配任务
   */
  static async batchAssignTasks(taskIds: string[], userId: string): Promise<void> {
    try {
      await apiClient.put('/tasks/batch/assign', {
        task_ids: taskIds,
        assigned_to: userId,
      });
    } catch (error) {
      console.error('批量分配任务失败:', error);
      throw new Error('批量分配任务失败');
    }
  }

  /**
   * 批量更新任务状态
   */
  static async batchUpdateStatus(taskIds: string[], status: string): Promise<void> {
    try {
      await apiClient.put('/tasks/batch/status', {
        task_ids: taskIds,
        status,
      });
    } catch (error) {
      console.error('批量更新状态失败:', error);
      throw new Error('批量更新状态失败');
    }
  }

  /**
   * 获取案件相关任务
   */
  static async getCaseTasks(caseId: string): Promise<Task[]> {
    try {
      const response: AxiosResponse<{ tasks: Task[] }> = await apiClient.get(`/cases/${caseId}/tasks`);
      return response.data.tasks;
    } catch (error) {
      console.error('获取案件任务失败:', error);
      throw new Error('获取案件任务失败');
    }
  }

  /**
   * 自动分配任务
   */
  static async autoAssignTask(taskId: string): Promise<Task> {
    try {
      const response: AxiosResponse<{ task: Task }> = await apiClient.put(`/tasks/${taskId}/auto-assign`);
      return response.data.task;
    } catch (error) {
      console.error('自动分配任务失败:', error);
      throw new Error('自动分配任务失败');
    }
  }

  /**
   * 导出任务数据
   */
  static async exportTasks(params: TaskQueryParams = {}): Promise<Blob> {
    try {
      const response = await apiClient.get('/tasks/export', {
        params,
        responseType: 'blob',
      });
      return response.data;
    } catch (error) {
      console.error('导出任务数据失败:', error);
      throw new Error('导出任务数据失败');
    }
  }

  /**
   * 获取任务模板
   */
  static async getTaskTemplates(caseType?: string): Promise<Array<{ type: string; title: string; description: string; estimated_hours: number }>> {
    try {
      const response = await apiClient.get('/tasks/templates', {
        params: { case_type: caseType },
      });
      return response.data.templates;
    } catch (error) {
      console.error('获取任务模板失败:', error);
      return [];
    }
  }

  /**
   * 根据模板创建任务
   */
  static async createTaskFromTemplate(caseId: string, templateType: string): Promise<Task> {
    try {
      const response: AxiosResponse<{ task: Task }> = await apiClient.post('/tasks/from-template', {
        case_id: caseId,
        template_type: templateType,
      });
      return response.data.task;
    } catch (error) {
      console.error('根据模板创建任务失败:', error);
      throw new Error('根据模板创建任务失败');
    }
  }
}

// 导出默认实例
export default TaskService;