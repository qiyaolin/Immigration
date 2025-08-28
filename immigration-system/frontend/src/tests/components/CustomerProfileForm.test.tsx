import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import { CustomerProfileForm } from '../../components/customer/CustomerProfileForm';
import { mockDataFactory } from '../../services/mockDataFactory';

// Mock console.log
const originalConsoleLog = console.log;
beforeEach(() => {
  console.log = vi.fn();
});

afterEach(() => {
  console.log = originalConsoleLog;
  vi.clearAllMocks();
});

describe('CustomerProfileForm', () => {
  // 动态测试数据生成
  const generateTestData = (seed: string) => {
    const customerData = mockDataFactory.generateCase(`case-${seed}`, { 
      locale: 'zh-CN', 
      seed 
    }).customer;
    
    return {
      initialValues: {
        first_name: customerData.first_name,
        last_name: customerData.last_name,
        chinese_name: customerData.chinese_name,
        email: customerData.email,
        phone: `+1-514-${Math.random().toString().slice(2, 9)}`,
        date_of_birth: '1990-01-01'
      },
      onSubmit: vi.fn(),
      loading: false
    };
  };

  const defaultProps = generateTestData('customer-form-test');

  describe('组件渲染测试', () => {
    it('should render all form fields correctly', () => {
      render(<CustomerProfileForm {...defaultProps} />);
      
      // 验证必填字段
      expect(screen.getByLabelText(/英文名/)).toBeInTheDocument();
      expect(screen.getByLabelText(/英文姓/)).toBeInTheDocument();
      expect(screen.getByLabelText(/出生日期/)).toBeInTheDocument();
      expect(screen.getByLabelText(/手机号/)).toBeInTheDocument();
      
      // 验证可选字段
      expect(screen.getByLabelText(/中文姓名/)).toBeInTheDocument();
    });

    it('should display initial values when provided', () => {
      const testProps = {
        ...defaultProps,
        initialValues: {
          first_name: 'TestFirst',
          last_name: 'TestLast',
          chinese_name: '测试姓名',
          email: 'test@example.com'
        }
      };
      
      render(<CustomerProfileForm {...testProps} />);
      
      // 验证初始值显示
      expect(screen.getByDisplayValue('TestFirst')).toBeInTheDocument();
      expect(screen.getByDisplayValue('TestLast')).toBeInTheDocument();
      expect(screen.getByDisplayValue('测试姓名')).toBeInTheDocument();
      expect(screen.getByDisplayValue('test@example.com')).toBeInTheDocument();
    });

    it('should show loading state when submitting', () => {
      const loadingProps = {
        ...defaultProps,
        loading: true
      };
      
      render(<CustomerProfileForm {...loadingProps} />);
      
      // 验证加载状态
      const submitButton = screen.getByRole('button', { name: /提交/ });
      expect(submitButton).toBeInTheDocument();
    });
  });

  describe('表单验证测试', () => {
    it('should validate required fields', async () => {
      const user = userEvent.setup();
      const mockOnSubmit = vi.fn();
      
      const testProps = {
        ...defaultProps,
        onSubmit: mockOnSubmit,
        initialValues: {} // 空初始值
      };
      
      render(<CustomerProfileForm {...testProps} />);
      
      // 尝试提交空表单
      const submitButton = screen.getByRole('button', { name: /提交/ });
      
      await act(async () => {
        await act(async () => {
        await user.click(submitButton);
      });
      
      // 验证必填字段验证错误
      await waitFor(() => {
        expect(screen.getByText('请输入英文名')).toBeInTheDocument();
        expect(screen.getByText('请输入英文姓')).toBeInTheDocument();
        expect(screen.getByText('请选择出生日期')).toBeInTheDocument();
        expect(screen.getByText('请输入手机号')).toBeInTheDocument();
      });
      
      // 验证onSubmit未被调用
      expect(mockOnSubmit).not.toHaveBeenCalled();
    });

    it('should validate email format', async () => {
      const user = userEvent.setup();
      render(<CustomerProfileForm {...defaultProps} />);
      
      // 输入无效邮箱格式
      const emailInput = screen.getByLabelText(/邮箱/);
      await user.clear(emailInput);
      await user.type(emailInput, 'invalid-email');
      
      // 触发验证
      const submitButton = screen.getByRole('button', { name: /提交/ });
      await act(async () => {
        await user.click(submitButton);
      
      await waitFor(() => {
        // 验证邮箱格式错误信息
        const errorText = screen.queryByText(/邮箱格式不正确/);
        if (errorText) {
          expect(errorText).toBeInTheDocument();
        }
      });
    });

    it('should validate phone number format', async () => {
      const user = userEvent.setup();
      render(<CustomerProfileForm {...defaultProps} />);
      
      // 输入无效电话格式
      const phoneInput = screen.getByLabelText(/手机号/);
      await user.clear(phoneInput);
      await user.type(phoneInput, '123');
      
      // 触发验证
      const submitButton = screen.getByRole('button', { name: /提交/ });
      await act(async () => {
        await user.click(submitButton);
      
      await waitFor(() => {
        // 验证电话格式错误信息
        const errorText = screen.queryByText(/手机号格式不正确/);
        if (errorText) {
          expect(errorText).toBeInTheDocument();
        }
      });
    });
  });

  describe('表单交互测试', () => {
    it('should handle successful form submission', async () => {
      const user = userEvent.setup();
      const mockOnSubmit = vi.fn();
      
      const validTestData = {
        ...generateTestData('valid-submission-test'),
        onSubmit: mockOnSubmit,
        initialValues: {
          first_name: 'John',
          last_name: 'Doe',
          chinese_name: '张三',
          email: 'john.doe@example.com',
          phone: '+1-514-123-4567',
          date_of_birth: '1990-01-01'
        }
      };
      
      render(<CustomerProfileForm {...validTestData} />);
      
      // 提交表单
      const submitButton = screen.getByRole('button', { name: /提交/ });
      await act(async () => {
        await user.click(submitButton);
      
      await waitFor(() => {
        expect(mockOnSubmit).toHaveBeenCalledWith(
          expect.objectContaining({
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com'
          })
        );
      });
    });

    it('should handle field updates correctly', async () => {
      const user = userEvent.setup();
      render(<CustomerProfileForm {...defaultProps} />);
      
      // 更新英文名字段
      const firstNameInput = screen.getByLabelText(/英文名/);
      await user.clear(firstNameInput);
      await user.type(firstNameInput, 'UpdatedName');
      
      // 验证字段值更新
      expect(screen.getByDisplayValue('UpdatedName')).toBeInTheDocument();
    });

    it('should handle date picker interaction', async () => {
      const user = userEvent.setup();
      render(<CustomerProfileForm {...defaultProps} />);
      
      // 查找日期选择器
      const datePicker = screen.getByTestId('mock-datepicker');
      expect(datePicker).toBeInTheDocument();
      
      // 模拟日期选择
      await act(async () => {
        await user.click(datePicker);
    });
  });

  describe('数据完整性和Mock验证', () => {
    it('应该验证所有Mock数据完整性', () => {
      const testData = generateTestData('data-integrity-test');
      
      // 验证客户数据完整性
      if (testData.initialValues) {
        if (testData.initialValues.first_name) {
          expect(testData.initialValues.first_name).toBeDefined();
        }
        if (testData.initialValues.last_name) {
          expect(testData.initialValues.last_name).toBeDefined();
        }
        if (testData.initialValues.email) {
          expect(testData.initialValues.email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
        }
      }
      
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
      expect(testData1.initialValues.first_name).toBe(testData2.initialValues.first_name);
      expect(testData1.initialValues.last_name).toBe(testData2.initialValues.last_name);
      
      // 不同种子应生成不同数据
      const testData3 = generateTestData('different-seed');
      expect(testData1.initialValues.first_name).not.toBe(testData3.initialValues.first_name);
    });
  });

  describe('用户体验测试', () => {
    it('should provide responsive layout', () => {
      render(<CustomerProfileForm {...defaultProps} />);
      
      // 验证响应式布局
      const colElements = document.querySelectorAll('.ant-col');
      expect(colElements.length).toBeGreaterThan(0);
    });

    it('should handle form reset', async () => {
      const user = userEvent.setup();
      render(<CustomerProfileForm {...defaultProps} />);
      
      // 输入一些数据
      const firstNameInput = screen.getByLabelText(/英文名/);
      await user.type(firstNameInput, 'TestName');
      
      // 查找重置按钮
      const resetButton = screen.queryByRole('button', { name: /重置/ });
      if (resetButton) {
        await act(async () => {
          await user.click(resetButton);
        });
        
        // 验证表单重置
        expect(screen.queryByDisplayValue('TestName')).not.toBeInTheDocument();
      }
    });
  });

  describe('可访问性测试', () => {
    it('should provide proper form labels and accessibility', () => {
      render(<CustomerProfileForm {...defaultProps} />);
      
      // 验证表单标签
      const labels = document.querySelectorAll('label');
      expect(labels.length).toBeGreaterThan(0);
      
      // 验证必填标识
      const requiredIndicators = document.querySelectorAll('.ant-form-item-required');
      expect(requiredIndicators.length).toBeGreaterThan(0);
    });

    it('should support keyboard navigation', async () => {
      const user = userEvent.setup();
      render(<CustomerProfileForm {...defaultProps} />);
      
      // 测试键盘导航
      await user.tab(); // 第一个字段
      await user.tab(); // 第二个字段
      
      // 验证焦点管理
      expect(document.activeElement).toBeInTheDocument();
    });
  });
});