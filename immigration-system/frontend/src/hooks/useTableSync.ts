import { useState, useEffect, useCallback, useRef } from 'react';
import useWebSocket from './useWebSocket';

// 表格字段同步接口
interface FormField {
  id: string;
  name: string;
  displayName: string;
  value: string | null;
  aiSuggestion?: string;
  confidence: number;
  isRequired: boolean;
  fieldType: 'text' | 'number' | 'date' | 'select' | 'email' | 'phone';
  status: 'empty' | 'filled' | 'ai_suggested' | 'user_modified' | 'validated';
  lastUpdated: Date;
  validationErrors?: string[];
  aiInsights?: string[];
}

// AI建议数据接口
interface AISuggestion {
  fieldId: string;
  suggestedValue: string;
  confidence: number;
  reasoning: string;
  source: 'conversation' | 'document' | 'context' | 'inference';
}

// WebSocket事件类型
interface FormUpdateEvent {
  type: 'field_update' | 'ai_suggestion' | 'validation_update' | 'form_sync';
  formId: string;
  fieldId?: string;
  data: any;
  timestamp: Date;
  userId: string;
}

// Hook配置选项
interface UseTableSyncOptions {
  formId: string;
  initialFields: FormField[];
  onFieldChange?: (fieldId: string, newValue: string) => void;
  onAISuggestion?: (suggestion: AISuggestion) => void;
  onValidationUpdate?: (fieldId: string, errors: string[]) => void;
  enableRealTime?: boolean;
  debounceMs?: number;
}

// Hook返回值接口
interface TableSyncReturn {
  fields: FormField[];
  aiSuggestions: AISuggestion[];
  isConnected: boolean;
  updateField: (fieldId: string, value: string) => Promise<void>;
  syncStatus: 'synced' | 'syncing' | 'error' | 'disconnected';
  lastSyncTime: Date | null;
  conflictFields: Set<string>;
  acceptSuggestion: (fieldId: string, suggestion: AISuggestion) => Promise<void>;
  rejectSuggestion: (fieldId: string, suggestion: AISuggestion) => Promise<void>;
}

