import React, { useEffect, useState } from 'react';
import { Card, Button, Input, List, Tag, Space, message } from 'antd';
import { DisconnectOutlined, LinkOutlined, SendOutlined } from '@ant-design/icons';
import useWebSocket from '../hooks/useWebSocket';

interface LogEntry {
  id: string;
  timestamp: Date;
  type: 'info' | 'success' | 'warning' | 'error';
  message: string;
  data?: any;
}

const WebSocketTest: React.FC = () => {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [eventName, setEventName] = useState<string>('join-review');
  const [eventData, setEventData] = useState<string>('{"caseId": "test-case-123", "role": "processor"}');
  const [caseId, setCaseId] = useState<string>('test-case-123');

  // 获取JWT令牌（这里需要从你的认证系统获取）
  const getToken = () => {
    return localStorage.getItem('token') || '';
  };

  const { 
    isConnected, 
    isConnecting, 
    error, 
    reconnectCount, 
    connect, 
    disconnect, 
    emit, 
    on, 
    off,
    socket 
  } = useWebSocket('/', {
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
    auth: {
      token: getToken()
    }
  });

  const addLog = (type: LogEntry['type'], message: string, data?: any) => {
    const log: LogEntry = {
      id: `${Date.now()}-${Math.random()}`,
      timestamp: new Date(),
      type,
      message,
      data
    };
    setLogs(prev => [log, ...prev].slice(0, 50)); // 只保留最新50条
  };

  useEffect(() => {
    // 设置Socket.IO事件监听器
    const eventHandlers = {
      'connect': () => addLog('success', 'WebSocket连接成功'),
      'disconnect': (reason: string) => addLog('warning', `WebSocket连接断开: ${reason}`),
      'connect_error': (error: any) => addLog('error', `连接错误: ${error.message}`),
      'error': (error: any) => addLog('error', `Socket错误: ${JSON.stringify(error)}`),
      
      // 业务事件监听器
      'review-session-joined': (data: any) => addLog('success', '成功加入review会话', data),
      'participant-joined': (data: any) => addLog('info', '参与者加入', data),
      'participant-left': (data: any) => addLog('info', '参与者离开', data),
      'field-locked': (data: any) => addLog('info', '字段被锁定', data),
      'field-unlocked': (data: any) => addLog('info', '字段被解锁', data),
      'field-updated': (data: any) => addLog('info', '字段已更新', data),
      'conflict-detected': (data: any) => addLog('warning', '检测到冲突', data),
      'sync-response': (data: any) => addLog('info', '同步响应', data),
    };

    // 注册事件监听器
    Object.entries(eventHandlers).forEach(([event, handler]) => {
      on(event, handler);
    });

    return () => {
      // 清理事件监听器
      Object.keys(eventHandlers).forEach(event => {
        off(event);
      });
    };
  }, [on, off]);

  const handleConnect = () => {
    addLog('info', '尝试连接WebSocket...');
    connect();
  };

  const handleDisconnect = () => {
    addLog('info', '断开WebSocket连接...');
    disconnect();
  };

  const handleSendEvent = () => {
    if (!eventName.trim()) {
      message.error('请输入事件名称');
      return;
    }

    try {
      const data = eventData.trim() ? JSON.parse(eventData) : {};
      addLog('info', `发送事件: ${eventName}`, data);
      emit(eventName, data);
    } catch (error) {
      message.error('数据格式错误，请输入有效的JSON');
      addLog('error', `数据解析错误: ${error}`);
    }
  };

  const handleJoinReview = () => {
    const data = {
      caseId,
      role: 'processor'
    };
    addLog('info', '加入review会话', data);
    emit('join-review', data);
  };

  const handleLeaveReview = () => {
    const data = {
      caseId
    };
    addLog('info', '离开review会话', data);
    emit('leave-review', data);
  };

  const handleLockField = () => {
    const data = {
      caseId,
      fieldName: 'applicant_name',
      lockType: 'edit'
    };
    addLog('info', '锁定字段', data);
    emit('field-lock', data);
  };

  const handleUnlockField = () => {
    const data = {
      caseId,
      fieldName: 'applicant_name'
    };
    addLog('info', '解锁字段', data);
    emit('field-unlock', data);
  };

  const handleSyncRequest = () => {
    const data = {
      caseId,
      requestedData: ['participants', 'lockedFields', 'sessionState']
    };
    addLog('info', '请求同步', data);
    emit('sync-request', data);
  };

  const getStatusTag = () => {
    if (isConnecting) {
      return <Tag color="blue">连接中...</Tag>;
    }
    if (isConnected) {
      return <Tag color="green">已连接</Tag>;
    }
    if (error) {
      return <Tag color="red">连接失败</Tag>;
    }
    return <Tag color="default">未连接</Tag>;
  };

  const getLogTypeColor = (type: LogEntry['type']) => {
    switch (type) {
      case 'success': return '#52c41a';
      case 'warning': return '#faad14';
      case 'error': return '#f5222d';
      default: return '#1890ff';
    }
  };

  return (
    <div style={{ padding: '20px', maxWidth: '1200px', margin: '0 auto' }}>
      <Card title="WebSocket连接测试工具" style={{ marginBottom: '20px' }}>
        <div style={{ marginBottom: '16px' }}>
          <Space>
            状态: {getStatusTag()}
            {reconnectCount > 0 && <Tag color="orange">重连次数: {reconnectCount}</Tag>}
            {error && <span style={{ color: '#f5222d', marginLeft: '8px' }}>{error}</span>}
          </Space>
        </div>
        
        <Space wrap>
          <Button 
            type="primary" 
            icon={<LinkOutlined />}
            onClick={handleConnect}
            disabled={isConnected || isConnecting}
          >
            连接
          </Button>
          <Button 
            danger 
            icon={<DisconnectOutlined />}
            onClick={handleDisconnect}
            disabled={!isConnected}
          >
            断开
          </Button>
        </Space>
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
        <Card title="快速操作" size="small">
          <Space direction="vertical" style={{ width: '100%' }}>
            <Input
              placeholder="Case ID"
              value={caseId}
              onChange={(e) => setCaseId(e.target.value)}
            />
            <Space wrap>
              <Button size="small" onClick={handleJoinReview} disabled={!isConnected}>
                加入Review
              </Button>
              <Button size="small" onClick={handleLeaveReview} disabled={!isConnected}>
                离开Review
              </Button>
              <Button size="small" onClick={handleLockField} disabled={!isConnected}>
                锁定字段
              </Button>
              <Button size="small" onClick={handleUnlockField} disabled={!isConnected}>
                解锁字段
              </Button>
              <Button size="small" onClick={handleSyncRequest} disabled={!isConnected}>
                同步请求
              </Button>
            </Space>
          </Space>
        </Card>

        <Card title="自定义事件" size="small">
          <Space direction="vertical" style={{ width: '100%' }}>
            <Input
              placeholder="事件名称 (如: join-review)"
              value={eventName}
              onChange={(e) => setEventName(e.target.value)}
            />
            <Input.TextArea
              placeholder="事件数据 (JSON格式)"
              value={eventData}
              onChange={(e) => setEventData(e.target.value)}
              rows={3}
            />
            <Button 
              type="primary" 
              icon={<SendOutlined />}
              onClick={handleSendEvent}
              disabled={!isConnected}
              block
            >
              发送事件
            </Button>
          </Space>
        </Card>
      </div>

      <Card 
        title="事件日志" 
        size="small" 
        style={{ marginTop: '20px' }}
        extra={<Button size="small" onClick={() => setLogs([])}>清空日志</Button>}
      >
        <List
          size="small"
          dataSource={logs}
          renderItem={(log) => (
            <List.Item style={{ padding: '8px 0' }}>
              <div style={{ width: '100%' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Tag 
                    color={getLogTypeColor(log.type)}
                    style={{ margin: 0, minWidth: '60px', textAlign: 'center' }}
                  >
                    {log.type.toUpperCase()}
                  </Tag>
                  <span style={{ color: '#666', fontSize: '12px' }}>
                    {log.timestamp.toLocaleTimeString()}
                  </span>
                  <span>{log.message}</span>
                </div>
                {log.data && (
                  <pre style={{ 
                    marginTop: '4px', 
                    marginLeft: '76px',
                    fontSize: '11px', 
                    color: '#666',
                    background: '#f5f5f5',
                    padding: '4px 8px',
                    borderRadius: '4px',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all'
                  }}>
                    {JSON.stringify(log.data, null, 2)}
                  </pre>
                )}
              </div>
            </List.Item>
          )}
        />
      </Card>
    </div>
  );
};

export default WebSocketTest;