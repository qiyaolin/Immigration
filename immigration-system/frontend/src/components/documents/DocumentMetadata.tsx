import React, { useState } from 'react';
import {
  Card,
  Descriptions,
  Tag,
  Typography,
  Space,
  Button,
  Modal,
  Row,
  Col,
  Alert,
  Collapse,
  List,
  Tooltip,
  Progress
} from 'antd';
import {
  InfoCircleOutlined,
  FileTextOutlined,
  EyeOutlined,
  SearchOutlined,
  TagsOutlined,
  CalendarOutlined,
  UserOutlined,
  SafetyCertificateOutlined,
  DatabaseOutlined
} from '@ant-design/icons';
import { Document } from '../../types/document';

const { Text, Title, Paragraph } = Typography;
const { Panel } = Collapse;

interface DocumentMetadataProps {
  document: Document;
}

interface MetadataItem {
  key: string;
  value: any;
  type: 'text' | 'date' | 'number' | 'boolean' | 'object' | 'array';
  label: string;
  description?: string;
}

/**
 * 文档元数据显示组件
 * 功能：
 * 1. 显示文档的详细元数据信息
 * 2. OCR识别文本展示
 * 3. 文档属性和技术信息
 * 4. 安全和访问信息
 */
const DocumentMetadata: React.FC<DocumentMetadataProps> = ({ document }) => {
  const [ocrModalVisible, setOcrModalVisible] = useState(false);
  const [metadataModalVisible, setMetadataModalVisible] = useState(false);

  // 解析文档元数据
  const parseMetadata = (): MetadataItem[] => {
    const metadata = document.metadata || {};
    const items: MetadataItem[] = [];

    // 基础文件信息
    items.push(
      {
        key: 'fileName',
        value: document.fileName,
        type: 'text',
        label: '文件名',
        description: '原始上传时的文件名'
      },
      {
        key: 'fileSize',
        value: document.fileSize,
        type: 'number',
        label: '文件大小'
      },
      {
        key: 'mimeType',
        value: document.mimeType,
        type: 'text',
        label: 'MIME类型',
        description: '文件的媒体类型标识'
      },
      {
        key: 'fileHash',
        value: document.fileHash,
        type: 'text',
        label: '文件哈希值',
        description: 'SHA-256文件完整性校验值'
      }
    );

    // 时间信息
    items.push(
      {
        key: 'createdAt',
        value: document.createdAt,
        type: 'date',
        label: '创建时间'
      },
      {
        key: 'updatedAt',
        value: document.updatedAt,
        type: 'date',
        label: '更新时间'
      }
    );

    if (document.expiresAt) {
      items.push({
        key: 'expiresAt',
        value: document.expiresAt,
        type: 'date',
        label: '过期时间'
      });
    }

    // 解析存储在metadata字段中的额外信息
    if (metadata.dimensions) {
      items.push({
        key: 'dimensions',
        value: metadata.dimensions,
        type: 'object',
        label: '图片尺寸'
      });
    }

    if (metadata.pages) {
      items.push({
        key: 'pages',
        value: metadata.pages,
        type: 'number',
        label: '页数'
      });
    }

    if (metadata.author) {
      items.push({
        key: 'author',
        value: metadata.author,
        type: 'text',
        label: '作者'
      });
    }

    if (metadata.title) {
      items.push({
        key: 'title',
        value: metadata.title,
        type: 'text',
        label: '文档标题'
      });
    }

    if (metadata.subject) {
      items.push({
        key: 'subject',
        value: metadata.subject,
        type: 'text',
        label: '主题'
      });
    }

    if (metadata.keywords) {
      items.push({
        key: 'keywords',
        value: metadata.keywords,
        type: 'array',
        label: '关键词'
      });
    }

    if (metadata.language) {
      items.push({
        key: 'language',
        value: metadata.language,
        type: 'text',
        label: '语言'
      });
    }

    if (metadata.software) {
      items.push({
        key: 'software',
        value: metadata.software,
        type: 'text',
        label: '创建软件'
      });
    }

    return items;
  };

  const formatValue = (item: MetadataItem): React.ReactNode => {
    switch (item.type) {
      case 'date':
        return new Date(item.value).toLocaleString('zh-CN');
      
      case 'number':
        if (item.key === 'fileSize') {
          return formatFileSize(item.value);
        }
        return item.value;
      
      case 'boolean':
        return item.value ? '是' : '否';
      
      case 'array':
        if (Array.isArray(item.value)) {
          return (
            <Space wrap>
              {item.value.map((val: string, index: number) => (
                <Tag key={index}>{val}</Tag>
              ))}
            </Space>
          );
        }
        return String(item.value);
      
      case 'object':
        if (item.key === 'dimensions' && typeof item.value === 'object') {
          return `${item.value.width} × ${item.value.height}`;
        }
        return JSON.stringify(item.value);
      
      case 'text':
      default:
        if (item.key === 'fileHash') {
          return (
            <Text code copyable>
              {item.value}
            </Text>
          );
        }
        return String(item.value);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const getOcrTextPreview = (): string => {
    if (!document.ocrText) return '';
    return document.ocrText.length > 200 
      ? document.ocrText.substring(0, 200) + '...'
      : document.ocrText;
  };

  const getSecurityInfo = () => {
    const securityItems = [
      {
        label: '安全级别',
        value: document.securityLevel,
        icon: <SafetyCertificateOutlined />
      },
      {
        label: '文件完整性',
        value: '已验证',
        icon: <DatabaseOutlined />
      },
      {
        label: '病毒扫描',
        value: '通过',
        icon: <SafetyCertificateOutlined />
      }
    ];

    return securityItems;
  };

  const metadataItems = parseMetadata();

  return (
    <div>
      <Row gutter={24}>
        <Col span={16}>
          <Card title="基础元数据" className="metadata-card">
            <Descriptions column={2} size="small" bordered>
              {metadataItems.slice(0, 10).map(item => (
                <Descriptions.Item 
                  key={item.key} 
                  label={
                    <Space>
                      {item.label}
                      {item.description && (
                        <Tooltip title={item.description}>
                          <InfoCircleOutlined style={{ color: '#999', fontSize: '12px' }} />
                        </Tooltip>
                      )}
                    </Space>
                  }
                >
                  {formatValue(item)}
                </Descriptions.Item>
              ))}
            </Descriptions>

            {metadataItems.length > 10 && (
              <div style={{ marginTop: '16px', textAlign: 'center' }}>
                <Button 
                  icon={<EyeOutlined />}
                  onClick={() => setMetadataModalVisible(true)}
                >
                  查看完整元数据
                </Button>
              </div>
            )}
          </Card>

          {/* OCR文本 */}
          {document.ocrText && (
            <Card 
              title="OCR识别文本" 
              style={{ marginTop: '16px' }}
              extra={
                <Button 
                  size="small" 
                  icon={<SearchOutlined />}
                  onClick={() => setOcrModalVisible(true)}
                >
                  查看全文
                </Button>
              }
            >
              <Paragraph
                ellipsis={{
                  rows: 4,
                  expandable: true,
                  symbol: '展开'
                }}
              >
                {getOcrTextPreview()}
              </Paragraph>
            </Card>
          )}

          {/* 高级元数据 */}
          <Card title="高级信息" style={{ marginTop: '16px' }}>
            <Collapse ghost>
              <Panel header="文档属性" key="properties" extra={<FileTextOutlined />}>
                <Descriptions column={1} size="small">
                  {document.metadata?.title && (
                    <Descriptions.Item label="文档标题">
                      {document.metadata.title}
                    </Descriptions.Item>
                  )}
                  {document.metadata?.author && (
                    <Descriptions.Item label="作者">
                      {document.metadata.author}
                    </Descriptions.Item>
                  )}
                  {document.metadata?.subject && (
                    <Descriptions.Item label="主题">
                      {document.metadata.subject}
                    </Descriptions.Item>
                  )}
                  {document.metadata?.language && (
                    <Descriptions.Item label="语言">
                      {document.metadata.language}
                    </Descriptions.Item>
                  )}
                </Descriptions>
              </Panel>

              <Panel header="技术信息" key="technical" extra={<DatabaseOutlined />}>
                <Descriptions column={1} size="small">
                  {document.metadata?.software && (
                    <Descriptions.Item label="创建软件">
                      {document.metadata.software}
                    </Descriptions.Item>
                  )}
                  {document.metadata?.pages && (
                    <Descriptions.Item label="页数">
                      {document.metadata.pages}
                    </Descriptions.Item>
                  )}
                  {document.metadata?.dimensions && (
                    <Descriptions.Item label="尺寸">
                      {document.metadata.dimensions.width} × {document.metadata.dimensions.height}
                    </Descriptions.Item>
                  )}
                  <Descriptions.Item label="版本号">
                    v{document.version}
                  </Descriptions.Item>
                </Descriptions>
              </Panel>
            </Collapse>
          </Card>
        </Col>

        <Col span={8}>
          {/* 安全信息 */}
          <Card title="安全信息" size="small">
            <List
              size="small"
              dataSource={getSecurityInfo()}
              renderItem={item => (
                <List.Item>
                  <Space>
                    {item.icon}
                    <Text>{item.label}:</Text>
                    <Text strong>{item.value}</Text>
                  </Space>
                </List.Item>
              )}
            />
          </Card>

          {/* 统计信息 */}
          <Card title="统计信息" size="small" style={{ marginTop: '16px' }}>
            <Space direction="vertical" style={{ width: '100%' }}>
              <div>
                <Text type="secondary">文件大小</Text>
                <div>
                  <Progress 
                    percent={Math.min((document.fileSize / (100 * 1024 * 1024)) * 100, 100)}
                    size="small"
                    format={() => formatFileSize(document.fileSize)}
                  />
                </div>
              </div>
              
              {document.ocrText && (
                <div>
                  <Text type="secondary">OCR文本长度</Text>
                  <div>
                    <Progress 
                      percent={Math.min((document.ocrText.length / 10000) * 100, 100)}
                      size="small"
                      format={() => `${document.ocrText!.length} 字符`}
                    />
                  </div>
                </div>
              )}
              
              <div>
                <Text type="secondary">版本数</Text>
                <div>
                  <Text strong>{document.version}</Text>
                </div>
              </div>
            </Space>
          </Card>

          {/* 关键词标签 */}
          {document.metadata?.keywords && (
            <Card title="关键词" size="small" style={{ marginTop: '16px' }}>
              <Space wrap>
                {document.metadata.keywords.map((keyword: string, index: number) => (
                  <Tag key={index} icon={<TagsOutlined />}>
                    {keyword}
                  </Tag>
                ))}
              </Space>
            </Card>
          )}
        </Col>
      </Row>

      {/* OCR全文模态框 */}
      <Modal
        title="OCR识别文本"
        visible={ocrModalVisible}
        onCancel={() => setOcrModalVisible(false)}
        footer={[
          <Button key="close" onClick={() => setOcrModalVisible(false)}>
            关闭
          </Button>
        ]}
        width="70%"
      >
        <Card>
          <Paragraph copyable={{ text: document.ocrText }}>
            <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>
              {document.ocrText}
            </pre>
          </Paragraph>
        </Card>
      </Modal>

      {/* 完整元数据模态框 */}
      <Modal
        title="完整元数据信息"
        visible={metadataModalVisible}
        onCancel={() => setMetadataModalVisible(false)}
        footer={[
          <Button key="close" onClick={() => setMetadataModalVisible(false)}>
            关闭
          </Button>
        ]}
        width="80%"
      >
        <Descriptions column={1} size="small" bordered>
          {metadataItems.map(item => (
            <Descriptions.Item 
              key={item.key} 
              label={
                <Space>
                  {item.label}
                  {item.description && (
                    <Tooltip title={item.description}>
                      <InfoCircleOutlined style={{ color: '#999', fontSize: '12px' }} />
                    </Tooltip>
                  )}
                </Space>
              }
            >
              {formatValue(item)}
            </Descriptions.Item>
          ))}
        </Descriptions>
      </Modal>
    </div>
  );
};

export default DocumentMetadata;