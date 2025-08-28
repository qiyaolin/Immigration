import React, { useState, useEffect } from 'react';
import {
  Timeline,
  Card,
  Button,
  Tag,
  Typography,
  Space,
  Modal,
  message,
  Descriptions,
  Alert,
  Spin,
  Row,
  Col,
  Tooltip
} from 'antd';
import {
  ClockCircleOutlined,
  UserOutlined,
  DownloadOutlined,
  EyeOutlined,
  RollbackOutlined,
  DiffOutlined,
  InfoCircleOutlined
} from '@ant-design/icons';
import { documentService } from '../../services/document';
import { Document, DocumentStatus } from '../../types/document';

const { Text, Title } = Typography;

interface DocumentVersion {
  id: string;
  version: number;
  fileName: string;
  fileSize: number;
  fileHash: string;
  status: DocumentStatus;
  changes: string[];
  createdBy: string;
  createdAt: string;
  notes?: string;
}

interface DocumentVersionHistoryProps {
  documentId: string;
}

/**
 * 文档版本历史组件
 * 功能：
 * 1. 显示文档所有版本历史
 * 2. 版本对比功能
 * 3. 版本回滚功能
 * 4. 版本下载功能
 */
const DocumentVersionHistory: React.FC<DocumentVersionHistoryProps> = ({ 
  documentId 
}) => {
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [compareVisible, setCompareVisible] = useState(false);
  const [compareVersions, setCompareVersions] = useState<{
    from: DocumentVersion | null;
    to: DocumentVersion | null;
  }>({ from: null, to: null });
  const [compareData, setCompareData] = useState<any>(null);

  useEffect(() => {
    fetchVersionHistory();
  }, [documentId]);

  const fetchVersionHistory = async () => {
    try {
      setLoading(true);
      const response = await documentService.getDocumentVersions(documentId);
      setVersions(response.data.data || []);
    } catch (error) {
      console.error('获取版本历史失败:', error);
      message.error('获取版本历史失败');
    } finally {
      setLoading(false);
    }
  };

  const handleVersionCompare = async (fromVersion: DocumentVersion, toVersion: DocumentVersion) => {
    try {
      setCompareVersions({ from: fromVersion, to: toVersion });
      const response = await documentService.compareVersions(
        documentId, 
        fromVersion.version, 
        toVersion.version
      );
      setCompareData(response.data);
      setCompareVisible(true);
    } catch (error) {
      console.error('版本对比失败:', error);
      message.error('版本对比失败');
    }
  };

  const handleVersionRollback = (version: DocumentVersion) => {
    Modal.confirm({
      title: '确认回滚版本',
      content: (
        <div>
          <p>您确定要回滚到版本 v{version.version} 吗？</p>
          <p>此操作将创建一个新版本，包含选定版本的内容。</p>
          <Alert
            message="注意"
            description="版本回滚不会删除现有版本，而是基于选定版本创建新版本。"
            type="info"
            showIcon
            style={{ marginTop: '16px' }}
          />
        </div>
      ),
      okText: '确认回滚',
      cancelText: '取消',
      onOk: async () => {
        try {
          await documentService.rollbackVersion(documentId, version.version);
          message.success('版本回滚成功');
          fetchVersionHistory(); // 刷新版本列表
        } catch (error) {
          console.error('版本回滚失败:', error);
          message.error('版本回滚失败');
        }
      }
    });
  };

  const handleDownloadVersion = async (version: DocumentVersion) => {
    try {
      const response = await documentService.getDownloadUrl(documentId, version.version);
      window.open(response.data.data.downloadUrl, '_blank');
      message.success('下载开始');
    } catch (error) {
      console.error('版本下载失败:', error);
      message.error('版本下载失败');
    }
  };

  const getStatusColor = (status: DocumentStatus) => {
    const colorMap = {
      [DocumentStatus.UPLOADED]: 'blue',
      [DocumentStatus.UNDER_REVIEW]: 'orange',
      [DocumentStatus.APPROVED]: 'green',
      [DocumentStatus.REJECTED]: 'red',
      [DocumentStatus.NEEDS_REVISION]: 'volcano',
      [DocumentStatus.EXPIRED]: 'default',
      [DocumentStatus.ARCHIVED]: 'default'
    };
    return colorMap[status] || 'default';
  };

  const getStatusText = (status: DocumentStatus) => {
    const textMap = {
      [DocumentStatus.UPLOADED]: '已上传',
      [DocumentStatus.UNDER_REVIEW]: '审核中',
      [DocumentStatus.APPROVED]: '已批准',
      [DocumentStatus.REJECTED]: '已拒绝',
      [DocumentStatus.NEEDS_REVISION]: '需修改',
      [DocumentStatus.EXPIRED]: '已过期',
      [DocumentStatus.ARCHIVED]: '已归档'
    };
    return textMap[status] || status;
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatDate = (dateString: string): string => {
    return new Date(dateString).toLocaleString('zh-CN');
  };

  const renderVersionItem = (version: DocumentVersion, index: number) => {
    const isLatest = index === 0;
    
    return {
      dot: isLatest ? (
        <div style={{
          width: '12px',
          height: '12px',
          borderRadius: '50%',
          backgroundColor: '#1890ff',
          border: '2px solid #fff',
          boxShadow: '0 0 0 2px #1890ff'
        }} />
      ) : (
        <ClockCircleOutlined style={{ fontSize: '16px', color: '#999' }} />
      ),
      color: isLatest ? '#1890ff' : '#d9d9d9',
      children: (
        <Card 
          size="small" 
          style={{ 
            marginBottom: '8px',
            border: isLatest ? '2px solid #1890ff' : '1px solid #d9d9d9'
          }}
        >
          <Row justify="space-between" align="top">
            <Col span={18}>
              <Space direction="vertical" size="small" style={{ width: '100%' }}>
                <div>
                  <Space>
                    <Text strong>版本 v{version.version}</Text>
                    {isLatest && <Tag color="blue">当前版本</Tag>}
                    <Tag color={getStatusColor(version.status)}>
                      {getStatusText(version.status)}
                    </Tag>
                  </Space>
                </div>
                
                <div>
                  <Text type="secondary">
                    <UserOutlined style={{ marginRight: '4px' }} />
                    {version.createdBy}
                  </Text>
                  <Text type="secondary" style={{ marginLeft: '16px' }}>
                    {formatDate(version.createdAt)}
                  </Text>
                </div>
                
                <div>
                  <Text type="secondary">
                    文件大小: {formatFileSize(version.fileSize)}
                  </Text>
                  <Text type="secondary" style={{ marginLeft: '16px' }}>
                    哈希: <Text code>{version.fileHash.substring(0, 8)}...</Text>
                  </Text>
                </div>
                
                {version.changes && version.changes.length > 0 && (
                  <div>
                    <Text strong>变更内容:</Text>
                    <ul style={{ margin: '4px 0 0 0', paddingLeft: '20px' }}>
                      {version.changes.map((change, i) => (
                        <li key={i}>
                          <Text>{change}</Text>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                
                {version.notes && (
                  <div>
                    <Text strong>备注:</Text>
                    <div style={{ marginTop: '4px' }}>
                      <Text>{version.notes}</Text>
                    </div>
                  </div>
                )}
              </Space>
            </Col>
            
            <Col span={6}>
              <Space direction="vertical" size="small" style={{ width: '100%' }}>
                <Button 
                  size="small" 
                  icon={<EyeOutlined />}
                  onClick={() => handleDownloadVersion(version)}
                >
                  预览
                </Button>
                <Button 
                  size="small" 
                  icon={<DownloadOutlined />}
                  onClick={() => handleDownloadVersion(version)}
                >
                  下载
                </Button>
                {!isLatest && (
                  <Button 
                    size="small" 
                    icon={<RollbackOutlined />}
                    onClick={() => handleVersionRollback(version)}
                  >
                    回滚
                  </Button>
                )}
                {index < versions.length - 1 && (
                  <Button 
                    size="small" 
                    icon={<DiffOutlined />}
                    onClick={() => handleVersionCompare(versions[index + 1], version)}
                  >
                    对比
                  </Button>
                )}
              </Space>
            </Col>
          </Row>
        </Card>
      )
    };
  };

  const renderCompareModal = () => {
    if (!compareData || !compareVersions.from || !compareVersions.to) {
      return null;
    }

    return (
      <Modal
        title="版本对比"
        visible={compareVisible}
        onCancel={() => setCompareVisible(false)}
        footer={[
          <Button key="close" onClick={() => setCompareVisible(false)}>
            关闭
          </Button>
        ]}
        width="80%"
      >
        <Row gutter={24}>
          <Col span={12}>
            <Card 
              title={`版本 v${compareVersions.from.version}`}
              size="small"
            >
              <Descriptions column={1} size="small">
                <Descriptions.Item label="创建时间">
                  {formatDate(compareVersions.from.createdAt)}
                </Descriptions.Item>
                <Descriptions.Item label="文件大小">
                  {formatFileSize(compareVersions.from.fileSize)}
                </Descriptions.Item>
                <Descriptions.Item label="状态">
                  <Tag color={getStatusColor(compareVersions.from.status)}>
                    {getStatusText(compareVersions.from.status)}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="创建人">
                  {compareVersions.from.createdBy}
                </Descriptions.Item>
              </Descriptions>
            </Card>
          </Col>
          
          <Col span={12}>
            <Card 
              title={`版本 v${compareVersions.to.version}`}
              size="small"
            >
              <Descriptions column={1} size="small">
                <Descriptions.Item label="创建时间">
                  {formatDate(compareVersions.to.createdAt)}
                </Descriptions.Item>
                <Descriptions.Item label="文件大小">
                  {formatFileSize(compareVersions.to.fileSize)}
                </Descriptions.Item>
                <Descriptions.Item label="状态">
                  <Tag color={getStatusColor(compareVersions.to.status)}>
                    {getStatusText(compareVersions.to.status)}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="创建人">
                  {compareVersions.to.createdBy}
                </Descriptions.Item>
              </Descriptions>
            </Card>
          </Col>
        </Row>

        {compareData.differences && (
          <Card title="差异对比" style={{ marginTop: '16px' }}>
            <Alert
              message="版本差异"
              description="以下是两个版本之间的主要差异："
              type="info"
              showIcon
              style={{ marginBottom: '16px' }}
            />
            
            {compareData.differences.map((diff: any, index: number) => (
              <div key={index} style={{ marginBottom: '12px' }}>
                <Text strong>{diff.field}:</Text>
                <div style={{ marginLeft: '16px', marginTop: '4px' }}>
                  <div style={{ color: '#ff4d4f' }}>
                    <Text delete>- {diff.oldValue}</Text>
                  </div>
                  <div style={{ color: '#52c41a' }}>
                    <Text>+ {diff.newValue}</Text>
                  </div>
                </div>
              </div>
            ))}
          </Card>
        )}
      </Modal>
    );
  };

  if (loading) {
    return (
      <div style={{ 
        display: 'flex', 
        justifyContent: 'center', 
        alignItems: 'center', 
        height: '300px' 
      }}>
        <Spin size="large" tip="正在加载版本历史..." />
      </div>
    );
  }

  if (versions.length === 0) {
    return (
      <Alert
        message="暂无版本历史"
        description="此文档还没有版本历史记录。"
        type="info"
        showIcon
      />
    );
  }

  return (
    <div>
      <div style={{ marginBottom: '16px' }}>
        <Space>
          <Title level={4} style={{ margin: 0 }}>
            版本历史 ({versions.length} 个版本)
          </Title>
          <Tooltip title="版本历史记录了文档的所有变更，您可以对比、下载或回滚到任意版本">
            <InfoCircleOutlined style={{ color: '#999' }} />
          </Tooltip>
        </Space>
      </div>

      <Timeline
        items={versions.map(renderVersionItem)}
        mode="left"
      />

      {renderCompareModal()}
    </div>
  );
};

export default DocumentVersionHistory;