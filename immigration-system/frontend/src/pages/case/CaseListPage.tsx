/**
 * 案件列表页面组件
 * Case List Page Component
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Table,
  Card,
  Space,
  Button,
  Input,
  Select,
  DatePicker,
  Tag,
  Progress,
  Tooltip,
  Badge,
  Dropdown,
  Modal,
  message,
  Row,
  Col,
  Statistic,
  Typography,
  Divider,
  Avatar,
  Alert,
  Spin,
} from 'antd';
import {
  PlusOutlined,
  SearchOutlined,
  FilterOutlined,
  ExportOutlined,
  ReloadOutlined,
  SettingOutlined,
  UserOutlined,
  CalendarOutlined,
  ExclamationCircleOutlined,
  MoreOutlined,
  EyeOutlined,
  EditOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import { ColumnsType, TablePaginationConfig } from 'antd/es/table';
import { RangePickerProps } from 'antd/es/date-picker';
import dayjs, { Dayjs } from 'dayjs';
import { useNavigate } from 'react-router-dom';

import {
  Case,
  CaseQueryParams,
  CaseListResponse,
  CaseStats,
  CASE_TYPE_OPTIONS,
  CASE_STATUS_OPTIONS,
  CASE_PRIORITY_OPTIONS,
  getCaseTypeLabel,
  getCaseStatusLabel,
  getCasePriorityLabel,
  getCaseTypeColor,
  getCaseStatusColor,
  getCasePriorityColor,
} from '../../types/case';
import { CaseService } from '../../services/case';

const { Title, Text } = Typography;
const { Option } = Select;
const { confirm } = Modal;

interface CaseListPageProps {}

const CaseListPage: React.FC<CaseListPageProps> = () => {
  const navigate = useNavigate();

  // 状态管理
  const [cases, setCases] = useState<Case[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<CaseStats | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);

  // 分页状态
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize: 20,
    total: 0,
    showSizeChanger: true,
    showQuickJumper: true,
    showTotal: (total: number) => `共 ${total} 条`,
  });

  // 查询参数
  const [queryParams, setQueryParams] = useState<CaseQueryParams>({
    page: 1,
    limit: 20,
    sort_by: 'created_at',
    sort_order: 'desc',
  });

  // 筛选条件
  const [filters, setFilters] = useState({
    search: '',
    status: undefined as string | undefined,
    case_type: undefined as string | undefined,
    priority: undefined as string | undefined,
    assigned_consultant: undefined as string | undefined,
    assigned_processor: undefined as string | undefined,
    date_range: null as [Dayjs, Dayjs] | null,
  });

  /**
   * 加载案件列表
   */
  const loadCases = useCallback(async (params: CaseQueryParams = queryParams) => {
    setLoading(true);
    setError(null);
    try {
      const response: CaseListResponse = await CaseService.getCases(params);
      setCases(response.cases);
      setPagination(prev => ({
        ...prev,
        current: response.page,
        pageSize: response.limit,
        total: response.total,
      }));
    } catch (error: any) {
      const errorMessage = '获取案件列表失败';
      setError(errorMessage);
      message.error(errorMessage);
      console.error('Load cases error:', error);
    } finally {
      setLoading(false);
    }
  }, [queryParams]);

  /**
   * 加载统计信息
   */
  const loadStats = useCallback(async () => {
    try {
      const statsData = await CaseService.getCaseStats();
      setStats(statsData);
    } catch (error) {
      console.error('Load stats error:', error);
    }
  }, []);

  /**
   * 处理搜索
   */
  const handleSearch = () => {
    const newParams: CaseQueryParams = {
      ...queryParams,
      page: 1,
      search: filters.search || undefined,
      status: (filters.status as any) || undefined,
      case_type: (filters.case_type as any) || undefined,
      priority: (filters.priority as any) || undefined,
      assigned_consultant: filters.assigned_consultant || undefined,
      assigned_processor: filters.assigned_processor || undefined,
      date_from: filters.date_range?.[0]?.format('YYYY-MM-DD'),
      date_to: filters.date_range?.[1]?.format('YYYY-MM-DD'),
    };

    setQueryParams(newParams);
    loadCases(newParams);
  };

  /**
   * 重置筛选条件
   */
  const handleReset = () => {
    setFilters({
      search: '',
      status: undefined,
      case_type: undefined,
      priority: undefined,
      assigned_consultant: undefined,
      assigned_processor: undefined,
      date_range: null,
    });
    
    const newParams: CaseQueryParams = {
      page: 1,
      limit: 20,
      sort_by: 'created_at',
      sort_order: 'desc',
    };
    
    setQueryParams(newParams);
    loadCases(newParams);
  };

  /**
   * 处理表格变化（分页、排序、筛选）
   */
  const handleTableChange = (
    paginationConfig: TablePaginationConfig,
    tableFilters: any,
    sorter: any
  ) => {
    const newParams: CaseQueryParams = {
      ...queryParams,
      page: paginationConfig.current || 1,
      limit: paginationConfig.pageSize || 20,
    };

    // 处理排序
    if (sorter.field && sorter.order) {
      newParams.sort_by = sorter.field;
      newParams.sort_order = sorter.order === 'ascend' ? 'asc' : 'desc';
    }

    setQueryParams(newParams);
    loadCases(newParams);
  };

  /**
   * 删除案件
   */
  const handleDeleteCase = (caseId: string) => {
    confirm({
      title: '确认删除',
      icon: <ExclamationCircleOutlined />,
      content: '确定要删除这个案件吗？此操作无法撤销。',
      okText: '确认',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        try {
          await CaseService.deleteCase(caseId);
          message.success('删除案件成功');
          loadCases();
        } catch (error) {
          message.error('删除案件失败');
        }
      },
    });
  };

  /**
   * 批量操作
   */
  const handleBatchOperation = (operation: string) => {
    if (selectedRowKeys.length === 0) {
      message.warning('请先选择要操作的案件');
      return;
    }

    switch (operation) {
      case 'export':
        handleExportCases();
        break;
      case 'delete':
        // 批量删除逻辑
        break;
      default:
        break;
    }
  };

  /**
   * 导出案件
   */
  const handleExportCases = async () => {
    try {
      const blob = await CaseService.exportCases(queryParams);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cases_${dayjs().format('YYYYMMDD_HHmmss')}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      message.success('导出成功');
    } catch (error) {
      message.error('导出失败');
    }
  };

  // 表格列定义
  const columns: ColumnsType<Case> = [
    {
      title: '案件编号',
      dataIndex: 'case_number',
      key: 'case_number',
      width: 120,
      fixed: 'left',
      sorter: true,
      render: (text: string, record: Case) => (
        <a href={`/cases/${record.id}`} onClick={(e) => {
          e.preventDefault();
          navigate(`/cases/${record.id}`);
        }} style={{ fontWeight: 500 }}>
          {text}
        </a>
      ),
    },
    {
      title: '客户姓名',
      dataIndex: ['customer'],
      key: 'customer',
      width: 120,
      render: (customer: any) => (
        <Space size="small">
          <Avatar size="small" icon={<UserOutlined />} />
          <span>
            {customer?.customerProfile?.first_name && customer?.customerProfile?.last_name
              ? `${customer.customerProfile.first_name} ${customer.customerProfile.last_name}`
              : customer?.customerProfile?.chinese_name || customer?.email || '未知'}
          </span>
        </Space>
      ),
    },
    {
      title: '案件类型',
      dataIndex: 'case_type',
      key: 'case_type',
      width: 100,
      filters: CASE_TYPE_OPTIONS.map(option => ({
        text: option.label,
        value: option.value,
      })),
      render: (type: string) => (
        <Tag color={getCaseTypeColor(type as any)}>
          {getCaseTypeLabel(type as any)}
        </Tag>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      filters: CASE_STATUS_OPTIONS.map(option => ({
        text: option.label,
        value: option.value,
      })),
      render: (status: string, record: Case) => (
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          <Tag color={getCaseStatusColor(status as any)}>
            {getCaseStatusLabel(status as any)}
          </Tag>
          <Progress
            percent={record.progress_percentage || 0}
            size="small"
            showInfo={false}
            strokeColor={getCaseStatusColor(status as any)}
          />
        </Space>
      ),
    },
    {
      title: '优先级',
      dataIndex: 'priority',
      key: 'priority',
      width: 80,
      filters: CASE_PRIORITY_OPTIONS.map(option => ({
        text: option.label,
        value: option.value,
      })),
      render: (priority: string) => (
        <Tag color={getCasePriorityColor(priority as any)}>
          {getCasePriorityLabel(priority as any)}
        </Tag>
      ),
    },
    {
      title: '负责顾问',
      dataIndex: ['consultant'],
      key: 'consultant',
      width: 100,
      render: (consultant: any) => (
        consultant ? (
          <Space size="small">
            <Avatar size="small" icon={<UserOutlined />} />
            <span>{consultant.first_name || consultant.email}</span>
          </Space>
        ) : (
          <Text type="secondary">未分配</Text>
        )
      ),
    },
    {
      title: '文案',
      dataIndex: ['processor'],
      key: 'processor',
      width: 100,
      render: (processor: any) => (
        processor ? (
          <Space size="small">
            <Avatar size="small" icon={<UserOutlined />} />
            <span>{processor.first_name || processor.email}</span>
          </Space>
        ) : (
          <Text type="secondary">未分配</Text>
        )
      ),
    },
    {
      title: '截止时间',
      dataIndex: 'deadline',
      key: 'deadline',
      width: 120,
      sorter: true,
      render: (deadline: string, record: Case) => {
        if (!deadline) return <Text type="secondary">无</Text>;
        
        const isOverdue = record.is_overdue;
        const daysRemaining = record.days_remaining;
        
        return (
          <Space direction="vertical" size="small">
            <Text type={isOverdue ? 'danger' : undefined}>
              <CalendarOutlined /> {dayjs(deadline).format('MM-DD')}
            </Text>
            {daysRemaining !== null && daysRemaining !== undefined && (
              <Text type={isOverdue ? 'danger' : daysRemaining <= 3 ? 'warning' : undefined} style={{ fontSize: '12px' }}>
                {isOverdue ? `逾期 ${Math.abs(daysRemaining)} 天` : `剩余 ${daysRemaining} 天`}
              </Text>
            )}
          </Space>
        );
      },
    },
    {
      title: '创建时间',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 120,
      sorter: true,
      render: (date: string) => dayjs(date).format('MM-DD HH:mm'),
    },
    {
      title: '操作',
      key: 'actions',
      width: 120,
      fixed: 'right',
      render: (_, record: Case) => (
        <Dropdown
          menu={{
            items: [
              {
                key: 'view',
                icon: <EyeOutlined />,
                label: '查看详情',
                onClick: () => navigate(`/cases/${record.id}`),
              },
              {
                key: 'edit',
                icon: <EditOutlined />,
                label: '编辑',
                onClick: () => navigate(`/cases/${record.id}/edit`),
              },
              {
                type: 'divider',
              },
              {
                key: 'delete',
                icon: <DeleteOutlined />,
                label: '删除',
                danger: true,
                onClick: () => handleDeleteCase(record.id),
              },
            ],
          }}
          trigger={['click']}
        >
          <Button type="text" icon={<MoreOutlined />} />
        </Dropdown>
      ),
    },
  ];

  // 行选择配置
  const rowSelection = {
    selectedRowKeys,
    onChange: (newSelectedRowKeys: React.Key[]) => {
      setSelectedRowKeys(newSelectedRowKeys as string[]);
    },
  };

  // 初始化加载
  useEffect(() => {
    loadCases();
    loadStats();
  }, []);

  return (
    <div style={{ padding: '24px' }}>
      {/* 页面标题和统计 */}
      <div style={{ marginBottom: '24px' }}>
        <Title level={3} style={{ margin: 0 }}>
          案件管理
        </Title>
        
        {stats && (
          <Row gutter={16} style={{ marginTop: '16px' }}>
            <Col span={6}>
              <Card>
                <Statistic
                  title="总案件数"
                  value={stats.total}
                  prefix={<Badge status="processing" />}
                />
              </Card>
            </Col>
            <Col span={6}>
              <Card>
                <Statistic
                  title="进行中"
                  value={stats.by_status.processing || 0}
                  valueStyle={{ color: '#1890ff' }}
                />
              </Card>
            </Col>
            <Col span={6}>
              <Card>
                <Statistic
                  title="已完成"
                  value={stats.by_status.approved || 0}
                  valueStyle={{ color: '#52c41a' }}
                />
              </Card>
            </Col>
            <Col span={6}>
              <Card>
                <Statistic
                  title="逾期案件"
                  value={stats.overdue_count}
                  valueStyle={{ color: stats.overdue_count > 0 ? '#ff4d4f' : '#52c41a' }}
                />
              </Card>
            </Col>
          </Row>
        )}
      </div>

      {/* 筛选和操作栏 */}
      <Card style={{ marginBottom: '16px' }}>
        <Row gutter={[16, 16]}>
          <Col span={6}>
            <Input
              placeholder="搜索案件编号、客户姓名"
              prefix={<SearchOutlined />}
              value={filters.search}
              onChange={(e) => setFilters(prev => ({ ...prev, search: e.target.value }))}
              onPressEnter={handleSearch}
            />
          </Col>
          <Col span={4}>
            <Select
              placeholder="状态"
              value={filters.status}
              onChange={(value) => setFilters(prev => ({ ...prev, status: value }))}
              allowClear
            >
              {CASE_STATUS_OPTIONS.map(option => (
                <Option key={option.value} value={option.value}>
                  <Tag color={option.color}>{option.label}</Tag>
                </Option>
              ))}
            </Select>
          </Col>
          <Col span={4}>
            <Select
              placeholder="案件类型"
              value={filters.case_type}
              onChange={(value) => setFilters(prev => ({ ...prev, case_type: value }))}
              allowClear
            >
              {CASE_TYPE_OPTIONS.map(option => (
                <Option key={option.value} value={option.value}>
                  <Tag color={option.color}>{option.label}</Tag>
                </Option>
              ))}
            </Select>
          </Col>
          <Col span={4}>
            <Select
              placeholder="优先级"
              value={filters.priority}
              onChange={(value) => setFilters(prev => ({ ...prev, priority: value }))}
              allowClear
            >
              {CASE_PRIORITY_OPTIONS.map(option => (
                <Option key={option.value} value={option.value}>
                  <Tag color={option.color}>{option.label}</Tag>
                </Option>
              ))}
            </Select>
          </Col>
          <Col span={6}>
            <DatePicker.RangePicker
              placeholder={['开始日期', '结束日期']}
              value={filters.date_range}
              onChange={(dates) => setFilters(prev => ({ ...prev, date_range: dates as [Dayjs, Dayjs] | null }))}
            />
          </Col>
        </Row>
        
        <Divider />
        
        <Row justify="space-between">
          <Col>
            <Space>
              <Button type="primary" icon={<SearchOutlined />} onClick={handleSearch}>
                搜索
              </Button>
              <Button icon={<ReloadOutlined />} onClick={() => { handleReset(); loadCases(); }}>
                刷新
              </Button>
            </Space>
          </Col>
          <Col>
            <Space>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => navigate('/cases/create')}
              >
                新建案件
              </Button>
              <Dropdown
                menu={{
                  items: [
                    {
                      key: 'export',
                      icon: <ExportOutlined />,
                      label: '批量导出',
                      onClick: () => handleBatchOperation('export'),
                    },
                    {
                      key: 'delete',
                      icon: <DeleteOutlined />,
                      label: '批量删除',
                      danger: true,
                      onClick: () => handleBatchOperation('delete'),
                    },
                  ],
                }}
                disabled={selectedRowKeys.length === 0}
              >
                <Button icon={<MoreOutlined />}>
                  批量操作
                </Button>
              </Dropdown>
              <Button icon={<SettingOutlined />}>
                设置
              </Button>
            </Space>
          </Col>
        </Row>
      </Card>

      {/* 批量操作提示 */}
      {selectedRowKeys.length > 0 && (
        <Alert
          message={`已选择 ${selectedRowKeys.length} 个案件`}
          type="info"
          action={
            <Space>
              <Button size="small" onClick={() => setSelectedRowKeys([])}>
                取消选择
              </Button>
            </Space>
          }
          style={{ marginBottom: '16px' }}
        />
      )}

      {/* 案件列表表格 */}
      <Card>
        {loading && (
          <div style={{ textAlign: 'center', padding: '50px' }}>
            <Spin size="large" />
            <div style={{ marginTop: '16px' }}>加载中...</div>
          </div>
        )}
        
        {error && (
          <Alert
            message={error}
            type="error"
            showIcon
            action={
              <Button size="small" onClick={() => loadCases()}>
                重新加载
              </Button>
            }
            style={{ marginBottom: '16px' }}
          />
        )}
        
        {!loading && !error && cases.length === 0 && (
          <div style={{ textAlign: 'center', padding: '50px' }}>
            <Typography.Text type="secondary">
              暂无案件数据
            </Typography.Text>
          </div>
        )}
        
        {!loading && !error && cases.length > 0 && (
          <Table<Case>
            rowKey="id"
            columns={columns}
            dataSource={cases}
            pagination={pagination}
            rowSelection={rowSelection}
            onChange={handleTableChange}
            scroll={{ x: 1200 }}
            size="middle"
          />
        )}
      </Card>
    </div>
  );
};

export default CaseListPage;