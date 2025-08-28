import React, { useState, useCallback, useRef } from 'react';
import { 
  Upload, 
  Button, 
  Select, 
  Form, 
  Card, 
  Space, 
  Alert, 
  Collapse,
  Row,
  Col,
  Typography,
  Divider,
  Progress,
  Empty
} from 'antd';
import { 
  InboxOutlined, 
  UploadOutlined, 
  DeleteOutlined, 
  PlusOutlined,
  FileOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined
} from '@ant-design/icons';
// Using native HTML5 drag and drop instead of react-dnd for better compatibility
import { 
  DocumentType, 
  SecurityLevel, 
  FileUploadRequest,
  SUPPORTED_FILE_TYPES,
  UploadStatus
} from '../../types/document';
import { useFileUpload } from '../../hooks/useFileUpload';
import FilePreview from './FilePreview';

const { Title, Text } = Typography;
const { Panel } = Collapse;
const { Dragger } = Upload;

interface DocumentUploaderProps {
  caseId: string;
  onUploadComplete?: (documents: any[]) => void;
  maxFiles?: number;
  className?: string;
}

interface QueuedFile {
  id: string;
  file: File;
  documentType: DocumentType;
  securityLevel: SecurityLevel;
  metadata?: any;
}

const DocumentUploader: React.FC<DocumentUploaderProps> = ({
  caseId,
  onUploadComplete,
  maxFiles = 10,
  className
}) => {
  const [form] = Form.useForm();
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [defaultDocumentType, setDefaultDocumentType] = useState<DocumentType>(DocumentType.OTHER);
  const [defaultSecurityLevel, setDefaultSecurityLevel] = useState<SecurityLevel>(SecurityLevel.CONFIDENTIAL);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    uploading,
    progress,
    uploadedFiles,
    errors,
    uploadFiles,
    cancelUpload,
    clearProgress,
    validateFile,
    getFileType,
    formatFileSize
  } = useFileUpload({
    caseId,
    onSuccess: (document) => {
      console.log('Upload successful:', document);
    },
    onError: (error) => {
      console.error('Upload error:', error);
    },
    maxConcurrentUploads: 3
  });

  // Handle files dropped via drag and drop
  const handleFilesDrop = useCallback((files: File[]) => {
    const validFiles: File[] = [];
    const invalidFiles: { file: File; error: string }[] = [];

    files.forEach(file => {
      const error = validateFile(file);
      if (error) {
        invalidFiles.push({ file, error });
      } else if (queuedFiles.length + validFiles.length < maxFiles) {
        validFiles.push(file);
      }
    });

    // Add valid files to queue
    if (validFiles.length > 0) {
      const newQueuedFiles = validFiles.map(file => ({
        id: `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        file,
        documentType: defaultDocumentType,
        securityLevel: defaultSecurityLevel
      }));
      
      setQueuedFiles(prev => [...prev, ...newQueuedFiles]);
    }

    // Show validation errors
    if (invalidFiles.length > 0) {
      invalidFiles.forEach(({ file, error }) => {
        console.error(`File ${file.name}: ${error}`);
      });
    }

    setIsDragOver(false);
  }, [validateFile, queuedFiles.length, maxFiles, defaultDocumentType, defaultSecurityLevel]);

  // Native HTML5 drag and drop handlers
  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Only set dragOver to false if we're leaving the drop zone entirely
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragOver(false);
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    
    const files = Array.from(e.dataTransfer.files);
    handleFilesDrop(files);
  }, [handleFilesDrop]);

  // Handle file input change
  const handleFileInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    handleFilesDrop(files);
    
    // Clear the input so the same file can be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [handleFilesDrop]);

  // Remove file from queue
  const removeFile = useCallback((fileId: string) => {
    setQueuedFiles(prev => prev.filter(f => f.id !== fileId));
  }, []);

  // Update file settings
  const updateFileSettings = useCallback((fileId: string, updates: Partial<QueuedFile>) => {
    setQueuedFiles(prev => prev.map(file => 
      file.id === fileId ? { ...file, ...updates } : file
    ));
  }, []);

  // Start upload process
  const handleStartUpload = useCallback(async () => {
    if (queuedFiles.length === 0) return;

    const uploadRequests: FileUploadRequest[] = queuedFiles.map(queuedFile => ({
      file: queuedFile.file,
      caseId,
      documentType: queuedFile.documentType,
      securityLevel: queuedFile.securityLevel,
      metadata: queuedFile.metadata
    }));

    const results = await uploadFiles(uploadRequests);
    const successfulUploads = results.filter(result => result !== null);
    
    if (successfulUploads.length > 0) {
      onUploadComplete?.(successfulUploads);
      setQueuedFiles([]); // Clear queue after successful upload
    }
  }, [queuedFiles, caseId, uploadFiles, onUploadComplete]);

  // Get upload statistics
  const getUploadStats = () => {
    const total = Object.keys(progress).length;
    const completed = Object.values(progress).filter(p => p.status === UploadStatus.COMPLETED).length;
    const failed = Object.values(progress).filter(p => p.status === UploadStatus.FAILED).length;
    const inProgress = Object.values(progress).filter(p => 
      p.status === UploadStatus.UPLOADING || p.status === UploadStatus.PROCESSING
    ).length;
    
    return { total, completed, failed, inProgress };
  };

  const stats = getUploadStats();
  const hasActiveUploads = stats.inProgress > 0;

  return (
    <div className={className}>
      <Card>
        <Title level={4}>
          <FileOutlined /> Document Upload
        </Title>
        
        {/* Upload Statistics */}
        {Object.keys(progress).length > 0 && (
          <Alert
            type="info"
            showIcon
            message={
              <Space>
                <span>Upload Progress:</span>
                <span>{stats.completed} completed</span>
                {stats.failed > 0 && <span style={{ color: '#ff4d4f' }}>{stats.failed} failed</span>}
                {stats.inProgress > 0 && <span>{stats.inProgress} in progress</span>}
              </Space>
            }
            style={{ marginBottom: 16 }}
          />
        )}

        {/* Default Settings */}
        <Row gutter={16} style={{ marginBottom: 16 }}>
          <Col span={12}>
            <Form.Item label="Default Document Type">
              <Select
                value={defaultDocumentType}
                onChange={setDefaultDocumentType}
                options={Object.values(DocumentType).map(type => ({
                  label: type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
                  value: type
                }))}
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item label="Default Security Level">
              <Select
                value={defaultSecurityLevel}
                onChange={setDefaultSecurityLevel}
                options={Object.values(SecurityLevel).map(level => ({
                  label: level.charAt(0).toUpperCase() + level.slice(1),
                  value: level
                }))}
              />
            </Form.Item>
          </Col>
        </Row>

        {/* Drop Zone */}
        <div 
          style={{
            border: `2px dashed ${isDragOver ? '#52c41a' : '#d9d9d9'}`,
            borderRadius: 8,
            padding: 20,
            textAlign: 'center',
            backgroundColor: isDragOver ? '#f6ffed' : '#fafafa',
            transition: 'all 0.3s',
            minHeight: 120,
            position: 'relative'
          }}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        >
          <Space direction="vertical" size="middle">
            <InboxOutlined 
              style={{ 
                fontSize: 48, 
                color: isDragOver ? '#52c41a' : '#d9d9d9',
                transition: 'color 0.3s'
              }} 
            />
            <div>
              <Text strong style={{ fontSize: 16 }}>
                {isDragOver ? 'Drop files here' : 'Drag & drop files here'}
              </Text>
              <br />
              <Text type="secondary">
                or click to select files
              </Text>
            </div>
            <Button 
              type="primary" 
              icon={<UploadOutlined />}
              onClick={() => fileInputRef.current?.click()}
              disabled={queuedFiles.length >= maxFiles}
            >
              Select Files
            </Button>
          </Space>

          {/* Hidden file input */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={handleFileInputChange}
            style={{ display: 'none' }}
            accept={Object.values(SUPPORTED_FILE_TYPES)
              .flatMap(config => config.extensions)
              .join(',')}
          />
        </div>

        {/* Supported File Types Info */}
        <Collapse ghost style={{ marginTop: 16 }}>
          <Panel header="Supported File Types" key="file-types">
            <Row gutter={[16, 8]}>
              {Object.entries(SUPPORTED_FILE_TYPES).map(([type, config]) => (
                <Col span={12} key={type}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ 
                      width: 8, 
                      height: 8, 
                      borderRadius: '50%', 
                      backgroundColor: config.color 
                    }} />
                    <Text>{config.description}</Text>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      ({config.extensions.join(', ')}) - Max: {formatFileSize(config.maxSize)}
                    </Text>
                  </div>
                </Col>
              ))}
            </Row>
          </Panel>
        </Collapse>
      </Card>

      {/* File Queue */}
      {queuedFiles.length > 0 && (
        <Card 
          style={{ marginTop: 16 }}
          title={`Upload Queue (${queuedFiles.length}/${maxFiles})`}
          extra={
            <Space>
              <Button 
                type="primary"
                loading={hasActiveUploads}
                disabled={queuedFiles.length === 0}
                onClick={handleStartUpload}
              >
                Upload All ({queuedFiles.length})
              </Button>
              <Button 
                danger
                disabled={hasActiveUploads}
                onClick={() => setQueuedFiles([])}
              >
                Clear Queue
              </Button>
            </Space>
          }
        >
          <div style={{ maxHeight: 400, overflowY: 'auto' }}>
            {queuedFiles.map((queuedFile) => {
              const fileProgress = progress[`upload_${queuedFile.id}`];
              
              return (
                <Card 
                  key={queuedFile.id} 
                  size="small" 
                  style={{ marginBottom: 8 }}
                  bodyStyle={{ padding: 12 }}
                >
                  <Row gutter={16} align="middle">
                    <Col span={8}>
                      <FilePreview 
                        file={queuedFile.file}
                        progress={fileProgress}
                        onRemove={() => removeFile(queuedFile.id)}
                        showActions={!hasActiveUploads}
                      />
                    </Col>
                    
                    <Col span={8}>
                      <Select
                        size="small"
                        value={queuedFile.documentType}
                        onChange={(value) => updateFileSettings(queuedFile.id, { documentType: value })}
                        style={{ width: '100%' }}
                        disabled={hasActiveUploads}
                        placeholder="Document Type"
                        options={Object.values(DocumentType).map(type => ({
                          label: type.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
                          value: type
                        }))}
                      />
                    </Col>
                    
                    <Col span={6}>
                      <Select
                        size="small"
                        value={queuedFile.securityLevel}
                        onChange={(value) => updateFileSettings(queuedFile.id, { securityLevel: value })}
                        style={{ width: '100%' }}
                        disabled={hasActiveUploads}
                        placeholder="Security Level"
                        options={Object.values(SecurityLevel).map(level => ({
                          label: level.charAt(0).toUpperCase() + level.slice(1),
                          value: level
                        }))}
                      />
                    </Col>
                    
                    <Col span={2}>
                      <Button
                        type="text"
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={() => removeFile(queuedFile.id)}
                        disabled={hasActiveUploads}
                        title="Remove from queue"
                      />
                    </Col>
                  </Row>
                </Card>
              );
            })}
          </div>
        </Card>
      )}

      {/* Upload Progress */}
      {Object.keys(progress).length > 0 && (
        <Card 
          style={{ marginTop: 16 }}
          title={`Upload Progress (${stats.completed}/${stats.total})`}
          extra={
            <Button 
              onClick={clearProgress}
              disabled={hasActiveUploads}
              size="small"
            >
              Clear History
            </Button>
          }
        >
          <div style={{ maxHeight: 300, overflowY: 'auto' }}>
            {Object.values(progress).map((progressItem) => (
              <div key={progressItem.id} style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text>{progressItem.fileName}</Text>
                  <Space>
                    {progressItem.status === UploadStatus.COMPLETED && (
                      <CheckCircleOutlined style={{ color: '#52c41a' }} />
                    )}
                    {progressItem.status === UploadStatus.FAILED && (
                      <ExclamationCircleOutlined style={{ color: '#ff4d4f' }} />
                    )}
                    {(progressItem.status === UploadStatus.UPLOADING || progressItem.status === UploadStatus.PROCESSING) && (
                      <Button
                        size="small"
                        type="text"
                        danger
                        onClick={() => cancelUpload(progressItem.id)}
                      >
                        Cancel
                      </Button>
                    )}
                  </Space>
                </div>
                
                <Progress 
                  percent={Math.round(progressItem.percentage)} 
                  status={
                    progressItem.status === UploadStatus.FAILED ? 'exception' :
                    progressItem.status === UploadStatus.COMPLETED ? 'success' :
                    'normal'
                  }
                  size="small"
                />
                
                {progressItem.error && (
                  <Text type="danger" style={{ fontSize: 12 }}>
                    {progressItem.error}
                  </Text>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* No Files Message */}
      {queuedFiles.length === 0 && Object.keys(progress).length === 0 && (
        <Card style={{ marginTop: 16 }}>
          <Empty
            description="No files selected"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        </Card>
      )}
    </div>
  );
};

export default DocumentUploader;