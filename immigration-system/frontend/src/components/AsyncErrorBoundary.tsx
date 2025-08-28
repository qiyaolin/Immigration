import React, { Component, ReactNode, ErrorInfo } from 'react';
import { Alert, Button, Space, Typography, Spin, Card } from 'antd';
import { 
  ExclamationCircleOutlined, 
  ReloadOutlined, 
  ApiOutlined,
  ClockCircleOutlined 
} from '@ant-design/icons';

const { Text, Title } = Typography;

interface Props {
  children: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  onRetry?: () => Promise<void>;
  fallback?: ReactNode;
  maxRetries?: number;
  retryDelay?: number;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  isRetrying: boolean;
  retryCount: number;
  lastErrorTime: number;
}

/**
 * 异步操作错误边界组件
 * 专门处理API请求、数据加载等异步操作中的错误
 */
export class AsyncErrorBoundary extends Component<Props, State> {
  private retryTimer: NodeJS.Timeout | null = null;

  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      isRetrying: false,
      retryCount: 0,
      lastErrorTime: 0
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    // 判断是否是异步操作相关的错误
    const isAsyncError = 
      error.message.includes('fetch') ||
      error.message.includes('network') ||
      error.message.includes('timeout') ||
      error.message.includes('API') ||
      error.name === 'NetworkError' ||
      error.name === 'TimeoutError' ||
      error.name === 'AbortError';

    if (isAsyncError) {
      return {
        hasError: true,
        error,
        lastErrorTime: Date.now()
      };
    }

    // 非异步错误，重新抛出
    throw error;
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // 更新状态包含错误信息
    this.setState({
      errorInfo
    });

    // 记录异步错误
    console.error('Async Error Boundary caught an error:', {
      error,
      errorInfo,
      timestamp: new Date().toISOString(),
      type: 'async_error',
      url: window.location.href
    });

