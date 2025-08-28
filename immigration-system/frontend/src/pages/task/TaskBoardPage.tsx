/**
 * 任务看板页面组件 (Kanban)
 * Task Board Page Component (Kanban)
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Card,
  Row,
  Col,
  Tag,
  Space,
  Button,
  Input,
  Select,
  Badge,
  Avatar,
  Typography,
  Dropdown,
  Modal,
  message,
  Spin,
  Empty,
  Tooltip,
  Progress,
  Alert,
  Divider,
} from 'antd';
import {
  PlusOutlined,
  SearchOutlined,
  FilterOutlined,
  UserOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  MoreOutlined,
  DragOutlined,
  ExclamationCircleOutlined,
  CheckCircleOutlined,
  PlayCircleOutlined,
  PauseCircleOutlined,
  EditOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';

import {
  Task,
  TaskColumn,
  TaskQueryParams,
  TASK_TYPE_OPTIONS,
  TASK_PRIORITY_OPTIONS,
  getTaskTypeLabel,
  getTaskStatusLabel,
  getTaskPriorityLabel,
  getTaskTypeColor,
  getTaskStatusColor,
  getTaskPriorityColor,
} from '../../types/task';
import { TaskService } from '../../services/task';

const { Title, Text } = Typography;
const { Option } = Select;


interface TaskCardProps {
  task: Task;
  onTaskUpdate: (task: Task) => void;
  onTaskDelete: (taskId: string) => void;
}

/**
 * 任务卡片组件
 */
const TaskCard: React.FC<TaskCardProps> = ({ task, onTaskUpdate, onTaskDelete }) => {

  const handleStatusChange = async (newStatus: string) => {
    try {
      const updatedTask = await TaskService.updateTask(task.id, { status: newStatus as any });
      onTaskUpdate(updatedTask);
      message.success('任务状态更新成功');
    } catch (error) {
      message.error('更新任务状态失败');
    }
  };

  const handleComplete = async () => {
    Modal.confirm({
      title: '确认完成任务',
      content: '确定要将此任务标记为已完成吗？',
      onOk: async () => {
        try {
          const completedTask = await TaskService.completeTask(task.id);
          onTaskUpdate(completedTask);
          message.success('任务已完成');
        } catch (error) {
          message.error('完成任务失败');
        }
      },
    });
  };

  const handleDelete = () => {
    Modal.confirm({
      title: '确认删除',
      icon: <ExclamationCircleOutlined />,
      content: '确定要删除这个任务吗？此操作无法撤销。',
      okText: '确认',
      okType: 'danger',
      cancelText: '取消',
      onOk: () => onTaskDelete(task.id),
    });
  };

  const menuItems = [
    {
      key: 'edit',
      icon: <EditOutlined />,
      label: '编辑任务',
    },
    ...(task.status !== 'completed' ? [{
      key: 'complete',
      icon: <CheckCircleOutlined />,
      label: '标记完成',
      onClick: handleComplete,
    }] : []),
    ...(task.status === 'pending' ? [{
      key: 'start',
      icon: <PlayCircleOutlined />,
      label: '开始任务',
      onClick: () => handleStatusChange('in_progress'),
    }] : []),
    ...(task.status === 'in_progress' ? [{
      key: 'pause',
      icon: <PauseCircleOutlined />,
      label: '暂停处理',
      onClick: () => handleStatusChange('pending'),
    }] : []),
    {
      key: 'divider',
      type: 'divider' as const,
    },
    {
      key: 'delete',
      icon: <DeleteOutlined />,
      label: '删除任务',
      danger: true,
      onClick: handleDelete,
    },
  ];

  return (
    <div
      style={{
        marginBottom: '8px',
      }}
    >
      <Card
        size="small"
        hoverable
        className={task.is_overdue ? 'task-card overdue' : 'task-card'}
        style={{
          border: task.is_overdue ? '1px solid #ff4d4f' : undefined,
          boxShadow: task.priority === 'urgent' ? '0 2px 8px rgba(255, 77, 79, 0.15)' : undefined,
        }}
        bodyStyle={{ padding: '12px' }}
        actions={[
          <Dropdown menu={{ items: menuItems }} trigger={['click']}>
            <Button type="text" icon={<MoreOutlined />} size="small" />
          </Dropdown>,
        ]}
      >
        {/* 任务头部 */}
        <div style={{ marginBottom: '8px' }}>
          <Space size="small">
            <Tag color={getTaskTypeColor(task.task_type)}>
              {getTaskTypeLabel(task.task_type)}
            </Tag>
            <Tag color={getTaskPriorityColor(task.priority)}>
              {getTaskPriorityLabel(task.priority)}
            </Tag>
            {task.is_overdue && (
              <Tag color="red">
                已逾期
              </Tag>
            )}
          </Space>
        </div>

        {/* 任务标题 */}
        <div style={{ marginBottom: '8px' }}>
          <Text strong style={{ fontSize: '14px' }}>
            {task.title}
          </Text>
        </div>

        {/* 任务描述 */}
        {task.description && (
          <div style={{ marginBottom: '8px' }}>
            <Text type="secondary" style={{ fontSize: '12px' }}>
              {task.description.length > 50 
                ? `${task.description.substring(0, 50)}...` 
                : task.description
              }
            </Text>
          </div>
        )}

        {/* 任务信息 */}
        <div style={{ marginBottom: '8px' }}>
          <Row justify="space-between" align="middle">
            <Col>
              {task.case && (
                <Tooltip title={`案件：${task.case.case_number}`}>
                  <Text type="secondary" style={{ fontSize: '12px' }}>
                    #{task.case.case_number}
                  </Text>
                </Tooltip>
              )}
            </Col>
            <Col>
              {task.estimated_hours && (
                <Text type="secondary" style={{ fontSize: '12px' }}>
                  <ClockCircleOutlined /> {task.estimated_hours}h
                </Text>
              )}
            </Col>
          </Row>
        </div>

        {/* 截止时间和负责人 */}
        <div>
          <Row justify="space-between" align="middle">
            <Col>
              {task.due_date && (
                <Text 
                  type={task.is_overdue ? 'danger' : 'secondary'} 
                  style={{ fontSize: '12px' }}
                >
                  <CalendarOutlined /> {dayjs(task.due_date).format('MM-DD')}
                </Text>
              )}
            </Col>
            <Col>
              {task.assignee ? (
                <Tooltip title={task.assignee.first_name || task.assignee.email}>
                  <Avatar 
                    size="small" 
                    icon={<UserOutlined />}
                    style={{ backgroundColor: '#1890ff' }}
                  >
                    {(task.assignee.first_name || task.assignee.email).charAt(0).toUpperCase()}
                  </Avatar>
                </Tooltip>
              ) : (
                <Text type="secondary" style={{ fontSize: '12px' }}>
                  未分配
                </Text>
              )}
            </Col>
          </Row>
        </div>

        {/* 进度条（进行中的任务） */}
        {task.status === 'in_progress' && task.estimated_hours && task.actual_hours && (
          <div style={{ marginTop: '8px' }}>
            <Progress 
              percent={Math.round((task.actual_hours / task.estimated_hours) * 100)}
              size="small"
              showInfo={false}
              strokeColor="#1890ff"
            />
          </div>
        )}
      </Card>
    </div>
  );
};

