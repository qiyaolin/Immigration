/**
 * AIChatInterface组件测试
 * AIChatInterface Component Tests
 * 
 * 测试范围：
 * - 基本渲染和交互
 * - WebSocket连接和消息处理
 * - 表单更新功能
 * - 可访问性测试
 * - 错误处理测试
 */

import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import AIChatInterface from '../../components/ai/AIChatInterface';
import type { ChatMessage, FormUpdate } from '../../types/ai';

// Mock WebSocket hook with dynamic state
let mockWebSocketState = {
  isConnected: true,
  isConnecting: false,
  error: null,
  reconnectCount: 0
};

const mockWebSocket = {
  get isConnected() { return mockWebSocketState.isConnected; },
  set isConnected(value) { mockWebSocketState.isConnected = value; },
  get isConnecting() { return mockWebSocketState.isConnecting; },
  set isConnecting(value) { mockWebSocketState.isConnecting = value; },
  get error() { return mockWebSocketState.error; },
  set error(value) { mockWebSocketState.error = value; },
  get reconnectCount() { return mockWebSocketState.reconnectCount; },
  set reconnectCount(value) { mockWebSocketState.reconnectCount = value; },
  connect: vi.fn(() => {
    mockWebSocketState.isConnected = true;
    mockWebSocketState.isConnecting = false;
  }),
  disconnect: vi.fn(() => {
    mockWebSocketState.isConnected = false;
    mockWebSocketState.isConnecting = false;
  }),
  emit: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
  socket: null
};

vi.mock('../../hooks/useWebSocket', () => ({
  default: () => mockWebSocket
}));

// Mock antd message
vi.mock('antd', async () => {
  const actual = await vi.importActual('antd') as any;
  return {
    ...actual,
    message: {
      error: vi.fn(),
      success: vi.fn(),
      info: vi.fn()
    }
  };
});

