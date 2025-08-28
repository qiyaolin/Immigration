/**
 * AI智能对话组件 - AIChatInterface
 * AI Chat Interface Component
 * 
 * 功能特点：
 * - 自然语言对话界面
 * - 实时消息流显示
 * - 表单数据动态更新
 * - WebSocket 实时通信
 * - 响应式设计
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  Card, 
  Input, 
  Button, 
  List, 
  Avatar, 
  Typography, 
  Space, 
  Divider,
  Alert,
  Badge
} from 'antd';
import {
  SendOutlined,
  UserOutlined,
  RobotOutlined,
  LoadingOutlined
} from '@ant-design/icons';
import useWebSocket from '../../hooks/useWebSocket';

const { TextArea } = Input;
const { Text, Paragraph } = Typography;

// 消息类型定义
export interface ChatMessage {
  id: string;
  type: 'user' | 'ai' | 'system';
  content: string;
  timestamp: Date;
  status?: 'sending' | 'sent' | 'error';
  metadata?: {
    formUpdates?: Record<string, any>;
    confidence?: number;
    sources?: string[];
  };
}

// 表单更新类型定义
export interface FormUpdate {
  field: string;
  value: any;
  confidence: number;
  source: 'ai' | 'user';
  timestamp: Date;
}

// 组件Props类型
export interface AIChatInterfaceProps {
  conversationId: string;
  formType: string;
  onMessage?: (message: ChatMessage) => void;
  onFormUpdate?: (updates: FormUpdate[]) => void;
  disabled?: boolean;
  placeholder?: string;
  maxHeight?: number;
  initialMessage?: string;
}

const AIChatInterface: React.FC<AIChatInterfaceProps> = ({
  conversationId,
  formType,
  onMessage,
  onFormUpdate,
  disabled = false,
  placeholder = "请输入您的问题或需要填写的信息...",
  maxHeight = 400,
  initialMessage = "您好！我是AI助手，可以帮助您填写表格。请告诉我您需要填写的信息。"
}) => {
  // 状态管理
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'connecting' | 'disconnected'>('disconnected');
  
  // Refs
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<any>(null);

  // WebSocket连接
  const {
    isConnected,
    isConnecting,
    error: wsError,
    emit,
    on,
    off
  } = useWebSocket(process.env.NODE_ENV === 'development' ? 'http://localhost:3001' : '', {
    auth: {
      token: localStorage.getItem('token') || undefined
    }
  });

  // 滚动到底部
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  // 生成消息ID
  const generateMessageId = useCallback(() => {
    return `msg-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }, []);

  // 添加消息到聊天记录
  const addMessage = useCallback((message: Omit<ChatMessage, 'id'>) => {
    const newMessage: ChatMessage = {
      ...message,
      id: generateMessageId(),
    };
    
    setMessages(prev => [...prev, newMessage]);
    onMessage?.(newMessage);
    
    // 延迟滚动确保DOM更新完成
    setTimeout(scrollToBottom, 100);
    
    return newMessage;
  }, [generateMessageId, onMessage, scrollToBottom]);

  // 更新消息状态
  const updateMessageStatus = useCallback((messageId: string, status: ChatMessage['status']) => {
    setMessages(prev => prev.map(msg => 
      msg.id === messageId ? { ...msg, status } : msg
    ));
  }, []);

  // 处理AI响应
  const handleAIResponse = useCallback((data: {
    messageId: string;
    content: string;
    formUpdates?: FormUpdate[];
    confidence?: number;
    error?: string;
  }) => {
    if (data.error) {
      addMessage({
        type: 'system',
        content: `错误: ${data.error}`,
        timestamp: new Date(),
        status: 'error'
      });
      return;
    }

    // 添加AI回复消息
    addMessage({
      type: 'ai',
      content: data.content,
      timestamp: new Date(),
      status: 'sent',
      metadata: {
        confidence: data.confidence,
        formUpdates: data.formUpdates?.reduce((acc, update) => {
          acc[update.field] = update.value;
          return acc;
        }, {} as Record<string, any>)
      }
    });

    // 处理表单更新
    if (data.formUpdates && data.formUpdates.length > 0) {
      onFormUpdate?.(data.formUpdates);
    }

    setIsLoading(false);
  }, [addMessage, onFormUpdate]);

  // WebSocket事件处理
  useEffect(() => {
    if (!isConnected) {
      setConnectionStatus(isConnecting ? 'connecting' : 'disconnected');
      return;
    }

    setConnectionStatus('connected');

    // 监听AI响应
    const handleAIMessage = (data: any) => {
      handleAIResponse(data);
    };

    // 监听连接状态变化
    const handleConnectionChange = (data: any) => {
      console.log('AI Chat connection status changed:', data);
    };

    // 注册事件监听器
    on(`ai_response_${conversationId}`, handleAIMessage);
    on('ai_connection_status', handleConnectionChange);

    // 加入对话房间
    emit('join_ai_conversation', {
      conversationId,
      formType
    });

    return () => {
      off(`ai_response_${conversationId}`, handleAIMessage);
      off('ai_connection_status', handleConnectionChange);
    };
  }, [conversationId, formType, isConnected, isConnecting, handleAIResponse, emit, on, off]);

  // 初始化消息
  useEffect(() => {
    if (messages.length === 0 && initialMessage) {
      addMessage({
        type: 'ai',
        content: initialMessage,
        timestamp: new Date(),
        status: 'sent'
      });
    }
  }, [messages.length, initialMessage, addMessage]);

  // 发送消息
  const sendMessage = useCallback(async () => {
    if (!inputValue.trim() || isLoading || !isConnected) {
      return;
    }

    const userMessage = addMessage({
      type: 'user',
      content: inputValue.trim(),
      timestamp: new Date(),
      status: 'sending'
    });

    // 清空输入框
    setInputValue('');
    setIsLoading(true);

    try {
      // 发送到AI服务
      emit('ai_chat_message', {
        conversationId,
        messageId: userMessage.id,
        content: userMessage.content,
        formType,
        timestamp: userMessage.timestamp
      });

      // 更新消息状态为已发送
      updateMessageStatus(userMessage.id, 'sent');

    } catch (error) {
      console.error('Failed to send AI message:', error);
      updateMessageStatus(userMessage.id, 'error');
      setIsLoading(false);
      
      addMessage({
        type: 'system',
        content: '发送消息失败，请稍后重试',
        timestamp: new Date(),
        status: 'error'
      });
    }
  }, [inputValue, isLoading, isConnected, conversationId, formType, addMessage, updateMessageStatus, emit]);

  // 处理键盘事件
  const handleKeyPress = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }, [sendMessage]);

  // 渲染消息项
  const renderMessage = useCallback((message: ChatMessage) => {
    const isUser = message.type === 'user';
    const isSystem = message.type === 'system';
    
    return (
      <List.Item
        key={message.id}
        style={{
          padding: '8px 0',
          border: 'none'
        }}
      >
        <div 
          style={{
            display: 'flex',
            justifyContent: isUser ? 'flex-end' : 'flex-start',
            width: '100%',
            alignItems: 'flex-start'
          }}
        >
          {!isUser && !isSystem && (
            <Avatar 
              icon={<RobotOutlined />}
              style={{ backgroundColor: '#1890ff', marginRight: 8 }}
              size="small"
            />
          )}
          
          <div
            style={{
              maxWidth: '70%',
              backgroundColor: isSystem ? '#f0f0f0' : (isUser ? '#1890ff' : '#f6f6f6'),
              color: isSystem ? '#666' : (isUser ? 'white' : '#333'),
              padding: '8px 12px',
              borderRadius: '8px',
              fontSize: isSystem ? '12px' : '14px',
              position: 'relative'
            }}
          >
            <Paragraph
              style={{
                margin: 0,
                color: 'inherit',
                fontSize: 'inherit'
              }}
              copyable={!isSystem}
            >
              {message.content}
            </Paragraph>
            
            {/* 消息元数据 */}
            {message.metadata?.confidence && (
              <div style={{ marginTop: 4, fontSize: '11px', opacity: 0.7 }}>
                置信度: {Math.round(message.metadata.confidence * 100)}%
              </div>
            )}
            
            {/* 消息状态指示器 */}
            {message.status === 'sending' && (
              <LoadingOutlined style={{ marginLeft: 4, fontSize: '12px' }} />
            )}
            {message.status === 'error' && (
              <Text type="danger" style={{ fontSize: '12px' }}>发送失败</Text>
            )}
          </div>
          
          {isUser && (
            <Avatar 
              icon={<UserOutlined />}
              style={{ backgroundColor: '#52c41a', marginLeft: 8 }}
              size="small"
            />
          )}
        </div>
      </List.Item>
    );
  }, []);

  return (
    <Card
      title={
        <Space>
          <span>AI智能助手</span>
          <Badge 
            status={connectionStatus === 'connected' ? 'success' : connectionStatus === 'connecting' ? 'processing' : 'error'}
            text={
              connectionStatus === 'connected' ? '已连接' : 
              connectionStatus === 'connecting' ? '连接中' : '未连接'
            }
          />
        </Space>
      }
      size="small"
      style={{ width: '100%', height: '100%' }}
      bodyStyle={{ 
        padding: 0,
        display: 'flex',
        flexDirection: 'column',
        height: `${maxHeight}px`
      }}
    >
      {/* 连接错误提示 */}
      {wsError && (
        <Alert
          message="连接错误"
          description={wsError}
          type="error"
          closable
          style={{ margin: '8px 16px' }}
        />
      )}

      {/* 消息列表区域 */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '8px 16px',
          backgroundColor: '#fafafa'
        }}
      >
        <List
          dataSource={messages}
          renderItem={renderMessage}
          locale={{ emptyText: '暂无消息' }}
        />
        <div ref={messagesEndRef} />
      </div>

      <Divider style={{ margin: 0 }} />

      {/* 输入区域 */}
      <div style={{ padding: '12px 16px' }}>
        <Space.Compact style={{ width: '100%' }}>
          <TextArea
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder={placeholder}
            disabled={disabled || !isConnected}
            autoSize={{ minRows: 1, maxRows: 3 }}
            style={{ resize: 'none' }}
            aria-label="聊天输入框"
            aria-describedby="chat-input-description"
          />
          <Button
            type="primary"
            icon={isLoading ? <LoadingOutlined /> : <SendOutlined />}
            loading={isLoading}
            disabled={disabled || !isConnected || !inputValue.trim()}
            onClick={sendMessage}
            style={{ height: 'auto' }}
          >
            发送
          </Button>
        </Space.Compact>
        
        {!isConnected && (
          <Text type="secondary" style={{ fontSize: '12px', marginTop: 4, display: 'block' }}>
            请等待连接建立后再发送消息
          </Text>
        )}
      </div>
    </Card>
  );
};

export default AIChatInterface;