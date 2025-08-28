import React, { useState, useEffect } from 'react';
import { 
  Card, 
  Typography, 
  Space, 
  Breadcrumb, 
  Alert,
  Spin,
  message,
  Button,
  Modal,
  Upload
} from 'antd';
import { 
  HomeOutlined, 
  FileOutlined, 
  PlusOutlined,
  DownloadOutlined,
  DeleteOutlined,
  FolderOutlined
} from '@ant-design/icons';
import DocumentTable from '../../components/documents/DocumentTable';
import DocumentFilters from '../../components/documents/DocumentFilters';
import { documentService, DocumentSearchParams } from '../../services/document';
import { Document, DocumentType, DocumentStatus } from '../../types/document';

const { Title } = Typography;

interface DocumentListState {
  documents: Document[];
  loading: boolean;
  total: number;
  page: number;
  totalPages: number;
  selectedRowKeys: string[];
  selectedDocuments: Document[];
}

const DocumentList: React.FC = () => {
  const [state, setState] = useState<DocumentListState>({
    documents: [],
    loading: false,
    total: 0,
    page: 1,
    totalPages: 1,
    selectedRowKeys: [],
    selectedDocuments: []
  });

  const [searchParams, setSearchParams] = useState<DocumentSearchParams>({
    page: 1,
    limit: 10,
    sortBy: 'createdAt',
    sortOrder: 'desc'
  });

  const [batchModalVisible, setBatchModalVisible] = useState(false);

  // Load documents
  const loadDocuments = async (params: DocumentSearchParams = searchParams) => {
    setState(prev => ({ ...prev, loading: true }));
    
    try {
      const result = await documentService.getDocuments(params);
      setState(prev => ({
        ...prev,
        documents: result.documents,
        total: result.total,
        page: result.page,
        totalPages: result.totalPages,
        loading: false
      }));
    } catch (error) {
      message.error('加载文档列表失败');
      setState(prev => ({ ...prev, loading: false }));
      console.error('Failed to load documents:', error);
    }
  };

  // Initial load
  useEffect(() => {
    loadDocuments();
  }, []);

  // Handle search/filter changes
  const handleSearch = (newParams: Partial<DocumentSearchParams>) => {
    const updatedParams = {
      ...searchParams,
      ...newParams,
      page: newParams.page || 1 // Reset to first page for new searches
    };
    setSearchParams(updatedParams);
    loadDocuments(updatedParams);
  };

  // Handle pagination
  const handleTableChange = (pagination: any, filters: any, sorter: any) => {
    const newParams: DocumentSearchParams = {
      ...searchParams,
      page: pagination.current,
      limit: pagination.pageSize,
    };

    if (sorter && sorter.field) {
      newParams.sortBy = sorter.field;
      newParams.sortOrder = sorter.order === 'ascend' ? 'asc' : 'desc';
    }

    setSearchParams(newParams);
    loadDocuments(newParams);
  };

  // Handle row selection
  const handleRowSelection = (selectedRowKeys: React.Key[], selectedRows: Document[]) => {
    setState(prev => ({
      ...prev,
      selectedRowKeys: selectedRowKeys as string[],
      selectedDocuments: selectedRows
    }));
  };

  // Handle single document download
  const handleDownload = async (document: Document) => {
    try {
      const blob = await documentService.downloadDocument(document.id);
      const url = window.URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = url;
      link.download = document.fileName;
      window.document.body.appendChild(link);
      link.click();
      window.URL.revokeObjectURL(url);
      window.document.body.removeChild(link);
      message.success(`文档 "${document.fileName}" 下载成功`);
    } catch (error) {
      message.error(`下载文档 "${document.fileName}" 失败`);
      console.error('Download failed:', error);
    }
  };

  // Handle single document delete
  const handleDelete = async (document: Document) => {
    Modal.confirm({
      title: '确认删除',
      content: `确定要删除文档 "${document.fileName}" 吗？此操作无法撤销。`,
      onOk: async () => {
        try {
          await documentService.deleteDocument(document.id);
          message.success(`文档 "${document.fileName}" 已删除`);
          loadDocuments(); // Refresh the list
        } catch (error) {
          message.error(`删除文档 "${document.fileName}" 失败`);
          console.error('Delete failed:', error);
        }
      }
    });
  };

  // Handle batch download
  const handleBatchDownload = async () => {
    if (state.selectedDocuments.length === 0) {
      message.warning('请选择要下载的文档');
      return;
    }

    try {
      // Download each selected document
      for (const doc of state.selectedDocuments) {
        await handleDownload(doc);
      }
    } catch (error) {
      message.error('批量下载失败');
      console.error('Batch download failed:', error);
    }
  };

  // Handle batch delete
  const handleBatchDelete = () => {
    if (state.selectedDocuments.length === 0) {
      message.warning('请选择要删除的文档');
      return;
    }

    Modal.confirm({
      title: '批量删除确认',
      content: `确定要删除选中的 ${state.selectedDocuments.length} 个文档吗？此操作无法撤销。`,
      onOk: async () => {
        try {
          // Delete each selected document
          for (const doc of state.selectedDocuments) {
            await documentService.deleteDocument(doc.id);
          }
          message.success(`已成功删除 ${state.selectedDocuments.length} 个文档`);
          setState(prev => ({ ...prev, selectedRowKeys: [], selectedDocuments: [] }));
          loadDocuments(); // Refresh the list
        } catch (error) {
          message.error('批量删除失败');
          console.error('Batch delete failed:', error);
        }
      }
    });
  };

  // Handle batch archive
  const handleBatchArchive = () => {
    if (state.selectedDocuments.length === 0) {
      message.warning('请选择要归档的文档');
      return;
    }

    Modal.confirm({
      title: '批量归档确认',
      content: `确定要归档选中的 ${state.selectedDocuments.length} 个文档吗？`,
      onOk: async () => {
        try {
          // Archive each selected document
          for (const doc of state.selectedDocuments) {
            await documentService.archiveDocument(doc.id);
          }
          message.success(`已成功归档 ${state.selectedDocuments.length} 个文档`);
          setState(prev => ({ ...prev, selectedRowKeys: [], selectedDocuments: [] }));
          loadDocuments(); // Refresh the list
        } catch (error) {
          message.error('批量归档失败');
          console.error('Batch archive failed:', error);
        }
      }
    });
  };

  // Handle refresh
  const handleRefresh = () => {
    loadDocuments();
    message.success('文档列表已刷新');
  };

  return (
    <div style={{ padding: 24, minHeight: '100vh', backgroundColor: '#f5f5f5' }}>
      {/* Breadcrumb */}
      <Breadcrumb style={{ marginBottom: 24 }}>
        <Breadcrumb.Item href="/">
          <HomeOutlined />
        </Breadcrumb.Item>
        <Breadcrumb.Item href="/cases">
          Cases
        </Breadcrumb.Item>
        <Breadcrumb.Item>
          <FileOutlined />
          Documents
        </Breadcrumb.Item>
        <Breadcrumb.Item>List</Breadcrumb.Item>
      </Breadcrumb>

      {/* Page Header */}
      <Card style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <Title level={2} style={{ margin: 0 }}>文档管理</Title>
            <div style={{ color: '#666', marginTop: 8 }}>
              总共 {state.total} 个文档，当前第 {state.page} 页，共 {state.totalPages} 页
            </div>
          </div>
          <Space>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => window.location.href = '/documents/upload'}
            >
              上传文档
            </Button>
            <Button
              icon={<DownloadOutlined />}
              disabled={state.selectedDocuments.length === 0}
              onClick={handleBatchDownload}
            >
              批量下载 ({state.selectedDocuments.length})
            </Button>
            <Button
              icon={<FolderOutlined />}
              disabled={state.selectedDocuments.length === 0}
              onClick={handleBatchArchive}
            >
              批量归档
            </Button>
            <Button
              danger
              icon={<DeleteOutlined />}
              disabled={state.selectedDocuments.length === 0}
              onClick={handleBatchDelete}
            >
              批量删除
            </Button>
          </Space>
        </div>
      </Card>

      {/* Selection Alert */}
      {state.selectedDocuments.length > 0 && (
        <Alert
          type="info"
          message={`已选择 ${state.selectedDocuments.length} 个文档`}
          action={
            <Button 
              size="small" 
              onClick={() => setState(prev => ({ ...prev, selectedRowKeys: [], selectedDocuments: [] }))}
            >
              清除选择
            </Button>
          }
          style={{ marginBottom: 16 }}
          showIcon
        />
      )}

      {/* Filters */}
      <Card style={{ marginBottom: 24 }}>
        <DocumentFilters
          onSearch={handleSearch}
          onRefresh={handleRefresh}
          loading={state.loading}
        />
      </Card>

      {/* Document Table */}
      <Card>
        <Spin spinning={state.loading}>
          <DocumentTable
            documents={state.documents}
            loading={state.loading}
            pagination={{
              current: state.page,
              pageSize: searchParams.limit || 10,
              total: state.total,
              showTotal: (total, range) => `第 ${range[0]}-${range[1]} 条，共 ${total} 条`,
              showSizeChanger: true,
              showQuickJumper: true,
              pageSizeOptions: ['10', '20', '50', '100'],
            }}
            rowSelection={{
              selectedRowKeys: state.selectedRowKeys,
              onChange: handleRowSelection,
              getCheckboxProps: (record: Document) => ({
                disabled: false,
                name: record.id,
              }),
            }}
            onChange={handleTableChange}
            onDownload={handleDownload}
            onDelete={handleDelete}
            onRefresh={handleRefresh}
          />
        </Spin>
      </Card>

      {/* Development Notes */}
      {process.env.NODE_ENV === 'development' && (
        <Card 
          title="开发说明" 
          style={{ marginTop: 24, backgroundColor: '#fff7e6', borderColor: '#ffc069' }}
          size="small"
        >
          <Space direction="vertical" size="small">
            <div>
              <strong>API端点:</strong> <code>GET /api/v1/documents</code>
            </div>
            <div>
              <strong>功能特性:</strong> 
              表格展示、高级筛选、批量操作、文档搜索、排序、分页
            </div>
            <div>
              <strong>支持操作:</strong> 
              下载、删除、归档、查看详情、版本历史
            </div>
            <div>
              <strong>批量功能:</strong> 
              批量下载、批量删除、批量归档
            </div>
            <div>
              <strong>筛选选项:</strong> 
              文档类型、状态、案件ID、上传时间范围、文件大小
            </div>
          </Space>
        </Card>
      )}
    </div>
  );
};

export default DocumentList;