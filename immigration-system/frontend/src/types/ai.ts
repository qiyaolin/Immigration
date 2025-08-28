/**
 * AI相关类型定义
 * AI-related Type Definitions
 */

// AI消息类型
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
    toolCalls?: ToolCall[];
  };
}

// 表单更新接口
export interface FormUpdate {
  field: string;
  value: any;
  confidence: number;
  source: 'ai' | 'user';
  timestamp: Date;
  validationStatus?: 'valid' | 'invalid' | 'warning';
  errorMessage?: string;
}

// AI工具调用接口
export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, any>;
  result?: any;
  status: 'pending' | 'success' | 'error';
  timestamp: Date;
}

// 对话会话状态
export interface ConversationState {
  id: string;
  formType: string;
  status: 'active' | 'paused' | 'completed' | 'error';
  messageCount: number;
  lastActivity: Date;
  context?: {
    formData?: Record<string, any>;
    completionPercentage?: number;
    currentStep?: string;
    pendingFields?: string[];
  };
}

// AI服务配置
export interface AIServiceConfig {
  endpoint: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  timeout?: number;
  retryAttempts?: number;
}

// AI响应接口
export interface AIResponse {
  messageId: string;
  content: string;
  formUpdates?: FormUpdate[];
  toolCalls?: ToolCall[];
  confidence?: number;
  suggestedActions?: string[];
  error?: string;
  metadata?: {
    processingTime?: number;
    modelUsed?: string;
    tokenCount?: number;
  };
}

// 对话上下文
export interface ConversationContext {
  conversationId: string;
  formType: string;
  userId?: string;
  sessionId?: string;
  formData?: Record<string, any>;
  history?: ChatMessage[];
  preferences?: {
    language: string;
    verbosity: 'minimal' | 'normal' | 'detailed';
    confirmChanges: boolean;
  };
}

// AI能力接口
export interface AICapabilities {
  supportedLanguages: string[];
  supportedFormTypes: string[];
  features: {
    multiModal: boolean;
    voiceInput: boolean;
    documentOCR: boolean;
    realTimeProcessing: boolean;
    batchProcessing: boolean;
  };
  limitations: {
    maxMessageLength: number;
    maxConversationLength: number;
    dailyUsageLimit?: number;
  };
}