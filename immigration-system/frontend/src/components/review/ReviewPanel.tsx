import React, { useState, useEffect } from 'react';
import {
  Card,
  List,
  Button,
  Space,
  Typography,
  Badge,
  Alert,
  Form,
  Input,
  Select,
  Row,
  Col,
  Tooltip,
  Modal,
  Tag,
  message,
  Divider
} from 'antd';
import {
  EyeOutlined,
  CommentOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  QuestionCircleOutlined,
  CloseCircleOutlined,
  PlusOutlined,
  EditOutlined
} from '@ant-design/icons';
import type { ReviewSession, Annotation, AnnotationType } from '../../types/review';

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;
const { Option } = Select;

interface ReviewPanelProps {
  reviewSession: ReviewSession;
  onAnnotationCreate: (annotation: Partial<Annotation>) => void;
  isConnected: boolean;
}

interface AnnotationFormData {
  type: AnnotationType;
  content: string;
  field: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
}

const ReviewPanel: React.FC<ReviewPanelProps> = ({
  reviewSession,
  onAnnotationCreate,
  isConnected
}) => {
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [selectedField, setSelectedField] = useState<string | null>(null);
  const [isCreateModalVisible, setIsCreateModalVisible] = useState(false);
  const [annotationForm] = Form.useForm<AnnotationFormData>();
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [activeAnnotations, setActiveAnnotations] = useState<string[]>([]);

  // 初始化数据
  useEffect(() => {
    if (reviewSession?.annotations) {
      setAnnotations(reviewSession.annotations);
    }
    if (reviewSession?.formData) {
      setFormData(reviewSession.formData);
    }
  }, [reviewSession]);

  // 注释类型配置
  const annotationTypes = [
    {
      type: 'required' as AnnotationType,
      label: '必需修改',
      icon: <ExclamationCircleOutlined />,
      color: 'red'
    },
    {
      type: 'suggestion' as AnnotationType,
      label: '建议修改',
      icon: <QuestionCircleOutlined />,
      color: 'orange'
    },
    {
      type: 'question' as AnnotationType,
      label: '疑问',
      icon: <QuestionCircleOutlined />,
      color: 'blue'
    },
    {
      type: 'info' as AnnotationType,
      label: '信息提示',
      icon: <CommentOutlined />,
      color: 'default'
    }
  ];

  // 严重程度配置
  const severityOptions = [
    { value: 'low', label: '低', color: 'default' },
    { value: 'medium', label: '中', color: 'orange' },
    { value: 'high', label: '高', color: 'red' },
    { value: 'critical', label: '严重', color: 'magenta' }
  ];

  // 表单字段配置
  const formFields = [
    { key: 'applicant_name_en', label: '姓名(英文)' },
    { key: 'applicant_name_zh', label: '姓名(中文)' },
    { key: 'date_of_birth', label: '出生日期' },
    { key: 'passport_number', label: '护照号码' },
    { key: 'application_type', label: '申请类型' },
    { key: 'priority', label: '优先级' },
    { key: 'description', label: '申请说明' },
    { key: 'special_requirements', label: '特殊要求' },
    { key: 'internal_notes', label: '内部备注' }
  ];

  // 创建注释
  const handleCreateAnnotation = () => {
    annotationForm
      .validateFields()
      .then((values: AnnotationFormData) => {
        const newAnnotation: Partial<Annotation> = {
          type: values.type,
          content: values.content,
          field: values.field,
          severity: values.severity,
          position: {
            field: values.field,
            selector: `[name="${values.field}"]`
          },
          createdAt: new Date(),
          status: 'active',
          id: `annotation-${Date.now()}`
        };

        // 添加到本地状态
        setAnnotations(prev => [newAnnotation as Annotation, ...prev]);
        
        // 触发回调
        onAnnotationCreate(newAnnotation);

        // 重置表单
        annotationForm.resetFields();
        setIsCreateModalVisible(false);
        setSelectedField(null);

        message.success('批注创建成功');
      })
      .catch((error) => {
        console.error('表单验证失败:', error);
      });
  };

  // 跳转到字段
  const jumpToField = (fieldKey: string) => {
    const element = document.querySelector(`[name="${fieldKey}"]`);
    if (element) {
      element.scrollIntoView({ 
        behavior: 'smooth', 
        block: 'center' 
      });
      // 高亮显示
      setActiveAnnotations([fieldKey]);
      setTimeout(() => {
        setActiveAnnotations([]);
      }, 3000);
    }
  };

  // 解决注释
  const resolveAnnotation = (annotationId: string) => {
    setAnnotations(prev => 
      prev.map(annotation => 
        annotation.id === annotationId 
          ? { ...annotation, status: 'resolved', resolvedAt: new Date() }
          : annotation
      )
    );
    message.success('批注已标记为已解决');
  };

  // 获取字段的注释数量
  const getFieldAnnotationCount = (fieldKey: string) => {
    return annotations.filter(
      annotation => annotation.field === fieldKey && annotation.status === 'active'
    ).length;
  };

  // 获取注释类型配置
  const getAnnotationTypeConfig = (type: AnnotationType) => {
    return annotationTypes.find(t => t.type === type) || annotationTypes[0];
  };

  // 过滤注释
  const activeAnnotationsList = annotations.filter(a => a.status === 'active');
  const resolvedAnnotationsList = annotations.filter(a => a.status === 'resolved');

  return (
    <div style={{ 
      height: '100%', 
      overflow: 'auto', 
      padding: '24px',
      background: '#fafafa'
    }}>
      {/* 连接状态提示 */}
      {!isConnected && (
        <Alert
          message="连接中断"
          description="与服务器的连接已中断，您的批注可能无法实时同步。"
          type="warning"
          showIcon
          style={{ marginBottom: '16px' }}
        />
      )}

      {/* 标题 */}
      <div style={{ marginBottom: '24px' }}>
        <Title level={4}>
          <EyeOutlined /> 复核人审核区
        </Title>
        <Text type="secondary">
          您可以查看表单内容并创建批注。批注将实时同步给主办人。
        </Text>
      </div>

      {/* 快速操作按钮 */}
      <Card 
        title="快速操作" 
        size="small" 
        style={{ marginBottom: '16px' }}
      >
        <Space wrap>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setIsCreateModalVisible(true)}
          >
            创建批注
          </Button>
          <Badge count={activeAnnotationsList.length}>
            <Button icon={<CommentOutlined />}>
              活跃批注
            </Button>
          </Badge>
          <Badge count={resolvedAnnotationsList.length}>
            <Button icon={<CheckCircleOutlined />}>
              已解决批注
            </Button>
          </Badge>
        </Space>
      </Card>

      {/* 表单字段概览 */}
      <Card 
        title="表单字段概览" 
        style={{ marginBottom: '16px' }}
      >
        <Row gutter={[8, 8]}>
          {formFields.map(field => {
            const annotationCount = getFieldAnnotationCount(field.key);
            const fieldValue = formData[field.key];
            
            return (
              <Col span={12} key={field.key}>
                <Card
                  size="small"
                  hoverable
                  style={{
                    cursor: 'pointer',
                    border: activeAnnotations.includes(field.key) 
                      ? '2px solid #1890ff' 
                      : '1px solid #d9d9d9'
                  }}
                  onClick={() => jumpToField(field.key)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ flex: 1 }}>
                      <Text strong>{field.label}</Text>
                      <br />
                      <Text 
                        type="secondary" 
                        ellipsis={{ tooltip: fieldValue }}
                        style={{ fontSize: '12px' }}
                      >
                        {fieldValue || '未填写'}
                      </Text>
                    </div>
                    {annotationCount > 0 && (
                      <Badge 
                        count={annotationCount} 
                        style={{ backgroundColor: '#f50' }}
                      />
                    )}
                  </div>
                </Card>
              </Col>
            );
          })}
        </Row>
      </Card>

      {/* 活跃批注列表 */}
      <Card 
        title={`活跃批注 (${activeAnnotationsList.length})`}
        style={{ marginBottom: '16px' }}
      >
        {activeAnnotationsList.length === 0 ? (
          <Text type="secondary">暂无活跃批注</Text>
        ) : (
          <List
            dataSource={activeAnnotationsList}
            renderItem={(annotation) => {
              const typeConfig = getAnnotationTypeConfig(annotation.type);
              const severityConfig = severityOptions.find(s => s.value === annotation.severity);
              
              return (
                <List.Item
                  style={{
                    background: '#fff',
                    border: '1px solid #f0f0f0',
                    borderRadius: '8px',
                    margin: '8px 0',
                    padding: '16px'
                  }}
                  actions={[
                    <Tooltip title="跳转到字段">
                      <Button
                        size="small"
                        icon={<EditOutlined />}
                        onClick={() => jumpToField(annotation.field)}
                      >
                        跳转
                      </Button>
                    </Tooltip>,
                    <Button
                      size="small"
                      type="primary"
                      icon={<CheckCircleOutlined />}
                      onClick={() => resolveAnnotation(annotation.id)}
                    >
                      解决
                    </Button>
                  ]}
                >
                  <List.Item.Meta
                    avatar={
                      <Badge dot color={typeConfig.color}>
                        {typeConfig.icon}
                      </Badge>
                    }
                    title={
                      <Space>
                        <Text strong>{typeConfig.label}</Text>
                        <Tag color={severityConfig?.color}>
                          {severityConfig?.label}
                        </Tag>
                        <Text type="secondary">
                          字段: {formFields.find(f => f.key === annotation.field)?.label}
                        </Text>
                      </Space>
                    }
                    description={
                      <Paragraph 
                        style={{ margin: '8px 0 0 0' }}
                        ellipsis={{ rows: 2, expandable: true }}
                      >
                        {annotation.content}
                      </Paragraph>
                    }
                  />
                  <div style={{ marginTop: '8px' }}>
                    <Text type="secondary" style={{ fontSize: '12px' }}>
                      创建时间: {annotation.createdAt?.toLocaleString()}
                    </Text>
                  </div>
                </List.Item>
              );
            }}
          />
        )}
      </Card>

      {/* 已解决批注（折叠显示） */}
      {resolvedAnnotationsList.length > 0 && (
        <Card 
          title={`已解决批注 (${resolvedAnnotationsList.length})`}
          size="small"
        >
          <List
            size="small"
            dataSource={resolvedAnnotationsList.slice(0, 5)} // 只显示最近5个
            renderItem={(annotation) => {
              const typeConfig = getAnnotationTypeConfig(annotation.type);
              
              return (
                <List.Item>
                  <List.Item.Meta
                    avatar={<CheckCircleOutlined style={{ color: '#52c41a' }} />}
                    title={
                      <Space>
                        <Text delete>{typeConfig.label}</Text>
                        <Text type="secondary">
                          {formFields.find(f => f.key === annotation.field)?.label}
                        </Text>
                      </Space>
                    }
                    description={
                      <Text type="secondary" ellipsis>
                        {annotation.content}
                      </Text>
                    }
                  />
                </List.Item>
              );
            }}
          />
          {resolvedAnnotationsList.length > 5 && (
            <div style={{ textAlign: 'center', marginTop: '8px' }}>
              <Text type="secondary">
                还有 {resolvedAnnotationsList.length - 5} 个已解决的批注...
              </Text>
            </div>
          )}
        </Card>
      )}

      {/* 创建批注Modal */}
      <Modal
        title="创建新批注"
        open={isCreateModalVisible}
        onOk={handleCreateAnnotation}
        onCancel={() => {
          setIsCreateModalVisible(false);
          annotationForm.resetFields();
          setSelectedField(null);
        }}
        okText="创建"
        cancelText="取消"
      >
        <Form
          form={annotationForm}
          layout="vertical"
          initialValues={{
            type: 'suggestion',
            severity: 'medium',
            field: selectedField || undefined
          }}
        >
          <Form.Item
            label="目标字段"
            name="field"
            rules={[{ required: true, message: '请选择目标字段' }]}
          >
            <Select placeholder="请选择要批注的字段">
              {formFields.map(field => (
                <Option key={field.key} value={field.key}>
                  {field.label}
                </Option>
              ))}
            </Select>
          </Form.Item>

          <Form.Item
            label="批注类型"
            name="type"
            rules={[{ required: true, message: '请选择批注类型' }]}
          >
            <Select>
              {annotationTypes.map(type => (
                <Option key={type.type} value={type.type}>
                  <Space>
                    {type.icon}
                    {type.label}
                  </Space>
                </Option>
              ))}
            </Select>
          </Form.Item>

          <Form.Item
            label="严重程度"
            name="severity"
            rules={[{ required: true, message: '请选择严重程度' }]}
          >
            <Select>
              {severityOptions.map(option => (
                <Option key={option.value} value={option.value}>
                  <Tag color={option.color}>{option.label}</Tag>
                </Option>
              ))}
            </Select>
          </Form.Item>

          <Form.Item
            label="批注内容"
            name="content"
            rules={[
              { required: true, message: '请输入批注内容' },
              { min: 5, message: '批注内容至少5个字符' }
            ]}
          >
            <TextArea
              rows={4}
              placeholder="请详细描述需要修改或注意的地方..."
            />
          </Form.Item>
        </Form>
      </Modal>

      {/* 底部状态栏 */}
      <div style={{
        position: 'sticky',
        bottom: 0,
        background: '#fafafa',
        borderTop: '1px solid #f0f0f0',
        padding: '16px 0',
        marginTop: '24px'
      }}>
        <Space>
          <Text type="secondary">
            <CommentOutlined /> 共创建 {annotations.length} 个批注
          </Text>
          <Divider type="vertical" />
          <Text type="secondary">
            活跃: {activeAnnotationsList.length} | 已解决: {resolvedAnnotationsList.length}
          </Text>
          {isConnected ? (
            <Badge status="success" text="实时同步已启用" />
          ) : (
            <Badge status="error" text="连接已断开" />
          )}
        </Space>
      </div>
    </div>
  );
};

export default ReviewPanel;