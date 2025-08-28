import React from 'react';
import { Card, Typography, Space, Breadcrumb } from 'antd';
import { HomeOutlined, FileOutlined } from '@ant-design/icons';
// Using native HTML5 drag and drop for better compatibility
import DocumentUploader from '../../components/documents/DocumentUploader';

const { Title, Paragraph } = Typography;

const DocumentUploadPage: React.FC = () => {
  // For demo purposes, we'll use a test case ID
  const testCaseId = 'test-case-id-12345';

  const handleUploadComplete = (documents: any[]) => {
    console.log('Upload completed:', documents);
    // Here you could refresh the document list, show success message, etc.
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
          <Breadcrumb.Item>Upload</Breadcrumb.Item>
        </Breadcrumb>

        {/* Page Header */}
        <Card style={{ marginBottom: 24 }}>
          <Title level={2}>Document Upload</Title>
          <Paragraph type="secondary">
            Upload documents for case processing. Supported formats include PDF, Word documents, and images. 
            All files are automatically scanned for security and processed for metadata extraction.
          </Paragraph>
          
          <Space direction="vertical" size="small">
            <div>
              <strong>Case ID:</strong> {testCaseId}
            </div>
            <div>
              <strong>Maximum file size:</strong> 100MB per file
            </div>
            <div>
              <strong>Maximum files per upload:</strong> 10 files
            </div>
          </Space>
        </Card>

        {/* Document Uploader */}
        <DocumentUploader
          caseId={testCaseId}
          onUploadComplete={handleUploadComplete}
          maxFiles={10}
        />

        {/* Usage Instructions */}
        <Card 
          title="Upload Instructions" 
          style={{ marginTop: 24 }}
          size="small"
        >
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <div>
              <Title level={5}>How to Upload Documents</Title>
              <ol style={{ paddingLeft: 20 }}>
                <li>
                  <strong>Drag and Drop:</strong> Simply drag files from your computer directly onto the upload area
                </li>
                <li>
                  <strong>Click to Select:</strong> Click the "Select Files" button to browse and choose files
                </li>
                <li>
                  <strong>Configure Settings:</strong> Set the document type and security level for each file
                </li>
                <li>
                  <strong>Upload:</strong> Click "Upload All" to start the upload process
                </li>
              </ol>
            </div>

            <div>
              <Title level={5}>Supported File Types</Title>
              <ul style={{ paddingLeft: 20 }}>
                <li><strong>PDF Documents:</strong> .pdf (up to 100MB)</li>
                <li><strong>Word Documents:</strong> .doc, .docx (up to 100MB)</li>
                <li><strong>Images:</strong> .jpg, .jpeg, .png, .bmp, .tiff, .gif (up to 50MB)</li>
                <li><strong>Excel Files:</strong> .xls, .xlsx (up to 50MB)</li>
              </ul>
            </div>

            <div>
              <Title level={5}>Document Types</Title>
              <ul style={{ paddingLeft: 20 }}>
                <li><strong>Passport:</strong> Passport photos and information pages</li>
                <li><strong>Birth Certificate:</strong> Official birth certificates</li>
                <li><strong>Education Diploma:</strong> Degrees, diplomas, transcripts</li>
                <li><strong>Work Experience:</strong> Employment letters, work certificates</li>
                <li><strong>Language Test:</strong> IELTS, CELPIP, TEF test results</li>
                <li><strong>Medical Exam:</strong> Immigration medical examination results</li>
                <li><strong>Police Certificate:</strong> Background check documents</li>
                <li><strong>Financial Proof:</strong> Bank statements, financial documents</li>
                <li><strong>Other:</strong> Any other relevant documents</li>
              </ul>
            </div>

            <div>
              <Title level={5}>Security Levels</Title>
              <ul style={{ paddingLeft: 20 }}>
                <li><strong>Public:</strong> Can be shared publicly</li>
                <li><strong>Internal:</strong> For internal use only</li>
                <li><strong>Confidential:</strong> Sensitive information (default)</li>
                <li><strong>Restricted:</strong> Highly sensitive, restricted access</li>
              </ul>
            </div>
          </Space>
        </Card>

        {/* Development Notes */}
        {process.env.NODE_ENV === 'development' && (
          <Card 
            title="Development Notes" 
            style={{ marginTop: 24, backgroundColor: '#fff7e6', borderColor: '#ffc069' }}
            size="small"
          >
            <Space direction="vertical" size="small">
              <div>
                <strong>Backend API:</strong> Connects to <code>/api/v1/documents/upload</code>
              </div>
              <div>
                <strong>WebSocket:</strong> Real-time progress updates via <code>ws://localhost:3000/ws/upload-progress</code>
              </div>
              <div>
                <strong>File Storage:</strong> MinIO object storage system
              </div>
              <div>
                <strong>Security:</strong> File validation, virus scanning, hash verification
              </div>
              <div>
                <strong>Features:</strong> Drag & drop, progress tracking, batch upload, cancellation
              </div>
            </Space>
          </Card>
        )}
      </div>
  );
};

export default DocumentUploadPage;