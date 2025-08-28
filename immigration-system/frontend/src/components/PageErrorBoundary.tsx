import React, { Component, ReactNode, ErrorInfo } from 'react';
import { Result, Button, Space, Typography, Alert, Card, Divider } from 'antd';
import { 
  BugOutlined, 
  ReloadOutlined, 
  HomeOutlined, 
  ArrowLeftOutlined,
  ExclamationCircleOutlined 
} from '@ant-design/icons';

const { Text, Title } = Typography;

interface Props {
  children: ReactNode;
  pageName?: string;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  showRetryButton?: boolean;
  showBackButton?: boolean;
  showHomeButton?: boolean;
  onRetry?: () => void;
  onBack?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  errorId: string;
  retryCount: number;
}

/**
 * 页面级错误边界组件
 * 为特定页面提供错误边界，支持页面级别的错误恢复
 */
export class PageErrorBoundary extends Component<Props, State> {
  private maxRetries = 2;

  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      errorId: '',
      retryCount: 0
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    const errorId = `page_err_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    return {
      hasError: true,
      error,
      errorId
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    const { pageName = 'Unknown Page' } = this.props;
    
    // 更新状态包含错误信息
    this.setState({
      errorInfo
    });

    // 记录页面错误
    console.error(`Page Error in ${pageName}:`, {
      error,
      errorInfo,
      errorId: this.state.errorId,
      pageName,
      url: window.location.href,
      timestamp: new Date().toISOString()
    });

    // 调用自定义错误处理函数
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }

    // 报告页面错误
    this.reportPageError(error, errorInfo);
  }

  /**
   * 报告页面错误
   */
  private reportPageError = async (error: Error, errorInfo: ErrorInfo) => {
    try {
      const errorReport = {
        type: 'page_error',
        errorId: this.state.errorId,
        pageName: this.props.pageName || 'Unknown Page',
        message: error.message,
        name: error.name,
        stack: error.stack,
        componentStack: errorInfo.componentStack,
        url: window.location.href,
        path: window.location.pathname,
        timestamp: new Date().toISOString(),
        userAgent: navigator.userAgent,
        retryCount: this.state.retryCount
      };

      console.log('Page error report prepared:', errorReport);
      
      // 这里可以发送到错误监控服务
      // await fetch('/api/errors/page', {
      //   method: 'POST',
      //   headers: {
      //     'Content-Type': 'application/json',
      //   },
      //   body: JSON.stringify(errorReport)
      // });
    } catch (reportError) {
      console.error('Failed to report page error:', reportError);
    }
  };

  /**
   * 重试加载页面
   */
  private handleRetry = () => {
    const { onRetry } = this.props;
    
    if (this.state.retryCount >= this.maxRetries) {
      return;
    }

    this.setState(prevState => ({
      hasError: false,
      error: null,
      errorInfo: null,
      errorId: '',
      retryCount: prevState.retryCount + 1
    }));

    // 如果提供了自定义重试函数，执行它
    if (onRetry) {
      try {
        onRetry();
      } catch (retryError) {
        console.error('Retry failed:', retryError);
      }
    }
  };

  /**
   * 返回上一页
   */
  private handleBack = () => {
    const { onBack } = this.props;
    
    if (onBack) {
      onBack();
    } else {
      window.history.back();
    }
  };

  /**
   * 返回首页
   */
  private handleGoHome = () => {
    window.location.href = '/dashboard';
  };

  /**
   * 刷新当前页面
   */
  private handleReload = () => {
    window.location.reload();
  };

  render() {
    const { hasError, error, errorInfo, errorId, retryCount } = this.state;
    const { 
      children, 
      pageName = '当前页面', 
      showRetryButton = true,
      showBackButton = true,
      showHomeButton = true
    } = this.props;

    if (hasError && error) {
      const canRetry = retryCount < this.maxRetries;

      return (
        <div style={{ padding: '40px 20px', maxWidth: '800px', margin: '0 auto' }}>
          <Card>
            <Result
              status="error"
              icon={<BugOutlined style={{ color: '#ff4d4f' }} />}
              title={`${pageName}加载失败`}
              subTitle="页面在渲染过程中遇到了错误，请尝试以下操作来恢复。"
              extra={
                <Space direction="vertical" size="large" style={{ width: '100%' }}>
                  {/* 操作按钮 */}
                  <Space wrap style={{ justifyContent: 'center' }}>
                    {showRetryButton && canRetry && (
                      <Button 
                        type="primary" 
                        icon={<ReloadOutlined />} 
                        onClick={this.handleRetry}
                      >
                        重试 ({this.maxRetries - retryCount}次机会)
                      </Button>
                    )}
                    
                    <Button 
                      icon={<ReloadOutlined />} 
                      onClick={this.handleReload}
                    >
                      刷新页面
                    </Button>

                    {showBackButton && (
                      <Button 
                        icon={<ArrowLeftOutlined />} 
                        onClick={this.handleBack}
                      >
                        返回上页
                      </Button>
                    )}

                    {showHomeButton && (
                      <Button 
                        icon={<HomeOutlined />} 
                        onClick={this.handleGoHome}
                      >
                        返回首页
                      </Button>
                    )}
                  </Space>

                  {/* 错误信息 */}
                  <Alert
                    message="错误详情"
                    description={
                      <Space direction="vertical" style={{ width: '100%' }}>
                        <div>
                          <Text strong>错误ID:</Text> <Text code>{errorId}</Text>
                        </div>
                        <div>
                          <Text strong>页面:</Text> <Text>{pageName}</Text>
                        </div>
                        <div>
                          <Text strong>错误信息:</Text> <Text>{error.message}</Text>
                        </div>
                        <div>
                          <Text strong>时间:</Text> <Text>{new Date().toLocaleString()}</Text>
                        </div>
                      </Space>
                    }
                    type="warning"
                    showIcon
                    style={{ textAlign: 'left' }}
                  />

                  {/* 开发模式下显示详细错误信息 */}
                  {process.env.NODE_ENV === 'development' && (
                    <>
                      <Divider />
                      <Alert
                        message="开发模式 - 详细错误信息"
                        description={
                          <Space direction="vertical" style={{ width: '100%' }}>
                            {error.stack && (
                              <div>
                                <Text strong>错误堆栈:</Text>
                                <pre style={{ 
                                  background: '#f5f5f5', 
                                  padding: '8px', 
                                  borderRadius: '4px',
                                  fontSize: '12px',
                                  maxHeight: '200px',
                                  overflow: 'auto',
                                  marginTop: '4px'
                                }}>
                                  {error.stack}
                                </pre>
                              </div>
                            )}
                            {errorInfo && (
                              <div>
                                <Text strong>组件堆栈:</Text>
                                <pre style={{ 
                                  background: '#f5f5f5', 
                                  padding: '8px', 
                                  borderRadius: '4px',
                                  fontSize: '12px',
                                  maxHeight: '200px',
                                  overflow: 'auto',
                                  marginTop: '4px'
                                }}>
                                  {errorInfo.componentStack}
                                </pre>
                              </div>
                            )}
                          </Space>
                        }
                        type="info"
                        showIcon
                        style={{ textAlign: 'left' }}
                      />
                    </>
                  )}

                  {/* 重试次数达到上限时的提示 */}
                  {!canRetry && (
                    <Alert
                      message="重试失败"
                      description={
                        <div>
                          <p>已尝试重试 {this.maxRetries} 次，页面仍然无法正常加载。</p>
                          <p>建议操作:</p>
                          <ul style={{ margin: '8px 0 0 20px' }}>
                            <li>刷新页面重新开始</li>
                            <li>检查网络连接</li>
                            <li>清除浏览器缓存</li>
                            <li>联系技术支持 (错误ID: {errorId})</li>
                          </ul>
                        </div>
                      }
                      type="error"
                      icon={<ExclamationCircleOutlined />}
                      showIcon
                      style={{ textAlign: 'left' }}
                    />
                  )}
                </Space>
              }
            />
          </Card>
        </div>
      );
    }

    return children;
  }
}

export default PageErrorBoundary;