interface TaskColumnProps {
  column: TaskColumn;
  onTaskUpdate: (task: Task) => void;
  onTaskDelete: (taskId: string) => void;
}

/**
 * 任务列组件
 */
const TaskColumnComponent: React.FC<TaskColumnProps> = ({ 
  column, 
  onTaskUpdate, 
  onTaskDelete
}) => {

  const getColumnIcon = () => {
    switch (column.status) {
      case 'pending':
        return <PauseCircleOutlined />;
      case 'in_progress':
        return <PlayCircleOutlined />;
      case 'completed':
        return <CheckCircleOutlined />;
      case 'cancelled':
        return <ExclamationCircleOutlined />;
      default:
        return null;
    }
  };

  return (
    <div
      style={{
        minHeight: '600px',
        borderRadius: '4px',
      }}
    >
      <Card
        title={
          <Space>
            {getColumnIcon()}
            <span>{column.title}</span>
            <Badge count={column.count} color={getTaskStatusColor(column.status)} />
          </Space>
        }
        size="small"
        style={{ height: '100%' }}
        bodyStyle={{ 
          padding: '8px',
          maxHeight: '550px',
          overflowY: 'auto',
        }}
      >
        {column.tasks.length === 0 ? (
          <Empty 
            description="暂无任务" 
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            style={{ margin: '40px 0' }}
          />
        ) : (
          column.tasks.map(task => (
            <TaskCard
              key={task.id}
              task={task}
              onTaskUpdate={onTaskUpdate}
              onTaskDelete={onTaskDelete}
            />
          ))
        )}
      </Card>
    </div>
  );
};

/**
 * 任务看板页面主组件
 */
