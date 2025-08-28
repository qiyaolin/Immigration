/**
 * 案件管理服务
 * Case Management Service
 */

import axios, { AxiosResponse } from 'axios';
import { 
  Case, 
  CaseListResponse, 
  CaseQueryParams,
  CreateCaseDto,
  UpdateCaseDto,
  UpdateCaseStatusDto,
  CaseStats,
  CaseTimelineEvent
} from '../types/case';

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
 * 案件服务类
 */
export class CaseService {
  /**
   * 获取案件列表
   */
  static async getCases(params: CaseQueryParams = {}): Promise<CaseListResponse> {
    try {
      const response: AxiosResponse<{
        success: boolean;
        cases: Case[];
        total: number;
        page: number;
        limit: number;
        total_pages: number;
      }> = await apiClient.get('/cases', {
        params: {
          page: 1,
          limit: 20,
          ...params,
        },
      });
      
      return {
        cases: response.data.cases,
        total: response.data.total,
        page: response.data.page,
        limit: response.data.limit,
        total_pages: response.data.total_pages
      };
    } catch (error) {
      console.error('获取案件列表失败:', error);
      throw new Error('获取案件列表失败');
    }
  }

  /**
   * 根据ID获取案件详情
   */
  static async getCaseById(id: string): Promise<Case> {
    try {
      const response: AxiosResponse<{ success: boolean; case: Case }> = await apiClient.get(`/cases/${id}`);
      return response.data.case;
    } catch (error) {
      console.error('获取案件详情失败:', error);
      throw new Error('获取案件详情失败');
    }
  }

  /**
   * 创建新案件
   */
  static async createCase(caseData: CreateCaseDto): Promise<Case> {
    try {
      const response: AxiosResponse<{ success: boolean; case: Case }> = await apiClient.post('/cases', caseData);
      return response.data.case;
    } catch (error) {
      console.error('创建案件失败:', error);
      throw new Error('创建案件失败');
    }
  }

  /**
   * 更新案件信息
   */
  static async updateCase(id: string, caseData: UpdateCaseDto): Promise<Case> {
    try {
      const response: AxiosResponse<{ success: boolean; case: Case }> = await apiClient.put(`/cases/${id}`, caseData);
      return response.data.case;
    } catch (error) {
      console.error('更新案件失败:', error);
      throw new Error('更新案件失败');
    }
  }

  /**
   * 更新案件状态
   */
  static async updateCaseStatus(id: string, statusData: UpdateCaseStatusDto): Promise<Case> {
    try {
      const response: AxiosResponse<{ success: boolean; case: Case }> = await apiClient.put(`/cases/${id}/status`, statusData);
      return response.data.case;
    } catch (error) {
      console.error('更新案件状态失败:', error);
      throw new Error('更新案件状态失败');
    }
  }

  /**
   * 删除案件
   */
  static async deleteCase(id: string): Promise<void> {
    try {
      await apiClient.delete(`/cases/${id}`);
    } catch (error) {
      console.error('删除案件失败:', error);
      throw new Error('删除案件失败');
    }
  }

  /**
   * 获取案件时间线
   */
  static async getCaseTimeline(id: string): Promise<CaseTimelineEvent[]> {
    try {
      const response: AxiosResponse<{ 
        success: boolean; 
        timeline: CaseTimelineEvent[];
        case_id: string;
        case_number: string;
      }> = await apiClient.get(`/cases/${id}/timeline`);
      return response.data.timeline;
    } catch (error) {
      console.error('获取案件时间线失败:', error);
      throw new Error('获取案件时间线失败');
    }
  }

  /**
   * 获取案件统计信息
   */
  static async getCaseStats(): Promise<CaseStats> {
    try {
      const response: AxiosResponse<{ stats: CaseStats }> = await apiClient.get('/cases/stats');
      return response.data.stats;
    } catch (error) {
      console.error('获取案件统计失败:', error);
      throw new Error('获取案件统计失败');
    }
  }

  /**
   * 批量更新案件状态
   */
  static async batchUpdateStatus(ids: string[], status: string): Promise<void> {
    try {
      await apiClient.put('/cases/batch/status', {
        case_ids: ids,
        status,
      });
    } catch (error) {
      console.error('批量更新状态失败:', error);
      throw new Error('批量更新状态失败');
    }
  }

  /**
   * 导出案件数据
   */
  static async exportCases(params: CaseQueryParams = {}): Promise<Blob> {
    try {
      const response = await apiClient.get('/cases/export', {
        params,
        responseType: 'blob',
      });
      return response.data;
    } catch (error) {
      console.error('导出案件数据失败:', error);
      throw new Error('导出案件数据失败');
    }
  }

  /**
   * 获取我的案件（当前用户作为顾问或文案）
   */
  static async getMyCases(params: CaseQueryParams = {}): Promise<CaseListResponse> {
    try {
      const response: AxiosResponse<{
        success: boolean;
        cases: Case[];
        total: number;
        page: number;
        limit: number;
        total_pages: number;
      }> = await apiClient.get('/cases/my', {
        params: {
          page: 1,
          limit: 20,
          ...params,
        },
      });
      
      return {
        cases: response.data.cases,
        total: response.data.total,
        page: response.data.page,
        limit: response.data.limit,
        total_pages: response.data.total_pages
      };
    } catch (error) {
      console.error('获取我的案件失败:', error);
      throw new Error('获取我的案件失败');
    }
  }

