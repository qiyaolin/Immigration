import React from 'react';
import { 
  Table, 
  Tag, 
  Space, 
  Button, 
  Dropdown, 
  Tooltip,
  Typography,
  Image
} from 'antd';
import { useNavigate } from 'react-router-dom';
import { 
  DownloadOutlined,
  DeleteOutlined,
  EyeOutlined,
  MoreOutlined,
  FileOutlined,
  FilePdfOutlined,
  FileWordOutlined,
  FileImageOutlined,
  FileExcelOutlined,
  HistoryOutlined,
  InboxOutlined
} from '@ant-design/icons';
import { Document, DocumentType, DocumentStatus, SUPPORTED_FILE_TYPES } from '../../types/document';
import { ColumnsType, TableProps } from 'antd/es/table';
import { MenuProps } from 'antd';

const { Text } = Typography;

interface DocumentTableProps extends Omit<TableProps<Document>, 'columns'> {
  documents: Document[];
  onDownload?: (document: Document) => void;
  onDelete?: (document: Document) => void;
  onView?: (document: Document) => void;
  onVersionHistory?: (document: Document) => void;
  onArchive?: (document: Document) => void;
  onRefresh?: () => void;
}

// Status badge component
const StatusBadge: React.FC<{ status: DocumentStatus }> = ({ status }) => {
  const statusConfig = {
    [DocumentStatus.UPLOADED]: { color: 'blue', text: '已上传' },
    [DocumentStatus.UNDER_REVIEW]: { color: 'orange', text: '审核中' },
    [DocumentStatus.APPROVED]: { color: 'green', text: '已批准' },
    [DocumentStatus.REJECTED]: { color: 'red', text: '已拒绝' },
    [DocumentStatus.NEEDS_REVISION]: { color: 'volcano', text: '需修改' },
    [DocumentStatus.EXPIRED]: { color: 'default', text: '已过期' },
    [DocumentStatus.ARCHIVED]: { color: 'purple', text: '已归档' },
  };

  const config = statusConfig[status];
  return <Tag color={config.color}>{config.text}</Tag>;
};

// Document type badge component
const DocumentTypeBadge: React.FC<{ type: DocumentType }> = ({ type }) => {
  const typeConfig: Record<DocumentType, { color: string; text: string }> = {
    [DocumentType.PASSPORT]: { color: 'red', text: '护照' },
    [DocumentType.BIRTH_CERTIFICATE]: { color: 'blue', text: '出生证明' },
    [DocumentType.EDUCATION]: { color: 'green', text: '学历证明' },
    [DocumentType.EDUCATION_DIPLOMA]: { color: 'green', text: '学历证明' },
    [DocumentType.WORK_EXPERIENCE]: { color: 'orange', text: '工作经历' },
    [DocumentType.LANGUAGE_TEST]: { color: 'purple', text: '语言考试' },
    [DocumentType.MEDICAL_EXAM]: { color: 'cyan', text: '体检报告' },
    [DocumentType.POLICE_CERTIFICATE]: { color: 'geekblue', text: '无犯罪记录' },
    [DocumentType.FINANCIAL_PROOF]: { color: 'gold', text: '财务证明' },
    [DocumentType.IMMIGRATION_PHOTO]: { color: 'lime', text: '移民照片' },
    [DocumentType.MARRIAGE_CERTIFICATE]: { color: 'magenta', text: '结婚证明' },
    [DocumentType.DIVORCE_CERTIFICATE]: { color: 'volcano', text: '离婚证明' },
    [DocumentType.EMPLOYMENT_LETTER]: { color: 'blue', text: '雇主信' },
    [DocumentType.BANK_STATEMENT]: { color: 'green', text: '银行流水' },
    [DocumentType.PROPERTY_OWNERSHIP]: { color: 'orange', text: '房产证明' },
    [DocumentType.INSURANCE_DOCUMENT]: { color: 'cyan', text: '保险文件' },
    [DocumentType.TRAVEL_HISTORY]: { color: 'purple', text: '旅行历史' },
    [DocumentType.FAMILY_INFORMATION]: { color: 'geekblue', text: '家庭信息' },
    [DocumentType.CONTRACT]: { color: 'gold', text: '合同' },
    [DocumentType.FORM]: { color: 'lime', text: '表格' },
    [DocumentType.PHOTO]: { color: 'pink', text: '照片' },
    [DocumentType.RECEIPT]: { color: 'brown', text: '收据' },
    [DocumentType.LETTER]: { color: 'gray', text: '信函' },
    [DocumentType.REPORT]: { color: 'navy', text: '报告' },
    [DocumentType.APPLICATION]: { color: 'teal', text: '申请表' },
    [DocumentType.SUPPORT]: { color: 'olive', text: '支持文档' },
    [DocumentType.OTHER]: { color: 'default', text: '其他' },
  };

  const config = typeConfig[type] || typeConfig[DocumentType.OTHER];
  return <Tag color={config.color}>{config.text}</Tag>;
};