const TaskBoardPage: React.FC = () => {
  // 状态管理
  const [columns, setColumns] = useState<TaskColumn[]>([]);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState<TaskQueryParams>({
    search: '',
    task_type: undefined,
    priority: undefined,
    assigned_to: undefined,
  });

  /**
   * 加载看板数据
   */
  const loadBoard = useCallback(async () => {
    setLoading(true);
    try {
      const boardData = await TaskService.getTaskBoard(filters);
      setColumns(boardData);
    } catch (error) {
      message.error('加载任务看板失败');
      console.error('Load board error:', error);
    } finally {
      setLoading(false);
    }
  }, [filters]);


  /**
   * 处理任务更新
   */
  const handleTaskUpdate = (updatedTask: Task) => {
    setColumns(prevColumns =>
      prevColumns.map(column => ({
        ...column,
        tasks: column.tasks.map(task =>
          task.id === updatedTask.id ? updatedTask : task
        ),
      }))
    );
  };

  /**
   * 处理任务删除
   */
  const handleTaskDelete = async (taskId: string) => {
    try {
      await TaskService.deleteTask(taskId);
      
      setColumns(prevColumns =>
        prevColumns.map(column => ({
          ...column,
          tasks: column.tasks.filter(task => task.id !== taskId),
          count: column.count - (column.tasks.some(task => task.id === taskId) ? 1 : 0),
        }))
      );
      
      message.success('任务删除成功');
    } catch (error) {
      message.error('删除任务失败');
    }
  };

  /**
   * 处理筛选
   */
  const handleFilter = () => {
    loadBoard();
  };

  /**
   * 重置筛选
   */
  const handleReset = () => {
    setFilters({
      search: '',
      task_type: undefined,
      priority: undefined,
      assigned_to: undefined,
    });
  };

  // 计算统计数据
  const totalTasks = columns.reduce((sum, column) => sum + column.count, 0);
  const overdueCount = columns.reduce((sum, column) => 
    sum + column.tasks.filter(task => task.is_overdue).length, 0
  );

  // 初始化加载
  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  // 重置筛选时重新加载
  useEffect(() => {
    if (Object.values(filters).every(value => !value)) {
      loadBoard();
    }
  }, [filters, loadBoard]);

  return (
    <div style={{ padding: '24px' }}>
      {/* 页面标题和统计 */}
      <div style={{ marginBottom: '24px' }}>
        <Row justify="space-between" align="middle">
          <Col>
            <Title level={3} style={{ margin: 0 }}>
              任务看板
            </Title>
            <Text type="secondary">
              总任务 {totalTasks} 个
              {overdueCount > 0 && (
                <Text type="danger" style={{ marginLeft: '16px' }}>
                  逾期 {overdueCount} 个
                </Text>
              )}
            </Text>
          </Col>
          <Col>
            <Space>
              <Button type="primary" icon={<PlusOutlined />}>
                新建任务
              </Button>
              <Button icon={<FilterOutlined />}>
                高级筛选
              </Button>
            </Space>
          </Col>
        </Row>
      </div>

      {/* 筛选栏 */}
      <Card style={{ marginBottom: '16px' }}>
        <Row gutter={[16, 16]} align="middle">
          <Col span={6}>
            <Input
              placeholder="搜索任务标题或描述"
              prefix={<SearchOutlined />}
              value={filters.search}
              onChange={(e) => setFilters(prev => ({ ...prev, search: e.target.value }))}
              onPressEnter={handleFilter}
            />
          </Col>
          <Col span={4}>
            <Select
              placeholder="任务类型"
              value={filters.task_type}
              onChange={(value) => setFilters(prev => ({ ...prev, task_type: value }))}
              allowClear
              style={{ width: '100%' }}
            >
              {TASK_TYPE_OPTIONS.map(option => (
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
              style={{ width: '100%' }}
            >
              {TASK_PRIORITY_OPTIONS.map(option => (
                <Option key={option.value} value={option.value}>
                  <Tag color={option.color}>{option.label}</Tag>
                </Option>
              ))}
            </Select>
          </Col>
          <Col span={6}>
            <Select
              placeholder="选择负责人"
              value={filters.assigned_to}
              onChange={(value) => setFilters(prev => ({ ...prev, assigned_to: value }))}
              allowClear
              style={{ width: '100%' }}
            >
              {/* 这里应该加载用户列表 */}
            </Select>
          </Col>
          <Col span={4}>
            <Space>
              <Button type="primary" icon={<SearchOutlined />} onClick={handleFilter}>
                筛选
              </Button>
              <Button onClick={handleReset}>
                重置
              </Button>
            </Space>
          </Col>
        </Row>
      </Card>

      {/* 逾期任务警告 */}
      {overdueCount > 0 && (
        <Alert
          message={`有 ${overdueCount} 个任务已逾期`}
          description="请及时处理逾期任务，避免影响项目进度。"
          type="warning"
          showIcon
          closable
          style={{ marginBottom: '16px' }}
        />
      )}

      {/* 任务看板 */}
      <Spin spinning={loading}>
        <Row gutter={16}>
          {columns.map((column) => (
            <Col span={6} key={column.status}>
              <div data-testid={`${column.status}-column`}>
                <TaskColumnComponent
                  column={column}
                  onTaskUpdate={handleTaskUpdate}
                  onTaskDelete={handleTaskDelete}
                />
              </div>
            </Col>
          ))}
        </Row>
      </Spin>
    </div>
  );
};

export default TaskBoardPage;