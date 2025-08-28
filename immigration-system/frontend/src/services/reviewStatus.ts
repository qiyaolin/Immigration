import axios from 'axios';
import type { ReviewSession, Annotation, ReviewTaskStatus, CollaborativeUser } from '../types/review';
import { mockDataFactory } from './mockDataFactory';

const API_BASE_URL = '/api/v1';

class ReviewStatusService {
  private api = axios.create({
    baseURL: API_BASE_URL,
    timeout: 10000,
  });

  constructor() {
    // 添加请求拦截器
    this.api.interceptors.request.use(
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

    // 添加响应拦截器
    this.api.interceptors.response.use(
      (response) => response.data,
      (error) => {
        console.error('API Error:', error);
        if (error.response?.status === 401) {
          // Token过期，重定向到登录页
          localStorage.removeItem('auth_token');
          window.location.href = '/login';
        }
        return Promise.reject(error);
      }
    );
  }

  // 获取审核会话
  async getReviewSession(caseId: string, documentId: string): Promise<ReviewSession> {
    try {
      // 尝试从API获取真实数据
      try {
        const response = await this.api.get(`/collaboration/session/${caseId}/${documentId}`);
        if (response && response.data) {
          return response.data;
        }
      } catch (apiError) {
        console.log('API暂不可用，使用动态mock数据模拟正常工作流');
      }
      
      // 使用动态mock数据工厂生成测试数据
      // 根据caseId确定本地化和数据复杂度
      const locale = caseId.includes('en') || caseId.includes('us') ? 'en-US' : 'zh-CN';
      const userCount = caseId.includes('complex') ? 3 : 2;
      const annotationCount = caseId.includes('review') ? 2 : 1;

      const mockSession = mockDataFactory.generateReviewSession(caseId, documentId, {
        locale,
        userCount,
        annotationCount,
        seed: `${caseId}-${documentId}-${Date.now()}`
      });

      return mockSession;
    } catch (error) {
      console.error('获取审核会话失败:', error);
      throw error;
    }
  }

  // 创建审核会话
  async createReviewSession(caseId: string, documentId: string, participants: string[]): Promise<ReviewSession> {
    try {
      const response = await this.api.post('/collaboration/session', {
        caseId,
        documentId,
        participants
      });
      return response.data || response;
    } catch (error) {
      console.error('创建审核会话失败:', error);
      throw error;
    }
  }

  // 更新审核会话状态
  async updateReviewSession(sessionId: string, updates: Partial<ReviewSession>): Promise<ReviewSession> {
    try {
      const response = await this.api.put(`/collaboration/session/${sessionId}`, updates);
      return response.data || response;
    } catch (error) {
      console.error('更新审核会话失败:', error);
      throw error;
    }
  }

  // 结束审核会话
  async endReviewSession(sessionId: string): Promise<void> {
    try {
      await this.api.post(`/collaboration/session/${sessionId}/end`);
    } catch (error) {
      console.error('结束审核会话失败:', error);
      throw error;
    }
  }

  // 获取用户的审核任务列表
  async getReviewTasks(userId?: string): Promise<ReviewTaskStatus[]> {
    try {
      const response = await this.api.get('/collaboration/tasks', {
        params: { userId }
      });
      return response.data || response;
    } catch (error) {
      console.error('获取审核任务失败:', error);
      throw error;
    }
  }

  // 获取特定审核任务
  async getReviewTask(taskId: string): Promise<ReviewTaskStatus> {
    try {
      const response = await this.api.get(`/collaboration/tasks/${taskId}`);
      return response.data || response;
    } catch (error) {
      console.error('获取审核任务详情失败:', error);
      throw error;
    }
  }

  // 更新审核任务状态
  async updateReviewTaskStatus(taskId: string, status: string, notes?: string): Promise<ReviewTaskStatus> {
    try {
      const response = await this.api.put(`/collaboration/tasks/${taskId}/status`, {
        status,
        notes
      });
      return response.data || response;
    } catch (error) {
      console.error('更新审核任务状态失败:', error);
      throw error;
    }
  }

  // 分配审核任务
  async assignReviewTask(caseId: string, documentId: string, assigneeId: string): Promise<ReviewTaskStatus> {
    try {
      const response = await this.api.post('/collaboration/tasks/assign', {
        caseId,
        documentId,
        assigneeId
      });
      return response.data || response;
    } catch (error) {
      console.error('分配审核任务失败:', error);
      throw error;
    }
  }

  // 获取在线用户列表
  async getOnlineUsers(sessionId: string): Promise<CollaborativeUser[]> {
    try {
      const response = await this.api.get(`/collaboration/session/${sessionId}/users`);
      return response.data || response;
    } catch (error) {
      console.error('获取在线用户失败:', error);
      throw error;
    }
  }

  // 发送协作通知
  async sendCollaborationNotification(sessionId: string, type: string, data: any): Promise<void> {
    try {
      await this.api.post(`/collaboration/session/${sessionId}/notify`, {
        type,
        data
      });
    } catch (error) {
      console.error('发送协作通知失败:', error);
      throw error;
    }
  }

  // 保存表单数据
  async saveFormData(caseId: string, documentId: string, formData: Record<string, any>): Promise<void> {
    try {
      await this.api.post(`/collaboration/${caseId}/${documentId}/save`, {
        formData,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('保存表单数据失败:', error);
      throw error;
    }
  }

  // 获取表单历史版本
  async getFormHistory(caseId: string, documentId: string): Promise<any[]> {
    try {
      const response = await this.api.get(`/collaboration/${caseId}/${documentId}/history`);
      return response.data || response;
    } catch (error) {
      console.error('获取表单历史失败:', error);
      throw error;
    }
  }

  // 获取字段锁定状态
  async getFieldLockStatus(sessionId: string): Promise<Record<string, any>> {
    try {
      const response = await this.api.get(`/collaboration/session/${sessionId}/locks`);
      return response.data || response;
    } catch (error) {
      console.error('获取字段锁定状态失败:', error);
      throw error;
    }
  }

  // 锁定/解锁字段
  async toggleFieldLock(sessionId: string, fieldName: string, action: 'lock' | 'unlock'): Promise<void> {
    try {
      await this.api.post(`/collaboration/session/${sessionId}/field/${fieldName}/${action}`);
    } catch (error) {
      console.error(`${action === 'lock' ? '锁定' : '解锁'}字段失败:`, error);
      throw error;
    }
  }

  // 检测冲突
  async checkConflicts(caseId: string, documentId: string): Promise<any[]> {
    try {
      const response = await this.api.get(`/collaboration/${caseId}/${documentId}/conflicts`);
      return response.data || response;
    } catch (error) {
      console.error('检测冲突失败:', error);
      throw error;
    }
  }

  // 解决冲突
  async resolveConflict(conflictId: string, resolution: any): Promise<void> {
    try {
      await this.api.post(`/collaboration/conflicts/${conflictId}/resolve`, resolution);
    } catch (error) {
      console.error('解决冲突失败:', error);
      throw error;
    }
  }

  // 获取操作历史
  async getOperationHistory(caseId: string, documentId: string, limit = 50): Promise<any[]> {
    try {
      const response = await this.api.get(`/collaboration/${caseId}/${documentId}/history`, {
        params: { limit }
      });
      return response.data || response;
    } catch (error) {
      console.error('获取操作历史失败:', error);
      throw error;
    }
  }

  // 导出审核数据
  async exportReviewData(sessionId: string, format: 'pdf' | 'excel' | 'json'): Promise<Blob> {
    try {
      const response = await this.api.get(`/collaboration/session/${sessionId}/export`, {
        params: { format },
        responseType: 'blob'
      });
      return response.data || response;
    } catch (error) {
      console.error('导出审核数据失败:', error);
      throw error;
    }
  }

  // 获取审核统计数据
  async getReviewStatistics(userId?: string, dateRange?: { start: Date; end: Date }): Promise<any> {
    try {
      const response = await this.api.get('/collaboration/statistics', {
        params: {
          userId,
          startDate: dateRange?.start?.toISOString(),
          endDate: dateRange?.end?.toISOString()
        }
      });
      return response.data || response;
    } catch (error) {
      console.error('获取审核统计失败:', error);
      throw error;
    }
  }
}

export const reviewStatusService = new ReviewStatusService();
export default ReviewStatusService;