import React, { useState, useEffect, useCallback } from 'react';
import {
  Card,
  Form,
  Input,
  Select,
  DatePicker,
  InputNumber,
  Switch,
  Button,
  Space,
  Typography,
  Alert,
  Tag,
  Tooltip,
  Progress,
  Divider,
  Row,
  Col
} from 'antd';
import {
  SaveOutlined,
  ReloadOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  HighlightOutlined,
  EyeOutlined,
  EditOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';

const { Text, Title } = Typography;
const { Option } = Select;
const { TextArea } = Input;

// 表单字段配置
interface FormFieldConfig {
  id: string;
  name: string;
  displayName: string;
  type: 'text' | 'number' | 'date' | 'select' | 'email' | 'phone' | 'textarea' | 'switch';
  value: any;
  required: boolean;
  options?: Array<{ label: string; value: string }>;
  placeholder?: string;
  validation?: {
    min?: number;
    max?: number;
    pattern?: RegExp;
    message?: string;
  };
}

// 表单注释
interface FormAnnotation {
  fieldId: string;
  content: string;
  type: 'note' | 'warning' | 'suggestion' | 'validation';
  author: string;
  timestamp: Date;
  highlighted?: boolean;
}

// 表单预览编辑器属性
interface FormPreviewEditorProps {
  formId: string;
  formType: string;
  fieldConfigs: FormFieldConfig[];
  annotations: FormAnnotation[];
  initialValues?: Record<string, any>;
  isReadOnly?: boolean;
  showAnnotations?: boolean;
  onFieldChange?: (fieldName: string, value: any) => void;
  onSave?: (formData: Record<string, any>) => Promise<void>;
  onValidate?: (formData: Record<string, any>) => Promise<{ isValid: boolean; errors: Record<string, string[]> }>;
  className?: string;
}

const FormPreviewEditor: React.FC<FormPreviewEditorProps> = ({
  formId,
  formType,
  fieldConfigs,
  annotations,
  initialValues = {},
  isReadOnly = false,
  showAnnotations = true,
  onFieldChange,
  onSave,
  onValidate,
  className
}) => {
  const [form] = Form.useForm();
  const [fieldValues, setFieldValues] = useState<Record<string, any>>(initialValues);
  const [validationErrors, setValidationErrors] = useState<Record<string, string[]>>({});
  const [isValidating, setIsValidating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isPreviewMode, setIsPreviewMode] = useState(false);

  // 初始化表单值
  useEffect(() => {
    form.setFieldsValue(initialValues);
    setFieldValues(initialValues);
  }, [form, initialValues]);

  // 字段值变化处理
  const handleFieldChange = useCallback((fieldName: string, value: any) => {
    setFieldValues(prev => ({
      ...prev,
      [fieldName]: value
    }));

    if (onFieldChange) {
      onFieldChange(fieldName, value);
    }
  }, [onFieldChange]);

  // 表单验证
  const handleValidate = useCallback(async () => {
    if (!onValidate) return { isValid: true, errors: {} };

    setIsValidating(true);
    try {
      const result = await onValidate(fieldValues);
      setValidationErrors(result.errors);
      return result;
    } finally {
      setIsValidating(false);
    }
  }, [onValidate, fieldValues]);

  // 保存表单
  const handleSave = useCallback(async () => {
    if (!onSave) return;

    // 先验证表单
    const validation = await handleValidate();
    if (!validation.isValid) {
      return;
    }

    setIsSaving(true);
    try {
      await onSave(fieldValues);
    } finally {
      setIsSaving(false);
    }
  }, [onSave, fieldValues, handleValidate]);

  // 获取字段注释
  const getFieldAnnotations = (fieldId: string): FormAnnotation[] => {
    return annotations.filter(annotation => annotation.fieldId === fieldId);
  };

  // 渲染字段注释
  const renderFieldAnnotations = (fieldId: string) => {
    const fieldAnnotations = getFieldAnnotations(fieldId);
    if (!showAnnotations || fieldAnnotations.length === 0) return null;

    return (
      <div style={{ marginTop: 8 }}>
        {fieldAnnotations.map((annotation, index) => {
          const typeConfig = {
            note: { color: 'blue', icon: <ExclamationCircleOutlined /> },
            warning: { color: 'orange', icon: <ExclamationCircleOutlined /> },
            suggestion: { color: 'green', icon: <HighlightOutlined /> },
            validation: { color: 'red', icon: <ExclamationCircleOutlined /> }
          };

          const config = typeConfig[annotation.type];
          
          return (
            <Alert
              key={`${fieldId}-annotation-${index}`}
              message={annotation.content}
              type={annotation.type === 'validation' ? 'error' : 'info'}
              showIcon
              size="small"
              style={{ 
                marginBottom: 4,
                backgroundColor: annotation.highlighted ? '#fff7e6' : undefined,
                border: annotation.highlighted ? '1px solid #ffd666' : undefined
              }}
              action={
                <Text style={{ fontSize: 11, color: '#666' }}>
                  {annotation.author} - {dayjs(annotation.timestamp).format('MM-DD HH:mm')}
                </Text>
              }
            />
          );
        })}
      </div>
    );
  };

  // 渲染表单字段
  const renderFormField = (fieldConfig: FormFieldConfig) => {
    const fieldErrors = validationErrors[fieldConfig.name] || [];
    const fieldAnnotations = getFieldAnnotations(fieldConfig.id);

    const commonProps = {
      disabled: isReadOnly,
      placeholder: fieldConfig.placeholder,
      onChange: (value: any) => {
        const actualValue = value?.target ? value.target.value : value;
        handleFieldChange(fieldConfig.name, actualValue);
      }
    };

    let fieldComponent;

    switch (fieldConfig.type) {
      case 'text':
      case 'email':
      case 'phone':
        fieldComponent = (
          <Input
            {...commonProps}
            type={fieldConfig.type === 'email' ? 'email' : fieldConfig.type === 'phone' ? 'tel' : 'text'}
          />
        );
        break;

      case 'textarea':
        fieldComponent = (
          <TextArea
            {...commonProps}
            rows={4}
            showCount
            maxLength={500}
          />
        );
        break;

      case 'number':
        fieldComponent = (
          <InputNumber
            {...commonProps}
            style={{ width: '100%' }}
            min={fieldConfig.validation?.min}
            max={fieldConfig.validation?.max}
          />
        );
        break;

      case 'date':
        fieldComponent = (
          <DatePicker
            {...commonProps}
            style={{ width: '100%' }}
            format="YYYY-MM-DD"
            placeholder="选择日期"
            onChange={(date, dateString) => handleFieldChange(fieldConfig.name, dateString)}
          />
        );
        break;

      case 'select':
        fieldComponent = (
          <Select
            {...commonProps}
            placeholder="请选择"
            allowClear
          >
            {fieldConfig.options?.map(option => (
              <Option key={option.value} value={option.value}>
                {option.label}
              </Option>
            ))}
          </Select>
        );
        break;

      case 'switch':
        fieldComponent = (
          <Switch
            {...commonProps}
            checked={fieldValues[fieldConfig.name]}
            onChange={(checked) => handleFieldChange(fieldConfig.name, checked)}
          />
        );
        break;

      default:
        fieldComponent = <Input {...commonProps} />;
    }

    return (
      <Col span={24} md={12} lg={8} key={fieldConfig.id}>
        <Form.Item
          label={
            <Space>
              <span>
                {fieldConfig.displayName}
                {fieldConfig.required && <Text type="danger">*</Text>}
              </span>
              {fieldAnnotations.length > 0 && (
                <Tooltip title={`${fieldAnnotations.length}条注释`}>
                  <Tag color="blue" size="small">
                    {fieldAnnotations.length}
                  </Tag>
                </Tooltip>
              )}
            </Space>
          }
          name={fieldConfig.name}
          rules={[
            {
              required: fieldConfig.required,
              message: `请输入${fieldConfig.displayName}`
            },
            ...(fieldConfig.validation ? [
              {
                pattern: fieldConfig.validation.pattern,
                message: fieldConfig.validation.message || '格式不正确'
              }
            ] : [])
          ]}
          validateStatus={fieldErrors.length > 0 ? 'error' : ''}
          help={fieldErrors.length > 0 ? fieldErrors.join(', ') : undefined}
        >
          {fieldComponent}
        </Form.Item>
        
        {renderFieldAnnotations(fieldConfig.id)}
      </Col>
    );
  };

  // 计算表单完成度
  const getFormProgress = () => {
    const totalRequiredFields = fieldConfigs.filter(f => f.required).length;
    const completedRequiredFields = fieldConfigs.filter(f => 
      f.required && fieldValues[f.name] !== undefined && fieldValues[f.name] !== null && fieldValues[f.name] !== ''
    ).length;
    
    return {
      percentage: totalRequiredFields > 0 ? Math.round((completedRequiredFields / totalRequiredFields) * 100) : 100,
      completed: completedRequiredFields,
      total: totalRequiredFields
    };
  };

  const progress = getFormProgress();

  return (
    <div className={`form-preview-editor ${className || ''}`}>
      {/* 表单头部 */}
      <Card size="small" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Space>
            <Title level={4} style={{ margin: 0 }}>
              {formType} - 表单编辑器
            </Title>
            <Tag color="blue">ID: {formId}</Tag>
          </Space>
          
          <Space>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 120 }}>
              <Text type="secondary" style={{ fontSize: 12 }}>必填项完成度</Text>
              <Progress
                type="circle"
                size={40}
                percent={progress.percentage}
                format={() => `${progress.completed}/${progress.total}`}
                strokeColor={progress.percentage >= 100 ? '#52c41a' : '#1890ff'}
              />
            </div>
            
            <Button
              type="text"
              icon={isPreviewMode ? <EditOutlined /> : <EyeOutlined />}
              onClick={() => setIsPreviewMode(!isPreviewMode)}
            >
              {isPreviewMode ? '编辑模式' : '预览模式'}
            </Button>
            
            {!isReadOnly && (
              <>
                <Button
                  icon={<ReloadOutlined />}
                  onClick={handleValidate}
                  loading={isValidating}
                >
                  验证
                </Button>
                <Button
                  type="primary"
                  icon={<SaveOutlined />}
                  onClick={handleSave}
                  loading={isSaving}
                  disabled={Object.keys(validationErrors).length > 0}
                >
                  保存
                </Button>
              </>
            )}
          </Space>
        </div>
      </Card>

      {/* 表单内容 */}
      <Card title="表单字段" size="small">
        <Form
          form={form}
          layout="vertical"
          initialValues={initialValues}
          onValuesChange={(changedValues, allValues) => {
            Object.keys(changedValues).forEach(fieldName => {
              handleFieldChange(fieldName, changedValues[fieldName]);
            });
          }}
        >
          <Row gutter={[16, 16]}>
            {fieldConfigs.map(fieldConfig => {
              if (isPreviewMode && !fieldValues[fieldConfig.name]) {
                return null; // 预览模式下隐藏空字段
              }
              return renderFormField(fieldConfig);
            })}
          </Row>
        </Form>
      </Card>

      {/* 注释总览 */}
      {showAnnotations && annotations.length > 0 && (
        <Card title="表单注释" size="small" style={{ marginTop: 16 }}>
          <Row gutter={[16, 8]}>
            {annotations.map((annotation, index) => {
              const fieldConfig = fieldConfigs.find(f => f.id === annotation.fieldId);
              const typeConfig = {
                note: { color: 'blue', text: '备注' },
                warning: { color: 'orange', text: '警告' },
                suggestion: { color: 'green', text: '建议' },
                validation: { color: 'red', text: '验证错误' }
              };
              
              const config = typeConfig[annotation.type];
              
              return (
                <Col span={24} md={12} key={`annotation-${index}`}>
                  <Alert
                    message={
                      <Space>
                        <Tag color={config.color}>{config.text}</Tag>
                        <Text strong>{fieldConfig?.displayName || annotation.fieldId}</Text>
                      </Space>
                    }
                    description={annotation.content}
                    type={annotation.type === 'validation' ? 'error' : annotation.type === 'warning' ? 'warning' : 'info'}
                    showIcon
                    size="small"
                    style={{
                      backgroundColor: annotation.highlighted ? '#fff7e6' : undefined,
                      border: annotation.highlighted ? '1px solid #ffd666' : undefined
                    }}
                    action={
                      <Text style={{ fontSize: 11, color: '#666' }}>
                        {annotation.author} - {dayjs(annotation.timestamp).format('MM-DD HH:mm')}
                      </Text>
                    }
                  />
                </Col>
              );
            })}
          </Row>
        </Card>
      )}
    </div>
  );
};

export default FormPreviewEditor;