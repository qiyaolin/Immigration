import React, { useState, useEffect } from 'react';
import { 
  Table, 
  Button, 
  Input, 
  Select, 
  Space, 
  Modal, 
  message, 
  Card, 
  Row, 
  Col, 
  Tag,
  Pagination,
  Popconfirm
} from 'antd';
import { SearchOutlined, PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import { CustomerProfile } from '../../types/customer';
import { customerService, CustomerSearchFilters } from '../../services/customer';
import { CustomerProfileForm } from '../../components/customer/CustomerProfileForm';
import { useAuthStore } from '../../store/auth';

const { Search } = Input;
const { Option } = Select;

export const CustomerManagementPage: React.FC = () => {
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(20);
  const [searchFilters, setSearchFilters] = useState<CustomerSearchFilters>({});
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerProfile | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  
  const { user } = useAuthStore();
  const canDelete = user?.role === 'manager' || user?.role === 'admin';
  const canEdit = ['consultant', 'manager', 'admin'].includes(user?.role || '');

  const fetchCustomers = async (filters: CustomerSearchFilters = {}) => {
    setLoading(true);
    try {
      const result = await customerService.searchCustomers({
        ...filters,
        page: currentPage,
        limit: pageSize
      });
      setCustomers(result.customers);
      setTotal(result.total);
    } catch (error) {
      message.error('获取客户列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers(searchFilters);
  }, [currentPage, searchFilters]);

  const handleSearch = (value: string) => {
    setSearchFilters({ ...searchFilters, search: value });
    setCurrentPage(1);
  };

  const handleFilterChange = (key: string, value: string) => {
    setSearchFilters({ ...searchFilters, [key]: value });
    setCurrentPage(1);
  };

  const handleEdit = (customer: CustomerProfile) => {
    setEditingCustomer(customer);
    setIsModalVisible(true);
  };

  const handleDelete = async (userId: string) => {
    try {
      await customerService.deleteProfile(userId);
      message.success('客户删除成功');
      fetchCustomers(searchFilters);
    } catch (error) {
      message.error('删除客户失败');
    }
  };

  const handleModalSubmit = async (values: any) => {
    setFormLoading(true);
    try {
      if (editingCustomer) {
        await customerService.updateProfile(values, editingCustomer.user_id);
        message.success('客户信息更新成功');
      } else {
        await customerService.createProfile(values);
        message.success('客户创建成功');
      }
      setIsModalVisible(false);
      setEditingCustomer(null);
      fetchCustomers(searchFilters);
    } catch (error) {
      message.error(editingCustomer ? '更新客户信息失败' : '创建客户失败');
    } finally {
      setFormLoading(false);
    }
  };

  const columns = [
    {
      title: '姓名',
      key: 'name',
      render: (record: CustomerProfile) => (
        <div>
          <div>{record.first_name} {record.last_name}</div>
          {record.chinese_name && <div style={{ color: '#666', fontSize: '12px' }}>{record.chinese_name}</div>}
        </div>
      )
    },
    {
      title: '联系方式',
      key: 'contact',
      render: (record: CustomerProfile) => (
        <div>
          <div>{record.phone}</div>
          {record.wechat && <div style={{ color: '#666', fontSize: '12px' }}>微信: {record.wechat}</div>}
        </div>
      )
    },
    {
      title: '首选语言',
      dataIndex: 'preferred_language',
      key: 'preferred_language',
      render: (language: string) => {
        const languageMap = {
          'zh-CN': '简体中文',
          'zh-TW': '繁體中文',
          'en': 'English',
          'fr': 'Français'
        };
        return <Tag color="blue">{languageMap[language as keyof typeof languageMap] || language}</Tag>;
      }
    },
    {
      title: '获客渠道',
      dataIndex: 'source_channel',
      key: 'source_channel',
      render: (channel: string) => {
        if (!channel) return '-';
        const channelMap = {
          'wechat': '微信',
          'referral': '朋友推荐',
          'website': '官网',
          'exhibition': '展会',
          'other': '其他'
        };
        return <Tag>{channelMap[channel as keyof typeof channelMap] || channel}</Tag>;
      }
    },
    {
      title: '创建时间',
      dataIndex: 'created_at',
      key: 'created_at',
      render: (date: string) => new Date(date).toLocaleDateString('zh-CN')
    },
    {
      title: '操作',
      key: 'action',
      render: (record: CustomerProfile) => (
        <Space>
          {canEdit && (
            <Button 
              type="link" 
              icon={<EditOutlined />}
              onClick={() => handleEdit(record)}
            >
              编辑
            </Button>
          )}
          {canDelete && (
            <Popconfirm
              title="确定要删除这个客户吗？"
              onConfirm={() => handleDelete(record.user_id)}
              okText="确定"
              cancelText="取消"
            >
              <Button 
                type="link" 
                danger
                icon={<DeleteOutlined />}
              >
                删除
              </Button>
            </Popconfirm>
          )}
        </Space>
      )
    }
  ];

  return (
    <div style={{ padding: '24px' }}>
      <Card>
        <Row justify="space-between" align="middle" style={{ marginBottom: '16px' }}>
          <Col>
            <h2>客户信息管理</h2>
          </Col>
          <Col>
            <Button 
              type="primary" 
              icon={<PlusOutlined />}
              onClick={() => {
                setEditingCustomer(null);
                setIsModalVisible(true);
              }}
            >
              新增客户
            </Button>
          </Col>
        </Row>

        <Row gutter={16} style={{ marginBottom: '16px' }}>
          <Col span={8}>
            <Search
              placeholder="搜索客户姓名、邮箱、手机号"
              allowClear
              enterButton={<SearchOutlined />}
              onSearch={handleSearch}
            />
          </Col>
          <Col span={4}>
            <Select
              placeholder="首选语言"
              allowClear
              style={{ width: '100%' }}
              onChange={(value) => handleFilterChange('preferred_language', value)}
            >
              <Option value="zh-CN">简体中文</Option>
              <Option value="zh-TW">繁體中文</Option>
              <Option value="en">English</Option>
              <Option value="fr">Français</Option>
            </Select>
          </Col>
          <Col span={4}>
            <Select
              placeholder="获客渠道"
              allowClear
              style={{ width: '100%' }}
              onChange={(value) => handleFilterChange('source_channel', value)}
            >
              <Option value="wechat">微信</Option>
              <Option value="referral">朋友推荐</Option>
              <Option value="website">官网</Option>
              <Option value="exhibition">展会</Option>
              <Option value="other">其他</Option>
            </Select>
          </Col>
        </Row>

        <Table
          columns={columns}
          dataSource={customers}
          loading={loading}
          pagination={false}
          rowKey="id"
          scroll={{ x: true }}
        />

        <div style={{ marginTop: '16px', textAlign: 'right' }}>
          <Pagination
            current={currentPage}
            total={total}
            pageSize={pageSize}
            showSizeChanger={false}
            showQuickJumper
            showTotal={(total, range) => `${range[0]}-${range[1]} 共 ${total} 条`}
            onChange={(page) => setCurrentPage(page)}
          />
        </div>
      </Card>

      <Modal
        title={editingCustomer ? '编辑客户信息' : '新增客户'}
        open={isModalVisible}
        onCancel={() => {
          setIsModalVisible(false);
          setEditingCustomer(null);
        }}
        footer={null}
        width={800}
        destroyOnClose
      >
        <CustomerProfileForm
          initialValues={editingCustomer || undefined}
          onSubmit={handleModalSubmit}
          loading={formLoading}
        />
      </Modal>
    </div>
  );
};