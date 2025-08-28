import React, { Component, ReactNode, ErrorInfo } from 'react';
import { Alert, Button, Space, Typography, Card, Divider } from 'antd';
import { 
  WifiOutlined, 
  ReloadOutlined, 
  ExclamationCircleOutlined,
  CheckCircleOutlined,
  LoadingOutlined 
} from '@ant-design/icons';
import useWebSocket from '../hooks/useWebSocket';

const { Text, Title } = Typography;

interface Props {
  children: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  showConnectionStatus?: boolean;
  autoReconnect?: boolean;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  isReconnecting: boolean;
  reconnectAttempts: number;
}

/**
 * WebSocket专用错误边界组件
 * 专门处理WebSocket连接相关的错误和状态显示
 */
export class WebSocketErrorBoundary extends Component<Props, State> {
  private reconnectTimer: NodeJS.Timeout | null = null;
  private maxReconnectAttempts = 5;

  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      isReconnecting: false,
      reconnectAttempts: 0
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    // 只捕获WebSocket相关的错误
    const isWebSocketError = 
      error.message.includes('WebSocket') ||
      error.message.includes('Socket') ||
      error.message.includes('connection') ||
      error.name === 'NetworkError';

    if (isWebSocketError) {
      return {
        hasError: true,
        error
      };
    }

    // 非WebSocket错误，重新抛出
    throw error;
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // 更新状态包含错误信息
    this.setState({
      errorInfo
    });

    // 记录WebSocket错误
    console.error('WebSocket Error Boundary caught an error:', {
      error,
      errorInfo,
      timestamp: new Date().toISOString(),
      type: 'websocket_error'
    });

    // 调用自定义错误处理函数
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }

    // 如果启用自动重连，开始重连
    if (this.props.autoReconnect && this.state.reconnectAttempts < this.maxReconnectAttempts) {
      this.startReconnection();
    }
  }

  componentWillUnmount() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
    }
  }

  /**
   * 开始重连流程
   */
  private startReconnection = () => {
    this.setState({ isReconnecting: true });

    this.reconnectTimer = setTimeout(() => {
      this.setState(prevState => ({
        hasError: false,
        error: null,
        errorInfo: null,
        isReconnecting: false,
        reconnectAttempts: prevState.reconnectAttempts + 1
      }));
    }, 3000); // 3秒后重试
  };

  /**
   * 手动重连
   */
  private handleManualReconnect = () => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
      isReconnecting: false,
      reconnectAttempts: 0
    });
  };

  /**
   * 刷新页面
   */
  private handleRefresh = () => {
    window.location.reload();
  };

  render() {
    const { hasError, error, isReconnecting, reconnectAttempts } = this.state;
    const { children, showConnectionStatus = true } = this.props;

    if (hasError && error) {
      const canReconnect = reconnectAttempts < this.maxReconnectAttempts;

      return (
        <div style={{ padding: '20px' }}>
          <Card>
            <Space direction="vertical" size="large" style={{ width: '100%' }}>
              <div style={{ textAlign: 'center' }}>
                <WifiOutlined 
                  style={{ 
                    fontSize: '48px', 
                    color: isReconnecting ? '#1890ff' : '#ff4d4f',
                    marginBottom: '16px'
                  }} 
                />
                <Title level={4}>
                  {isReconnecting ? 'WebSocket重连中...' : 'WebSocket连接错误'}
                </Title>
              </div>

              <Alert
                message="连接问题"
                description={
                  <div>
                    <p>WebSocket连接遇到问题:</p>
                    <Text code>{error.message}</Text>
                    <br /><br />
                    <Text type="secondary">
                      这可能是由于网络问题、服务器维护或连接超时导致的。
                    </Text>
                  </div>
                }
                type={isReconnecting ? 'info' : 'error'}
                icon={isReconnecting ? <LoadingOutlined /> : <ExclamationCircleOutlined />}
                showIcon
              />

              {isReconnecting && (
                <Alert
                  message={`正在尝试第 ${reconnectAttempts + 1} 次重连...`}
                  description="请稍候，系统正在尝试重新建立WebSocket连接。"
                  type="info"
                  icon={<LoadingOutlined />}
                  showIcon
                />
              )}

              {!isReconnecting && (
                <Space wrap style={{ justifyContent: 'center', width: '100%' }}>
                  {canReconnect && (
                    <Button 
                      type="primary" 
                      icon={<ReloadOutlined />} 
                      onClick={this.handleManualReconnect}
                      loading={isReconnecting}
                    >
                      重新连接
                    </Button>
                  )}
                  <Button 
                    icon={<ReloadOutlined />} 
                    onClick={this.handleRefresh}
                  >
                    刷新页面
                  </Button>
                </Space>
              )}

              {reconnectAttempts >= this.maxReconnectAttempts && (
                <Alert
                  message="连接失败"
                  description={
                    <div>
                      <p>已尝试重连 {this.maxReconnectAttempts} 次，但仍无法建立连接。</p>
                      <p>建议:</p>
                      <ul>
                        <li>检查网络连接</li>
                        <li>刷新页面重试</li>
                        <li>联系技术支持</li>
                      </ul>
                    </div>
                  }
                  type="error"
                  showIcon
                />
              )}

              <Divider />
              
              {showConnectionStatus && <WebSocketStatusIndicator />}
            </Space>
          </Card>
        </div>
      );
    }

    return (
      <>
        {children}
        {showConnectionStatus && (
          <div style={{ position: 'fixed', bottom: '20px', right: '20px', zIndex: 1000 }}>
            <WebSocketStatusIndicator />
          </div>
        )}
      </>
    );
  }
}

/**
 * WebSocket连接状态指示器
 */
const WebSocketStatusIndicator: React.FC = () => {
  // 这里应该使用实际的WebSocket hook
  // const { isConnected, isConnecting, error } = useWebSocket(...);
  
  // 临时状态，实际使用时应该从WebSocket hook获取
  const isConnected = true;
  const isConnecting = false;
  const error = null;

  const getStatusInfo = () => {
    if (error) {
      return {
        icon: <ExclamationCircleOutlined style={{ color: '#ff4d4f' }} />,
        text: '连接错误',
        color: '#ff4d4f'
      };
    }
    
    if (isConnecting) {
      return {
        icon: <LoadingOutlined style={{ color: '#1890ff' }} />,
        text: '连接中...',
        color: '#1890ff'
      };
    }
    
    if (isConnected) {
      return {
        icon: <CheckCircleOutlined style={{ color: '#52c41a' }} />,
        text: '已连接',
        color: '#52c41a'
      };
    }
    
    return {
      icon: <ExclamationCircleOutlined style={{ color: '#faad14' }} />,
      text: '未连接',
      color: '#faad14'
    };
  };

  const statusInfo = getStatusInfo();

  return (
    <Card 
      size="small" 
      style={{ 
        minWidth: '120px',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)'
      }}
    >
      <Space align="center">
        {statusInfo.icon}
        <Text style={{ color: statusInfo.color, fontSize: '12px' }}>
          WebSocket {statusInfo.text}
        </Text>
      </Space>
    </Card>
  );
};

export default WebSocketErrorBoundary;