    // 调用自定义错误处理函数
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }

    // 发送错误报告
    this.reportAsyncError(error, errorInfo);
  }

  componentWillUnmount() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
    }
  }

  /**
   * 发送异步错误报告
   */
  private reportAsyncError = async (error: Error, errorInfo: ErrorInfo) => {
    try {
      const errorReport = {
        type: 'async_error',
        message: error.message,
        name: error.name,
        stack: error.stack,
        componentStack: errorInfo.componentStack,
        url: window.location.href,
        timestamp: new Date().toISOString(),
        userAgent: navigator.userAgent,
        retryCount: this.state.retryCount
      };

      // 这里可以发送到错误监控服务
      console.log('Async error report prepared:', errorReport);
    } catch (reportError) {
      console.error('Failed to report async error:', reportError);
    }
  };

  /**
   * 自动重试
   */
  private handleAutoRetry = async () => {
    const { maxRetries = 3, retryDelay = 2000, onRetry } = this.props;
    const { retryCount } = this.state;

    if (retryCount >= maxRetries) {
      return;
    }

    this.setState({ isRetrying: true });

    this.retryTimer = setTimeout(async () => {
      try {
        // 如果提供了重试函数，执行它
        if (onRetry) {
          await onRetry();
        }

        // 重置错误状态
        this.setState({
          hasError: false,
          error: null,
          errorInfo: null,
          isRetrying: false,
          retryCount: retryCount + 1
        });
      } catch (retryError) {
        // 重试失败，更新错误信息
        this.setState({
          error: retryError as Error,
          isRetrying: false,
          retryCount: retryCount + 1
        });
      }
    }, retryDelay);
  };

  /**
   * 手动重试
   */
  private handleManualRetry = async () => {
    const { onRetry } = this.props;

    this.setState({ isRetrying: true });

    try {
      // 如果提供了重试函数，执行它
      if (onRetry) {
        await onRetry();
      }

      // 重置错误状态
      this.setState({
        hasError: false,
        error: null,
        errorInfo: null,
        isRetrying: false,
        retryCount: 0
      });
    } catch (retryError) {
      // 重试失败，更新错误信息
      this.setState({
        error: retryError as Error,
        isRetrying: false
      });
    }
  };

  /**
   * 获取错误类型和描述
   */
  private getErrorTypeAndDescription = (error: Error) => {
    const errorType = error.name || 'Error';
    let description = '请求过程中发生了错误';
    let actionSuggestion = '请检查网络连接后重试';

    if (error.message.includes('fetch') || error.message.includes('network')) {
      description = '网络请求失败';
      actionSuggestion = '请检查网络连接是否正常';
    } else if (error.message.includes('timeout')) {
      description = '请求超时';
      actionSuggestion = '服务器响应较慢，请稍后重试';
    } else if (error.message.includes('404')) {
      description = '请求的资源不存在';
      actionSuggestion = '请确认请求的URL是否正确';
    } else if (error.message.includes('401')) {
      description = '身份验证失败';
      actionSuggestion = '请重新登录后重试';
    } else if (error.message.includes('403')) {
      description = '没有访问权限';
      actionSuggestion = '请联系管理员获取相应权限';
    } else if (error.message.includes('500')) {
      description = '服务器内部错误';
      actionSuggestion = '服务器出现问题，请稍后重试或联系技术支持';
    }

    return { errorType, description, actionSuggestion };
  };

  render() {
    const { hasError, error, isRetrying, retryCount, lastErrorTime } = this.state;
    const { children, fallback, maxRetries = 3 } = this.props;

    if (hasError && error) {
      // 如果提供了自定义fallback，使用它
      if (fallback) {
        return fallback;
      }

      const { errorType, description, actionSuggestion } = this.getErrorTypeAndDescription(error);
      const canRetry = retryCount < maxRetries;
      const timeSinceError = Date.now() - lastErrorTime;

      return (
        <div style={{ padding: '20px' }}>
          <Card>
            <div style={{ textAlign: 'center', marginBottom: '24px' }}>
              {isRetrying ? (
                <Spin size="large" />
              ) : (
                <ApiOutlined style={{ fontSize: '48px', color: '#ff4d4f' }} />
              )}
              
              <Title level={4} style={{ marginTop: '16px' }}>
                {isRetrying ? '正在重试...' : '请求失败'}
              </Title>
            </div>

            <Space direction="vertical" size="large" style={{ width: '100%' }}>
              <Alert
                message={`${errorType}: ${description}`}
                description={
                  <div>
                    <p style={{ margin: '8px 0' }}>{actionSuggestion}</p>
                    {process.env.NODE_ENV === 'development' && (
                      <details style={{ marginTop: '12px' }}>
                        <summary style={{ cursor: 'pointer', color: '#666' }}>
                          错误详情 (开发模式)
                        </summary>
                        <pre style={{ 
                          marginTop: '8px',
                          background: '#f5f5f5', 
                          padding: '8px', 
                          borderRadius: '4px',
                          fontSize: '12px',
                          maxHeight: '200px',
                          overflow: 'auto'
                        }}>
                          {error.stack}
                        </pre>
                      </details>
                    )}
                  </div>
                }
                type="error"
                showIcon
              />

              {retryCount > 0 && (
                <Alert
                  message={`已尝试重试 ${retryCount} 次`}
                  description={
                    timeSinceError > 10000 
                      ? '错误持续时间较长，建议刷新页面或联系技术支持'
                      : '如果问题持续存在，请稍后再试'
                  }
                  type="warning"
                  icon={<ClockCircleOutlined />}
                  showIcon
                />
              )}

              <div style={{ textAlign: 'center' }}>
                <Space>
                  {canRetry && !isRetrying && (
                    <Button 
                      type="primary" 
                      icon={<ReloadOutlined />} 
                      onClick={this.handleManualRetry}
                    >
                      重试
                    </Button>
                  )}
                  
                  {canRetry && !isRetrying && (
                    <Button 
                      icon={<ReloadOutlined />} 
                      onClick={this.handleAutoRetry}
                    >
                      自动重试
                    </Button>
                  )}

                  <Button 
                    onClick={() => window.location.reload()}
                  >
                    刷新页面
                  </Button>
                </Space>
              </div>

              {!canRetry && !isRetrying && (
                <Alert
                  message="重试次数已达上限"
                  description={
                    <div>
                      <p>已达到最大重试次数 ({maxRetries} 次)，建议:</p>
                      <ul style={{ margin: 0, paddingLeft: '20px' }}>
                        <li>刷新页面重新开始</li>
                        <li>检查网络连接</li>
                        <li>稍后再试</li>
                        <li>联系技术支持</li>
                      </ul>
                    </div>
                  }
                  type="error"
                  showIcon
                />
              )}
            </Space>
          </Card>
        </div>
      );
    }

    return children;
  }
}

export default AsyncErrorBoundary;