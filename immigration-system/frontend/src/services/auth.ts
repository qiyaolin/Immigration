import axios from 'axios';
import { LoginCredentials, LoginResponse } from '../types/auth';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

const authAPI = axios.create({
  baseURL: `${API_URL}/auth`,
  headers: {
    'Content-Type': 'application/json',
  },
});

authAPI.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth-token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const authService = {
  async login(email: string, password: string): Promise<LoginResponse> {
    const response = await authAPI.post('/login', { email, password });
    return response.data;
  },

  async register(email: string, password: string, role: string = 'customer'): Promise<any> {
    const response = await authAPI.post('/register', { email, password, role });
    return response.data;
  },

  async validateToken(): Promise<any> {
    const response = await authAPI.get('/validate');
    return response.data;
  },

  async logout(): Promise<void> {
    localStorage.removeItem('auth-token');
  }
};