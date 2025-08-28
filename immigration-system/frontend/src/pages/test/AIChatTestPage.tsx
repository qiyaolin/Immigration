/**
 * AI Chat Interface 测试页面
 * AI Chat Interface Test Page
 * 
 * 用于展示和测试AIChatInterface组件的功能
 */

import React, { useState, useCallback } from 'react';
import { Card, Row, Col, Space, Typography, Divider, Form, Input, Button, message, Tag, Alert } from 'antd';
import { PlayCircleOutlined, StopOutlined, ClearOutlined, SettingOutlined } from '@ant-design/icons';
import AIChatInterface from '../../components/ai/AIChatInterface';
import type { ChatMessage, FormUpdate } from '../../types/ai';

const { Title, Text, Paragraph } = Typography;

const AIChatTestPage: React.FC = () => {
  // 状态管理
  const [conversationId, setConversationId] = useState('test-conversation-001');
  const [formType, setFormType] = useState('study_permit');
  const [isEnabled, setIsEnabled] = useState(true);
  const [messageLog, setMessageLog] = useState<ChatMessage[]>([]);
  const [formUpdates, setFormUpdates] = useState<FormUpdate[]>([]);
  const [formData, setFormData] = useState<Record<string, any>>({
    applicant_name: '',
    passport_number: '',
    birth_date: '',
    country_of_citizenship: '',
    intended_study_program: '',
    institution_name: ''
  });

  // 处理消息回调
  const handleMessage = useCallback((message: ChatMessage) => {
    console.log('New message:', message);
    setMessageLog(prev => [...prev.slice(-9), message]); // 保留最近10条消息
    
    // 记录消息日志（使用antd的message会与ChatMessage类型冲突，这里改为console.log）
    console.log(`收到${message.type === 'user' ? '用户' : 'AI'}消息`);
  }, []);

  // 处理表单更新回调
  const handleFormUpdate = useCallback((updates: FormUpdate[]) => {
    console.log('Form updates:', updates);
    
    // 更新表单数据
    const newFormData = { ...formData };
    updates.forEach(update => {
      newFormData[update.field] = update.value;
    });
    setFormData(newFormData);
    
    // 记录更新历史
    setFormUpdates(prev => [...prev, ...updates].slice(-20)); // 保留最近20个更新
    
    message.info(`已更新 ${updates.length} 个表单字段`);
  }, [formData]);

  // 清除日志
  const clearLogs = useCallback(() => {
    setMessageLog([]);
    setFormUpdates([]);
    message.info('已清除所有日志');
  }, []);

  // 重置表单数据
  const resetFormData = useCallback(() => {
    setFormData({
      applicant_name: '',
      passport_number: '',
      birth_date: '',
      country_of_citizenship: '',
      intended_study_program: '',
      institution_name: ''
    });
    message.info('已重置表单数据');
  }, []);

  // 生成新的对话ID
  const generateNewConversation = useCallback(() => {
    const newId = `test-conversation-${Date.now()}`;
    setConversationId(newId);
    clearLogs();
    message.success(`已创建新对话: ${newId}`);
  }, [clearLogs]);

  return (
    <div style={{ padding: '24px', backgroundColor: '#f5f5f5', minHeight: '100vh' }}>
      <Title level={2}>AI Chat Interface 测试页面</Title>
      <Paragraph type="secondary">
        这个页面用于测试和展示AIChatInterface组件的各项功能，包括对话流程、表单更新、实时通信等。
      </Paragraph>

      <Row gutter={[16, 16]}>
        {/* 左侧：AI聊天界面 */}
        <Col xs={24} lg={12}>
          <Card 
            title="AI智能对话" 
            extra={
              <Space>
                <Tag color={isEnabled ? 'green' : 'red'}>
                  {isEnabled ? '启用' : '禁用'}
                </Tag>
                <Button 
                  size="small" 
                  icon={isEnabled ? <StopOutlined /> : <PlayCircleOutlined />}
                  onClick={() => setIsEnabled(!isEnabled)}
                >
                  {isEnabled ? '禁用' : '启用'}
                </Button>
              </Space>
            }
          >
            <div style={{ height: '600px' }}>
              <AIChatInterface
                conversationId={conversationId}
                formType={formType}
                onMessage={handleMessage}
                onFormUpdate={handleFormUpdate}
                disabled={!isEnabled}
                maxHeight={550}
                data-testid="ai-chat-interface"
              />
            </div>
          </Card>
        </Col>

        {/* 右侧：控制面板和日志 */}
        <Col xs={24} lg={12}>
          {/* 控制面板 */}
          <Card title="控制面板" size="small" style={{ marginBottom: 16 }}>
            <Form layout="vertical" size="small">
              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item label="对话ID">
                    <Input 
                      value={conversationId} 
                      onChange={(e) => setConversationId(e.target.value)}
                      size="small"
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label="表单类型">
                    <Input 
                      value={formType} 
                      onChange={(e) => setFormType(e.target.value)}
                      size="small"
                    />
                  </Form.Item>
                </Col>
              </Row>
              <Space>
                <Button 
                  size="small" 
                  icon={<SettingOutlined />}
                  onClick={generateNewConversation}
                >
                  新对话
                </Button>
                <Button 
                  size="small" 
                  icon={<ClearOutlined />}
                  onClick={clearLogs}
                >
                  清除日志
                </Button>
                <Button 
                  size="small" 
                  onClick={resetFormData}
                >
                  重置表单
                </Button>
              </Space>
            </Form>
          </Card>

          {/* 表单数据展示 */}
          <Card title="表单数据" size="small" style={{ marginBottom: 16 }}>
            <Form layout="vertical" size="small">
              <Row gutter={8}>
                <Col span={12}>
                  <Form.Item label="申请人姓名">
                    <Input 
                      value={formData.applicant_name} 
                      onChange={(e) => setFormData(prev => ({...prev, applicant_name: e.target.value}))}
                      size="small"
                      data-testid="form-field-applicant_name"
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label="护照号码">
                    <Input 
                      value={formData.passport_number}
                      onChange={(e) => setFormData(prev => ({...prev, passport_number: e.target.value}))}
                      size="small"
                      data-testid="form-field-passport_number"
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label="出生日期">
                    <Input 
                      value={formData.birth_date}
                      onChange={(e) => setFormData(prev => ({...prev, birth_date: e.target.value}))}
                      size="small"
                      data-testid="form-field-birth_date"
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label="国籍">
                    <Input 
                      value={formData.country_of_citizenship}
                      onChange={(e) => setFormData(prev => ({...prev, country_of_citizenship: e.target.value}))}
                      size="small"
                    />
                  </Form.Item>
                </Col>
                <Col span={24}>
                  <Form.Item label="学习项目">
                    <Input 
                      value={formData.intended_study_program}
                      onChange={(e) => setFormData(prev => ({...prev, intended_study_program: e.target.value}))}
                      size="small"
                    />
                  </Form.Item>
                </Col>
                <Col span={24}>
                  <Form.Item label="教育机构">
                    <Input 
                      value={formData.institution_name}
                      onChange={(e) => setFormData(prev => ({...prev, institution_name: e.target.value}))}
                      size="small"
                    />
                  </Form.Item>
                </Col>
              </Row>
            </Form>
          </Card>

          {/* 消息日志 */}
          <Card title={`消息日志 (${messageLog.length})`} size="small" style={{ marginBottom: 16 }}>
            <div style={{ maxHeight: '200px', overflowY: 'auto' }}>
              {messageLog.length === 0 ? (
                <Text type="secondary">暂无消息</Text>
              ) : (
                messageLog.map((msg, index) => (
                  <div key={index} style={{ marginBottom: 8, padding: 8, backgroundColor: '#fafafa', borderRadius: 4 }}>
                    <Space direction="vertical" size={2} style={{ width: '100%' }}>
                      <Space>
                        <Tag color={msg.type === 'user' ? 'blue' : msg.type === 'ai' ? 'green' : 'orange'}>
                          {msg.type}
                        </Tag>
                        <Text type="secondary" style={{ fontSize: '11px' }}>
                          {msg.timestamp.toLocaleTimeString()}
                        </Text>
                        {msg.status && (
                          <Tag color={msg.status === 'sent' ? 'green' : msg.status === 'error' ? 'red' : 'orange'}>
                            {msg.status}
                          </Tag>
                        )}
                      </Space>
                      <Text style={{ fontSize: '12px', wordBreak: 'break-word' }}>
                        {msg.content}
                      </Text>
                      {msg.metadata?.confidence && (
                        <Text type="secondary" style={{ fontSize: '11px' }}>
                          置信度: {Math.round(msg.metadata.confidence * 100)}%
                        </Text>
                      )}
                    </Space>
                  </div>
                ))
              )}
            </div>
          </Card>

          {/* 表单更新日志 */}
          <Card title={`表单更新日志 (${formUpdates.length})`} size="small">
            <div style={{ maxHeight: '200px', overflowY: 'auto' }}>
              {formUpdates.length === 0 ? (
                <Text type="secondary">暂无更新</Text>
              ) : (
                formUpdates.map((update, index) => (
                  <div key={index} style={{ marginBottom: 8, padding: 8, backgroundColor: '#f0f9ff', borderRadius: 4 }}>
                    <Space direction="vertical" size={2} style={{ width: '100%' }}>
                      <Space>
                        <Tag color="blue">{update.field}</Tag>
                        <Tag color={update.source === 'ai' ? 'green' : 'orange'}>{update.source}</Tag>
                        <Text type="secondary" style={{ fontSize: '11px' }}>
                          {update.timestamp.toLocaleTimeString()}
                        </Text>
                      </Space>
                      <Text style={{ fontSize: '12px' }}>
                        <Text strong>值:</Text> {String(update.value)}
                      </Text>
                      <Text type="secondary" style={{ fontSize: '11px' }}>
                        置信度: {Math.round(update.confidence * 100)}%
                      </Text>
                      {update.errorMessage && (
                        <Alert message={update.errorMessage} type="error" />
                      )}
                    </Space>
                  </div>
                ))
              )}
            </div>
          </Card>
        </Col>
      </Row>

      {/* 测试说明 */}
      <Card title="测试说明" style={{ marginTop: 16 }}>
        <Row gutter={16}>
          <Col span={8}>
            <Title level={4}>基本功能测试</Title>
            <ul>
              <li>输入消息并发送</li>
              <li>观察AI响应</li>
              <li>检查消息历史</li>
              <li>测试Enter键发送</li>
              <li>测试连接状态显示</li>
            </ul>
          </Col>
          <Col span={8}>
            <Title level={4}>表单更新测试</Title>
            <ul>
              <li>输入个人信息（姓名、护照号等）</li>
              <li>观察表单字段自动更新</li>
              <li>检查置信度指标</li>
              <li>验证数据格式验证</li>
              <li>测试多个字段同时更新</li>
            </ul>
          </Col>
          <Col span={8}>
            <Title level={4}>可访问性测试</Title>
            <ul>
              <li>使用Tab键导航</li>
              <li>测试键盘操作</li>
              <li>检查屏幕阅读器支持</li>
              <li>验证ARIA标签</li>
              <li>测试高对比度模式</li>
            </ul>
          </Col>
        </Row>
      </Card>

      {/* 测试数据元素（供E2E测试使用） */}
      <div style={{ display: 'none' }}>
        <div data-testid="connection-status">{isEnabled ? '已连接' : '未连接'}</div>
        <div data-testid="form-update-notification">
          {formUpdates.length > 0 ? '已更新表单字段' : ''}
        </div>
        <div data-testid="screen-reader-announcements" aria-live="polite">
          {messageLog.length > 0 && messageLog[messageLog.length - 1].type === 'ai' ? '收到AI回复' : ''}
        </div>
      </div>
    </div>
  );
};

export default AIChatTestPage;