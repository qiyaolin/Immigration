/**
 * 案件详情页面组件
 * Case Detail Page Component
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Card,
  Row,
  Col,
  Descriptions,
  Steps,
  Timeline,
  Tag,
  Progress,
  Button,
  Space,
  Divider,
  Modal,
  message,
  Avatar,
  Typography,
  Alert,
  Tooltip,
  Badge,
  Statistic,
  Spin,
  Empty,
} from 'antd';
import {
  ArrowLeftOutlined,
  EditOutlined,
  UserOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  FileTextOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  TeamOutlined,
  FlagOutlined,
  HistoryOutlined,
  MoreOutlined,
} from '@ant-design/icons';
import { useParams, useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';

import {
  Case,
  CaseTimelineEvent,
  getCaseTypeLabel,
  getCaseStatusLabel,
  getCasePriorityLabel,
  getCaseTypeColor,
  getCaseStatusColor,
  getCasePriorityColor,
} from '../../types/case';
import { Task } from '../../types/task';
import { CaseService } from '../../services/case';
import { TaskService } from '../../services/task';

const { Title, Text, Paragraph } = Typography;
const { Step } = Steps;

interface CaseDetailPageProps {}

const CaseDetailPage: React.FC<CaseDetailPageProps> = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  // 状态管理
  const [case_, setCase] = useState<Case | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [timeline, setTimeline] = useState<CaseTimelineEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [timelineLoading, setTimelineLoading] = useState(false);

  /**
   * 加载案件详情
   */
  const loadCaseDetail = useCallback(async () => {
    if (!id) return;
    
    setLoading(true);
    try {
      const caseData = await CaseService.getCaseById(id);
      setCase(caseData);
    } catch (error) {
      message.error('加载案件详情失败');
      console.error('Load case detail error:', error);
    } finally {
      setLoading(false);
    }
  }, [id]);

  /**
   * 加载案件相关任务
   */
  const loadCaseTasks = useCallback(async () => {
    if (!id) return;
    
    try {
      const tasksData = await TaskService.getCaseTasks(id);
      setTasks(tasksData);
    } catch (error) {
      console.error('Load case tasks error:', error);
    }
  }, [id]);

  /**
   * 加载案件时间线
   */
  const loadCaseTimeline = useCallback(async () => {
    if (!id) return;
    
    setTimelineLoading(true);
    try {
      const timelineData = await CaseService.getCaseTimeline(id);
      setTimeline(timelineData);
    } catch (error) {
      console.error('Load case timeline error:', error);
    } finally {
      setTimelineLoading(false);
    }
  }, [id]);

  /**
   * 获取案件状态步骤
   */
  const getStatusSteps = () => {
    const statusFlow = [
      { status: 'consultation', title: '咨询阶段', description: '初步咨询和评估' },
      { status: 'document_preparation', title: '文档准备', description: '收集和准备申请文档' },
      { status: 'submitted', title: '已提交', description: '向IRCC提交申请' },
      { status: 'processing', title: '处理中', description: 'IRCC审理中' },
      { status: 'approved', title: '已批准', description: '申请获得批准' },
    ];

    const currentStatusIndex = statusFlow.findIndex(step => step.status === case_?.status);
    
    return statusFlow.map((step, index) => {
      let status: 'wait' | 'process' | 'finish' | 'error' = 'wait';
      
      if (case_?.status === 'rejected') {
        status = index < currentStatusIndex ? 'finish' : index === currentStatusIndex ? 'error' : 'wait';
      } else if (case_?.status === 'closed') {
        status = 'finish';
      } else {
        status = index < currentStatusIndex ? 'finish' : index === currentStatusIndex ? 'process' : 'wait';
      }

      return {
        title: step.title,
        description: step.description,
        status,
      };
    });
  };

  /**
   * 处理状态更新
   */
  const handleStatusUpdate = (newStatus: string) => {
    Modal.confirm({
      title: '确认状态更新',
      content: `确定要将案件状态更新为"${getCaseStatusLabel(newStatus as any)}"吗？`,
      onOk: async () => {
        try {
          if (!id) return;
          const updatedCase = await CaseService.updateCaseStatus(id, { 
            status: newStatus as any 
          });
          setCase(updatedCase);
          loadCaseTimeline(); // 重新加载时间线
          message.success('状态更新成功');
        } catch (error) {
          message.error('状态更新失败');
        }
      },
    });
  };

  // 初始化加载
  useEffect(() => {
    if (id) {
      loadCaseDetail();
      loadCaseTasks();
      loadCaseTimeline();
    }
  }, [id, loadCaseDetail, loadCaseTasks, loadCaseTimeline]);

  if (loading) {
    return (
      <div style={{ padding: '24px', textAlign: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!case_) {
    return (
      <div style={{ padding: '24px' }}>
        <Empty description="案件不存在" />
      </div>
    );
  }

  return (
    <div style={{ padding: '24px' }}>
      {/* 页面标题栏 */}
      <div style={{ marginBottom: '24px' }}>
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/cases')}>
            返回列表
          </Button>
          <Title level={3} style={{ margin: 0 }}>
            {case_.case_number}
          </Title>
          <Tag color={getCaseTypeColor(case_.case_type)}>
            {getCaseTypeLabel(case_.case_type)}
          </Tag>
          <Tag color={getCaseStatusColor(case_.status)}>
            {getCaseStatusLabel(case_.status)}
          </Tag>
        </Space>
        <div style={{ float: 'right' }}>
          <Space>
            <Button 
              type="primary" 
              icon={<EditOutlined />}
              onClick={() => navigate(`/cases/${id}/edit`)}
            >
              编辑案件
            </Button>
            <Button icon={<MoreOutlined />}>
              更多操作
            </Button>
          </Space>
        </div>
      </div>

      {/* 案件概览 */}
      <Row gutter={[16, 16]} style={{ marginBottom: '24px' }}>
        <Col span={6}>
          <Card>
            <Statistic
              title="案件进度"
              value={case_.progress_percentage || 0}
              suffix="%"
              prefix={<Progress 
                type="circle" 
                percent={case_.progress_percentage || 0} 
                size={60}
                format={() => ''}
              />}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="优先级"
              value={getCasePriorityLabel(case_.priority)}
              valueStyle={{ color: getCasePriorityColor(case_.priority) }}
              prefix={<FlagOutlined />}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="剩余天数"
              value={case_.days_remaining ?? '无限制'}
              valueStyle={{ 
                color: case_.is_overdue ? '#ff4d4f' : 
                       (case_.days_remaining && case_.days_remaining <= 3) ? '#fa8c16' : '#52c41a'
              }}
              prefix={<CalendarOutlined />}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="相关任务"
              value={tasks.length}
              prefix={<FileTextOutlined />}
              suffix={
                <Text type="secondary">
                  (待处理: {tasks.filter(t => t.status === 'pending').length})
                </Text>
              }
            />
          </Card>
        </Col>
      </Row>

      {/* 逾期警告 */}
      {case_.is_overdue && (
        <Alert
          message="案件已逾期"
          description={`此案件已逾期 ${Math.abs(case_.days_remaining || 0)} 天，请及时处理。`}
          type="error"
          showIcon
          style={{ marginBottom: '24px' }}
        />
      )}

      <Row gutter={[16, 16]}>
        {/* 左栏：案件信息和进度 */}
        <Col span={16}>
          {/* 案件基本信息 */}
          <Card title="案件信息" style={{ marginBottom: '16px' }}>
            <Descriptions column={2} bordered>
              <Descriptions.Item label="案件编号">
                {case_.case_number}
              </Descriptions.Item>
              <Descriptions.Item label="案件类型">
                <Tag color={getCaseTypeColor(case_.case_type)}>
                  {getCaseTypeLabel(case_.case_type)}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="当前状态">
                <Tag color={getCaseStatusColor(case_.status)}>
                  {getCaseStatusLabel(case_.status)}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="优先级">
                <Tag color={getCasePriorityColor(case_.priority)}>
                  {getCasePriorityLabel(case_.priority)}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="客户">
                <Space>
                  <Avatar size="small" icon={<UserOutlined />} />
                  {case_.customer?.chinese_name || case_.customer?.first_name || case_.customer?.email}
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label="负责顾问">
                {case_.consultant ? (
                  <Space>
                    <Avatar size="small" icon={<UserOutlined />} />
                    {case_.consultant.first_name || case_.consultant.email}
                  </Space>
                ) : (
                  <Text type="secondary">未分配</Text>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="文案处理">
                {case_.processor ? (
                  <Space>
                    <Avatar size="small" icon={<UserOutlined />} />
                    {case_.processor.first_name || case_.processor.email}
                  </Space>
                ) : (
                  <Text type="secondary">未分配</Text>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="截止时间">
                {case_.deadline ? (
                  <Space>
                    <CalendarOutlined />
                    <Text type={case_.is_overdue ? 'danger' : undefined}>
                      {dayjs(case_.deadline).format('YYYY-MM-DD')}
                    </Text>
                  </Space>
                ) : (
                  <Text type="secondary">无</Text>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="创建时间">
                <Space>
                  <ClockCircleOutlined />
                  {dayjs(case_.created_at).format('YYYY-MM-DD HH:mm')}
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label="更新时间">
                <Space>
                  <ClockCircleOutlined />
                  {dayjs(case_.updated_at).format('YYYY-MM-DD HH:mm')}
                </Space>
              </Descriptions.Item>
            </Descriptions>
            
            {case_.notes && (
              <>
                <Divider>备注</Divider>
                <Paragraph>{case_.notes}</Paragraph>
              </>
            )}
          </Card>

          {/* 案件进度流程 */}
          <Card title="案件进度" style={{ marginBottom: '16px' }}>
            <Steps direction="horizontal" current={-1}>
              {getStatusSteps().map((step, index) => (
                <Step
                  key={index}
                  title={step.title}
                  description={step.description}
                  status={step.status}
                />
              ))}
            </Steps>
          </Card>

          {/* 相关任务 */}
          <Card 
            title={
              <Space>
                <FileTextOutlined />
                相关任务 
                <Badge count={tasks.filter(t => t.status === 'pending').length} />
              </Space>
            }
          >
            {tasks.length === 0 ? (
              <Empty description="暂无相关任务" />
            ) : (
              <Space direction="vertical" style={{ width: '100%' }}>
                {tasks.map(task => (
                  <Card size="small" key={task.id}>
                    <Row justify="space-between" align="middle">
                      <Col>
                        <Space>
                          <Tag color={task.status === 'completed' ? 'green' : 
                                     task.status === 'in_progress' ? 'blue' : 'default'}>
                            {task.status === 'completed' ? '已完成' :
                             task.status === 'in_progress' ? '进行中' : '待处理'}
                          </Tag>
                          <Text strong>{task.title}</Text>
                          {task.assignee && (
                            <Text type="secondary">
                              - {task.assignee.first_name || task.assignee.email}
                            </Text>
                          )}
                        </Space>
                      </Col>
                      <Col>
                        {task.due_date && (
                          <Text type={task.is_overdue ? 'danger' : 'secondary'}>
                            <CalendarOutlined /> {dayjs(task.due_date).format('MM-DD')}
                          </Text>
                        )}
                      </Col>
                    </Row>
                  </Card>
                ))}
              </Space>
            )}
          </Card>
        </Col>

        {/* 右栏：时间线 */}
        <Col span={8}>
          <Card 
            title={
              <Space>
                <HistoryOutlined />
                案件时间线
              </Space>
            }
            loading={timelineLoading}
          >
            {timeline.length === 0 ? (
              <Empty description="暂无时间线记录" />
            ) : (
              <Timeline>
                {timeline.map(event => (
                  <Timeline.Item
                    key={event.id}
                    dot={
                      event.event_type === 'status_change' ? (
                        <CheckCircleOutlined style={{ color: '#52c41a' }} />
                      ) : event.event_type === 'assignment' ? (
                        <TeamOutlined style={{ color: '#1890ff' }} />
                      ) : (
                        <ExclamationCircleOutlined style={{ color: '#fa8c16' }} />
                      )
                    }
                  >
                    <div>
                      <Text strong>{event.title}</Text>
                      <br />
                      {event.description && (
                        <>
                          <Text type="secondary">{event.description}</Text>
                          <br />
                        </>
                      )}
                      <Text type="secondary" style={{ fontSize: '12px' }}>
                        {event.creator?.first_name || event.creator?.email} · {' '}
                        {dayjs(event.created_at).format('MM-DD HH:mm')}
                      </Text>
                    </div>
                  </Timeline.Item>
                ))}
              </Timeline>
            )}
          </Card>
        </Col>
      </Row>
    </div>
  );
};

export default CaseDetailPage;