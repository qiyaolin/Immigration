import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Table,
  Card,
  Badge,
  Tooltip,
  Progress,
  Tag,
  Button,
  Typography,
  Space,
  Alert,
  Popover,
  Spin
} from 'antd';
import {
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  InfoCircleOutlined,
  SyncOutlined,
  EyeOutlined,
  HighlightOutlined
} from '@ant-design/icons';
import { ColumnsType } from 'antd/es/table';

const { Text, Title } = Typography;

// 表格字段数据类型
interface FormField {
  id: string;
  name: string;
  displayName: string;
  value: string | null;
  aiSuggestion?: string;
  confidence: number;
  isRequired: boolean;
  fieldType: 'text' | 'number' | 'date' | 'select' | 'email' | 'phone';
  status: 'empty' | 'filled' | 'ai_suggested' | 'user_modified' | 'validated';
  lastUpdated: Date;
  validationErrors?: string[];
  aiInsights?: string[];
}

// AI建议类型
interface AISuggestion {
  fieldId: string;
  suggestedValue: string;
  confidence: number;
  reasoning: string;
  source: 'conversation' | 'document' | 'context' | 'inference';
}

// 表格预览器组件属性
interface IntelligentTablePreviewerProps {
  formId: string;
  formType: string;
  fields: FormField[];
  aiSuggestions: AISuggestion[];
  onFieldUpdate: (fieldId: string, value: string) => Promise<void>;
  onAcceptSuggestion: (fieldId: string, suggestion: AISuggestion) => Promise<void>;
  onRejectSuggestion: (fieldId: string, suggestion: AISuggestion) => Promise<void>;
  realTimeUpdates?: boolean;
  showConfidenceThreshold?: number;
  className?: string;
}

