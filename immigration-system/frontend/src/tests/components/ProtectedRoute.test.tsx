import React from 'react';
import { render, screen } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import { ProtectedRoute } from '../../components/ProtectedRoute';
import { mockDataFactory } from '../../services/mockDataFactory';

// Mock auth store
const mockUseAuthStore = vi.fn();
vi.mock('../../store/auth', () => ({
  useAuthStore: () => mockUseAuthStore()
}));

// Mock Navigate component
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    Navigate: vi.fn(({ to }) => <div data-testid="navigate-mock">Redirecting to {to}</div>)
  };
});

const ProtectedContent = () => <div data-testid="protected-content">Protected Content</div>;

// Mock console.log
const originalConsoleLog = console.log;
beforeEach(() => {
  console.log = vi.fn();
});

afterEach(() => {
  console.log = originalConsoleLog;
  vi.clearAllMocks();
});

describe('ProtectedRoute', () => {
  // 动态测试数据生成
  const generateTestData = (seed: string) => {
    const userData = mockDataFactory.generateCase(`case-${seed}`, { 
      locale: 'zh-CN', 
      seed 
    });
    
    return {
      authenticatedUser: {
        id: userData.customer.id,
        email: userData.customer.email,
        first_name: userData.customer.first_name,
        last_name: userData.customer.last_name,
        role: 'consultant',
        isActive: true
      },
      unauthenticatedState: {
        isAuthenticated: () => false,
        user: null
      },
      authenticatedState: (role: string = 'consultant') => ({
        isAuthenticated: () => true,
        user: {
          id: userData.customer.id,
          email: userData.customer.email,
          first_name: userData.customer.first_name,
          last_name: userData.customer.last_name,
          role,
          isActive: true
        }
      })
    };
  };

  const testData = generateTestData('protected-route-test');

  describe('认证状态测试', () => {
    it('should render protected content when user is authenticated', () => {
      mockUseAuthStore.mockReturnValue(testData.authenticatedState());
      
      render(
        <MemoryRouter>
          <ProtectedRoute>
            <ProtectedContent />
          </ProtectedRoute>
        </MemoryRouter>
      );
      
      // 验证受保护内容显示
      expect(screen.getByTestId('protected-content')).toBeInTheDocument();
      expect(screen.queryByTestId('navigate-mock')).not.toBeInTheDocument();
    });

    it('should redirect to login when user is not authenticated', () => {
      mockUseAuthStore.mockReturnValue(testData.unauthenticatedState);
      
      render(
        <MemoryRouter>
          <ProtectedRoute>
            <ProtectedContent />
          </ProtectedRoute>
        </MemoryRouter>
      );
      
      // 验证重定向到登录页面
      expect(screen.getByTestId('navigate-mock')).toBeInTheDocument();
      expect(screen.getByText('Redirecting to /login')).toBeInTheDocument();
      expect(screen.queryByTestId('protected-content')).not.toBeInTheDocument();
    });

    it('should redirect to custom path when specified', () => {
      mockUseAuthStore.mockReturnValue(testData.unauthenticatedState);
      
      render(
        <MemoryRouter>
          <ProtectedRoute redirectTo="/custom-login">
            <ProtectedContent />
          </ProtectedRoute>
        </MemoryRouter>
      );
      
      // 验证重定向到自定义路径
      expect(screen.getByText('Redirecting to /custom-login')).toBeInTheDocument();
    });
  });

  describe('角色权限测试', () => {
    it('should allow access when user has required role', () => {
      mockUseAuthStore.mockReturnValue(testData.authenticatedState('admin'));
      
      render(
        <MemoryRouter>
          <ProtectedRoute allowedRoles={['admin', 'consultant']}>
            <ProtectedContent />
          </ProtectedRoute>
        </MemoryRouter>
      );
      
      // 验证允许访问
      expect(screen.getByTestId('protected-content')).toBeInTheDocument();
      expect(screen.queryByTestId('navigate-mock')).not.toBeInTheDocument();
    });

    it('should deny access when user lacks required role', () => {
      mockUseAuthStore.mockReturnValue(testData.authenticatedState('user'));
      
      render(
        <MemoryRouter>
          <ProtectedRoute allowedRoles={['admin', 'consultant']}>
            <ProtectedContent />
          </ProtectedRoute>
        </MemoryRouter>
      );
      
      // 验证拒绝访问并重定向
      expect(screen.getByTestId('navigate-mock')).toBeInTheDocument();
      expect(screen.getByText('Redirecting to /unauthorized')).toBeInTheDocument();
      expect(screen.queryByTestId('protected-content')).not.toBeInTheDocument();
    });

    it('should allow access when no role restrictions are set', () => {
      mockUseAuthStore.mockReturnValue(testData.authenticatedState('any-role'));
      
      render(
        <MemoryRouter>
          <ProtectedRoute>
            <ProtectedContent />
          </ProtectedRoute>
        </MemoryRouter>
      );
      
      // 验证无角色限制时允许访问
      expect(screen.getByTestId('protected-content')).toBeInTheDocument();
      expect(screen.queryByTestId('navigate-mock')).not.toBeInTheDocument();
    });
  });

  describe('边界情况测试', () => {
    it('should handle null user in authenticated state', () => {
      mockUseAuthStore.mockReturnValue({
        isAuthenticated: () => true,
        user: null
      });
      
      render(
        <MemoryRouter>
          <ProtectedRoute allowedRoles={['admin']}>
            <ProtectedContent />
          </ProtectedRoute>
        </MemoryRouter>
      );
      
      // 验证用户为null时的处理
      expect(screen.getByTestId('protected-content')).toBeInTheDocument();
    });

    it('should handle empty allowed roles array', () => {
      mockUseAuthStore.mockReturnValue(testData.authenticatedState('any-role'));
      
      render(
        <MemoryRouter>
          <ProtectedRoute allowedRoles={[]}>
            <ProtectedContent />
          </ProtectedRoute>
        </MemoryRouter>
      );
      
      // 验证空角色数组时允许访问
      expect(screen.getByTestId('protected-content')).toBeInTheDocument();
    });

    it('should handle authentication state changes', () => {
      const { rerender } = render(
        <MemoryRouter>
          <ProtectedRoute>
            <ProtectedContent />
          </ProtectedRoute>
        </MemoryRouter>
      );
      
      // 初始状态：未认证
      mockUseAuthStore.mockReturnValue(testData.unauthenticatedState);
      rerender(
        <MemoryRouter>
          <ProtectedRoute>
            <ProtectedContent />
          </ProtectedRoute>
        </MemoryRouter>
      );
      
      expect(screen.getByTestId('navigate-mock')).toBeInTheDocument();
      
      // 状态变化：已认证
      mockUseAuthStore.mockReturnValue(testData.authenticatedState());
      rerender(
        <MemoryRouter>
          <ProtectedRoute>
            <ProtectedContent />
          </ProtectedRoute>
        </MemoryRouter>
      );
      
      expect(screen.getByTestId('protected-content')).toBeInTheDocument();
    });
  });

  describe('数据完整性和Mock验证', () => {
    it('应该验证所有Mock数据完整性', () => {
      const testData = generateTestData('data-integrity-test');
      
      // 验证用户数据完整性
      expect(testData.authenticatedUser.id).toBeDefined();
      expect(testData.authenticatedUser.email).toBeDefined();
      expect(testData.authenticatedUser.role).toBeDefined();
      expect(typeof testData.authenticatedUser.isActive).toBe('boolean');
      
      // 验证认证状态函数
      expect(typeof testData.authenticatedState().isAuthenticated).toBe('function');
      expect(testData.authenticatedState().isAuthenticated()).toBe(true);
      expect(testData.unauthenticatedState.isAuthenticated()).toBe(false);
      
      // 验证无硬编码数据
      const hardcodedPatterns = [
        '张文案', '李复核', 'John Smith', '约翰·史密斯',
        'A1234567', 'zhang@company.com', 'li@company.com'
      ];
      
      const dataStr = JSON.stringify(testData);
      hardcodedPatterns.forEach(pattern => {
        expect(dataStr).not.toContain(pattern);
      });
    });

    it('应该验证数据一致性', () => {
      const testData1 = generateTestData('consistency-test');
      const testData2 = generateTestData('consistency-test');
      
      // 相同种子应生成相同数据
      expect(testData1.authenticatedUser.id).toBe(testData2.authenticatedUser.id);
      expect(testData1.authenticatedUser.email).toBe(testData2.authenticatedUser.email);
      
      // 不同种子应生成不同数据
      const testData3 = generateTestData('different-seed');
      expect(testData1.authenticatedUser.id).not.toBe(testData3.authenticatedUser.id);
    });
  });

  describe('路由集成测试', () => {
    it('should integrate properly with React Router', () => {
      mockUseAuthStore.mockReturnValue(testData.authenticatedState());
      
      render(
        <MemoryRouter initialEntries={['/protected']}>
          <ProtectedRoute>
            <ProtectedContent />
          </ProtectedRoute>
        </MemoryRouter>
      );
      
      // 验证与React Router集成
      expect(screen.getByTestId('protected-content')).toBeInTheDocument();
    });

    it('should handle nested routing scenarios', () => {
      mockUseAuthStore.mockReturnValue(testData.authenticatedState('admin'));
      
      const NestedContent = () => (
        <div data-testid="nested-content">
          <ProtectedRoute allowedRoles={['admin']}>
            <div data-testid="deeply-protected">Deeply Protected</div>
          </ProtectedRoute>
        </div>
      );
      
      render(
        <MemoryRouter>
          <ProtectedRoute>
            <NestedContent />
          </ProtectedRoute>
        </MemoryRouter>
      );
      
      // 验证嵌套路由保护
      expect(screen.getByTestId('nested-content')).toBeInTheDocument();
      expect(screen.getByTestId('deeply-protected')).toBeInTheDocument();
    });
  });
});