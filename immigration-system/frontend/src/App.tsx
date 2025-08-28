import React, { useEffect, Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ConfigProvider, Spin } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { ProtectedRoute } from './components/ProtectedRoute';
import ErrorBoundary from './components/ErrorBoundary';
import WebSocketErrorBoundary from './components/WebSocketErrorBoundary';
import AsyncErrorBoundary from './components/AsyncErrorBoundary';
import { useAuthStore } from './store/auth';

// 懒加载页面组件
const DashboardPage = lazy(() => import('./pages/DashboardPage').then(m => ({ default: m.DashboardPage })));
const CustomerManagementPage = lazy(() => import('./pages/customer/CustomerManagementPage').then(m => ({ default: m.CustomerManagementPage })));
const CaseListPage = lazy(() => import('./pages/case/CaseListPage'));
const CaseDetailPage = lazy(() => import('./pages/case/CaseDetailPage'));
const CaseFormPage = lazy(() => import('./pages/case/CaseFormPage'));
const TaskBoardPage = lazy(() => import('./pages/task/TaskBoardPage'));
const DocumentUploadPage = lazy(() => import('./pages/documents/DocumentUploadPage'));
const DocumentList = lazy(() => import('./pages/documents/DocumentList'));
const DocumentDetail = lazy(() => import('./pages/documents/DocumentDetail'));
import 'antd/dist/reset.css';

const App: React.FC = () => {
  const { isAuthenticated, validateSession } = useAuthStore();

  useEffect(() => {
    if (isAuthenticated()) {
      validateSession();
    }
  }, [isAuthenticated, validateSession]);

  // 全局错误处理函数
  const handleGlobalError = (error: Error, errorInfo: React.ErrorInfo) => {
    console.error('Global error caught:', { error, errorInfo });
    
    // 这里可以发送错误报告到监控服务
    // 例如：Sentry, LogRocket, 或自定义错误收集服务
  };

  return (
    <ErrorBoundary 
      level="critical" 
      onError={handleGlobalError}
      showDetails={process.env.NODE_ENV === 'development'}
    >
      <ConfigProvider locale={zhCN}>
        <WebSocketErrorBoundary 
          autoReconnect={true}
          showConnectionStatus={true}
          onError={handleGlobalError}
        >
          <AsyncErrorBoundary 
            maxRetries={3}
            retryDelay={2000}
            onError={handleGlobalError}
          >
            <Router>
              <div className="App">
                <Suspense fallback={<div style={{display: 'flex', justifyContent: 'center', padding: '50px'}}><Spin size="large" /></div>}>
                  <Routes>
            <Route 
              path="/login" 
              element={
                isAuthenticated() ? 
                <Navigate to="/dashboard" replace /> : 
                <LoginPage />
              } 
            />
            <Route 
              path="/register" 
              element={
                isAuthenticated() ? 
                <Navigate to="/dashboard" replace /> : 
                <RegisterPage />
              } 
            />
            <Route 
              path="/dashboard" 
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/customers" 
              element={
                <ProtectedRoute>
                  <CustomerManagementPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/cases" 
              element={
                <ProtectedRoute>
                  <CaseListPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/cases/create" 
              element={
                <ProtectedRoute>
                  <CaseFormPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/cases/:id" 
              element={
                <ProtectedRoute>
                  <CaseDetailPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/cases/:id/edit" 
              element={
                <ProtectedRoute>
                  <CaseFormPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/tasks" 
              element={
                <ProtectedRoute>
                  <TaskBoardPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/documents/upload" 
              element={
                <ProtectedRoute>
                  <DocumentUploadPage />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/documents" 
              element={
                <ProtectedRoute>
                  <DocumentList />
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/documents/:id" 
              element={
                <ProtectedRoute>
                  <DocumentDetail />
                </ProtectedRoute>
              } 
            />
            <Route path="/" element={<Navigate to="/login" replace />} />
                  </Routes>
                </Suspense>
              </div>
            </Router>
            </AsyncErrorBoundary>
          </WebSocketErrorBoundary>
        </ConfigProvider>
      </ErrorBoundary>
    );
  };

export default App;