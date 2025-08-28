import React from 'react';
import { Card, Button, Tag, Tooltip, Progress } from 'antd';
import { 
  DeleteOutlined, 
  DownloadOutlined, 
  EyeOutlined,
  FilePdfOutlined,
  FileWordOutlined,
  FileImageOutlined,
  FileExcelOutlined,
  FileOutlined,
  ReloadOutlined
} from '@ant-design/icons';
import { Document, FilePreviewProps, UploadProgress, UploadStatus, SUPPORTED_FILE_TYPES } from '../../types/document';

interface FilePreviewComponentProps extends FilePreviewProps {
  progress?: UploadProgress;
}

const FilePreview: React.FC<FilePreviewComponentProps> = ({ 
  file, 
  onRemove, 
  showActions = true,
  progress 
}) => {
  // Check if it's a File or Document
  const isDocument = 'id' in file;
  const fileName = isDocument ? file.fileName : file.name;
  const fileSize = isDocument ? file.fileSize : file.size;
  const mimeType = isDocument ? file.mimeType : file.type;
  
  // Get file type configuration
  const getFileTypeInfo = () => {
    for (const [type, config] of Object.entries(SUPPORTED_FILE_TYPES)) {
      if (config.mimeTypes.includes(mimeType) || 
          config.extensions.some(ext => fileName.toLowerCase().endsWith(ext))) {
        return { type, config };
      }
    }
    return { type: 'unknown', config: null };
  };

  const { type, config } = getFileTypeInfo();

  // Get file icon based on type
  const getFileIcon = () => {
    switch (type) {
      case 'pdf':
        return <FilePdfOutlined style={{ fontSize: '24px', color: '#d73027' }} />;
      case 'doc':
        return <FileWordOutlined style={{ fontSize: '24px', color: '#2b6cb8' }} />;
      case 'image':
        return <FileImageOutlined style={{ fontSize: '24px', color: '#52c41a' }} />;
      case 'excel':
        return <FileExcelOutlined style={{ fontSize: '24px', color: '#217346' }} />;
      default:
        return <FileOutlined style={{ fontSize: '24px', color: '#666' }} />;
    }
  };

  // Format file size
  const formatFileSize = (bytes: number): string => {
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    if (bytes === 0) return '0 Bytes';
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${Math.round(bytes / Math.pow(1024, i) * 100) / 100} ${sizes[i]}`;
  };

  // Get status color
  const getStatusColor = (status?: UploadStatus) => {
    switch (status) {
      case UploadStatus.COMPLETED:
        return 'success';
      case UploadStatus.FAILED:
        return 'error';
      case UploadStatus.CANCELLED:
        return 'default';
      case UploadStatus.UPLOADING:
      case UploadStatus.PROCESSING:
        return 'processing';
      default:
        return 'default';
    }
  };

  // Get status text
  const getStatusText = (status?: UploadStatus) => {
    switch (status) {
      case UploadStatus.PENDING:
        return 'Pending';
      case UploadStatus.UPLOADING:
        return 'Uploading';
      case UploadStatus.PROCESSING:
        return 'Processing';
      case UploadStatus.COMPLETED:
        return 'Completed';
      case UploadStatus.FAILED:
        return 'Failed';
      case UploadStatus.CANCELLED:
        return 'Cancelled';
      default:
        return 'Ready';
    }
  };

  // Handle download
  const handleDownload = () => {
    if (isDocument) {
      // For uploaded documents, download from server
      const token = localStorage.getItem('token');
      const downloadUrl = `/api/v1/documents/${file.id}/download`;
      
      fetch(downloadUrl, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      })
      .then(response => response.blob())
      .then(blob => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      })
      .catch(error => {
        console.error('Download failed:', error);
      });
    } else {
      // For local files, create download link
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      URL.revokeObjectURL(url);
      document.body.removeChild(a);
    }
  };

  // Handle preview
  const handlePreview = () => {
    if (type === 'image') {
      // Create image preview modal
      const modal = document.createElement('div');
      modal.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0, 0, 0, 0.8);
        display: flex;
        justify-content: center;
        align-items: center;
        z-index: 10000;
        cursor: pointer;
      `;

      const img = document.createElement('img');
      if (isDocument) {
        const token = localStorage.getItem('token');
        img.src = `/api/v1/documents/${file.id}/download?token=${token}`;
      } else {
        img.src = URL.createObjectURL(file);
      }
      img.style.cssText = `
        max-width: 90%;
        max-height: 90%;
        object-fit: contain;
      `;

      modal.appendChild(img);
      document.body.appendChild(modal);

      modal.onclick = () => {
        document.body.removeChild(modal);
        if (!isDocument) {
          URL.revokeObjectURL(img.src);
        }
      };
    }
  };

  return (
    <Card
      size="small"
      className="file-preview-card"
      style={{ 
        marginBottom: 8,
        border: progress?.status === UploadStatus.FAILED ? '1px solid #ff4d4f' : undefined
      }}
      bodyStyle={{ padding: '12px' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {/* File Icon */}
        <div style={{ flexShrink: 0 }}>
          {getFileIcon()}
        </div>

        {/* File Info */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Tooltip title={fileName}>
              <span style={{ 
                fontWeight: 500, 
                whiteSpace: 'nowrap', 
                overflow: 'hidden', 
                textOverflow: 'ellipsis',
                maxWidth: 200
              }}>
                {fileName}
              </span>
            </Tooltip>
            
            {progress && (
              <Tag color={getStatusColor(progress.status)}>
                {getStatusText(progress.status)}
              </Tag>
            )}
          </div>
          
          <div style={{ fontSize: '12px', color: '#666' }}>
            {formatFileSize(fileSize)} • {config?.description || 'Unknown type'}
          </div>

          {/* Progress Bar */}
          {progress && (progress.status === UploadStatus.UPLOADING || progress.status === UploadStatus.PROCESSING) && (
            <Progress 
              percent={Math.round(progress.percentage)} 
              size="small" 
              style={{ marginTop: 4 }}
              format={(percent) => `${percent}%`}
            />
          )}

          {/* Error Message */}
          {progress?.status === UploadStatus.FAILED && progress.error && (
            <div style={{ color: '#ff4d4f', fontSize: '12px', marginTop: 4 }}>
              {progress.error}
            </div>
          )}

          {/* Upload Speed and ETA */}
          {progress?.status === UploadStatus.UPLOADING && (progress.uploadSpeed || progress.estimatedTimeRemaining) && (
            <div style={{ fontSize: '11px', color: '#999', marginTop: 2 }}>
              {progress.uploadSpeed && `${formatFileSize(progress.uploadSpeed)}/s`}
              {progress.uploadSpeed && progress.estimatedTimeRemaining && ' • '}
              {progress.estimatedTimeRemaining && `${Math.ceil(progress.estimatedTimeRemaining / 1000)}s remaining`}
            </div>
          )}
        </div>

        {/* Actions */}
        {showActions && (
          <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
            {/* Preview Button (for images) */}
            {type === 'image' && (
              <Button
                type="text"
                size="small"
                icon={<EyeOutlined />}
                onClick={handlePreview}
                title="Preview"
              />
            )}

            {/* Download Button (only for completed uploads) */}
            {(!progress || progress.status === UploadStatus.COMPLETED) && (
              <Button
                type="text"
                size="small"
                icon={<DownloadOutlined />}
                onClick={handleDownload}
                title="Download"
              />
            )}

            {/* Retry Button (for failed uploads) */}
            {progress?.status === UploadStatus.FAILED && (
              <Button
                type="text"
                size="small"
                icon={<ReloadOutlined />}
                onClick={() => {
                  // This would trigger retry logic in the parent component
                  // For now, just remove and let user re-upload
                  onRemove?.();
                }}
                title="Retry"
              />
            )}

            {/* Remove Button */}
            {onRemove && (
              <Button
                type="text"
                size="small"
                danger
                icon={<DeleteOutlined />}
                onClick={onRemove}
                title="Remove"
                disabled={progress?.status === UploadStatus.UPLOADING || progress?.status === UploadStatus.PROCESSING}
              />
            )}
          </div>
        )}
      </div>
    </Card>
  );
};

export default FilePreview;