import React, { Component, ReactNode, ErrorInfo } from 'react';
import { Result, Button, Typography, Alert, Space, Divider } from 'antd';
import { BugOutlined, ReloadOutlined, HomeOutlined } from '@ant-design/icons';

const { Title, Paragraph, Text } = Typography;

interface Props {
  children: ReactNode;
  fallbackComponent?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  level?: 'page' | 'component' | 'critical';
  showDetails?: boolean;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  errorId: string;
}

/**
 * 通用错误边界组件
 * 捕获React组件树中的JavaScript错误，显示友好的错误界面
 */
export class ErrorBoundary extends Component<Props, State> {
  private retryCount: number = 0;
  private maxRetries: number = 3;

  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      errorId: ''
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    // 生成错误ID用于追踪
    const errorId = `err_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    return {
      hasError: true,
      error,
      errorId
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    const errorId = this.state.errorId;
    
    // 更新状态包含错误信息
    this.setState({
      errorInfo
    });

    // 记录错误到控制台
    console.error('ErrorBoundary caught an error:', {
      error,
      errorInfo,
      errorId,
      level: this.props.level || 'component',
      timestamp: new Date().toISOString()
    });

    // 调用自定义错误处理函数
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }

    // 发送错误报告到后端（可选）
    this.reportError(error, errorInfo, errorId);
  }

  /**
   * 发送错误报告到后端
   */
  private reportError = async (error: Error, errorInfo: ErrorInfo, errorId: string) => {
    try {
      const errorReport = {
        errorId,
        message: error.message,
        stack: error.stack,
        componentStack: errorInfo.componentStack,
        level: this.props.level || 'component',
        url: window.location.href,
        userAgent: navigator.userAgent,
        timestamp: new Date().toISOString(),
        userId: this.getCurrentUserId() // 获取当前用户ID
      };

      // 这里可以发送到错误监控服务
      // await fetch('/api/errors/report', {
      //   method: 'POST',
      //   headers: {
      //     'Content-Type': 'application/json',
      //   },
      //   body: JSON.stringify(errorReport)
      // });

      console.log('Error report prepared:', errorReport);
    } catch (reportError) {
      console.error('Failed to report error:', reportError);
    }
  };

  /**
   * 获取当前用户ID（从localStorage或context）
   */
  private getCurrentUserId = (): string | null => {
    try {
      const userStr = localStorage.getItem('user');
      if (userStr) {
        const user = JSON.parse(userStr);
        return user.id || null;
      }
    } catch (error) {
      console.error('Failed to get current user ID:', error);
    }
    return null;
  };

  /**
   * 重试渲染
   */
  private handleRetry = () => {
    if (this.retryCount < this.maxRetries) {
      this.retryCount++;
      this.setState({
        hasError: false,
        error: null,
        errorInfo: null,
        errorId: ''
      });
    }
  };

  /**
   * 刷新页面
   */
  private handleReload = () => {
    window.location.reload();
  };

  /**
   * 返回首页
   */
  private handleGoHome = () => {
    window.location.href = '/dashboard';
  };

  /**
   * 复制错误信息到剪贴板
   */
  private handleCopyError = async () => {
    const { error, errorInfo, errorId } = this.state;
    if (!error) return;

    const errorText = `
错误ID: ${errorId}
错误信息: ${error.message}
错误堆栈: ${error.stack}
组件堆栈: ${errorInfo?.componentStack}
时间: ${new Date().toISOString()}
URL: ${window.location.href}
    `.trim();

    try {
      await navigator.clipboard.writeText(errorText);
      console.log('Error details copied to clipboard');
    } catch (clipboardError) {
      console.error('Failed to copy to clipboard:', clipboardError);
    }
  };

  render() {
    const { hasError, error, errorInfo, errorId } = this.state;
    const { children, fallbackComponent, level = 'component', showDetails = false } = this.props;

    if (hasError && error) {
      // 如果提供了自定义fallback组件，使用它
      if (fallbackComponent) {
        return fallbackComponent;
      }

      // 根据错误级别显示不同的界面
      const getErrorContent = () => {
        switch (level) {
          case 'critical':
            return {
              status: 'error' as const,
              title: '系统发生严重错误',
              subTitle: '系统遇到了严重问题，请联系技术支持团队。',
              icon: <BugOutlined style={{ color: '#ff4d4f' }} />
            };
          case 'page':
            return {
              status: 'error' as const,
              title: '页面加载失败',
              subTitle: '当前页面遇到了问题，请尝试刷新页面或返回首页。',
              icon: <BugOutlined style={{ color: '#faad14' }} />
            };
          default:
            return {
              status: 'error' as const,
              title: '组件渲染错误',
              subTitle: '部分功能暂时不可用，请尝试重新加载。',
              icon: <BugOutlined style={{ color: '#faad14' }} />
            };
        }
      };

      const errorContent = getErrorContent();
      const canRetry = this.retryCount < this.maxRetries;

      return (
        <div style={{ padding: '20px', maxWidth: '800px', margin: '0 auto' }}>
          <Result
            status={errorContent.status}
            icon={errorContent.icon}
            title={errorContent.title}
            subTitle={errorContent.subTitle}
            extra={
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <Space wrap>
                  {canRetry && (
                    <Button type="primary" icon={<ReloadOutlined />} onClick={this.handleRetry}>
                      重试 ({this.maxRetries - this.retryCount}次机会)
                    </Button>
                  )}
                  {level !== 'critical' && (
                    <Button icon={<ReloadOutlined />} onClick={this.handleReload}>
                      刷新页面
                    </Button>
                  )}
                  <Button icon={<HomeOutlined />} onClick={this.handleGoHome}>
                    返回首页
                  </Button>
                </Space>

                {showDetails && (
                  <>
                    <Divider />
                    <Alert
                      message="错误详情"
                      description={
                        <Space direction="vertical" style={{ width: '100%' }}>
                          <div>
                            <Text strong>错误ID:</Text> <Text code>{errorId}</Text>
                          </div>
                          <div>
                            <Text strong>错误信息:</Text> <Text>{error.message}</Text>
                          </div>
                          {process.env.NODE_ENV === 'development' && (
                            <>
                              <div>
                                <Text strong>错误堆栈:</Text>
                                <pre style={{ 
                                  background: '#f5f5f5', 
                                  padding: '8px', 
                                  borderRadius: '4px',
                                  fontSize: '12px',
                                  maxHeight: '200px',
                                  overflow: 'auto'
                                }}>
                                  {error.stack}
                                </pre>
                              </div>
                              {errorInfo && (
                                <div>
                                  <Text strong>组件堆栈:</Text>
                                  <pre style={{ 
                                    background: '#f5f5f5', 
                                    padding: '8px', 
                                    borderRadius: '4px',
                                    fontSize: '12px',
                                    maxHeight: '200px',
                                    overflow: 'auto'
                                  }}>
                                    {errorInfo.componentStack}
                                  </pre>
                                </div>
                              )}
                            </>
                          )}
                          <Button size="small" onClick={this.handleCopyError}>
                            复制错误信息
                          </Button>
                        </Space>
                      }
                      type="warning"
                      showIcon
                      style={{ textAlign: 'left' }}
                    />
                  </>
                )}

                {level === 'critical' && (
                  <Alert
                    message="联系技术支持"
                    description={
                      <div>
                        <p>如果问题持续存在，请联系技术支持团队：</p>
                        <ul>
                          <li>邮箱: support@immigration-system.com</li>
                          <li>电话: 400-123-4567</li>
                          <li>错误ID: {errorId}</li>
                        </ul>
                      </div>
                    }
                    type="info"
                    showIcon
                    style={{ textAlign: 'left' }}
                  />
                )}
              </Space>
            }
          />
        </div>
      );
    }

    return children;
  }
}

export default ErrorBoundary;