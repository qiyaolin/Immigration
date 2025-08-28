export interface User {
  id: string;
  email: string;
  role: 'customer' | 'consultant' | 'document_processor' | 'manager' | 'admin';
  status: 'active' | 'inactive' | 'pending';
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: User;
}

export interface AuthState {
  user: User | null;
  token: string | null;
  loading: boolean;
  isAuthenticated: boolean;
}