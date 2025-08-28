import React, { useState, useEffect } from 'react';
import {
  Card,
  Row,
  Col,
  Descriptions,
  Button,
  Tag,
  Space,
  Modal,
  message,
  Spin,
  Timeline,
  Tooltip,
  Avatar,
  Typography,
  Alert,
  Tabs,
  List,
  Badge
} from 'antd';
import {
  DownloadOutlined,
  EyeOutlined,
  EditOutlined,
  DeleteOutlined,
  HistoryOutlined,
  InfoCircleOutlined,
  FileTextOutlined,
  FilePdfOutlined,
  FileImageOutlined,
  FileWordOutlined,
  FileExcelOutlined,
  LinkOutlined,
  LockOutlined,
  UnlockOutlined,
  ShareAltOutlined
} from '@ant-design/icons';
import { useParams, useNavigate } from 'react-router-dom';
import { Document, DocumentStatus, DocumentType, SecurityLevel } from '../../types/document';
import { documentService } from '../../services/document';
import DocumentPreview from '../../components/documents/DocumentPreview';
import DocumentVersionHistory from '../../components/documents/DocumentVersionHistory';
import DocumentMetadata from '../../components/documents/DocumentMetadata';

const { Title, Text, Paragraph } = Typography;
const { TabPane } = Tabs;

/**
 * 文档详情页面
 * 功能：
 * 1. 显示文档详细信息
 * 2. 预览文档内容（PDF、图片、Office文档）
 * 3. 版本历史管理
 * 4. 元数据展示
 * 5. 文档操作（下载、编辑、删除等）
 */
const DocumentDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  
  const [document, setDocument] = useState<Document | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string>('');
  const [activeTab, setActiveTab] = useState('details');

  useEffect(() => {
    if (id) {
      fetchDocumentDetails(id);
    }
  }, [id]);

  const fetchDocumentDetails = async (documentId: string) => {
    try {
      setLoading(true);
      const response = await documentService.getDocumentById(documentId);
      setDocument(response.data.data);
    } catch (error) {
      console.error('获取文档详情失败:', error);
      message.error('获取文档详情失败');
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    if (!document) return;
    
    try {
      const response = await documentService.getDownloadUrl(document.id);
      const url = response.data.data.downloadUrl;
      window.open(url, '_blank');
      message.success('下载开始');
    } catch (error) {
      console.error('下载失败:', error);
      message.error('下载失败');
    }
  };

  const handlePreview = async () => {
    if (!document) return;
    
    try {
      const response = await documentService.getDownloadUrl(document.id);
      setDownloadUrl(response.data.data.downloadUrl);
      setPreviewVisible(true);
    } catch (error) {
      console.error('预览失败:', error);
      message.error('预览失败');
    }
  };

  const handleDelete = () => {
    Modal.confirm({
      title: '确认删除',
      content: '您确定要删除这个文档吗？此操作不可逆。',
      okText: '确认',
      cancelText: '取消',
      okType: 'danger',
      onOk: async () => {
        try {
          await documentService.deleteDocument(document!.id);
          message.success('文档删除成功');
          navigate('/documents');
        } catch (error) {
          console.error('删除失败:', error);
          message.error('删除失败');
        }
      }
    });
  };

  const handleStatusUpdate = async (newStatus: DocumentStatus) => {
    if (!document) return;
    
    try {
      await documentService.updateDocumentStatus(document.id, newStatus);
      setDocument({ ...document, status: newStatus });
      message.success('状态更新成功');
    } catch (error) {
      console.error('状态更新失败:', error);
      message.error('状态更新失败');
    }
  };

  const getFileIcon = (fileName: string) => {
    const extension = fileName.split('.').pop()?.toLowerCase();
    switch (extension) {
      case 'pdf':
        return <FilePdfOutlined style={{ color: '#ff4d4f' }} />;
      case 'doc':
      case 'docx':
        return <FileWordOutlined style={{ color: '#1890ff' }} />;
      case 'xls':
      case 'xlsx':
        return <FileExcelOutlined style={{ color: '#52c41a' }} />;
      case 'jpg':
      case 'jpeg':
      case 'png':
      case 'gif':
        return <FileImageOutlined style={{ color: '#faad14' }} />;
      default:
        return <FileTextOutlined />;
    }
  };

  const getStatusTag = (status: DocumentStatus) => {
    const statusConfig = {
      [DocumentStatus.UPLOADED]: { color: 'blue', text: '已上传' },
      [DocumentStatus.UNDER_REVIEW]: { color: 'orange', text: '审核中' },
      [DocumentStatus.APPROVED]: { color: 'green', text: '已批准' },
      [DocumentStatus.REJECTED]: { color: 'red', text: '已拒绝' },
      [DocumentStatus.NEEDS_REVISION]: { color: 'volcano', text: '需修改' },
      [DocumentStatus.EXPIRED]: { color: 'default', text: '已过期' },
      [DocumentStatus.ARCHIVED]: { color: 'default', text: '已归档' }
    };
    
    return (
      <Tag color={statusConfig[status]?.color}>
        {statusConfig[status]?.text}
      </Tag>
    );
  };

  const getSecurityLevelTag = (level: SecurityLevel) => {
    const levelConfig = {
      [SecurityLevel.PUBLIC]: { color: 'green', text: '公开', icon: <UnlockOutlined /> },
      [SecurityLevel.INTERNAL]: { color: 'blue', text: '内部', icon: <InfoCircleOutlined /> },
      [SecurityLevel.CONFIDENTIAL]: { color: 'orange', text: '机密', icon: <LockOutlined /> },
      [SecurityLevel.RESTRICTED]: { color: 'red', text: '限制', icon: <LockOutlined /> }
    };
    
    return (
      <Tag color={levelConfig[level]?.color} icon={levelConfig[level]?.icon}>
        {levelConfig[level]?.text}
      </Tag>
    );
  };

  const getDocumentTypeTag = (type: DocumentType) => {
    const typeConfig: Record<DocumentType, { color: string; text: string }> = {
      [DocumentType.PASSPORT]: { color: 'blue', text: '护照' },
      [DocumentType.BIRTH_CERTIFICATE]: { color: 'green', text: '出生证明' },
      [DocumentType.EDUCATION]: { color: 'purple', text: '学历证明' },
      [DocumentType.EDUCATION_DIPLOMA]: { color: 'purple', text: '学历证明' },
      [DocumentType.WORK_EXPERIENCE]: { color: 'orange', text: '工作经历' },
      [DocumentType.BANK_STATEMENT]: { color: 'cyan', text: '银行流水' },
      [DocumentType.LANGUAGE_TEST]: { color: 'geekblue', text: '语言成绩' },
      [DocumentType.MEDICAL_EXAM]: { color: 'red', text: '体检报告' },
      [DocumentType.POLICE_CERTIFICATE]: { color: 'volcano', text: '无犯罪证明' },
      [DocumentType.MARRIAGE_CERTIFICATE]: { color: 'magenta', text: '结婚证明' },
      [DocumentType.FINANCIAL_PROOF]: { color: 'cyan', text: '财务证明' },
      [DocumentType.IMMIGRATION_PHOTO]: { color: 'pink', text: '移民照片' },
      [DocumentType.DIVORCE_CERTIFICATE]: { color: 'volcano', text: '离婚证明' },
      [DocumentType.EMPLOYMENT_LETTER]: { color: 'blue', text: '雇佣信' },
      [DocumentType.PROPERTY_OWNERSHIP]: { color: 'green', text: '房产证明' },
      [DocumentType.INSURANCE_DOCUMENT]: { color: 'orange', text: '保险文件' },
      [DocumentType.TRAVEL_HISTORY]: { color: 'purple', text: '旅行记录' },
      [DocumentType.FAMILY_INFORMATION]: { color: 'magenta', text: '家庭信息' },
      [DocumentType.CONTRACT]: { color: 'gold', text: '合同' },
      [DocumentType.FORM]: { color: 'lime', text: '表格' },
      [DocumentType.PHOTO]: { color: 'pink', text: '照片' },
      [DocumentType.RECEIPT]: { color: 'brown', text: '收据' },
      [DocumentType.LETTER]: { color: 'gray', text: '信函' },
      [DocumentType.REPORT]: { color: 'navy', text: '报告' },
      [DocumentType.APPLICATION]: { color: 'teal', text: '申请表' },
      [DocumentType.SUPPORT]: { color: 'olive', text: '支持文档' },
      [DocumentType.OTHER]: { color: 'default', text: '其他' }
    };
    
    return (
      <Tag color={typeConfig[type]?.color || 'default'}>
        {typeConfig[type]?.text || '其他'}
      </Tag>
    );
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

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '400px' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!document) {
    return (
      <Alert
        message="文档不存在"
        description="找不到指定的文档，可能已被删除或您没有访问权限。"
        type="warning"
        showIcon
        action={
          <Button onClick={() => navigate('/documents')}>
            返回文档列表
          </Button>
        }
      />
    );
  }

  return (
    <div style={{ padding: '24px', maxWidth: '1200px', margin: '0 auto' }}>
      {/* 页面头部 */}
      <Row gutter={24} style={{ marginBottom: '24px' }}>
        <Col span={24}>
          <Card>
            <Row justify="space-between" align="middle">
              <Col>
                <Space size="middle">
                  {getFileIcon(document.fileName)}
                  <Title level={3} style={{ margin: 0 }}>
                    {document.fileName}
                  </Title>
                  {getStatusTag(document.status)}
                  {getSecurityLevelTag(document.securityLevel)}
                </Space>
              </Col>
              <Col>
                <Space>
                  <Button icon={<EyeOutlined />} onClick={handlePreview}>
                    预览
                  </Button>
                  <Button icon={<DownloadOutlined />} onClick={handleDownload}>
                    下载
                  </Button>
                  <Button icon={<ShareAltOutlined />}>
                    分享
                  </Button>
                  <Button icon={<EditOutlined />}>
                    编辑
                  </Button>
                  <Button 
                    icon={<DeleteOutlined />} 
                    danger 
                    onClick={handleDelete}
                  >
                    删除
                  </Button>
                </Space>
              </Col>
            </Row>
          </Card>
        </Col>
      </Row>

      {/* 主要内容区域 */}
      <Row gutter={24}>
        <Col span={24}>
          <Card>
            <Tabs activeKey={activeTab} onChange={setActiveTab}>
              {/* 文档详情选项卡 */}
              <TabPane tab="文档详情" key="details">
                <Row gutter={24}>
                  <Col span={16}>
                    <Descriptions 
                      title="基本信息" 
                      bordered 
                      column={2}
                      size="middle"
                    >
                      <Descriptions.Item label="文件名">
                        {document.fileName}
                      </Descriptions.Item>
                      <Descriptions.Item label="文档类型">
                        {getDocumentTypeTag(document.documentType)}
                      </Descriptions.Item>
                      <Descriptions.Item label="文件大小">
                        {formatFileSize(document.fileSize)}
                      </Descriptions.Item>
                      <Descriptions.Item label="MIME类型">
                        {document.mimeType}
                      </Descriptions.Item>
                      <Descriptions.Item label="安全级别">
                        {getSecurityLevelTag(document.securityLevel)}
                      </Descriptions.Item>
                      <Descriptions.Item label="当前状态">
                        {getStatusTag(document.status)}
                      </Descriptions.Item>
                      <Descriptions.Item label="所属案件">
                        <Button 
                          type="link" 
                          onClick={() => navigate(`/cases/${document.caseId}`)}
                        >
                          {document.caseId}
                        </Button>
                      </Descriptions.Item>
                      <Descriptions.Item label="版本号">
                        v{document.version}
                      </Descriptions.Item>
                      <Descriptions.Item label="上传时间">
                        {formatDate(document.createdAt)}
                      </Descriptions.Item>
                      <Descriptions.Item label="更新时间">
                        {formatDate(document.updatedAt)}
                      </Descriptions.Item>
                      <Descriptions.Item label="过期时间">
                        {document.expiresAt ? formatDate(document.expiresAt) : '无'}
                      </Descriptions.Item>
                      <Descriptions.Item label="文件哈希">
                        <Text code copyable>
                          {document.fileHash}
                        </Text>
                      </Descriptions.Item>
                    </Descriptions>
                    
                    {document.notes && (
                      <Card 
                        title="备注信息" 
                        size="small" 
                        style={{ marginTop: '16px' }}
                      >
                        <Paragraph>{document.notes}</Paragraph>
                      </Card>
                    )}
                  </Col>
                  
                  <Col span={8}>
                    <Card title="快速操作" size="small">
                      <Space direction="vertical" style={{ width: '100%' }}>
                        <Button 
                          block 
                          icon={<EyeOutlined />} 
                          onClick={handlePreview}
                        >
                          预览文档
                        </Button>
                        <Button 
                          block 
                          icon={<DownloadOutlined />} 
                          onClick={handleDownload}
                        >
                          下载文档
                        </Button>
                        <Button 
                          block 
                          icon={<LinkOutlined />}
                        >
                          获取分享链接
                        </Button>
                        <Button 
                          block 
                          icon={<HistoryOutlined />} 
                          onClick={() => setActiveTab('versions')}
                        >
                          查看版本历史
                        </Button>
                      </Space>
                    </Card>

                    {/* 状态操作 */}
                    <Card title="状态操作" size="small" style={{ marginTop: '16px' }}>
                      <Space direction="vertical" style={{ width: '100%' }}>
                        {document.status === DocumentStatus.UNDER_REVIEW && (
                          <>
                            <Button 
                              block 
                              type="primary" 
                              onClick={() => handleStatusUpdate(DocumentStatus.APPROVED)}
                            >
                              批准文档
                            </Button>
                            <Button 
                              block 
                              danger 
                              onClick={() => handleStatusUpdate(DocumentStatus.REJECTED)}
                            >
                              拒绝文档
                            </Button>
                            <Button 
                              block 
                              onClick={() => handleStatusUpdate(DocumentStatus.NEEDS_REVISION)}
                            >
                              需要修改
                            </Button>
                          </>
                        )}
                        {document.status !== DocumentStatus.ARCHIVED && (
                          <Button 
                            block 
                            onClick={() => handleStatusUpdate(DocumentStatus.ARCHIVED)}
                          >
                            归档文档
                          </Button>
                        )}
                      </Space>
                    </Card>
                  </Col>
                </Row>
              </TabPane>

              {/* 版本历史选项卡 */}
              <TabPane tab="版本历史" key="versions">
                <DocumentVersionHistory documentId={document.id} />
              </TabPane>

              {/* 元数据选项卡 */}
              <TabPane tab="元数据" key="metadata">
                <DocumentMetadata document={document} />
              </TabPane>

              {/* 预览选项卡 */}
              <TabPane tab="文档预览" key="preview">
                <DocumentPreview 
                  document={document}
                  downloadUrl={downloadUrl}
                />
              </TabPane>
            </Tabs>
          </Card>
        </Col>
      </Row>

      {/* 文档预览模态框 */}
      <Modal
        title="文档预览"
        visible={previewVisible}
        onCancel={() => setPreviewVisible(false)}
        footer={null}
        width="80%"
        style={{ top: 20 }}
        bodyStyle={{ height: '70vh', overflow: 'auto' }}
      >
        <DocumentPreview 
          document={document}
          downloadUrl={downloadUrl}
        />
      </Modal>
    </div>
  );
};

export default DocumentDetail;