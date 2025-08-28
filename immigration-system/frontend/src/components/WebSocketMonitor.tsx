/**
 * WebSocket Connection Monitor Component
 * WebSocket连接监控组件 - 实时监控和诊断工具
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Card, Badge, Button, Progress, Table, Alert, Descriptions, Space, Divider } from 'antd';
import { 
  WifiOutlined, 
  DisconnectOutlined, 
  ReloadOutlined, 
  WarningOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ClockCircleOutlined
} from '@ant-design/icons';
import useWebSocket from '../hooks/useWebSocket';

interface ConnectionMetrics {
  connectionTime: number;
  responseTime: number;
  eventCount: number;
  errorCount: number;
  lastPingTime: number;
  uptime: number;
  reconnections: number;
}

interface WebSocketEvent {
  id: string;
  timestamp: Date;
  event: string;
  data?: any;
  type: 'sent' | 'received' | 'error';
  responseTime?: number;
}

const WebSocketMonitor: React.FC = () => {
  const [metrics, setMetrics] = useState<ConnectionMetrics>({
    connectionTime: 0,
    responseTime: 0,
    eventCount: 0,
    errorCount: 0,
    lastPingTime: 0,
    uptime: 0,
    reconnections: 0
  });

  const [events, setEvents] = useState<WebSocketEvent[]>([]);
  const [connectionHistory, setConnectionHistory] = useState<Array<{
    timestamp: Date;
    action: 'connect' | 'disconnect' | 'error';
    details?: string;
  }>>([]);

  const [isMonitoring, setIsMonitoring] = useState(false);
  const [testResults, setTestResults] = useState<{
    latency: number[];
    throughput: number;
    stability: number;
  }>({
    latency: [],
    throughput: 0,
    stability: 100
  });

  const authToken = localStorage.getItem('auth_token');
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
  } = useWebSocket('http://localhost:3000', {
    auth: { token: authToken },
    autoConnect: false,
    reconnectionAttempts: 3
  });

  // 记录事件
  const logEvent = useCallback((event: Partial<WebSocketEvent>) => {
    const newEvent: WebSocketEvent = {
      id: Date.now().toString(),
      timestamp: new Date(),
      event: '',
      type: 'received',
      ...event
    };

    setEvents(prev => [...prev.slice(-49), newEvent]); // Keep last 50 events
    
    if (event.type !== 'error') {
      setMetrics(prev => ({ ...prev, eventCount: prev.eventCount + 1 }));
    } else {
      setMetrics(prev => ({ ...prev, errorCount: prev.errorCount + 1 }));
    }
  }, []);

  // 计算响应时间
  const measureResponseTime = useCallback((eventName: string) => {
    const startTime = Date.now();
    
    const responseHandler = (data: any) => {
      const responseTime = Date.now() - startTime;
      setMetrics(prev => ({ ...prev, responseTime }));
      setTestResults(prev => ({
        ...prev,
        latency: [...prev.latency.slice(-19), responseTime] // Keep last 20 measurements
      }));
      
      logEvent({
        event: `${eventName}_response`,
        type: 'received',
        data,
        responseTime
      });
      
      off(`${eventName}_response`, responseHandler);
    };

    on(`${eventName}_response`, responseHandler);
    return responseHandler;
  }, [on, off, logEvent]);

  // 运行连接性能测试
  const runPerformanceTest = useCallback(async () => {
    if (!isConnected) return;

    setIsMonitoring(true);
    logEvent({ event: 'performance_test_start', type: 'sent' });

    try {
      const iterations = 10;
      const latencies: number[] = [];
      
      for (let i = 0; i < iterations; i++) {
        const startTime = Date.now();
        
        // Send heartbeat and measure response time
        emit('heartbeat');
        
        // Wait for heartbeat response
        await new Promise<void>((resolve) => {
          const responseHandler = () => {
            const latency = Date.now() - startTime;
            latencies.push(latency);
            off('heartbeat-ack', responseHandler);
            resolve();
          };
          
          on('heartbeat-ack', responseHandler);
          setTimeout(() => {
            off('heartbeat-ack', responseHandler);
            resolve(); // Continue even if no response
          }, 2000);
        });

        // Small delay between iterations
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      const avgLatency = latencies.reduce((a, b) => a + b, 0) / latencies.length;
      const throughput = latencies.length / (Date.now() - performance.now()) * 1000;
      
      setTestResults(prev => ({
        ...prev,
        latency: latencies,
        throughput,
        stability: (latencies.filter(l => l < 1000).length / latencies.length) * 100
      }));

      logEvent({ 
        event: 'performance_test_complete', 
        type: 'received',
        data: { avgLatency, throughput, iterations: latencies.length }
      });

    } catch (error) {
      logEvent({ 
        event: 'performance_test_error', 
        type: 'error',
        data: { error: error.message }
      });
    } finally {
      setIsMonitoring(false);
    }
  }, [isConnected, emit, on, off, logEvent]);

  // 监控连接状态变化
  useEffect(() => {
    if (isConnected) {
      setConnectionHistory(prev => [...prev, {
        timestamp: new Date(),
        action: 'connect'
      }]);
      
      setMetrics(prev => ({ 
        ...prev, 
        reconnections: reconnectCount,
        uptime: Date.now()
      }));

      // 设置定期ping测试
      const pingInterval = setInterval(() => {
        if (socket?.connected) {
          const pingTime = Date.now();
          emit('heartbeat');
          setMetrics(prev => ({ ...prev, lastPingTime: pingTime }));
        }
      }, 30000);

      return () => clearInterval(pingInterval);
    } else {
      if (error) {
        setConnectionHistory(prev => [...prev, {
          timestamp: new Date(),
          action: 'error',
          details: error
        }]);
      } else {
        setConnectionHistory(prev => [...prev, {
          timestamp: new Date(),
          action: 'disconnect'
        }]);
      }
    }
  }, [isConnected, error, reconnectCount, socket, emit]);

  // 事件监听器设置
  useEffect(() => {
    if (!isConnected) return;

    const eventHandlers = {
      'heartbeat-ack': (data: any) => {
        logEvent({ event: 'heartbeat-ack', type: 'received', data });
      },
      'field-locked': (data: any) => {
        logEvent({ event: 'field-locked', type: 'received', data });
      },
      'field-unlocked': (data: any) => {
        logEvent({ event: 'field-unlocked', type: 'received', data });
      },
      'field-updated': (data: any) => {
        logEvent({ event: 'field-updated', type: 'received', data });
      },
      'participant-joined': (data: any) => {
        logEvent({ event: 'participant-joined', type: 'received', data });
      },
      'participant-left': (data: any) => {
        logEvent({ event: 'participant-left', type: 'received', data });
      },
      'error': (data: any) => {
        logEvent({ event: 'error', type: 'error', data });
      }
    };

    // Register all handlers
    Object.entries(eventHandlers).forEach(([event, handler]) => {
      on(event, handler);
    });

    return () => {
      // Cleanup handlers
      Object.keys(eventHandlers).forEach(event => {
        off(event);
      });
    };
  }, [isConnected, on, off, logEvent]);

  const getConnectionStatusColor = () => {
    if (isConnecting) return 'processing';
    if (isConnected) return 'success';
    if (error) return 'error';
    return 'default';
  };

  const getConnectionStatusIcon = () => {
    if (isConnecting) return <ClockCircleOutlined />;
    if (isConnected) return <CheckCircleOutlined />;
    if (error) return <CloseCircleOutlined />;
    return <DisconnectOutlined />;
  };

  const eventsTableColumns = [
    {
      title: '时间',
      dataIndex: 'timestamp',
      width: 120,
      render: (timestamp: Date) => timestamp.toLocaleTimeString()
    },
    {
      title: '事件',
      dataIndex: 'event',
      width: 150
    },
    {
      title: '类型',
      dataIndex: 'type',
      width: 80,
      render: (type: string) => {
        const colors = {
          sent: 'blue',
          received: 'green', 
          error: 'red'
        };
        return <Badge color={colors[type] || 'default'} text={type} />;
      }
    },
    {
      title: '响应时间',
      dataIndex: 'responseTime',
      width: 100,
      render: (time: number) => time ? `${time}ms` : '-'
    },
    {
      title: '数据',
      dataIndex: 'data',
      render: (data: any) => data ? JSON.stringify(data).slice(0, 100) : '-'
    }
  ];

  const connectionHistoryColumns = [
    {
      title: '时间',
      dataIndex: 'timestamp',
      render: (timestamp: Date) => timestamp.toLocaleString()
    },
    {
      title: '动作',
      dataIndex: 'action',
      render: (action: string) => {
        const colors = {
          connect: 'success',
          disconnect: 'warning',
          error: 'error'
        };
        return <Badge status={colors[action] || 'default'} text={action} />;
      }
    },
    {
      title: '详情',
      dataIndex: 'details',
      render: (details: string) => details || '-'
    }
  ];

  return (
    <div style={{ padding: '24px' }}>
      <Card
        title={
          <Space>
            <WifiOutlined />
            WebSocket连接监控
            <Badge 
              status={getConnectionStatusColor()}
              text={isConnecting ? '连接中' : isConnected ? '已连接' : '已断开'}
            />
          </Space>
        }
        extra={
          <Space>
            <Button 
              type="primary" 
              icon={<WifiOutlined />} 
              onClick={connect}
              disabled={isConnected || isConnecting}
              size="small"
            >
              连接
            </Button>
            <Button 
              icon={<DisconnectOutlined />} 
              onClick={disconnect}
              disabled={!isConnected}
              size="small"
            >
              断开
            </Button>
            <Button 
              icon={<ReloadOutlined />} 
              onClick={runPerformanceTest}
              disabled={!isConnected || isMonitoring}
              loading={isMonitoring}
              size="small"
            >
              性能测试
            </Button>
          </Space>
        }
      >
        {/* Connection Status */}
        <Descriptions column={4} size="small" bordered>
          <Descriptions.Item label="连接状态">
            {getConnectionStatusIcon()} {isConnected ? '已连接' : '未连接'}
          </Descriptions.Item>
          <Descriptions.Item label="重连次数">
            {reconnectCount}
          </Descriptions.Item>
          <Descriptions.Item label="运行时间">
            {metrics.uptime > 0 ? `${Math.floor((Date.now() - metrics.uptime) / 1000)}s` : '0s'}
          </Descriptions.Item>
          <Descriptions.Item label="Socket ID">
            {socket?.id || '无'}
          </Descriptions.Item>
        </Descriptions>

        {error && (
          <Alert
            message="连接错误"
            description={error}
            type="error"
            showIcon
            icon={<WarningOutlined />}
            style={{ margin: '16px 0' }}
          />
        )}

        {/* Performance Metrics */}
        <Divider>性能指标</Divider>
        
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '16px' }}>
          <Card size="small">
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#1890ff' }}>
                {metrics.responseTime}ms
              </div>
              <div>平均响应时间</div>
            </div>
          </Card>
          
          <Card size="small">
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#52c41a' }}>
                {metrics.eventCount}
              </div>
              <div>事件总数</div>
            </div>
          </Card>
          
          <Card size="small">
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '24px', fontWeight: 'bold', color: metrics.errorCount > 0 ? '#ff4d4f' : '#52c41a' }}>
                {metrics.errorCount}
              </div>
              <div>错误次数</div>
            </div>
          </Card>
          
          <Card size="small">
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#722ed1' }}>
                {testResults.stability.toFixed(1)}%
              </div>
              <div>稳定性评分</div>
            </div>
          </Card>
        </div>

        {/* Latency Chart */}
        {testResults.latency.length > 0 && (
          <Card size="small" title="延迟趋势" style={{ marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'end', height: '100px', gap: '2px' }}>
              {testResults.latency.map((latency, index) => (
                <div
                  key={index}
                  style={{
                    flex: 1,
                    height: `${Math.min((latency / Math.max(...testResults.latency)) * 100, 100)}%`,
                    backgroundColor: latency > 1000 ? '#ff4d4f' : latency > 500 ? '#faad14' : '#52c41a',
                    minHeight: '2px'
                  }}
                  title={`${latency}ms`}
                />
              ))}
            </div>
            <div style={{ fontSize: '12px', color: '#8c8c8c', marginTop: '8px' }}>
              平均: {(testResults.latency.reduce((a, b) => a + b, 0) / testResults.latency.length).toFixed(1)}ms
            </div>
          </Card>
        )}

        {/* Connection History */}
        <Card size="small" title="连接历史" style={{ marginBottom: '16px' }}>
          <Table
            columns={connectionHistoryColumns}
            dataSource={connectionHistory.slice(-10)}
            pagination={false}
            size="small"
            rowKey={(record, index) => index?.toString() || '0'}
          />
        </Card>

        {/* Real-time Events Log */}
        <Card 
          size="small" 
          title="实时事件日志" 
          extra={
            <Button 
              size="small" 
              onClick={() => setEvents([])}
            >
              清空
            </Button>
          }
        >
          <Table
            columns={eventsTableColumns}
            dataSource={events.slice(-20)}
            pagination={false}
            size="small"
            scroll={{ y: 300 }}
            rowKey="id"
          />
        </Card>
      </Card>
    </div>
  );
};