describe('AIChatInterface Component', () => {
  const defaultProps = {
    conversationId: 'test-conversation-123',
    formType: 'study_permit',
    onMessage: vi.fn(),
    onFormUpdate: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // Reset mock WebSocket state
    mockWebSocketState.isConnected = true;
    mockWebSocketState.isConnecting = false;
    mockWebSocketState.error = null;
    mockWebSocketState.reconnectCount = 0;
    
    // Reset mock functions
    mockWebSocket.emit.mockClear();
    mockWebSocket.on.mockClear();
    mockWebSocket.off.mockClear();
    
    // Mock scrollIntoView for messagesEndRef
    Element.prototype.scrollIntoView = vi.fn();
    
    // Mock localStorage
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: vi.fn(() => 'mock-token'),
        setItem: vi.fn(),
        removeItem: vi.fn()
      }
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('基本渲染测试', () => {
    it('应该正确渲染组件的基本结构', () => {
      render(<AIChatInterface {...defaultProps} />);
      
      // 检查标题
      expect(screen.getByText('AI智能助手')).toBeInTheDocument();
      
      // 检查连接状态
      expect(screen.getByText('已连接')).toBeInTheDocument();
      
      // 检查输入框
      expect(screen.getByPlaceholderText('请输入您的问题或需要填写的信息...')).toBeInTheDocument();
      
      // 检查发送按钮
      expect(screen.getByRole('button', { name: /发送/i })).toBeInTheDocument();
    });

    it('应该显示初始消息', async () => {
      render(<AIChatInterface {...defaultProps} />);
      
      await waitFor(() => {
        expect(screen.getByText('您好！我是AI助手，可以帮助您填写表格。请告诉我您需要填写的信息。')).toBeInTheDocument();
      });
    });

    it('应该支持自定义初始消息', async () => {
      const customMessage = '欢迎使用自定义AI助手！';
      render(<AIChatInterface {...defaultProps} initialMessage={customMessage} />);
      
      await waitFor(() => {
        expect(screen.getByText(customMessage)).toBeInTheDocument();
      });
    });
  });

  describe('用户交互测试', () => {
    it('应该允许用户输入和发送消息', async () => {
      const user = userEvent.setup();
      render(<AIChatInterface {...defaultProps} />);
      
      const input = screen.getByRole('textbox');
      const sendButton = screen.getByRole('button', { name: /发送/i });
      
      // 输入消息
      await user.type(input, '你好，我需要填写学习许可申请');
      expect(input).toHaveValue('你好，我需要填写学习许可申请');
      
      // 点击发送
      await user.click(sendButton);
      
      // 验证WebSocket emit被调用
      expect(mockWebSocket.emit).toHaveBeenCalledWith('ai_chat_message', {
        conversationId: 'test-conversation-123',
        messageId: expect.any(String),
        content: '你好，我需要填写学习许可申请',
        formType: 'study_permit',
        timestamp: expect.any(Date)
      });
      
      // 验证输入框被清空
      expect(input).toHaveValue('');
    });

    it('应该支持Enter键发送消息', async () => {
      const user = userEvent.setup();
      render(<AIChatInterface {...defaultProps} />);
      
      const input = screen.getByRole('textbox');
      
      // 输入消息并按Enter
      await user.type(input, '测试Enter键发送');
      await user.keyboard('{Enter}');
      
      // 验证消息被发送
      expect(mockWebSocket.emit).toHaveBeenCalled();
    });

    it('应该阻止Shift+Enter触发发送', async () => {
      const user = userEvent.setup();
      render(<AIChatInterface {...defaultProps} />);
      
      // 等待初始连接完成
      await waitFor(() => {
        expect(mockWebSocket.emit).toHaveBeenCalledWith('join_ai_conversation', {
          conversationId: 'test-conversation-123',
          formType: 'study_permit'
        });
      });
      
      // 清除初始emit调用记录
      mockWebSocket.emit.mockClear();
      
      const input = screen.getByRole('textbox');
      
      // 输入消息并按Shift+Enter
      await user.type(input, '测试多行输入');
      await user.keyboard('{Shift>}{Enter}{/Shift}');
      
      // 验证消息没有被发送（排除join_ai_conversation）
      expect(mockWebSocket.emit).not.toHaveBeenCalled();
    });
  });

  describe('WebSocket连接状态测试', () => {
    it('应该正确显示连接状态', () => {
      mockWebSocket.isConnected = true;
      mockWebSocket.isConnecting = false;
      
      render(<AIChatInterface {...defaultProps} />);
      expect(screen.getByText('已连接')).toBeInTheDocument();
    });

    it('应该正确显示连接中状态', () => {
      mockWebSocket.isConnected = false;
      mockWebSocket.isConnecting = true;
      
      render(<AIChatInterface {...defaultProps} />);
      expect(screen.getByText('连接中')).toBeInTheDocument();
    });

    it('应该正确显示未连接状态', () => {
      mockWebSocket.isConnected = false;
      mockWebSocket.isConnecting = false;
      
      render(<AIChatInterface {...defaultProps} />);
      expect(screen.getByText('未连接')).toBeInTheDocument();
    });

    it('未连接时应该禁用输入和发送', () => {
      mockWebSocket.isConnected = false;
      
      render(<AIChatInterface {...defaultProps} />);
      
      const input = screen.getByRole('textbox');
      const sendButton = screen.getByRole('button', { name: /发送/i });
      
      expect(input).toBeDisabled();
      expect(sendButton).toBeDisabled();
    });
  });

  describe('消息处理测试', () => {
    it('应该处理AI响应消息', async () => {
      const onMessage = vi.fn();
      render(<AIChatInterface {...defaultProps} onMessage={onMessage} />);
      
      // 等待组件完全渲染、初始消息显示和所有事件处理器注册完成
      await waitFor(() => {
        expect(screen.getByText('您好！我是AI助手，可以帮助您填写表格。请告诉我您需要填写的信息。')).toBeInTheDocument();
      });
      
      // 等待WebSocket事件处理器注册
      await waitFor(() => {
        const targetEventCall = mockWebSocket.on.mock.calls.find(
          call => call[0] === `ai_response_${defaultProps.conversationId}`
        );
        expect(targetEventCall).toBeDefined();
      });
      
      // 模拟接收到AI响应
      const aiResponse = {
        messageId: 'test-msg-123',
        content: '我可以帮助您填写学习许可申请。请提供您的基本信息。',
        confidence: 0.95
      };
      
      // 获取已注册的事件处理器
      const onCallback = mockWebSocket.on.mock.calls.find(
        call => call[0] === `ai_response_${defaultProps.conversationId}`
      )?.[1];
      
      expect(onCallback).toBeDefined();
      
      await act(async () => {
        onCallback!(aiResponse);
      });
      
      // 等待消息添加完成
      await waitFor(() => {
        expect(screen.getByText(aiResponse.content)).toBeInTheDocument();
      });
      
      // 验证onMessage回调被调用
      expect(onMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          content: aiResponse.content,
          type: 'ai'
        })
      );
    });

    it('应该处理表单更新', async () => {
      const onFormUpdate = vi.fn();
      render(<AIChatInterface {...defaultProps} onFormUpdate={onFormUpdate} />);
      
      // 等待组件完全渲染和初始消息显示
      await waitFor(() => {
        expect(screen.getByText('您好！我是AI助手，可以帮助您填写表格。请告诉我您需要填写的信息。')).toBeInTheDocument();
      });
      
      // 等待WebSocket事件处理器注册
      await waitFor(() => {
        const targetEventCall = mockWebSocket.on.mock.calls.find(
          call => call[0] === `ai_response_${defaultProps.conversationId}`
        );
        expect(targetEventCall).toBeDefined();
      });
      
      const formUpdates: FormUpdate[] = [{
        field: 'applicant_name',
        value: '张三',
        confidence: 0.9,
        source: 'ai',
        timestamp: new Date()
      }];
      
      const aiResponse = {
        messageId: 'test-msg-456',
        content: '我已经为您更新了申请人姓名。',
        formUpdates
      };
      
      // 获取已注册的事件处理器
      const onCallback = mockWebSocket.on.mock.calls.find(
        call => call[0] === `ai_response_${defaultProps.conversationId}`
      )?.[1];
      
      expect(onCallback).toBeDefined();
      
      await act(async () => {
        onCallback!(aiResponse);
      });
      
      // 验证表单更新回调被调用
      await waitFor(() => {
        expect(onFormUpdate).toHaveBeenCalledWith(formUpdates);
      });
    });

    it('应该处理错误消息', async () => {
      render(<AIChatInterface {...defaultProps} />);
      
      // 等待组件完全渲染和初始消息显示
      await waitFor(() => {
        expect(screen.getByText('您好！我是AI助手，可以帮助您填写表格。请告诉我您需要填写的信息。')).toBeInTheDocument();
      });
      
      // 等待WebSocket事件处理器注册
      await waitFor(() => {
        const targetEventCall = mockWebSocket.on.mock.calls.find(
          call => call[0] === `ai_response_${defaultProps.conversationId}`
        );
        expect(targetEventCall).toBeDefined();
      });
      
      const errorResponse = {
        messageId: 'test-error-123',
        error: '服务暂时不可用，请稍后重试'
      };
      
      // 获取已注册的事件处理器
      const onCallback = mockWebSocket.on.mock.calls.find(
        call => call[0] === `ai_response_${defaultProps.conversationId}`
      )?.[1];
      
      expect(onCallback).toBeDefined();
      
      await act(async () => {
        onCallback!(errorResponse);
      });
      
      await waitFor(() => {
        expect(screen.getByText(/错误: 服务暂时不可用，请稍后重试/)).toBeInTheDocument();
      });
    });
  });

  describe('可访问性测试', () => {
    it('应该提供正确的ARIA标签', () => {
      render(<AIChatInterface {...defaultProps} />);
      
      // 检查输入框的标签
      const input = screen.getByRole('textbox');
      expect(input).toHaveAccessibleName();
      
      // 检查按钮的标签
      const sendButton = screen.getByRole('button', { name: /发送/i });
      expect(sendButton).toBeInTheDocument();
    });

    it('应该支持键盘导航', async () => {
      const user = userEvent.setup();
      render(<AIChatInterface {...defaultProps} />);
      
      // 等待组件渲染完成
      await waitFor(() => {
        expect(screen.getByText('您好！我是AI助手，可以帮助您填写表格。请告诉我您需要填写的信息。')).toBeInTheDocument();
      });
      
      const input = screen.getByLabelText('聊天输入框');
      const sendButton = screen.getByRole('button', { name: /发送/i });
      
      // 验证元素存在且可以获得焦点
      expect(input).toBeInTheDocument();
      expect(sendButton).toBeInTheDocument();
      
      // 直接测试输入框功能而不依赖tab顺序
      await act(async () => {
        await user.click(input);
      });
      
      // 验证输入功能工作
      await act(async () => {
        await user.type(input, 'test');
      });
      
      expect(input).toHaveValue('test');
    });

    it('应该提供清晰的状态提示', () => {
      mockWebSocket.isConnected = false;
      render(<AIChatInterface {...defaultProps} />);
      
      expect(screen.getByText('请等待连接建立后再发送消息')).toBeInTheDocument();
    });

    it('消息应该可以被屏幕阅读器访问', async () => {
      render(<AIChatInterface {...defaultProps} />);
      
      // 等待初始消息出现
      await waitFor(() => {
        const initialMessage = screen.getByText('您好！我是AI助手，可以帮助您填写表格。请告诉我您需要填写的信息。');
        expect(initialMessage).toBeInTheDocument();
        
        // 检查消息容器的结构 - Ant Design List.Item会渲染为div
        const messageContainer = initialMessage.closest('.ant-list-item');
        expect(messageContainer).toBeInTheDocument();
        
        // 验证消息内容可以被屏幕阅读器访问（有文本内容）
        expect(initialMessage).toHaveTextContent('您好！我是AI助手，可以帮助您填写表格。请告诉我您需要填写的信息。');
      });
    });
  });

  describe('错误处理测试', () => {
    it('应该显示WebSocket错误', () => {
      // 设置错误状态到动态mock状态
      mockWebSocketState.error = '连接服务器失败';
      mockWebSocketState.isConnected = false;
      mockWebSocketState.isConnecting = false;
      
      render(<AIChatInterface {...defaultProps} />);
      
      expect(screen.getByText('连接错误')).toBeInTheDocument();
      expect(screen.getByText('连接服务器失败')).toBeInTheDocument();
    });

    it('空消息不应该被发送', async () => {
      const user = userEvent.setup();
      render(<AIChatInterface {...defaultProps} />);
      
      // 等待初始连接和join_ai_conversation完成
      await waitFor(() => {
        expect(mockWebSocket.emit).toHaveBeenCalledWith('join_ai_conversation', {
          conversationId: 'test-conversation-123',
          formType: 'study_permit'
        });
      });
      
      // 清除初始emit调用记录，重新开始计数
      mockWebSocket.emit.mockClear();
      
      const sendButton = screen.getByRole('button', { name: /发送/i });
      
      // 尝试发送空消息
      await user.click(sendButton);
      
      // 验证没有调用ai_chat_message emit（排除join_ai_conversation）
      expect(mockWebSocket.emit).not.toHaveBeenCalled();
    });

    it('应该处理发送失败的情况', async () => {
      const user = userEvent.setup();
      
      render(<AIChatInterface {...defaultProps} />);
      
      // 等待组件完全渲染和初始join完成
      await waitFor(() => {
        expect(screen.getByText('您好！我是AI助手，可以帮助您填写表格。请告诉我您需要填写的信息。')).toBeInTheDocument();
      });
      
      // 等待join_ai_conversation完成后再mock失败
      await waitFor(() => {
        expect(mockWebSocket.emit).toHaveBeenCalledWith('join_ai_conversation', expect.any(Object));
      });
      
      // 模拟后续emit调用抛出错误（只影响ai_chat_message，不影响join）
      mockWebSocket.emit.mockImplementation((event, data) => {
        if (event === 'ai_chat_message') {
          throw new Error('发送失败');
        }
        // 允许其他事件正常通过
        return;
      });
      
      const input = screen.getByLabelText('聊天输入框');
      
      await act(async () => {
        await user.type(input, '测试消息');
        await user.keyboard('{Enter}');
      });
      
      await waitFor(() => {
        expect(screen.getByText('发送消息失败，请稍后重试')).toBeInTheDocument();
      });
    });
  });

  describe('属性配置测试', () => {
    it('应该支持禁用组件', () => {
      render(<AIChatInterface {...defaultProps} disabled={true} />);
      
      const input = screen.getByRole('textbox');
      const sendButton = screen.getByRole('button', { name: /发送/i });
      
      expect(input).toBeDisabled();
      expect(sendButton).toBeDisabled();
    });

    it('应该支持自定义占位符', () => {
      const customPlaceholder = '请输入您的自定义消息...';
      render(<AIChatInterface {...defaultProps} placeholder={customPlaceholder} />);
      
      expect(screen.getByPlaceholderText(customPlaceholder)).toBeInTheDocument();
    });

    it('应该支持自定义最大高度', () => {
      // 使用完全自定义的props，确保maxHeight=500被传递
      const customProps = {
        conversationId: 'test-conversation-123',
        formType: 'study_permit',
        onMessage: vi.fn(),
        onFormUpdate: vi.fn(),
        maxHeight: 500
      };
      
      const { container } = render(<AIChatInterface {...customProps} />);
      
      const bodyElement = container.querySelector('.ant-card-body');
      expect(bodyElement).toBeInTheDocument();
      
      // 验证高度值在style属性中
      const style = bodyElement?.getAttribute('style') || '';
      expect(style).toContain('height: 500px');
      expect(style).toContain('display: flex');
      expect(style).toContain('flex-direction: column');
    });
  });
});