  /**
   * 分配案件顾问
   */
  static async assignConsultant(caseId: string, consultantId: string): Promise<Case> {
    try {
      const response: AxiosResponse<{ success: boolean; case: Case }> = await apiClient.put(`/cases/${caseId}/assign-consultant`, {
        consultant_id: consultantId,
      });
      return response.data.case;
    } catch (error) {
      console.error('分配顾问失败:', error);
      throw new Error('分配顾问失败');
    }
  }

  /**
   * 分配案件文案
   */
  static async assignProcessor(caseId: string, processorId: string): Promise<Case> {
    try {
      const response: AxiosResponse<{ success: boolean; case: Case }> = await apiClient.put(`/cases/${caseId}/assign-processor`, {
        processor_id: processorId,
      });
      return response.data.case;
    } catch (error) {
      console.error('分配文案失败:', error);
      throw new Error('分配文案失败');
    }
  }

  /**
   * 获取案件相关的用户建议（用于自动完成）
   */
  static async getUserSuggestions(role: 'consultant' | 'processor'): Promise<Array<{ id: string; name: string; email: string }>> {
    try {
      const response = await apiClient.get(`/users/suggestions?role=${role}`);
      return response.data.users;
    } catch (error) {
      console.error('获取用户建议失败:', error);
      return [];
    }
  }

  /**
   * 获取客户建议（用于案件创建时的自动完成）
   */
  static async getCustomerSuggestions(query: string): Promise<Array<{ id: string; name: string; email: string }>> {
    try {
      const response = await apiClient.get(`/customers/suggestions?q=${encodeURIComponent(query)}`);
      return response.data.customers;
    } catch (error) {
      console.error('获取客户建议失败:', error);
      return [];
    }
  }

  /**
   * 获取案件进度摘要
   */
  static async getCaseProgress(id: string): Promise<CaseProgressSummary> {
    try {
      const response: AxiosResponse<{ success: boolean; progress: CaseProgressSummary }> = await apiClient.get(`/cases/${id}/progress`);
      return response.data.progress;
    } catch (error) {
      console.error('获取案件进度失败:', error);
      throw new Error('获取案件进度失败');
    }
  }

  /**
   * 同步案件状态
   */
  static async syncCaseStatus(id: string): Promise<{
    synchronized: boolean;
    oldStatus: string;
    newStatus: string;
    reason: string;
  }> {
    try {
      const response: AxiosResponse<{ 
        success: boolean; 
        sync_result: {
          synchronized: boolean;
          oldStatus: string;
          newStatus: string;
          reason: string;
        }
      }> = await apiClient.post(`/cases/${id}/sync-status`);
      return response.data.sync_result;
    } catch (error) {
      console.error('同步案件状态失败:', error);
      throw new Error('同步案件状态失败');
    }
  }

  /**
   * 关联表格到案件
   */
  static async associateTable(
    id: string, 
    formType: string, 
    taskType?: string
  ): Promise<{
    form: any;
    task?: any;
    association_id: string;
  }> {
    try {
      const response: AxiosResponse<{ 
        success: boolean; 
        association: {
          form: any;
          task?: any;
          association_id: string;
        }
      }> = await apiClient.post(`/cases/${id}/associate-table`, {
        form_type: formType,
        task_type: taskType
      });
      return response.data.association;
    } catch (error) {
      console.error('关联表格失败:', error);
      throw new Error('关联表格失败');
    }
  }

  /**
   * 批量更新案件相关实体
   */
  static async batchUpdateCaseEntities(
    id: string,
    updates: {
      tasks?: { ids: string[]; status: string }[];
      forms?: { ids: string[]; status: string }[];
      documents?: { ids: string[]; status: string }[];
      case_status?: string;
    }
  ): Promise<{
    updated_tasks: number;
    updated_forms: number;
    updated_documents: number;
    case_status_updated: boolean;
    final_progress: CaseProgressSummary;
  }> {
    try {
      const response: AxiosResponse<{ 
        success: boolean; 
        result: {
          updated_tasks: number;
          updated_forms: number;
          updated_documents: number;
          case_status_updated: boolean;
          final_progress: CaseProgressSummary;
        }
      }> = await apiClient.put(`/cases/${id}/batch-update`, { updates });
      return response.data.result;
    } catch (error) {
      console.error('批量更新失败:', error);
      throw new Error('批量更新失败');
    }
  }

  /**
   * 获取案件表格关联
   */
  static async getTableAssociations(id: string): Promise<{
    forms: Array<{
      id: string;
      form_name: string;
      form_type: string;
      status: string;
      completion_percentage: number;
      associated_task_id?: string;
      last_updated: Date;
    }>;
    total_associations: number;
    active_associations: number;
  }> {
    try {
      const response: AxiosResponse<{ 
        success: boolean; 
        associations: {
          forms: Array<{
            id: string;
            form_name: string;
            form_type: string;
            status: string;
            completion_percentage: number;
            associated_task_id?: string;
            last_updated: Date;
          }>;
          total_associations: number;
          active_associations: number;
        }
      }> = await apiClient.get(`/cases/${id}/table-associations`);
      return response.data.associations;
    } catch (error) {
      console.error('获取表格关联失败:', error);
      throw new Error('获取表格关联失败');
    }
  }

  /**
   * 启用自动状态同步
   */
  static async enableAutoSync(id: string): Promise<boolean> {
    try {
      const response: AxiosResponse<{ success: boolean }> = await apiClient.post(`/cases/${id}/enable-auto-sync`);
      return response.data.success;
    } catch (error) {
      console.error('启用自动同步失败:', error);
      throw new Error('启用自动同步失败');
    }
  }
}

// 导出默认实例
export default CaseService;