const IntelligentTablePreviewer: React.FC<IntelligentTablePreviewerProps> = ({
  formId,
  formType,
  fields,
  aiSuggestions,
  onFieldUpdate,
  onAcceptSuggestion,
  onRejectSuggestion,
  realTimeUpdates = true,
  showConfidenceThreshold = 0.7,
  className
}) => {
  const [localFields, setLocalFields] = useState<FormField[]>(fields);
  const [isUpdating, setIsUpdating] = useState<Set<string>>(new Set());
  const [highlightedFields, setHighlightedFields] = useState<Set<string>>(new Set());
  const [showAIInsights, setShowAIInsights] = useState(true);
  const updateTimeoutRef = useRef<{ [fieldId: string]: NodeJS.Timeout }>({});

  // 实时更新字段数据
  useEffect(() => {
    setLocalFields(fields);
  }, [fields]);

  // AI建议更新监听
  useEffect(() => {
    if (aiSuggestions.length > 0) {
      const newHighlights = new Set(
        aiSuggestions
          .filter(suggestion => suggestion.confidence >= showConfidenceThreshold)
          .map(suggestion => suggestion.fieldId)
      );
      setHighlightedFields(newHighlights);
      
      // 3秒后自动移除高亮
      setTimeout(() => {
        setHighlightedFields(new Set());
      }, 3000);
    }
  }, [aiSuggestions, showConfidenceThreshold]);

  // 防抖更新处理
  const debouncedUpdate = useCallback((fieldId: string, value: string) => {
    // 清除之前的定时器
    if (updateTimeoutRef.current[fieldId]) {
      clearTimeout(updateTimeoutRef.current[fieldId]);
    }

    // 设置新的防抖定时器
    updateTimeoutRef.current[fieldId] = setTimeout(async () => {
      setIsUpdating(prev => new Set([...prev, fieldId]));
      try {
        await onFieldUpdate(fieldId, value);
      } finally {
        setIsUpdating(prev => {
          const next = new Set(prev);
          next.delete(fieldId);
          return next;
        });
        delete updateTimeoutRef.current[fieldId];
      }
    }, 500);
  }, [onFieldUpdate]);

  // 获取置信度颜色
  const getConfidenceColor = (confidence: number): string => {
    if (confidence >= 0.9) return '#52c41a'; // 绿色
    if (confidence >= 0.7) return '#faad14'; // 黄色  
    if (confidence >= 0.5) return '#fa8c16'; // 橙色
    return '#f5222d'; // 红色
  };

  // 获取字段状态标签
  const getFieldStatusTag = (field: FormField) => {
    const statusConfig = {
      empty: { color: 'default', text: '空白', icon: null },
      filled: { color: 'blue', text: '已填写', icon: <CheckCircleOutlined /> },
      ai_suggested: { color: 'orange', text: 'AI建议', icon: <HighlightOutlined /> },
      user_modified: { color: 'green', text: '用户修改', icon: <CheckCircleOutlined /> },
      validated: { color: 'success', text: '已验证', icon: <CheckCircleOutlined /> }
    };

    const config = statusConfig[field.status];
    return (
      <Tag color={config.color} icon={config.icon}>
        {config.text}
      </Tag>
    );
  };

  // 获取AI建议内容组件
  const getAISuggestionPopover = (field: FormField) => {
    const suggestion = aiSuggestions.find(s => s.fieldId === field.id);
    if (!suggestion) return null;

    const content = (
      <div style={{ maxWidth: 300 }}>
        <div style={{ marginBottom: 8 }}>
          <Text strong>AI建议值：</Text>
          <Text code>{suggestion.suggestedValue}</Text>
        </div>
        <div style={{ marginBottom: 8 }}>
          <Text strong>置信度：</Text>
          <Progress 
            percent={Math.round(suggestion.confidence * 100)} 
            size="small"
            strokeColor={getConfidenceColor(suggestion.confidence)}
          />
        </div>
        <div style={{ marginBottom: 12 }}>
          <Text strong>推理依据：</Text>
          <div style={{ fontSize: 12, color: '#666', marginTop: 4 }}>
            {suggestion.reasoning}
          </div>
        </div>
        <div style={{ marginBottom: 8 }}>
          <Text strong>信息来源：</Text>
          <Tag>{suggestion.source}</Tag>
        </div>
        <Space>
          <Button 
            size="small" 
            type="primary"
            onClick={() => onAcceptSuggestion(field.id, suggestion)}
          >
            采用建议
          </Button>
          <Button 
            size="small"
            onClick={() => onRejectSuggestion(field.id, suggestion)}
          >
            拒绝建议
          </Button>
        </Space>
      </div>
    );

    return (
      <Popover content={content} title="AI智能建议" trigger="hover" placement="left">
        <Button 
          size="small" 
          type="link" 
          icon={<HighlightOutlined style={{ color: getConfidenceColor(suggestion.confidence) }} />}
        />
      </Popover>
    );
  };

  // 字段值渲染器
  const renderFieldValue = (field: FormField) => {
    const suggestion = aiSuggestions.find(s => s.fieldId === field.id);
    const isHighlighted = highlightedFields.has(field.id);
    const isLoading = isUpdating.has(field.id);

    const valueStyle: React.CSSProperties = {
      padding: '4px 8px',
      borderRadius: '4px',
      backgroundColor: isHighlighted ? '#fff7e6' : 'transparent',
      border: isHighlighted ? '1px solid #ffd666' : '1px solid transparent',
      transition: 'all 0.3s ease',
      display: 'flex',
      alignItems: 'center',
      gap: 8
    };

    if (isLoading) {
      return (
        <div style={valueStyle}>
          <Spin size="small" />
          <Text type="secondary">更新中...</Text>
        </div>
      );
    }

    return (
      <div style={valueStyle}>
        <Text 
          style={{ 
            flex: 1,
            color: suggestion && suggestion.confidence >= showConfidenceThreshold ? getConfidenceColor(suggestion.confidence) : undefined,
            fontWeight: suggestion ? 'bold' : 'normal'
          }}
          ellipsis={{ tooltip: field.value || '空' }}
        >
          {field.value || (
            <Text type="secondary" style={{ fontStyle: 'italic' }}>
              {field.isRequired ? '必填项 - 请填写' : '可选项'}
            </Text>
          )}
        </Text>
        {suggestion && getAISuggestionPopover(field)}
      </div>
    );
  };

  // 表格列定义
  const columns: ColumnsType<FormField> = [
    {
      title: (
        <Space>
          <Text strong>字段名称</Text>
          <Tooltip title="显示表格字段的名称和类型">
            <InfoCircleOutlined style={{ color: '#666' }} />
          </Tooltip>
        </Space>
      ),
      dataIndex: 'displayName',
      key: 'displayName',
      width: 200,
      fixed: 'left',
      render: (displayName: string, record: FormField) => (
        <div>
          <div style={{ fontWeight: 500, marginBottom: 4 }}>
            {displayName}
          </div>
          <div style={{ fontSize: 12, color: '#666' }}>
            <Text code>{record.name}</Text>
            {record.isRequired && (
              <Text type="danger" style={{ marginLeft: 4 }}>*</Text>
            )}
          </div>
        </div>
      ),
    },
    {
      title: (
        <Space>
          <Text strong>字段值</Text>
          <Tooltip title="当前字段的值，AI建议会用颜色标识">
            <InfoCircleOutlined style={{ color: '#666' }} />
          </Tooltip>
        </Space>
      ),
      dataIndex: 'value',
      key: 'value',
      width: 250,
      render: (_, record: FormField) => renderFieldValue(record),
    },
    {
      title: (
        <Space>
          <Text strong>状态</Text>
          <Tooltip title="字段填写状态和数据来源">
            <InfoCircleOutlined style={{ color: '#666' }} />
          </Tooltip>
        </Space>
      ),
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (_, record: FormField) => getFieldStatusTag(record),
      filters: [
        { text: '空白', value: 'empty' },
        { text: '已填写', value: 'filled' },
        { text: 'AI建议', value: 'ai_suggested' },
        { text: '用户修改', value: 'user_modified' },
        { text: '已验证', value: 'validated' },
      ],
      onFilter: (value, record) => record.status === value,
    },
    {
      title: (
        <Space>
          <Text strong>AI置信度</Text>
          <Tooltip title="AI对该字段建议的置信度分数">
            <InfoCircleOutlined style={{ color: '#666' }} />
          </Tooltip>
        </Space>
      ),
      dataIndex: 'confidence',
      key: 'confidence',
      width: 150,
      render: (confidence: number, record: FormField) => {
        const suggestion = aiSuggestions.find(s => s.fieldId === record.id);
        if (!suggestion) {
          return <Text type="secondary">无AI建议</Text>;
        }

        return (
          <div>
            <Progress 
              percent={Math.round(confidence * 100)}
              size="small"
              strokeColor={getConfidenceColor(confidence)}
              format={percent => `${percent}%`}
            />
            <Text style={{ fontSize: 11, color: '#666', display: 'block', marginTop: 2 }}>
              来源: {suggestion.source}
            </Text>
          </div>
        );
      },
      sorter: (a, b) => a.confidence - b.confidence,
    },
    {
      title: (
        <Space>
          <Text strong>验证状态</Text>
          <Tooltip title="字段数据验证状态和错误信息">
            <InfoCircleOutlined style={{ color: '#666' }} />
          </Tooltip>
        </Space>
      ),
      dataIndex: 'validationErrors',
      key: 'validationErrors',
      width: 120,
      render: (errors: string[] | undefined, record: FormField) => {
        if (!errors || errors.length === 0) {
          return <Badge status="success" text="有效" />;
        }

        const errorContent = (
          <div style={{ maxWidth: 250 }}>
            <div style={{ marginBottom: 8 }}>
              <Text strong>验证错误：</Text>
            </div>
            {errors.map((error, index) => (
              <div key={index} style={{ marginBottom: 4, fontSize: 12 }}>
                • {error}
              </div>
            ))}
          </div>
        );

        return (
          <Popover content={errorContent} title="验证错误详情" trigger="hover">
            <Badge 
              status="error" 
              text={`${errors.length}个错误`}
              style={{ cursor: 'pointer' }}
            />
          </Popover>
        );
      },
    },
    {
      title: '操作',
      key: 'actions',
      width: 100,
      fixed: 'right',
      render: (_, record: FormField) => {
        const suggestion = aiSuggestions.find(s => s.fieldId === record.id);
        
        return (
          <Space size="small">
            <Tooltip title="查看字段详情">
              <Button
                size="small"
                type="text"
                icon={<EyeOutlined />}
                onClick={() => {
                  // 实现字段详情查看逻辑
                  console.log('查看字段详情:', record);
                }}
              />
            </Tooltip>
            
            {suggestion && suggestion.confidence >= showConfidenceThreshold && (
              <Tooltip title={`采用AI建议 (置信度: ${Math.round(suggestion.confidence * 100)}%)`}>
                <Button
                  size="small"
                  type="primary"
                  icon={<HighlightOutlined />}
                  onClick={() => onAcceptSuggestion(record.id, suggestion)}
                  style={{ 
                    backgroundColor: getConfidenceColor(suggestion.confidence),
                    borderColor: getConfidenceColor(suggestion.confidence)
                  }}
                >
                  采用
                </Button>
              </Tooltip>
            )}
          </Space>
        );
      },
    },
  ];

  // 计算整体完成度和AI参与度
  const getFormMetrics = () => {
    const totalFields = localFields.length;
    const requiredFields = localFields.filter(f => f.isRequired).length;
    const filledFields = localFields.filter(f => f.value && f.value.trim() !== '').length;
    const aiSuggestedFields = localFields.filter(f => f.status === 'ai_suggested').length;
    const avgConfidence = aiSuggestions.length > 0 
      ? aiSuggestions.reduce((sum, s) => sum + s.confidence, 0) / aiSuggestions.length 
      : 0;

    return {
      completionRate: Math.round((filledFields / totalFields) * 100),
      requiredCompletionRate: Math.round((localFields.filter(f => f.isRequired && f.value).length / requiredFields) * 100),
      aiParticipation: Math.round((aiSuggestedFields / totalFields) * 100),
      avgConfidence: Math.round(avgConfidence * 100),
      totalFields,
      filledFields,
      requiredFields,
      aiSuggestedFields
    };
  };

  const metrics = getFormMetrics();

  // 获取表格行的className用于高亮显示
  const getRowClassName = (record: FormField) => {
    const classes = ['table-row'];
    
    if (highlightedFields.has(record.id)) {
      classes.push('highlighted-row');
    }
    
    if (record.status === 'ai_suggested') {
      classes.push('ai-suggested-row');
    }
    
    if (record.validationErrors && record.validationErrors.length > 0) {
      classes.push('error-row');
    }
    
    return classes.join(' ');
  };

  return (
    <div className={`intelligent-table-previewer ${className || ''}`}>
      {/* 表格概览指标 */}
      <Card size="small" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Space size="large">
            <div>
              <Text type="secondary">整体完成度</Text>
              <div style={{ fontSize: 18, fontWeight: 'bold', color: '#1890ff' }}>
                {metrics.completionRate}%
              </div>
            </div>
            <div>
              <Text type="secondary">必填项完成</Text>
              <div style={{ fontSize: 18, fontWeight: 'bold', color: metrics.requiredCompletionRate >= 100 ? '#52c41a' : '#fa8c16' }}>
                {metrics.requiredCompletionRate}%
              </div>
            </div>
            <div>
              <Text type="secondary">AI参与度</Text>
              <div style={{ fontSize: 18, fontWeight: 'bold', color: '#722ed1' }}>
                {metrics.aiParticipation}%
              </div>
            </div>
            <div>
              <Text type="secondary">平均置信度</Text>
              <div style={{ fontSize: 18, fontWeight: 'bold', color: getConfidenceColor(metrics.avgConfidence / 100) }}>
                {metrics.avgConfidence}%
              </div>
            </div>
          </Space>
          
          <Space>
            <Button
              size="small"
              icon={<SyncOutlined />}
              onClick={() => window.location.reload()}
            >
              刷新数据
            </Button>
            <Button
              size="small"
              type={showAIInsights ? 'primary' : 'default'}
              icon={<HighlightOutlined />}
              onClick={() => setShowAIInsights(!showAIInsights)}
            >
              {showAIInsights ? '隐藏AI洞察' : '显示AI洞察'}
            </Button>
          </Space>
        </div>
      </Card>

      {/* AI建议概览 */}
      {showAIInsights && aiSuggestions.length > 0 && (
        <Alert
          message={`AI提供了${aiSuggestions.length}个字段建议`}
          description={
            <div>
              <Text>
                高置信度建议: {aiSuggestions.filter(s => s.confidence >= 0.8).length}个 | 
                中等置信度建议: {aiSuggestions.filter(s => s.confidence >= 0.5 && s.confidence < 0.8).length}个 | 
                低置信度建议: {aiSuggestions.filter(s => s.confidence < 0.5).length}个
              </Text>
            </div>
          }
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          action={
            <Button size="small" type="link">
              查看详情
            </Button>
          }
        />
      )}

      {/* 智能表格 */}
      <Card 
        title={
          <Space>
            <Title level={5} style={{ margin: 0 }}>
              {formType} 表格预览器
            </Title>
            <Badge count={metrics.filledFields} style={{ backgroundColor: '#52c41a' }} />
            <Text type="secondary">共{metrics.totalFields}个字段</Text>
          </Space>
        }
        size="small"
      >
        <Table<FormField>
          dataSource={localFields}
          columns={columns}
          rowKey="id"
          size="small"
          scroll={{ x: 1000, y: 400 }}
          pagination={{
            pageSize: 20,
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total, range) => `显示 ${range[0]}-${range[1]} 共 ${total} 个字段`,
          }}
          rowClassName={getRowClassName}
          locale={{
            emptyText: '暂无表格字段数据',
            filterTitle: '筛选',
            filterConfirm: '确定',
            filterReset: '重置',
            selectAll: '全选当页',
            selectInvert: '反选当页',
            triggerDesc: '点击降序',
            triggerAsc: '点击升序',
            cancelSort: '取消排序',
          }}
        />
      </Card>

      {/* 自定义样式 */}
      <style>{`
        .highlighted-row {
          background-color: #fff7e6 !important;
          animation: highlight-pulse 2s ease-in-out;
        }
        
        .ai-suggested-row {
          border-left: 3px solid #faad14;
        }
        
        .error-row {
          border-left: 3px solid #f5222d;
        }
        
        @keyframes highlight-pulse {
          0%, 100% { background-color: #fff7e6; }
          50% { background-color: #ffe58f; }
        }
        
        .ant-table-tbody > tr.highlighted-row:hover > td {
          background-color: #fff7e6 !important;
        }
        
        .ant-progress-bg {
          transition: all 0.3s ease;
        }
      `}</style>
    </div>
  );
};

export default IntelligentTablePreviewer;