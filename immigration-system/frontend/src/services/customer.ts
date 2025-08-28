import axios from 'axios';
import { CustomerProfile } from '../types/customer';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

export interface CreateCustomerProfileRequest {
  first_name: string;
  last_name: string;
  chinese_name?: string;
  phone: string;
  wechat?: string;
  date_of_birth: Date;
  passport_number?: string;
  current_address?: string;
  preferred_language?: 'zh-CN' | 'zh-TW' | 'en' | 'fr';
  source_channel?: string;
}

export interface UpdateCustomerProfileRequest extends Partial<CreateCustomerProfileRequest> {}

export interface CustomerSearchFilters {
  search?: string;
  preferred_language?: string;
  source_channel?: string;
  page?: number;
  limit?: number;
}

export interface CustomerSearchResponse {
  customers: CustomerProfile[];
  total: number;
  page: number;
  totalPages: number;
}

export interface CustomerStatistics {
  totalCustomers: number;
  activeCustomers: number;
  languageDistribution: Record<string, number>;
  sourceChannelDistribution: Record<string, number>;
}

const api = axios.create({
  baseURL: `${API_BASE_URL}/api/customers`,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth-storage');
  if (token) {
    try {
      const authData = JSON.parse(token);
      if (authData.state?.token) {
        config.headers.Authorization = `Bearer ${authData.state.token}`;
      }
    } catch (error) {
      console.error('Error parsing auth token:', error);
    }
  }
  return config;
});

export const customerService = {
  async createProfile(data: CreateCustomerProfileRequest): Promise<CustomerProfile> {
    const response = await api.post('/profile', data);
    return response.data.data;
  },

  async getProfile(userId?: string): Promise<CustomerProfile> {
    const url = userId ? `/profile/${userId}` : '/profile';
    const response = await api.get(url);
    return response.data.data;
  },

  async updateProfile(data: UpdateCustomerProfileRequest, userId?: string): Promise<CustomerProfile> {
    const url = userId ? `/profile/${userId}` : '/profile';
    const response = await api.put(url, data);
    return response.data.data;
  },

  async searchCustomers(filters: CustomerSearchFilters): Promise<CustomerSearchResponse> {
    const response = await api.get('/search', { params: filters });
    return response.data.data;
  },

  async deleteProfile(userId: string): Promise<void> {
    await api.delete(`/profile/${userId}`);
  },

  async getStatistics(): Promise<CustomerStatistics> {
    const response = await api.get('/statistics');
    return response.data.data;
  }
};