// Test utilities for collaboration workflows
export const WebSocketTestUtilities = {
  /**
   * 测试字段锁定工作流
   */
  testFieldLockingWorkflow: async (socket: any, caseId: string) => {
    const testField = 'test.field_locking_workflow';
    const results = {
      lockTime: 0,
      updateTime: 0,
      unlockTime: 0,
      success: false
    };

    try {
      // Test field lock
      const lockStart = Date.now();
      socket.emit('field-lock', { caseId, fieldName: testField });
      
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Lock timeout')), 5000);
        socket.once('field-locked', () => {
          results.lockTime = Date.now() - lockStart;
          clearTimeout(timer);
          resolve();
        });
      });

      // Test field update
      const updateStart = Date.now();
      socket.emit('field-update', {
        caseId,
        fieldName: testField,
        value: 'Test workflow value',
        timestamp: new Date()
      });

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Update timeout')), 5000);
        socket.once('field-update-confirmed', () => {
          results.updateTime = Date.now() - updateStart;
          clearTimeout(timer);
          resolve();
        });
      });

      // Test field unlock
      const unlockStart = Date.now();
      socket.emit('field-unlock', { caseId, fieldName: testField });

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Unlock timeout')), 5000);
        socket.once('field-unlocked', () => {
          results.unlockTime = Date.now() - unlockStart;
          clearTimeout(timer);
          resolve();
        });
      });

      results.success = true;
    } catch (error) {
      console.error('Field locking workflow test failed:', error);
    }

    return results;
  },

  /**
   * 测试会话同步功能
   */
  testSessionSync: async (socket: any, caseId: string) => {
    const syncStart = Date.now();
    let syncTime = 0;
    let syncData = null;

    try {
      socket.emit('sync-request', { caseId });
      
      syncData = await new Promise<any>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Sync timeout')), 5000);
        socket.once('sync-response', (data: any) => {
          syncTime = Date.now() - syncStart;
          clearTimeout(timer);
          resolve(data);
        });
      });

      return {
        success: true,
        syncTime,
        data: syncData
      };
    } catch (error) {
      return {
        success: false,
        syncTime: 0,
        error: error.message
      };
    }
  },

  /**
   * 测试多用户协作场景
   */
  testMultiUserCollaboration: async (sockets: any[], caseId: string) => {
    const results = {
      joinTimes: [] as number[],
      conflictResolutions: 0,
      messagesPropagated: 0,
      success: false
    };

    try {
      // All users join session
      const joinPromises = sockets.map((socket, index) => {
        const joinStart = Date.now();
        return new Promise<void>((resolve) => {
          socket.emit('join-review', {
            caseId,
            role: index === 0 ? 'processor' : 'reviewer'
          });
          socket.once('review-session-joined', () => {
            results.joinTimes.push(Date.now() - joinStart);
            resolve();
          });
        });
      });

      await Promise.all(joinPromises);

      // Test concurrent field operations
      const fieldTests = sockets.map(async (socket, index) => {
        const fieldName = `multi_user.field_${index}`;
        
        try {
          socket.emit('field-lock', { caseId, fieldName });
          
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Multi-user lock timeout')), 3000);
            socket.once('field-locked', () => {
              clearTimeout(timer);
              resolve();
            });
            socket.once('field-lock-denied', () => {
              results.conflictResolutions++;
              clearTimeout(timer);
              resolve(); // Continue despite conflict
            });
          });

          results.messagesPropagated++;
        } catch (error) {
          console.warn(`Multi-user test error for socket ${index}:`, error);
        }
      });

      await Promise.all(fieldTests);
      results.success = true;

    } catch (error) {
      console.error('Multi-user collaboration test failed:', error);
    }

    return results;
  }
};

export default WebSocketMonitor;