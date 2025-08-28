/**
 * 案件表单页面组件（创建/编辑）
 * Case Form Page Component (Create/Edit)
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Card,
  Form,
  Input,
  Select,
  DatePicker,
  Button,
  Space,
  Steps,
  Row,
  Col,
  AutoComplete,
  Typography,
  Divider,
  message,
  Spin,
  Alert,
  Tooltip,
  Tag,
} from 'antd';
import {
  ArrowLeftOutlined,
  SaveOutlined,
  UserOutlined,
  CalendarOutlined,
  FileTextOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
} from '@ant-design/icons';
import { useParams, useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';

import {
  Case,
  CreateCaseDto,
  UpdateCaseDto,
  CASE_TYPE_OPTIONS,
  CASE_PRIORITY_OPTIONS,
  getCaseTypeLabel,
  getCasePriorityLabel,
} from '../../types/case';
import { CaseService } from '../../services/case';

const { Title, Text } = Typography;
const { TextArea } = Input;
const { Option } = Select;
const { Step } = Steps;

interface CaseFormPageProps {}

const CaseFormPage: React.FC<CaseFormPageProps> = () => {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const isEditMode = Boolean(id);

  // 表单实例
  const [form] = Form.useForm();

  // 状态管理
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [case_, setCase] = useState<Case | null>(null);
  const [currentStep, setCurrentStep] = useState(0);
  const [autoSaving, setAutoSaving] = useState(false);

  // 自动完成选项
  const [customerOptions, setCustomerOptions] = useState<Array<{ value: string; label: string; email: string }>>([]);
  const [consultantOptions, setConsultantOptions] = useState<Array<{ value: string; label: string; email: string }>>([]);
  const [processorOptions, setProcessorOptions] = useState<Array<{ value: string; label: string; email: string }>>([]);

  /**
   * 加载案件详情（编辑模式）
   */
  const loadCaseDetail = useCallback(async () => {
    if (!id) return;
    
    setLoading(true);
    try {
      const caseData = await CaseService.getCaseById(id);
      setCase(caseData);
      
      // 设置表单值
      form.setFieldsValue({
        customer_id: caseData.customer_id,
        case_type: caseData.case_type,
        priority: caseData.priority,
        assigned_consultant: caseData.assigned_consultant,
        assigned_processor: caseData.assigned_processor,
        deadline: caseData.deadline ? dayjs(caseData.deadline) : null,
        notes: caseData.notes,
      });
    } catch (error) {
      message.error('加载案件详情失败');
      console.error('Load case detail error:', error);
    } finally {
      setLoading(false);
    }
  }, [id, form]);

  /**
   * 加载用户选项
   */
  const loadUserOptions = useCallback(async () => {
    try {
      const [consultants, processors] = await Promise.all([
        CaseService.getUserSuggestions('consultant'),
        CaseService.getUserSuggestions('processor'),
      ]);
      
      setConsultantOptions(consultants.map(user => ({
        value: user.id,
        label: user.name,
        email: user.email,
      })));
      
      setProcessorOptions(processors.map(user => ({
        value: user.id,
        label: user.name,
        email: user.email,
      })));
    } catch (error) {
      console.error('Load user options error:', error);
    }
  }, []);

  /**
   * 搜索客户
   */
  const handleCustomerSearch = async (searchText: string) => {
    if (!searchText) {
      setCustomerOptions([]);
      return;
    }

    try {
      const customers = await CaseService.getCustomerSuggestions(searchText);
      setCustomerOptions(customers.map(customer => ({
        value: customer.id,
        label: customer.name,
        email: customer.email,
      })));
    } catch (error) {
      console.error('Search customers error:', error);
    }
  };

  /**
   * 自动保存（编辑模式）
   */
  const handleAutoSave = useCallback(async () => {
    if (!isEditMode || !id || autoSaving) return;

    try {
      const values = await form.validateFields();
      setAutoSaving(true);
      
      const updateData: UpdateCaseDto = {
        case_type: values.case_type,
        priority: values.priority,
        assigned_consultant: values.assigned_consultant,
        assigned_processor: values.assigned_processor,
        deadline: values.deadline?.format('YYYY-MM-DD'),
        notes: values.notes,
      };

      await CaseService.updateCase(id, updateData);
      message.success('自动保存成功', 1);
    } catch (error) {
      // 自动保存失败不显示错误消息，避免打扰用户
      console.error('Auto save error:', error);
    } finally {
      setAutoSaving(false);
    }
  }, [isEditMode, id, form, autoSaving]);

  /**
   * 表单提交
   */
  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);

      if (isEditMode && id) {
        // 编辑模式
        const updateData: UpdateCaseDto = {
          case_type: values.case_type,
          priority: values.priority,
          assigned_consultant: values.assigned_consultant,
          assigned_processor: values.assigned_processor,
          deadline: values.deadline?.format('YYYY-MM-DD'),
          notes: values.notes,
        };

        await CaseService.updateCase(id, updateData);
        message.success('案件更新成功');
        navigate(`/cases/${id}`);
      } else {
        // 创建模式
        const createData: CreateCaseDto = {
          customer_id: values.customer_id,
          case_type: values.case_type,
          priority: values.priority,
          assigned_consultant: values.assigned_consultant,
          assigned_processor: values.assigned_processor,
          deadline: values.deadline?.format('YYYY-MM-DD'),
          notes: values.notes,
        };

        const newCase = await CaseService.createCase(createData);
        message.success('案件创建成功');
        navigate(`/cases/${newCase.id}`);
      }
    } catch (error) {
      message.error(isEditMode ? '案件更新失败' : '案件创建失败');
      console.error('Submit error:', error);
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * 步骤导航
   */
  const steps = [
    {
      title: '基本信息',
      description: '案件类型和客户信息',
      icon: <FileTextOutlined />,
    },
    {
      title: '分配处理',
      description: '分配顾问和文案',
      icon: <UserOutlined />,
    },
    {
      title: '时间规划',
      description: '设置截止时间和优先级',
      icon: <CalendarOutlined />,
    },
    {
      title: '确认提交',
      description: '检查信息并提交',
      icon: <CheckCircleOutlined />,
    },
  ];

  /**
   * 表单步骤内容
   */
  const renderStepContent = () => {
    switch (currentStep) {
      case 0:
        return (
          <Row gutter={16}>
            <Col span={24}>
              <Form.Item
                label="客户"
                name="customer_id"
                rules={[{ required: true, message: '请选择客户' }]}
              >
                <AutoComplete
                  options={customerOptions}
                  onSearch={handleCustomerSearch}
                  placeholder="搜索客户姓名或邮箱"
                  disabled={isEditMode} // 编辑模式不允许更改客户
                />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.Item
                label="案件类型"
                name="case_type"
                rules={[{ required: true, message: '请选择案件类型' }]}
              >
                <Select placeholder="选择案件类型">
                  {CASE_TYPE_OPTIONS.map(option => (
                    <Option key={option.value} value={option.value}>
                      <Tag color={option.color}>{option.label}</Tag>
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
          </Row>
        );

      case 1:
        return (
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                label="负责顾问"
                name="assigned_consultant"
                tooltip="负责客户沟通和案件跟进的顾问"
              >
                <Select
                  placeholder="选择负责顾问"
                  allowClear
                  showSearch
                  optionFilterProp="children"
                >
                  {consultantOptions.map(option => (
                    <Option key={option.value} value={option.value}>
                      <Space>
                        <UserOutlined />
                        {option.label}
                        <Text type="secondary">({option.email})</Text>
                      </Space>
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                label="文案处理"
                name="assigned_processor"
                tooltip="负责文档处理和表格填写的文案"
              >
                <Select
                  placeholder="选择文案处理人"
                  allowClear
                  showSearch
                  optionFilterProp="children"
                >
                  {processorOptions.map(option => (
                    <Option key={option.value} value={option.value}>
                      <Space>
                        <UserOutlined />
                        {option.label}
                        <Text type="secondary">({option.email})</Text>
                      </Space>
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
          </Row>
        );

      case 2:
        return (
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                label="优先级"
                name="priority"
                initialValue="normal"
              >
                <Select placeholder="选择优先级">
                  {CASE_PRIORITY_OPTIONS.map(option => (
                    <Option key={option.value} value={option.value}>
                      <Tag color={option.color}>{option.label}</Tag>
                    </Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                label="截止时间"
                name="deadline"
                tooltip="案件处理的预期截止时间"
              >
                <DatePicker
                  style={{ width: '100%' }}
                  placeholder="选择截止时间"
                  disabledDate={(current) => current && current < dayjs().startOf('day')}
                />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.Item
                label="备注"
                name="notes"
              >
                <TextArea
                  rows={4}
                  placeholder="输入案件相关备注信息（可选）"
                  showCount
                  maxLength={500}
                />
              </Form.Item>
            </Col>
          </Row>
        );

      case 3:
        return (
          <div>
            <Alert
              message="请确认案件信息"
              description="请仔细检查以下案件信息，确认无误后提交。"
              type="info"
              showIcon
              style={{ marginBottom: '24px' }}
            />
            
            <Card title="案件信息确认">
              <Row gutter={[16, 16]}>
                <Col span={12}>
                  <Text strong>客户：</Text>
                  <Text style={{ marginLeft: '8px' }}>
                    {customerOptions.find(opt => opt.value === form.getFieldValue('customer_id'))?.label || '未选择'}
                  </Text>
                </Col>
                <Col span={12}>
                  <Text strong>案件类型：</Text>
                  <Tag color={CASE_TYPE_OPTIONS.find(opt => opt.value === form.getFieldValue('case_type'))?.color}>
                    {getCaseTypeLabel(form.getFieldValue('case_type'))}
                  </Tag>
                </Col>
                <Col span={12}>
                  <Text strong>负责顾问：</Text>
                  <Text style={{ marginLeft: '8px' }}>
                    {consultantOptions.find(opt => opt.value === form.getFieldValue('assigned_consultant'))?.label || '未分配'}
                  </Text>
                </Col>
                <Col span={12}>
                  <Text strong>文案处理：</Text>
                  <Text style={{ marginLeft: '8px' }}>
                    {processorOptions.find(opt => opt.value === form.getFieldValue('assigned_processor'))?.label || '未分配'}
                  </Text>
                </Col>
                <Col span={12}>
                  <Text strong>优先级：</Text>
                  <Tag color={CASE_PRIORITY_OPTIONS.find(opt => opt.value === form.getFieldValue('priority'))?.color}>
                    {getCasePriorityLabel(form.getFieldValue('priority'))}
                  </Tag>
                </Col>
                <Col span={12}>
                  <Text strong>截止时间：</Text>
                  <Text style={{ marginLeft: '8px' }}>
                    {form.getFieldValue('deadline')?.format('YYYY-MM-DD') || '无'}
                  </Text>
                </Col>
                {form.getFieldValue('notes') && (
                  <Col span={24}>
                    <Text strong>备注：</Text>
                    <div style={{ marginTop: '8px', padding: '8px', backgroundColor: '#fafafa', borderRadius: '4px' }}>
                      <Text>{form.getFieldValue('notes')}</Text>
                    </div>
                  </Col>
                )}
              </Row>
            </Card>
          </div>
        );

      default:
        return null;
    }
  };

  // 初始化加载
  useEffect(() => {
    loadUserOptions();
    if (isEditMode) {
      loadCaseDetail();
    }
  }, [isEditMode, loadCaseDetail, loadUserOptions]);

  // 自动保存（编辑模式）
  useEffect(() => {
    if (!isEditMode) return;

    const timer = setInterval(() => {
      handleAutoSave();
    }, 30000); // 每30秒自动保存一次

    return () => clearInterval(timer);
  }, [isEditMode, handleAutoSave]);

  if (loading) {
    return (
      <div style={{ padding: '24px', textAlign: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div style={{ padding: '24px' }}>
      {/* 页面标题栏 */}
      <div style={{ marginBottom: '24px' }}>
        <Space>
          <Button 
            icon={<ArrowLeftOutlined />} 
            onClick={() => navigate('/cases')}
          >
            返回列表
          </Button>
          <Title level={3} style={{ margin: 0 }}>
            {isEditMode ? `编辑案件 - ${case_?.case_number}` : '创建新案件'}
          </Title>
          {isEditMode && autoSaving && (
            <Text type="secondary">
              <Spin size="small" style={{ marginRight: '8px' }} />
              自动保存中...
            </Text>
          )}
        </Space>
      </div>

      <Row gutter={24}>
        <Col span={24}>
          <Card>
            {/* 步骤导航（仅创建模式显示） */}
            {!isEditMode && (
              <>
                <Steps current={currentStep} style={{ marginBottom: '32px' }}>
                  {steps.map((step, index) => (
                    <Step
                      key={index}
                      title={step.title}
                      description={step.description}
                      icon={step.icon}
                    />
                  ))}
                </Steps>
                <Divider />
              </>
            )}

            {/* 表单内容 */}
            <Form
              form={form}
              layout="vertical"
              requiredMark={false}
              onValuesChange={() => {
                // 表单值变化时的处理逻辑
              }}
            >
              {isEditMode ? (
                // 编辑模式：显示所有表单项
                <Row gutter={24}>
                  <Col span={12}>
                    <Form.Item
                      label="案件类型"
                      name="case_type"
                      rules={[{ required: true, message: '请选择案件类型' }]}
                    >
                      <Select placeholder="选择案件类型">
                        {CASE_TYPE_OPTIONS.map(option => (
                          <Option key={option.value} value={option.value}>
                            <Tag color={option.color}>{option.label}</Tag>
                          </Option>
                        ))}
                      </Select>
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item
                      label="优先级"
                      name="priority"
                    >
                      <Select placeholder="选择优先级">
                        {CASE_PRIORITY_OPTIONS.map(option => (
                          <Option key={option.value} value={option.value}>
                            <Tag color={option.color}>{option.label}</Tag>
                          </Option>
                        ))}
                      </Select>
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item
                      label="负责顾问"
                      name="assigned_consultant"
                    >
                      <Select placeholder="选择负责顾问" allowClear>
                        {consultantOptions.map(option => (
                          <Option key={option.value} value={option.value}>
                            {option.label} ({option.email})
                          </Option>
                        ))}
                      </Select>
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item
                      label="文案处理"
                      name="assigned_processor"
                    >
                      <Select placeholder="选择文案处理人" allowClear>
                        {processorOptions.map(option => (
                          <Option key={option.value} value={option.value}>
                            {option.label} ({option.email})
                          </Option>
                        ))}
                      </Select>
                    </Form.Item>
                  </Col>
                  <Col span={12}>
                    <Form.Item
                      label="截止时间"
                      name="deadline"
                    >
                      <DatePicker style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col span={24}>
                    <Form.Item
                      label="备注"
                      name="notes"
                    >
                      <TextArea rows={4} showCount maxLength={500} />
                    </Form.Item>
                  </Col>
                </Row>
              ) : (
                // 创建模式：按步骤显示表单项
                renderStepContent()
              )}
            </Form>

            {/* 操作按钮 */}
            <Divider />
            <div style={{ textAlign: 'center' }}>
              <Space>
                {!isEditMode && currentStep > 0 && (
                  <Button onClick={() => setCurrentStep(currentStep - 1)}>
                    上一步
                  </Button>
                )}
                {!isEditMode && currentStep < steps.length - 1 ? (
                  <Button type="primary" onClick={() => setCurrentStep(currentStep + 1)}>
                    下一步
                  </Button>
                ) : (
                  <Button 
                    type="primary" 
                    icon={<SaveOutlined />}
                    loading={submitting}
                    onClick={handleSubmit}
                  >
                    {isEditMode ? '保存更改' : '创建案件'}
                  </Button>
                )}
                <Button onClick={() => navigate('/cases')}>
                  取消
                </Button>
              </Space>
            </div>
          </Card>
        </Col>
      </Row>
    </div>
  );
};

export default CaseFormPage;