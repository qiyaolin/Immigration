import { useEffect, useRef, useState, useCallback } from 'react';
import { message } from 'antd';
import { io, Socket } from 'socket.io-client';

interface WebSocketOptions {
  autoConnect?: boolean;
  reconnection?: boolean;
  reconnectionAttempts?: number;
  reconnectionDelay?: number;
  timeout?: number;
  auth?: {
    token?: string;
  };
}

interface WebSocketState {
  isConnected: boolean;
  isConnecting: boolean;
  error: string | null;
  reconnectCount: number;
}

interface UseWebSocketReturn {
  isConnected: boolean;
  isConnecting: boolean;
  error: string | null;
  reconnectCount: number;
  connect: () => void;
  disconnect: () => void;
  emit: (event: string, data?: any) => void;
  on: (event: string, callback: (data: any) => void) => void;
  off: (event: string, callback?: (data: any) => void) => void;
  socket: Socket | null;
}

const useWebSocket = (
  url: string,
  options: WebSocketOptions = {}
): UseWebSocketReturn => {
  const {
    autoConnect = true,
    reconnection = true,
    reconnectionAttempts = 5,
    reconnectionDelay = 1000,
    timeout = 30000,
    auth
  } = options;

  const socketRef = useRef<Socket | null>(null);
  const eventListenersRef = useRef<Map<string, Set<(data: any) => void>>>(new Map());
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [state, setState] = useState<WebSocketState>({
    isConnected: false,
    isConnecting: false,
    error: null,
    reconnectCount: 0
  });

  // 清理定时器
  const clearTimers = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
  }, []);

  // 获取Socket.IO服务器URL
  const getSocketUrl = useCallback(() => {
    const baseUrl = process.env.NODE_ENV === 'development' 
      ? 'http://localhost:3000' 
      : `${window.location.protocol}//${window.location.host}`;
    return baseUrl;
  }, []);

  // 触发事件监听器
  const triggerEventListeners = useCallback((event: string, data: any) => {
    const listeners = eventListenersRef.current.get(event);
    if (listeners) {
      listeners.forEach(callback => {
        try {
          callback(data);
        } catch (error) {
          console.error(`WebSocket event handler error for "${event}":`, error);
        }
      });
    }
  }, []);

  // 连接 Socket.IO
  const connect = useCallback(() => {
    if (socketRef.current?.connected) {
      return;
    }

    setState(prev => ({ ...prev, isConnecting: true, error: null }));

    try {
      const serverUrl = getSocketUrl();
      console.log('Connecting to Socket.IO server:', serverUrl);
      
      // 创建Socket.IO连接
      socketRef.current = io(serverUrl, {
        auth: auth || {},
        reconnection,
        reconnectionAttempts,
        reconnectionDelay,
        timeout,
        transports: ['websocket', 'polling'],
        autoConnect: false
      });

      const socket = socketRef.current;

      // 连接成功
      socket.on('connect', () => {
        console.log('Socket.IO connected');
        
        setState(prev => ({
          ...prev,
          isConnected: true,
          isConnecting: false,
          error: null,
          reconnectCount: 0
        }));

        triggerEventListeners('connect', { timestamp: Date.now() });
      });

      // 连接断开
      socket.on('disconnect', (reason) => {
        console.log('Socket.IO disconnected:', reason);
        
        setState(prev => ({
          ...prev,
          isConnected: false,
          isConnecting: false
        }));

        triggerEventListeners('disconnect', { 
          reason,
          timestamp: Date.now()
        });
      });

      // 连接错误
      socket.on('connect_error', (error) => {
        console.error('Socket.IO connection error:', error);
        
        const errorMessage = error.message || '连接错误';
        
        setState(prev => ({
          ...prev,
          isConnecting: false,
          error: errorMessage
        }));

        // 抛出错误让WebSocketErrorBoundary捕获
        if (error.message.includes('Authentication') || error.message.includes('Token')) {
          // 认证错误，不抛出到error boundary，而是处理为连接错误
          triggerEventListeners('connect_error', { error, timestamp: Date.now() });
        } else {
          // 其他连接错误，抛出让error boundary处理
          throw new Error(`WebSocket连接失败: ${errorMessage}`);
        }
      });

      // 重连尝试
      socket.on('reconnect_attempt', (attemptNumber) => {
        console.log(`Socket.IO reconnection attempt ${attemptNumber}`);
        setState(prev => ({
          ...prev,
          isConnecting: true,
          reconnectCount: attemptNumber,
          error: `正在重连 (${attemptNumber}/${reconnectionAttempts})`
        }));
      });

      // 重连成功
      socket.on('reconnect', (attemptNumber) => {
        console.log(`Socket.IO reconnected after ${attemptNumber} attempts`);
        setState(prev => ({
          ...prev,
          isConnected: true,
          isConnecting: false,
          error: null,
          reconnectCount: 0
        }));
      });

      // 重连失败
      socket.on('reconnect_failed', () => {
        console.error('Socket.IO reconnection failed');
        setState(prev => ({
          ...prev,
          isConnecting: false,
          error: `重连失败，已尝试 ${reconnectionAttempts} 次`
        }));
        message.error('WebSocket重连失败，请检查网络连接');
      });

      // 处理pong事件（心跳响应）
      socket.on('pong', () => {
        // Socket.IO自动处理心跳，这里只是记录
        console.debug('Received pong from server');
      });

      // 开始连接
      socket.connect();

    } catch (error) {
      console.error('Socket.IO connection failed:', error);
      setState(prev => ({
        ...prev,
        isConnecting: false,
        error: '连接失败'
      }));
    }
  }, [getSocketUrl, auth, reconnection, reconnectionAttempts, reconnectionDelay, timeout, triggerEventListeners]);


  // 断开连接
  const disconnect = useCallback(() => {
    clearTimers();
    
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }

    setState({
      isConnected: false,
      isConnecting: false,
      error: null,
      reconnectCount: 0
    });
  }, [clearTimers]);

  // 发送消息
  const emit = useCallback((event: string, data?: any) => {
    if (socketRef.current?.connected) {
      try {
        socketRef.current.emit(event, data || {});
      } catch (error) {
        console.error('Socket.IO emit error:', error);
      }
    } else {
      console.warn('Socket.IO is not connected, cannot emit:', event);
    }
  }, []);

  // 添加事件监听器
  const on = useCallback((event: string, callback: (data: any) => void) => {
    // 添加到本地事件管理器
    const listeners = eventListenersRef.current.get(event) || new Set();
    listeners.add(callback);
    eventListenersRef.current.set(event, listeners);

    // 同时在Socket.IO上注册监听器
    if (socketRef.current) {
      socketRef.current.on(event, callback);
    }
  }, []);

  // 移除事件监听器
  const off = useCallback((event: string, callback?: (data: any) => void) => {
    const listeners = eventListenersRef.current.get(event);
    if (listeners) {
      if (callback) {
        listeners.delete(callback);
        // 从Socket.IO移除特定监听器
        if (socketRef.current) {
          socketRef.current.off(event, callback);
        }
      } else {
        listeners.clear();
        // 移除该事件的所有监听器
        if (socketRef.current) {
          socketRef.current.off(event);
        }
      }
      
      if (listeners.size === 0) {
        eventListenersRef.current.delete(event);
      }
    }
  }, []);

  // 自动连接
  useEffect(() => {
    if (autoConnect) {
      connect();
    }

    return () => {
      disconnect();
    };
  }, [autoConnect, connect, disconnect]);

  // 页面可见性变化处理
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        // 页面显示时检查连接状态
        if (!state.isConnected && autoConnect) {
          connect();
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [state.isConnected, autoConnect, connect]);

  return {
    isConnected: state.isConnected,
    isConnecting: state.isConnecting,
    error: state.error,
    reconnectCount: state.reconnectCount,
    connect,
    disconnect,
    emit,
    on,
    off,
    socket: socketRef.current
  };
};

export default useWebSocket;