// File icon component
const FileIcon: React.FC<{ mimeType: string; fileName: string }> = ({ mimeType, fileName }) => {
  const getFileIcon = () => {
    if (mimeType.includes('pdf')) {
      return <FilePdfOutlined style={{ color: '#d73027', fontSize: 18 }} />;
    }
    if (mimeType.includes('word') || fileName.includes('.doc')) {
      return <FileWordOutlined style={{ color: '#2b6cb8', fontSize: 18 }} />;
    }
    if (mimeType.includes('image')) {
      return <FileImageOutlined style={{ color: '#52c41a', fontSize: 18 }} />;
    }
    if (mimeType.includes('excel') || mimeType.includes('spreadsheet')) {
      return <FileExcelOutlined style={{ color: '#217346', fontSize: 18 }} />;
    }
    return <FileOutlined style={{ color: '#666', fontSize: 18 }} />;
  };

  return getFileIcon();
};

// Format file size
const formatFileSize = (bytes: number): string => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

const DocumentTable: React.FC<DocumentTableProps> = ({
  documents,
  onDownload,
  onDelete,
  onView,
  onVersionHistory,
  onArchive,
  onRefresh,
  ...tableProps
}) => {
  const navigate = useNavigate();
  
  // Generate action menu for each document
  const getActionMenu = (document: Document): MenuProps => ({
    items: [
      {
        key: 'view',
        icon: <EyeOutlined />,
        label: '查看详情',
        onClick: () => navigate(`/documents/${document.id}`),
      },
      {
        key: 'download',
        icon: <DownloadOutlined />,
        label: '下载文件',
        onClick: () => onDownload?.(document),
      },
      {
        key: 'versions',
        icon: <HistoryOutlined />,
        label: '版本历史',
        onClick: () => onVersionHistory?.(document),
        disabled: document.version <= 1,
      },
      {
        type: 'divider',
      },
      {
        key: 'archive',
        icon: <InboxOutlined />,
        label: '归档文档',
        onClick: () => onArchive?.(document),
        disabled: document.status === DocumentStatus.ARCHIVED,
      },
      {
        key: 'delete',
        icon: <DeleteOutlined />,
        label: '删除文档',
        onClick: () => onDelete?.(document),
        danger: true,
      },
    ],
  });

  const columns: ColumnsType<Document> = [
    {
      title: '文件信息',
      dataIndex: 'fileName',
      key: 'fileName',
      width: 300,
      render: (fileName: string, record: Document) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <FileIcon mimeType={record.mimeType} fileName={fileName} />
          <div>
            <div style={{ fontWeight: 500, marginBottom: 4 }}>
              <Tooltip title={`点击查看详情: ${fileName}`}>
                <Button 
                  type="link" 
                  style={{ 
                    padding: 0, 
                    height: 'auto', 
                    fontWeight: 500,
                    maxWidth: 200,
                    textAlign: 'left',
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    textOverflow: 'ellipsis'
                  }}
                  onClick={() => navigate(`/documents/${record.id}`)}
                >
                  {fileName}
                </Button>
              </Tooltip>
            </div>
            <div style={{ color: '#666', fontSize: 12 }}>
              {formatFileSize(record.fileSize)} • v{record.version}
            </div>
          </div>
        </div>
      ),
      sorter: true,
    },
    {
      title: '文档类型',
      dataIndex: 'documentType',
      key: 'documentType',
      width: 120,
      render: (type: DocumentType) => <DocumentTypeBadge type={type} />,
      filters: Object.values(DocumentType).map(type => ({
        text: type,
        value: type,
      })),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (status: DocumentStatus) => <StatusBadge status={status} />,
      filters: Object.values(DocumentStatus).map(status => ({
        text: status,
        value: status,
      })),
    },
    {
      title: '安全级别',
      dataIndex: 'securityLevel',
      key: 'securityLevel',
      width: 100,
      render: (level: string) => {
        const levelConfig = {
          public: { color: 'green', text: '公开' },
          internal: { color: 'blue', text: '内部' },
          confidential: { color: 'orange', text: '机密' },
          restricted: { color: 'red', text: '限制' },
        };
        const config = levelConfig[level as keyof typeof levelConfig] || { color: 'default', text: level };
        return <Tag color={config.color}>{config.text}</Tag>;
      },
    },
    {
      title: '案件ID',
      dataIndex: 'caseId',
      key: 'caseId',
      width: 120,
      render: (caseId: string) => (
        <Tooltip title={caseId}>
          <Text code ellipsis style={{ maxWidth: 100 }}>
            {caseId.slice(-8)}
          </Text>
        </Tooltip>
      ),
    },
    {
      title: '上传时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 120,
      render: (date: string) => {
        const dateObj = new Date(date);
        return (
          <div>
            <div>{dateObj.toLocaleDateString()}</div>
            <div style={{ color: '#666', fontSize: 12 }}>
              {dateObj.toLocaleTimeString()}
            </div>
          </div>
        );
      },
      sorter: true,
    },
    {
      title: '过期时间',
      dataIndex: 'expiresAt',
      key: 'expiresAt',
      width: 120,
      render: (date: string | null) => {
        if (!date) return <Text type="secondary">无期限</Text>;
        
        const dateObj = new Date(date);
        const now = new Date();
        const isExpired = dateObj < now;
        
        return (
          <div>
            <div style={{ color: isExpired ? '#ff4d4f' : undefined }}>
              {dateObj.toLocaleDateString()}
            </div>
            {isExpired && (
              <div style={{ color: '#ff4d4f', fontSize: 12 }}>
                已过期
              </div>
            )}
          </div>
        );
      },
      sorter: true,
    },
    {
      title: '操作',
      key: 'actions',
      width: 120,
      fixed: 'right',
      render: (_, record: Document) => (
        <Space>
          <Tooltip title="下载">
            <Button
              type="text"
              icon={<DownloadOutlined />}
              size="small"
              onClick={() => onDownload?.(record)}
            />
          </Tooltip>
          <Tooltip title="查看详情">
            <Button
              type="text"
              icon={<EyeOutlined />}
              size="small"
              onClick={() => onView?.(record)}
            />
          </Tooltip>
          <Dropdown
            menu={getActionMenu(record)}
            trigger={['click']}
            placement="bottomRight"
          >
            <Button
              type="text"
              icon={<MoreOutlined />}
              size="small"
            />
          </Dropdown>
        </Space>
      ),
    },
  ];

  return (
    <Table<Document>
      {...tableProps}
      columns={columns}
      dataSource={documents}
      rowKey="id"
      scroll={{ x: 1200 }}
      size="middle"
      showSorterTooltip={false}
      locale={{
        emptyText: '暂无文档数据',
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
  );
};

export default DocumentTable;