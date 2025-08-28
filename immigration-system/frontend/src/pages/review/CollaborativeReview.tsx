import React, { useState, useEffect } from 'react';
import { Layout, Card, Spin, message, Button, Space, Typography, Avatar, Badge, Divider, Tooltip } from 'antd';
import { UserOutlined, EyeOutlined, EditOutlined, HistoryOutlined, SaveOutlined } from '@ant-design/icons';
import { useParams } from 'react-router-dom';
import PrimaryPanel from '../../components/review/PrimaryPanel';
import ReviewPanel from '../../components/review/ReviewPanel';
import useWebSocket from '../../hooks/useWebSocket';
import { reviewStatusService } from '../../services/reviewStatus';
import type { ReviewSession, CollaborativeUser } from '../../types/review';

const { Header, Content, Sider } = Layout;
const { Title, Text } = Typography;

interface CollaborativeReviewProps {
  // 组件props定义
}

const CollaborativeReview: React.FC<CollaborativeReviewProps> = () => {
  const { caseId, documentId } = useParams<{ caseId: string; documentId: string }>();
  
  // 状态管理
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reviewSession, setReviewSession] = useState<ReviewSession | null>(null);
  const [currentUser, setCurrentUser] = useState<CollaborativeUser | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<CollaborativeUser[]>([]);
  const [activeRole, setActiveRole] = useState<'primary' | 'reviewer'>('primary');
  const [operationHistory, setOperationHistory] = useState<any[]>([]);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // WebSocket连接
  const { 
    isConnected, 
    emit, 
    on, 
    off 
  } = useWebSocket(`/review/${caseId}/${documentId}`, {
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
  });

  // 初始化审核会话
  const initializeSession = async () => {
    try {
      setLoading(true);
      
      if (!caseId || !documentId) {
        message.error('缺少必要的参数');
        setLoading(false);
        return;
      }

      // 获取审核会话数据
      const sessionData = await reviewStatusService.getReviewSession(caseId, documentId);
      setReviewSession(sessionData);
      
      // 设置当前用户角色
      const user = sessionData.participants.find(p => p.isCurrentUser);
      setCurrentUser(user || null);
      setActiveRole(user?.role === 'reviewer' ? 'reviewer' : 'primary');

      // 加入协作会话
      if (isConnected) {
        emit('join-review', {
          caseId,
          documentId,
          userId: user?.id,
          role: activeRole
        });
      }

    } catch (error) {
      console.error('初始化审核会话失败:', error);
      message.error('加载审核会话失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  // WebSocket事件处理
  useEffect(() => {
    if (!isConnected) return;

    // 用户上线/下线事件
    const handleUserJoined = (userData: CollaborativeUser) => {
      setOnlineUsers(prev => {
        const exists = prev.find(u => u.id === userData.id);
        if (exists) return prev;
        return [...prev, userData];
      });
      message.info(`${userData.name} 加入了协作`);
    };

    const handleUserLeft = (userId: string) => {
      setOnlineUsers(prev => prev.filter(u => u.id !== userId));
    };

    // 实时编辑事件
    const handleFieldUpdate = (data: any) => {
      // 处理字段更新
      setOperationHistory(prev => [
        {
          id: Date.now(),
          type: 'field_update',
          user: data.user,
          field: data.field,
          timestamp: new Date(),
          data: data.content
        },
        ...prev.slice(0, 49) // 保持最近50条记录
      ]);
      setHasUnsavedChanges(true);
    };

    // 保存状态事件
    const handleSaveComplete = (data: any) => {
      setLastSaved(new Date(data.timestamp));
      setHasUnsavedChanges(false);
      setSaving(false);
      message.success('保存成功');
    };

    // 冲突检测事件
    const handleConflictDetected = (data: any) => {
      message.warning(`检测到编辑冲突: ${data.field}，请协调处理`);
    };

    // 注册事件监听
    on('user-joined', handleUserJoined);
    on('user-left', handleUserLeft);
    on('field-updated', handleFieldUpdate);
    on('save-complete', handleSaveComplete);
    on('conflict-detected', handleConflictDetected);

    return () => {
      // 清理事件监听
      off('user-joined', handleUserJoined);
      off('user-left', handleUserLeft);
      off('field-updated', handleFieldUpdate);
      off('save-complete', handleSaveComplete);
      off('conflict-detected', handleConflictDetected);
    };
  }, [isConnected, on, off]);

  // 自动保存机制（每30秒）
  useEffect(() => {
    if (!hasUnsavedChanges || saving) return;

    const autoSaveTimer = setTimeout(() => {
      handleAutoSave();
    }, 30000);

    return () => clearTimeout(autoSaveTimer);
  }, [hasUnsavedChanges, saving]);

  // 手动保存
  const handleManualSave = async () => {
    if (!hasUnsavedChanges || saving) return;
    
    try {
      setSaving(true);
      emit('save-request', {
        caseId,
        documentId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('保存失败:', error);
      message.error('保存失败，请稍后重试');
      setSaving(false);
    }
  };

  // 自动保存
  const handleAutoSave = async () => {
    if (!hasUnsavedChanges || saving) return;
    
    try {
      setSaving(true);
      emit('auto-save', {
        caseId,
        documentId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('自动保存失败:', error);
      setSaving(false);
    }
  };

  // 切换角色视图
  const handleRoleSwitch = (role: 'primary' | 'reviewer') => {
    setActiveRole(role);
    emit('role-switch', {
      caseId,
      documentId,
      newRole: role
    });
  };

  // 初始化
  useEffect(() => {
    initializeSession();
  }, [caseId, documentId, isConnected]);

  if (loading) {
    return (
      <div style={{ 
        display: 'flex', 
        justifyContent: 'center', 
        alignItems: 'center', 
        height: '100vh' 
      }}>
        <Spin size="large">
          <div style={{ padding: '50px' }}>
            正在加载协作审核界面...
          </div>
        </Spin>
      </div>
    );
  }

  if (!reviewSession) {
    return (
      <div style={{ padding: '50px', textAlign: 'center' }}>
        <Title level={4}>无法加载审核会话</Title>
        <Button onClick={initializeSession}>重新加载</Button>
      </div>
    );
  }

  return (
    <Layout style={{ height: '100vh' }}>
      {/* 顶部工具栏 */}
      <Header style={{ 
        background: '#fff', 
        padding: '0 24px', 
        borderBottom: '1px solid #f0f0f0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div>
          <Title level={4} style={{ margin: 0 }}>
            协作审核 - 案件 {caseId}
          </Title>
          <Text type="secondary">
            文档: {reviewSession.documentName}
            {isConnected ? (
              <Badge status="success" text="已连接" style={{ marginLeft: 16 }} />
            ) : (
              <Badge status="error" text="连接中断" style={{ marginLeft: 16 }} />
            )}
          </Text>
        </div>

        <Space>
          {/* 角色切换按钮 */}
          <Button.Group>
            <Button 
              type={activeRole === 'primary' ? 'primary' : 'default'}
              icon={<EditOutlined />}
              onClick={() => handleRoleSwitch('primary')}
            >
              主办视图
            </Button>
            <Button 
              type={activeRole === 'reviewer' ? 'primary' : 'default'}
              icon={<EyeOutlined />}
              onClick={() => handleRoleSwitch('reviewer')}
            >
              复核视图
            </Button>
          </Button.Group>

          {/* 保存状态 */}
          <Button
            type="primary"
            icon={<SaveOutlined />}
            loading={saving}
            disabled={!hasUnsavedChanges}
            onClick={handleManualSave}
          >
            {saving ? '保存中' : hasUnsavedChanges ? '保存更改' : '已保存'}
          </Button>

          {/* 在线用户 */}
          <Space>
            {onlineUsers.map(user => (
              <Tooltip key={user.id} title={`${user.name} (${user.role})`}>
                <Avatar
                  size="small"
                  icon={<UserOutlined />}
                  style={{ 
                    backgroundColor: user.role === 'primary' ? '#1890ff' : '#52c41a' 
                  }}
                />
              </Tooltip>
            ))}
          </Space>
        </Space>
      </Header>

      <Layout>
        {/* 主要工作区域 */}
        <Content style={{ display: 'flex', height: 'calc(100vh - 64px)' }}>
          {/* 主办人/复核人面板 */}
          <div style={{ flex: 1, display: 'flex' }}>
            {activeRole === 'primary' ? (
              <PrimaryPanel
                reviewSession={reviewSession}
                onFieldChange={(field, value) => {
                  emit('field-update', {
                    caseId,
                    documentId,
                    field,
                    value,
                    user: currentUser,
                    timestamp: Date.now()
                  });
                  setHasUnsavedChanges(true);
                }}
                isConnected={isConnected}
              />
            ) : (
              <ReviewPanel
                reviewSession={reviewSession}
                onAnnotationCreate={(annotation) => {
                  emit('annotation-create', {
                    caseId,
                    documentId,
                    annotation,
                    user: currentUser,
                    timestamp: Date.now()
                  });
                }}
                isConnected={isConnected}
              />
            )}
          </div>

          <Divider type="vertical" style={{ height: '100%', margin: 0 }} />

          {/* 右侧操作历史面板 */}
          <Sider 
            width={320} 
            style={{ 
              background: '#fafafa', 
              borderLeft: '1px solid #f0f0f0',
              overflow: 'auto'
            }}
          >
            <div style={{ padding: '16px' }}>
              <Title level={5}>
                <HistoryOutlined /> 操作历史
              </Title>

              {lastSaved && (
                <div style={{ marginBottom: '16px' }}>
                  <Text type="secondary">
                    最后保存: {lastSaved.toLocaleTimeString()}
                  </Text>
                </div>
              )}

              <div style={{ maxHeight: 'calc(100vh - 200px)', overflow: 'auto' }}>
                {operationHistory.length === 0 ? (
                  <Text type="secondary">暂无操作记录</Text>
                ) : (
                  operationHistory.map(operation => (
                    <Card
                      key={operation.id}
                      size="small"
                      style={{ marginBottom: '8px' }}
                      bodyStyle={{ padding: '12px' }}
                    >
                      <div>
                        <Text strong>{operation.user?.name}</Text>
                        <Text type="secondary" style={{ float: 'right' }}>
                          {operation.timestamp.toLocaleTimeString()}
                        </Text>
                      </div>
                      <div style={{ marginTop: '4px' }}>
                        <Text type="secondary">
                          {operation.type === 'field_update' ? '更新字段' : operation.type}: {operation.field}
                        </Text>
                      </div>
                    </Card>
                  ))
                )}
              </div>
            </div>
          </Sider>
        </Content>
      </Layout>
    </Layout>
  );
};

export default CollaborativeReview;