export const useTableSync = (options: UseTableSyncOptions): TableSyncReturn => {
  const {
    formId,
    initialFields,
    onFieldChange,
    onAISuggestion,
    onValidationUpdate,
    enableRealTime = true,
    debounceMs = 500
  } = options;

  // 状态管理
  const [fields, setFields] = useState<FormField[]>(initialFields);
  const [aiSuggestions, setAISuggestions] = useState<AISuggestion[]>([]);
  const [syncStatus, setSyncStatus] = useState<'synced' | 'syncing' | 'error' | 'disconnected'>('synced');
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
  const [conflictFields, setConflictFields] = useState<Set<string>>(new Set());

  // 防抖定时器引用
  const updateTimeoutRef = useRef<{ [fieldId: string]: NodeJS.Timeout }>({});
  const lastUpdateRef = useRef<{ [fieldId: string]: Date }>({});

  // WebSocket连接
  const {
    socket,
    isConnected,
    emit: sendMessage,
    error: wsError
  } = useWebSocket(enableRealTime ? `/forms/${formId}` : '', {
    autoConnect: enableRealTime
  });

  // 处理WebSocket消息
  const handleWebSocketMessage = useCallback((event: FormUpdateEvent) => {
    console.log('收到表格更新事件:', event);

    switch (event.type) {
      case 'field_update':
        if (event.fieldId) {
          // 检查冲突：如果本地字段在最近2秒内被修改，标记为冲突
          const lastLocalUpdate = lastUpdateRef.current[event.fieldId];
          const isConflict = lastLocalUpdate && 
            (new Date().getTime() - lastLocalUpdate.getTime()) < 2000;

          if (isConflict) {
            setConflictFields(prev => new Set([...prev, event.fieldId!]));
          } else {
            setFields(prev => prev.map(field => 
              field.id === event.fieldId 
                ? { 
                    ...field, 
                    value: event.data.value,
                    status: event.data.status || 'filled',
                    lastUpdated: new Date(event.timestamp)
                  }
                : field
            ));
            onFieldChange?.(event.fieldId, event.data.value);
          }
        }
        break;

      case 'ai_suggestion':
        const suggestion: AISuggestion = {
          fieldId: event.data.fieldId,
          suggestedValue: event.data.suggestedValue,
          confidence: event.data.confidence,
          reasoning: event.data.reasoning,
          source: event.data.source
        };
        
        setAISuggestions(prev => {
          // 移除该字段的旧建议，添加新建议
          const filtered = prev.filter(s => s.fieldId !== suggestion.fieldId);
          return [...filtered, suggestion];
        });
        
        onAISuggestion?.(suggestion);
        break;

      case 'validation_update':
        if (event.fieldId) {
          setFields(prev => prev.map(field =>
            field.id === event.fieldId
              ? { ...field, validationErrors: event.data.errors }
              : field
          ));
          onValidationUpdate?.(event.fieldId, event.data.errors);
        }
        break;

      case 'form_sync':
        // 完整表格同步
        setFields(event.data.fields || []);
        setAISuggestions(event.data.aiSuggestions || []);
        setLastSyncTime(new Date());
        setSyncStatus('synced');
        break;
    }
  }, [onFieldChange, onAISuggestion, onValidationUpdate]);

  // 设置WebSocket事件监听
  useEffect(() => {
    if (socket && isConnected) {
      socket.on('form_update', handleWebSocketMessage);
      socket.on('ai_suggestion', handleWebSocketMessage);
      socket.on('validation_update', handleWebSocketMessage);
      socket.on('form_sync', handleWebSocketMessage);

      // 加入表格房间
      sendMessage('join_form_room', { formId });

      return () => {
        socket.off('form_update', handleWebSocketMessage);
        socket.off('ai_suggestion', handleWebSocketMessage);
        socket.off('validation_update', handleWebSocketMessage);
        socket.off('form_sync', handleWebSocketMessage);
      };
    }
  }, [socket, isConnected, formId, handleWebSocketMessage]);

  // 更新字段值
  const updateField = useCallback(async (fieldId: string, value: string): Promise<void> => {
    // 记录本地更新时间
    lastUpdateRef.current[fieldId] = new Date();
    
    // 清除冲突状态
    setConflictFields(prev => {
      const next = new Set(prev);
      next.delete(fieldId);
      return next;
    });

    // 乐观更新本地状态
    setFields(prev => prev.map(field =>
      field.id === fieldId
        ? { 
            ...field, 
            value, 
            status: 'user_modified',
            lastUpdated: new Date()
          }
        : field
    ));

    setSyncStatus('syncing');

    try {
      // 发送WebSocket更新
      if (socket && isConnected) {
        sendMessage('update_field', {
          formId,
          fieldId,
          value,
          timestamp: new Date(),
          source: 'user_input'
        });
      }

      // 发送HTTP请求作为备选
      const response = await fetch(`/api/v1/forms/${formId}/fields/${fieldId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ value })
      });

      if (!response.ok) {
        throw new Error('字段更新失败');
      }

      setSyncStatus('synced');
      setLastSyncTime(new Date());

    } catch (error) {
      console.error('字段更新失败:', error);
      setSyncStatus('error');
      
      // 回滚乐观更新
      setFields(prev => prev.map(field =>
        field.id === fieldId
          ? { ...field, value: field.value } // 保持原值
          : field
      ));
      
      throw error;
    }
  }, [formId, socket, isConnected, sendMessage]);

  // 防抖更新字段
  const debouncedUpdateField = useCallback((fieldId: string, value: string) => {
    // 清除之前的定时器
    if (updateTimeoutRef.current[fieldId]) {
      clearTimeout(updateTimeoutRef.current[fieldId]);
    }

    // 设置新的防抖定时器
    updateTimeoutRef.current[fieldId] = setTimeout(() => {
      updateField(fieldId, value).catch(console.error);
    }, debounceMs);
  }, [updateField, debounceMs]);

  // 接受AI建议
  const acceptSuggestion = useCallback(async (fieldId: string, suggestion: AISuggestion): Promise<void> => {
    try {
      await updateField(fieldId, suggestion.suggestedValue);
      
      // 移除该建议
      setAISuggestions(prev => prev.filter(s => s.fieldId !== fieldId));
      
      // 更新字段状态
      setFields(prev => prev.map(field =>
        field.id === fieldId
          ? { 
              ...field, 
              status: 'ai_suggested',
              confidence: suggestion.confidence
            }
          : field
      ));

      // 发送接受建议的分析事件
      if (socket && isConnected) {
        sendMessage('ai_suggestion_feedback', {
          formId,
          fieldId,
          action: 'accepted',
          suggestion,
          timestamp: new Date()
        });
      }

    } catch (error) {
      console.error('接受AI建议失败:', error);
      throw error;
    }
  }, [formId, updateField, socket, isConnected]);

  // 拒绝AI建议
  const rejectSuggestion = useCallback(async (fieldId: string, suggestion: AISuggestion): Promise<void> => {
    // 移除建议
    setAISuggestions(prev => prev.filter(s => s.fieldId !== fieldId));

    // 发送拒绝建议的分析事件
    if (socket && isConnected) {
      sendMessage('ai_suggestion_feedback', {
        formId,
        fieldId,
        action: 'rejected',
        suggestion,
        timestamp: new Date()
      });
    }
  }, [formId, socket, isConnected]);

  // 监听连接状态变化
  useEffect(() => {
    if (!isConnected && enableRealTime) {
      setSyncStatus('disconnected');
    } else if (isConnected) {
      setSyncStatus('synced');
    }
  }, [isConnected, enableRealTime]);

  // 清理定时器
  useEffect(() => {
    return () => {
      Object.values(updateTimeoutRef.current).forEach(timeout => {
        clearTimeout(timeout);
      });
    };
  }, []);

  // 监听WebSocket错误
  useEffect(() => {
    if (wsError) {
      setSyncStatus('error');
      console.error('WebSocket错误:', wsError);
    }
  }, [wsError]);

  return {
    fields,
    aiSuggestions,
    isConnected,
    updateField: updateField, // 直接使用updateField而不是防抖版本
    syncStatus,
    lastSyncTime,
    conflictFields,
    acceptSuggestion,
    rejectSuggestion
  };
};