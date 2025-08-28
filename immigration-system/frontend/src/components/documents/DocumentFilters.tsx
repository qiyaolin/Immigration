import React, { useState } from 'react';
import {
  Form,
  Input,
  Select,
  DatePicker,
  Button,
  Space,
  Row,
  Col,
  Card,
  Slider,
  InputNumber,
  Collapse,
  Typography
} from 'antd';
import {
  SearchOutlined,
  ReloadOutlined,
  FilterOutlined,
  ClearOutlined
} from '@ant-design/icons';
import { DocumentType, DocumentStatus, SecurityLevel } from '../../types/document';
import { DocumentSearchParams } from '../../services/document';
import dayjs, { Dayjs } from 'dayjs';

const { Option } = Select;
const { RangePicker } = DatePicker;
const { Panel } = Collapse;
const { Text } = Typography;

interface DocumentFiltersProps {
  onSearch: (params: Partial<DocumentSearchParams>) => void;
  onRefresh: () => void;
  loading?: boolean;
  initialValues?: Partial<DocumentSearchParams>;
}

interface FilterFormValues {
  search?: string;
  documentType?: DocumentType;
  status?: DocumentStatus;
  securityLevel?: SecurityLevel;
  caseId?: string;
  uploadDateRange?: [Dayjs, Dayjs];
  fileSizeRange?: [number, number];
  hasExpiry?: boolean;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

const DocumentFilters: React.FC<DocumentFiltersProps> = ({
  onSearch,
  onRefresh,
  loading = false,
  initialValues = {}
}) => {
  const [form] = Form.useForm();
  const [fileSizeRange, setFileSizeRange] = useState<[number, number]>([0, 100]);
  const [advancedVisible, setAdvancedVisible] = useState(false);

  // Document type options
  const documentTypeOptions = [
    { label: '护照', value: DocumentType.PASSPORT },
    { label: '出生证明', value: DocumentType.BIRTH_CERTIFICATE },
    { label: '学历证明', value: DocumentType.EDUCATION_DIPLOMA },
    { label: '工作经历', value: DocumentType.WORK_EXPERIENCE },
    { label: '语言考试', value: DocumentType.LANGUAGE_TEST },
    { label: '体检报告', value: DocumentType.MEDICAL_EXAM },
    { label: '无犯罪记录', value: DocumentType.POLICE_CERTIFICATE },
    { label: '财务证明', value: DocumentType.FINANCIAL_PROOF },
    { label: '移民照片', value: DocumentType.IMMIGRATION_PHOTO },
    { label: '结婚证明', value: DocumentType.MARRIAGE_CERTIFICATE },
    { label: '离婚证明', value: DocumentType.DIVORCE_CERTIFICATE },
    { label: '雇主信', value: DocumentType.EMPLOYMENT_LETTER },
    { label: '银行流水', value: DocumentType.BANK_STATEMENT },
    { label: '房产证明', value: DocumentType.PROPERTY_OWNERSHIP },
    { label: '保险文件', value: DocumentType.INSURANCE_DOCUMENT },
    { label: '旅行历史', value: DocumentType.TRAVEL_HISTORY },
    { label: '家庭信息', value: DocumentType.FAMILY_INFORMATION },
    { label: '其他', value: DocumentType.OTHER },
  ];

  // Status options
  const statusOptions = [
    { label: '已上传', value: DocumentStatus.UPLOADED },
    { label: '审核中', value: DocumentStatus.UNDER_REVIEW },
    { label: '已批准', value: DocumentStatus.APPROVED },
    { label: '已拒绝', value: DocumentStatus.REJECTED },
    { label: '需修改', value: DocumentStatus.NEEDS_REVISION },
    { label: '已过期', value: DocumentStatus.EXPIRED },
    { label: '已归档', value: DocumentStatus.ARCHIVED },
  ];

  // Security level options
  const securityLevelOptions = [
    { label: '公开', value: SecurityLevel.PUBLIC },
    { label: '内部', value: SecurityLevel.INTERNAL },
    { label: '机密', value: SecurityLevel.CONFIDENTIAL },
    { label: '限制', value: SecurityLevel.RESTRICTED },
  ];

  // Sort options
  const sortOptions = [
    { label: '上传时间', value: 'createdAt' },
    { label: '文件名', value: 'fileName' },
    { label: '文件大小', value: 'fileSize' },
    { label: '更新时间', value: 'updatedAt' },
    { label: '文档类型', value: 'documentType' },
    { label: '状态', value: 'status' },
  ];

  // Handle form submission
  const handleSearch = () => {
    form.validateFields().then((values: FilterFormValues) => {
      const searchParams: Partial<DocumentSearchParams> = {
        search: values.search || undefined,
        documentType: values.documentType || undefined,
        status: values.status || undefined,
        caseId: values.caseId || undefined,
        sortBy: values.sortBy || 'createdAt',
        sortOrder: values.sortOrder || 'desc',
      };

      // Handle date range
      if (values.uploadDateRange && values.uploadDateRange.length === 2) {
        searchParams.uploadedAfter = values.uploadDateRange[0].toISOString();
        searchParams.uploadedBefore = values.uploadDateRange[1].toISOString();
      }

      // Handle file size range (convert MB to bytes)
      if (fileSizeRange[0] > 0 || fileSizeRange[1] < 100) {
        searchParams.minFileSize = fileSizeRange[0] * 1024 * 1024;
        searchParams.maxFileSize = fileSizeRange[1] * 1024 * 1024;
      }

      onSearch(searchParams);
    });
  };

  // Handle reset
  const handleReset = () => {
    form.resetFields();
    setFileSizeRange([0, 100]);
    onSearch({});
  };

  // Quick filter buttons
  const handleQuickFilter = (filter: Partial<DocumentSearchParams>) => {
    form.setFieldsValue(filter);
    onSearch(filter);
  };

  return (
    <div>
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          sortBy: 'createdAt',
          sortOrder: 'desc',
          ...initialValues,
        }}
      >
        {/* Basic Filters */}
        <Row gutter={16}>
          <Col xs={24} sm={12} md={8} lg={6}>
            <Form.Item label="关键词搜索" name="search">
              <Input
                placeholder="搜索文件名、案件ID..."
                prefix={<SearchOutlined />}
                allowClear
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} md={8} lg={6}>
            <Form.Item label="文档类型" name="documentType">
              <Select
                placeholder="选择文档类型"
                allowClear
              >
                {documentTypeOptions.map(option => (
                  <Option key={option.value} value={option.value}>
                    {option.label}
                  </Option>
                ))}
              </Select>
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} md={8} lg={6}>
            <Form.Item label="状态" name="status">
              <Select
                placeholder="选择状态"
                allowClear
              >
                {statusOptions.map(option => (
                  <Option key={option.value} value={option.value}>
                    {option.label}
                  </Option>
                ))}
              </Select>
            </Form.Item>
          </Col>
          <Col xs={24} sm={12} md={8} lg={6}>
            <Form.Item label="案件ID" name="caseId">
              <Input
                placeholder="输入案件ID"
                allowClear
              />
            </Form.Item>
          </Col>
        </Row>

        {/* Action Buttons */}
        <Row justify="space-between" align="middle" style={{ marginBottom: 16 }}>
          <Col>
            <Space wrap>
              <Button
                type="primary"
                icon={<SearchOutlined />}
                onClick={handleSearch}
                loading={loading}
              >
                搜索
              </Button>
              <Button
                icon={<ClearOutlined />}
                onClick={handleReset}
              >
                重置
              </Button>
              <Button
                icon={<ReloadOutlined />}
                onClick={onRefresh}
                loading={loading}
              >
                刷新
              </Button>
            </Space>
          </Col>
          <Col>
            <Button
              type="text"
              icon={<FilterOutlined />}
              onClick={() => setAdvancedVisible(!advancedVisible)}
            >
              高级筛选 {advancedVisible ? '↑' : '↓'}
            </Button>
          </Col>
        </Row>

        {/* Quick Filters */}
        <Row style={{ marginBottom: 16 }}>
          <Col span={24}>
            <Text type="secondary">快速筛选：</Text>
            <Space wrap style={{ marginLeft: 8 }}>
              <Button
                size="small"
                onClick={() => handleQuickFilter({ status: DocumentStatus.UNDER_REVIEW })}
              >
                待审核
              </Button>
              <Button
                size="small"
                onClick={() => handleQuickFilter({ status: DocumentStatus.NEEDS_REVISION })}
              >
                需修改
              </Button>
              <Button
                size="small"
                onClick={() => handleQuickFilter({ status: DocumentStatus.APPROVED })}
              >
                已批准
              </Button>
              <Button
                size="small"
                onClick={() => handleQuickFilter({ 
                  uploadedAfter: dayjs().subtract(7, 'day').toISOString() 
                })}
              >
                最近7天
              </Button>
              <Button
                size="small"
                onClick={() => handleQuickFilter({ 
                  uploadedAfter: dayjs().subtract(30, 'day').toISOString() 
                })}
              >
                最近30天
              </Button>
            </Space>
          </Col>
        </Row>

        {/* Advanced Filters */}
        {advancedVisible && (
          <Card size="small" style={{ backgroundColor: '#fafafa' }}>
            <Row gutter={16}>
              <Col xs={24} sm={12} md={8}>
                <Form.Item label="安全级别" name="securityLevel">
                  <Select placeholder="选择安全级别" allowClear>
                    {securityLevelOptions.map(option => (
                      <Option key={option.value} value={option.value}>
                        {option.label}
                      </Option>
                    ))}
                  </Select>
                </Form.Item>
              </Col>
              <Col xs={24} sm={12} md={8}>
                <Form.Item label="上传时间范围" name="uploadDateRange">
                  <RangePicker
                    style={{ width: '100%' }}
                    format="YYYY-MM-DD"
                    placeholder={['开始日期', '结束日期']}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12} md={8}>
                <Form.Item label="排序方式" name="sortBy">
                  <Select placeholder="选择排序字段">
                    {sortOptions.map(option => (
                      <Option key={option.value} value={option.value}>
                        {option.label}
                      </Option>
                    ))}
                  </Select>
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={16}>
              <Col xs={24} sm={12} md={8}>
                <Form.Item label="排序顺序" name="sortOrder">
                  <Select>
                    <Option value="desc">降序</Option>
                    <Option value="asc">升序</Option>
                  </Select>
                </Form.Item>
              </Col>
              <Col xs={24} sm={16} md={16}>
                <Form.Item label={`文件大小范围: ${fileSizeRange[0]}MB - ${fileSizeRange[1]}MB`}>
                  <Slider
                    range
                    min={0}
                    max={100}
                    step={1}
                    value={fileSizeRange}
                    onChange={(value) => setFileSizeRange(value as [number, number])}
                    marks={{
                      0: '0MB',
                      25: '25MB',
                      50: '50MB',
                      75: '75MB',
                      100: '100MB+'
                    }}
                  />
                </Form.Item>
              </Col>
            </Row>
          </Card>
        )}
      </Form>
    </div>
  );
};

export default DocumentFilters;