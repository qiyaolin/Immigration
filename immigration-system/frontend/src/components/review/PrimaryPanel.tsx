import React, { useState, useEffect, useRef } from 'react';
import { 
  Card, 
  Form, 
  Input, 
  Select, 
  Button, 
  Space, 
  Typography, 
  Tooltip,
  Badge,
  Alert,
  Row,
  Col,
  Spin
} from 'antd';
import DatePicker from '../common/DatePicker';
import { 
  EditOutlined, 
  LockOutlined, 
  UnlockOutlined, 
  EyeOutlined,
  ExclamationCircleOutlined 
} from '@ant-design/icons';
import type { ReviewSession, FormFieldValue, FieldLockStatus } from '../../types/review';

const { Title, Text } = Typography;
const { TextArea } = Input;
const { Option } = Select;

interface PrimaryPanelProps {
  reviewSession: ReviewSession;
  onFieldChange: (field: string, value: any) => void;
  isConnected: boolean;
}

interface FieldLockInfo {
  [fieldName: string]: {
    isLocked: boolean;
    lockedBy: string;
    lockedAt: Date;
  };
}

const PrimaryPanel: React.FC<PrimaryPanelProps> = ({
  reviewSession,
  onFieldChange,
  isConnected
}) => {
  const [form] = Form.useForm();
  const [fieldLocks, setFieldLocks] = useState<FieldLockInfo>({});
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(false);
  const fieldRefs = useRef<Record<string, any>>({});

  // 初始化表单数据
  useEffect(() => {
    if (reviewSession?.formData) {
      const initialData = reviewSession.formData;
      setFormData(initialData);
      form.setFieldsValue(initialData);
    }
  }, [reviewSession, form]);

  // 处理字段聚焦
  const handleFieldFocus = (fieldName: string) => {
    setFocusedField(fieldName);
    
    // 检查字段是否被锁定
    if (fieldLocks[fieldName]?.isLocked) {
      return; // 已锁定，无法编辑
    }

    // 请求锁定字段
    if (isConnected && typeof onFieldChange === 'function') {
      // 这里应该通过 WebSocket 请求锁定
      // 暂时模拟锁定状态
      setFieldLocks(prev => ({
        ...prev,
        [fieldName]: {
          isLocked: true,
          lockedBy: 'current_user',
          lockedAt: new Date()
        }
      }));
    }
  };

  // 处理字段失焦
  const handleFieldBlur = (fieldName: string) => {
    setFocusedField(null);
    
    // 延迟解锁字段
    setTimeout(() => {
      setFieldLocks(prev => {
        const updated = { ...prev };
        if (updated[fieldName]?.lockedBy === 'current_user') {
          delete updated[fieldName];
        }
        return updated;
      });
    }, 1000);
  };

  // 处理字段值变更
  const handleFieldValueChange = (fieldName: string, value: any) => {
    // 检查字段锁定状态
    if (fieldLocks[fieldName]?.isLocked && fieldLocks[fieldName]?.lockedBy !== 'current_user') {
      return;
    }

    // 更新本地状态
    setFormData(prev => ({
      ...prev,
      [fieldName]: value
    }));

    // 触发父组件回调
    onFieldChange(fieldName, value);
  };

  // 渲染字段锁定状态
  const renderFieldLockStatus = (fieldName: string) => {
    const lockInfo = fieldLocks[fieldName];
    
    if (!lockInfo?.isLocked) {
      return null;
    }

    const isCurrentUserLocked = lockInfo.lockedBy === 'current_user';
    
    return (
      <Tooltip 
        title={
          isCurrentUserLocked 
            ? '您正在编辑此字段' 
            : `${lockInfo.lockedBy} 正在编辑此字段`
        }
      >
        <Badge
          dot
          color={isCurrentUserLocked ? 'blue' : 'orange'}
          style={{
            position: 'absolute',
            top: '8px',
            right: '8px',
            zIndex: 1
          }}
        />
      </Tooltip>
    );
  };

  // 获取字段样式
  const getFieldStyle = (fieldName: string) => {
    const lockInfo = fieldLocks[fieldName];
    
    if (lockInfo?.isLocked) {
      if (lockInfo.lockedBy === 'current_user') {
        return {
          position: 'relative' as const,
          borderColor: '#1890ff',
          boxShadow: '0 0 0 2px rgba(24, 144, 255, 0.2)'
        };
      } else {
        return {
          position: 'relative' as const,
          borderColor: '#faad14',
          backgroundColor: '#fff7e6'
        };
      }
    }
    
    return { position: 'relative' as const };
  };

  // 检查字段是否可编辑
  const isFieldEditable = (fieldName: string) => {
    const lockInfo = fieldLocks[fieldName];
    return !lockInfo?.isLocked || lockInfo.lockedBy === 'current_user';
  };

  return (
    <div style={{ 
      height: '100%', 
      overflow: 'auto', 
      padding: '24px',
      background: '#fff'
    }}>
      {/* 连接状态提示 */}
      {!isConnected && (
        <Alert
          message="连接中断"
          description="与服务器的连接已中断，您的更改可能无法实时同步。"
          type="warning"
          showIcon
          style={{ marginBottom: '16px' }}
        />
      )}

      {/* 表单标题 */}
      <div style={{ marginBottom: '24px' }}>
        <Title level={4}>
          <EditOutlined /> 主办人工作区
        </Title>
        <Text type="secondary">
          您可以编辑表单字段。当您聚焦字段时，其他用户将看到锁定状态。
        </Text>
      </div>

      {/* 主要表单区域 */}
      <Form
        form={form}
        layout="vertical"
        onValuesChange={(changedValues) => {
          const fieldName = Object.keys(changedValues)[0];
          const value = changedValues[fieldName];
          handleFieldValueChange(fieldName, value);
        }}
      >
        <Row gutter={[16, 16]}>
          {/* 申请人基本信息 */}
          <Col span={24}>
            <Card title="申请人基本信息" style={{ marginBottom: '16px' }}>
              <Row gutter={[16, 16]}>
                <Col span={12}>
                  <Form.Item
                    label="姓名 (英文)"
                    name="applicant_name_en"
                    rules={[{ required: true, message: '请输入英文姓名' }]}
                  >
                    <Input
                      ref={el => fieldRefs.current['applicant_name_en'] = el}
                      style={getFieldStyle('applicant_name_en')}
                      disabled={!isFieldEditable('applicant_name_en')}
                      onFocus={() => handleFieldFocus('applicant_name_en')}
                      onBlur={() => handleFieldBlur('applicant_name_en')}
                      placeholder="请输入英文姓名"
                      suffix={renderFieldLockStatus('applicant_name_en')}
                    />
                  </Form.Item>
                </Col>
                
                <Col span={12}>
                  <Form.Item
                    label="姓名 (中文)"
                    name="applicant_name_zh"
                  >
                    <Input
                      ref={el => fieldRefs.current['applicant_name_zh'] = el}
                      style={getFieldStyle('applicant_name_zh')}
                      disabled={!isFieldEditable('applicant_name_zh')}
                      onFocus={() => handleFieldFocus('applicant_name_zh')}
                      onBlur={() => handleFieldBlur('applicant_name_zh')}
                      placeholder="请输入中文姓名"
                      suffix={renderFieldLockStatus('applicant_name_zh')}
                    />
                  </Form.Item>
                </Col>

                <Col span={12}>
                  <Form.Item
                    label="出生日期"
                    name="date_of_birth"
                    rules={[{ required: true, message: '请选择出生日期' }]}
                  >
                    <DatePicker
                      style={{ 
                        width: '100%',
                        ...getFieldStyle('date_of_birth')
                      }}
                      disabled={!isFieldEditable('date_of_birth')}
                      onFocus={() => handleFieldFocus('date_of_birth')}
                      onBlur={() => handleFieldBlur('date_of_birth')}
                      placeholder="请选择出生日期"
                    />
                    {renderFieldLockStatus('date_of_birth')}
                  </Form.Item>
                </Col>

                <Col span={12}>
                  <Form.Item
                    label="护照号码"
                    name="passport_number"
                    rules={[{ required: true, message: '请输入护照号码' }]}
                  >
                    <Input
                      ref={el => fieldRefs.current['passport_number'] = el}
                      style={getFieldStyle('passport_number')}
                      disabled={!isFieldEditable('passport_number')}
                      onFocus={() => handleFieldFocus('passport_number')}
                      onBlur={() => handleFieldBlur('passport_number')}
                      placeholder="请输入护照号码"
                      suffix={renderFieldLockStatus('passport_number')}
                    />
                  </Form.Item>
                </Col>
              </Row>
            </Card>
          </Col>

          {/* 申请类型和状态 */}
          <Col span={24}>
            <Card title="申请信息" style={{ marginBottom: '16px' }}>
              <Row gutter={[16, 16]}>
                <Col span={12}>
                  <Form.Item
                    label="申请类型"
                    name="application_type"
                    rules={[{ required: true, message: '请选择申请类型' }]}
                  >
                    <Select
                      style={getFieldStyle('application_type')}
                      disabled={!isFieldEditable('application_type')}
                      onFocus={() => handleFieldFocus('application_type')}
                      onBlur={() => handleFieldBlur('application_type')}
                      placeholder="请选择申请类型"
                    >
                      <Option value="work_permit">工作许可</Option>
                      <Option value="study_permit">学习许可</Option>
                      <Option value="pr_skilled">技术移民</Option>
                      <Option value="pr_family">家庭团聚</Option>
                      <Option value="citizenship">入籍申请</Option>
                    </Select>
                    {renderFieldLockStatus('application_type')}
                  </Form.Item>
                </Col>

                <Col span={12}>
                  <Form.Item
                    label="优先级"
                    name="priority"
                    rules={[{ required: true, message: '请选择优先级' }]}
                  >
                    <Select
                      style={getFieldStyle('priority')}
                      disabled={!isFieldEditable('priority')}
                      onFocus={() => handleFieldFocus('priority')}
                      onBlur={() => handleFieldBlur('priority')}
                      placeholder="请选择优先级"
                    >
                      <Option value="low">低</Option>
                      <Option value="normal">普通</Option>
                      <Option value="high">高</Option>
                      <Option value="urgent">紧急</Option>
                    </Select>
                    {renderFieldLockStatus('priority')}
                  </Form.Item>
                </Col>
              </Row>
            </Card>
          </Col>

          {/* 详细说明 */}
          <Col span={24}>
            <Card title="详细说明" style={{ marginBottom: '16px' }}>
              <Form.Item
                label="申请说明"
                name="description"
              >
                <TextArea
                  ref={el => fieldRefs.current['description'] = el}
                  style={getFieldStyle('description')}
                  disabled={!isFieldEditable('description')}
                  onFocus={() => handleFieldFocus('description')}
                  onBlur={() => handleFieldBlur('description')}
                  rows={4}
                  placeholder="请详细描述申请情况..."
                />
                {renderFieldLockStatus('description')}
              </Form.Item>
            </Card>
          </Col>

          {/* 备注和特殊要求 */}
          <Col span={24}>
            <Card title="备注信息" style={{ marginBottom: '16px' }}>
              <Form.Item
                label="特殊要求"
                name="special_requirements"
              >
                <TextArea
                  ref={el => fieldRefs.current['special_requirements'] = el}
                  style={getFieldStyle('special_requirements')}
                  disabled={!isFieldEditable('special_requirements')}
                  onFocus={() => handleFieldFocus('special_requirements')}
                  onBlur={() => handleFieldBlur('special_requirements')}
                  rows={3}
                  placeholder="如有特殊要求或注意事项，请在此说明..."
                />
                {renderFieldLockStatus('special_requirements')}
              </Form.Item>

              <Form.Item
                label="内部备注"
                name="internal_notes"
              >
                <TextArea
                  ref={el => fieldRefs.current['internal_notes'] = el}
                  style={getFieldStyle('internal_notes')}
                  disabled={!isFieldEditable('internal_notes')}
                  onFocus={() => handleFieldFocus('internal_notes')}
                  onBlur={() => handleFieldBlur('internal_notes')}
                  rows={3}
                  placeholder="内部备注，客户不可见..."
                />
                {renderFieldLockStatus('internal_notes')}
              </Form.Item>
            </Card>
          </Col>
        </Row>
      </Form>

      {/* 底部状态栏 */}
      <div style={{
        position: 'sticky',
        bottom: 0,
        background: '#fff',
        borderTop: '1px solid #f0f0f0',
        padding: '16px 0',
        marginTop: '24px'
      }}>
        <Space>
          <Text type="secondary">
            <EyeOutlined /> 当前有 {Object.keys(fieldLocks).length} 个字段被锁定
          </Text>
          {focusedField && (
            <Text>
              <EditOutlined /> 正在编辑: {focusedField}
            </Text>
          )}
          {isConnected ? (
            <Badge status="success" text="实时协作已启用" />
          ) : (
            <Badge status="error" text="连接已断开" />
          )}
        </Space>
      </div>
    </div>
  );
};

export default PrimaryPanel;