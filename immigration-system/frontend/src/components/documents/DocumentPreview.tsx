import React, { useState, useRef, useEffect } from 'react';
import { Card, Alert, Spin, Button, Space, message, Select, Slider, Row, Col } from 'antd';
import {
  ZoomInOutlined,
  ZoomOutOutlined,
  RotateLeftOutlined,
  RotateRightOutlined,
  DownloadOutlined,
  FullscreenOutlined,
  LeftOutlined,
  RightOutlined
} from '@ant-design/icons';
import { Document as DocumentType } from '../../types/document';

const { Option } = Select;

interface DocumentPreviewProps {
  document: DocumentType;
  downloadUrl?: string;
}

/**
 * 文档预览组件
 * 支持多种文档格式预览：
 * 1. PDF文档预览
 * 2. 图片文件预览
 * 3. Office文档预览（通过后端转换）
 * 4. 文本文件预览
 */
const DocumentPreview: React.FC<DocumentPreviewProps> = ({ 
  document, 
  downloadUrl 
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (downloadUrl) {
      loadPreview();
    }
  }, [downloadUrl]);

  const loadPreview = async () => {
    try {
      setLoading(true);
      setError('');
      
      // 根据文件类型设置预览URL
      const fileExtension = document.fileName.split('.').pop()?.toLowerCase();
      
      switch (fileExtension) {
        case 'pdf':
          setPreviewUrl(downloadUrl!);
          break;
        case 'jpg':
        case 'jpeg':
        case 'png':
        case 'gif':
        case 'bmp':
          setPreviewUrl(downloadUrl!);
          break;
        case 'doc':
        case 'docx':
        case 'xls':
        case 'xlsx':
        case 'ppt':
        case 'pptx': {
          // Office文档需要通过后端转换服务
          const convertResponse = await fetch(`/api/v1/documents/${document.id}/preview`);
          if (convertResponse.ok) {
            const blob = await convertResponse.blob();
            setPreviewUrl(URL.createObjectURL(blob));
          } else {
            throw new Error('Office文档转换失败');
          }
          break;
        }
        default:
          throw new Error('不支持的文件格式');
      }
    } catch (err) {
      console.error('预览加载失败:', err);
      setError(err instanceof Error ? err.message : '预览加载失败');
    } finally {
      setLoading(false);
    }
  };

  const handleZoomIn = () => {
    setZoom(prev => Math.min(prev + 25, 300));
  };

  const handleZoomOut = () => {
    setZoom(prev => Math.max(prev - 25, 25));
  };

  const handleRotateLeft = () => {
    setRotation(prev => prev - 90);
  };

  const handleRotateRight = () => {
    setRotation(prev => prev + 90);
  };

  const handleZoomChange = (value: number) => {
    setZoom(value);
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  const handleFullscreen = () => {
    if (containerRef.current && containerRef.current.requestFullscreen) {
      containerRef.current.requestFullscreen();
    }
  };

  const renderImagePreview = () => {
    return (
      <div 
        style={{ 
          textAlign: 'center', 
          overflow: 'auto',
          height: '60vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <img
          src={previewUrl}
          alt={document.fileName}
          style={{
            maxWidth: '100%',
            maxHeight: '100%',
            transform: `scale(${zoom / 100}) rotate(${rotation}deg)`,
            transition: 'transform 0.3s ease'
          }}
          onLoad={() => setLoading(false)}
          onError={() => {
            setError('图片加载失败');
            setLoading(false);
          }}
        />
      </div>
    );
  };

  const renderPdfPreview = () => {
    // 使用内嵌的PDF查看器
    return (
      <div style={{ height: '70vh', width: '100%' }}>
        <iframe
          src={`${previewUrl}#page=${currentPage}&zoom=${zoom}`}
          width="100%"
          height="100%"
          style={{ border: 'none' }}
          title="PDF预览"
          onLoad={() => setLoading(false)}
          onError={() => {
            setError('PDF预览加载失败');
            setLoading(false);
          }}
        />
      </div>
    );
  };

  const renderOfficePreview = () => {
    // Office文档预览（通过后端转换为图片或PDF）
    return (
      <div 
        style={{ 
          textAlign: 'center', 
          overflow: 'auto',
          height: '60vh'
        }}
      >
        <iframe
          src={previewUrl}
          width="100%"
          height="100%"
          style={{ border: 'none' }}
          title="Office文档预览"
          onLoad={() => setLoading(false)}
          onError={() => {
            setError('Office文档预览失败');
            setLoading(false);
          }}
        />
      </div>
    );
  };

  const renderPreviewControls = () => {
    const fileExtension = document.fileName.split('.').pop()?.toLowerCase();
    const isImage = ['jpg', 'jpeg', 'png', 'gif', 'bmp'].includes(fileExtension!);
    const isPdf = fileExtension === 'pdf';
    
    return (
      <Row gutter={16} align="middle" style={{ marginBottom: '16px' }}>
        <Col flex="auto">
          <Space>
            {/* 缩放控制 */}
            <Button 
              icon={<ZoomOutOutlined />} 
              onClick={handleZoomOut}
              disabled={zoom <= 25}
            />
            <Slider
              min={25}
              max={300}
              step={25}
              value={zoom}
              onChange={handleZoomChange}
              style={{ width: '120px' }}
              tooltip={{ formatter: (value) => `${value}%` }}
            />
            <Button 
              icon={<ZoomInOutlined />} 
              onClick={handleZoomIn}
              disabled={zoom >= 300}
            />
            <span>{zoom}%</span>

            {/* 旋转控制（仅图片） */}
            {isImage && (
              <>
                <Button 
                  icon={<RotateLeftOutlined />} 
                  onClick={handleRotateLeft}
                />
                <Button 
                  icon={<RotateRightOutlined />} 
                  onClick={handleRotateRight}
                />
              </>
            )}

            {/* 页面控制（仅PDF） */}
            {isPdf && (
              <>
                <Button 
                  icon={<LeftOutlined />} 
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage <= 1}
                />
                <span>第 {currentPage} 页 / 共 {totalPages} 页</span>
                <Button 
                  icon={<RightOutlined />} 
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage >= totalPages}
                />
                <Select
                  value={currentPage}
                  onChange={handlePageChange}
                  style={{ width: '80px' }}
                >
                  {Array.from({ length: totalPages }, (_, i) => (
                    <Option key={i + 1} value={i + 1}>
                      {i + 1}
                    </Option>
                  ))}
                </Select>
              </>
            )}
          </Space>
        </Col>
        
        <Col>
          <Space>
            <Button 
              icon={<FullscreenOutlined />} 
              onClick={handleFullscreen}
            >
              全屏
            </Button>
            <Button 
              icon={<DownloadOutlined />} 
              onClick={() => window.open(downloadUrl, '_blank')}
            >
              下载
            </Button>
          </Space>
        </Col>
      </Row>
    );
  };

  const renderPreviewContent = () => {
    const fileExtension = document.fileName.split('.').pop()?.toLowerCase();
    
    switch (fileExtension) {
      case 'jpg':
      case 'jpeg':
      case 'png':
      case 'gif':
      case 'bmp':
        return renderImagePreview();
      case 'pdf':
        return renderPdfPreview();
      case 'doc':
      case 'docx':
      case 'xls':
      case 'xlsx':
      case 'ppt':
      case 'pptx':
        return renderOfficePreview();
      default:
        return (
          <Alert
            message="不支持预览"
            description="此文件格式不支持在线预览，请下载后查看。"
            type="info"
            showIcon
            action={
              <Button 
                icon={<DownloadOutlined />} 
                onClick={() => window.open(downloadUrl, '_blank')}
              >
                下载文件
              </Button>
            }
          />
        );
    }
  };

  if (loading) {
    return (
      <div style={{ 
        display: 'flex', 
        justifyContent: 'center', 
        alignItems: 'center', 
        height: '400px' 
      }}>
        <Spin size="large" tip="正在加载预览..." />
      </div>
    );
  }

  if (error) {
    return (
      <Alert
        message="预览失败"
        description={error}
        type="error"
        showIcon
        action={
          <Space>
            <Button onClick={loadPreview}>重试</Button>
            <Button 
              type="primary"
              icon={<DownloadOutlined />} 
              onClick={() => window.open(downloadUrl, '_blank')}
            >
              下载文件
            </Button>
          </Space>
        }
      />
    );
  }

  return (
    <Card>
      {renderPreviewControls()}
      <div ref={containerRef} style={{ border: '1px solid #d9d9d9' }}>
        {renderPreviewContent()}
      </div>
    </Card>
  );
};

export default DocumentPreview;