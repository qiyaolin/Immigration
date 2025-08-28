import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { authService } from '../services/auth';
import { User } from '../types/auth';

interface AuthState {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  isAuthenticated: () => boolean;
  validateSession: () => Promise<boolean>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      loading: false,
      
      login: async (email: string, password: string) => {
        set({ loading: true });
        try {
          const response = await authService.login(email, password);
          localStorage.setItem('auth-token', response.token);
          set({ 
            user: response.user, 
            token: response.token, 
            loading: false 
          });
        } catch (error) {
          set({ loading: false });
          throw error;
        }
      },
      
      logout: () => {
        authService.logout();
        set({ user: null, token: null });
      },
      
      isAuthenticated: () => {
        const { token } = get();
        return !!token;
      },

      validateSession: async () => {
        const { token } = get();
        if (!token) return false;

        try {
          const response = await authService.validateToken();
          if (response.valid) {
            set({ user: response.user });
            return true;
          } else {
            set({ user: null, token: null });
            return false;
          }
        } catch (error) {
          set({ user: null, token: null });
          return false;
        }
      }
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({ 
        user: state.user, 
        token: state.token 
      })
    }
  )
);