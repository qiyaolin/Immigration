import { useState, useCallback, useRef } from 'react';
import { message } from 'antd';
import { 
  FileUploadRequest, 
  BatchUploadRequest, 
  UploadProgress, 
  UploadStatus, 
  SUPPORTED_FILE_TYPES,
  Document
} from '../types/document';

interface UseFileUploadOptions {
  caseId: string;
  onSuccess?: (document: Document) => void;
  onError?: (error: string) => void;
  onProgress?: (progress: UploadProgress) => void;
  maxConcurrentUploads?: number;
}

interface UseFileUploadReturn {
  uploading: boolean;
  progress: Record<string, UploadProgress>;
  uploadedFiles: Document[];
  errors: Record<string, string>;
  uploadFile: (request: FileUploadRequest) => Promise<Document | null>;
  uploadFiles: (requests: FileUploadRequest[]) => Promise<(Document | null)[]>;
  cancelUpload: (uploadId: string) => void;
  clearProgress: () => void;
  validateFile: (file: File) => string | null;
  getFileType: (file: File) => string | null;
  formatFileSize: (bytes: number) => string;
}

export const useFileUpload = (options: UseFileUploadOptions): UseFileUploadReturn => {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<Record<string, UploadProgress>>({});
  const [uploadedFiles, setUploadedFiles] = useState<Document[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  
  const cancelTokensRef = useRef<Record<string, AbortController>>({});
  const websocketRef = useRef<WebSocket | null>(null);

  // Initialize WebSocket connection for upload progress
  const initWebSocket = useCallback(() => {
    if (websocketRef.current?.readyState === WebSocket.OPEN) {
      return;
    }

    const token = localStorage.getItem('token');
    const wsUrl = `ws://localhost:3000/ws/upload-progress?token=${token}`;
    
    websocketRef.current = new WebSocket(wsUrl);
    
    websocketRef.current.onopen = () => {
      console.log('Upload progress WebSocket connected');
    };
    
    websocketRef.current.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'progress') {
          setProgress(prev => ({
            ...prev,
            [data.uploadId]: data.progress
          }));
          options.onProgress?.(data.progress);
        }
      } catch (error) {
        console.error('Failed to parse WebSocket message:', error);
      }
    };
    
    websocketRef.current.onclose = () => {
      console.log('Upload progress WebSocket disconnected');
    };
    
    websocketRef.current.onerror = (error) => {
      console.error('Upload progress WebSocket error:', error);
    };
  }, [options]);

  // Validate file type and size
  const validateFile = useCallback((file: File): string | null => {
    // Check file type
    const fileType = getFileType(file);
    if (!fileType) {
      return `Unsupported file type: ${file.type}`;
    }

    // Check file size
    const typeConfig = SUPPORTED_FILE_TYPES[fileType];
    if (file.size > typeConfig.maxSize) {
      return `File size exceeds maximum allowed size (${formatFileSize(typeConfig.maxSize)})`;
    }

    // Check file name length
    if (file.name.length > 255) {
      return 'File name is too long (maximum 255 characters)';
    }

    // Check for potentially dangerous file names
    const dangerousPatterns = [
      /\.\./,  // Path traversal
      /[<>:"|?*]/,  // Invalid characters
      /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i  // Reserved names
    ];

    if (dangerousPatterns.some(pattern => pattern.test(file.name))) {
      return 'Invalid file name';
    }

    return null;
  }, []);

  // Get file type from file
  const getFileType = useCallback((file: File): string | null => {
    for (const [type, config] of Object.entries(SUPPORTED_FILE_TYPES)) {
      if (config.mimeTypes.includes(file.type) || 
          config.extensions.some(ext => file.name.toLowerCase().endsWith(ext))) {
        return type;
      }
    }
    return null;
  }, []);

  // Format file size in human readable format
  const formatFileSize = useCallback((bytes: number): string => {
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    if (bytes === 0) return '0 Bytes';
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${Math.round(bytes / Math.pow(1024, i) * 100) / 100} ${sizes[i]}`;
  }, []);

  // Upload single file
  const uploadFile = useCallback(async (request: FileUploadRequest): Promise<Document | null> => {
    const uploadId = `upload_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    try {
      // Validate file
      const validationError = validateFile(request.file);
      if (validationError) {
        message.error(validationError);
        return null;
      }

      // Initialize progress
      const initialProgress: UploadProgress = {
        id: uploadId,
        fileName: request.file.name,
        fileSize: request.file.size,
        uploadedBytes: 0,
        percentage: 0,
        status: UploadStatus.PENDING,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      setProgress(prev => ({ ...prev, [uploadId]: initialProgress }));
      setUploading(true);

      // Initialize WebSocket for progress tracking
      initWebSocket();

      // Create abort controller for cancellation
      const controller = new AbortController();
      cancelTokensRef.current[uploadId] = controller;

      // Create form data
      const formData = new FormData();
      formData.append('file', request.file);
      formData.append('caseId', request.caseId);
      formData.append('documentType', request.documentType);
      formData.append('uploadId', uploadId);
      
      if (request.securityLevel) {
        formData.append('securityLevel', request.securityLevel);
      }
      
      if (request.metadata) {
        formData.append('metadata', JSON.stringify(request.metadata));
      }
      
      if (request.expiresAt) {
        formData.append('expiresAt', request.expiresAt.toISOString());
      }

      // Upload file
      const response = await fetch('/api/v1/documents/upload', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: formData,
        signal: controller.signal
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || 'Upload failed');
      }

      const result = await response.json();
      const document: Document = result.data;

      // Update progress to completed
      setProgress(prev => ({
        ...prev,
        [uploadId]: {
          ...prev[uploadId],
          percentage: 100,
          status: UploadStatus.COMPLETED,
          updatedAt: new Date().toISOString()
        }
      }));

      // Add to uploaded files
      setUploadedFiles(prev => [...prev, document]);
      
      // Clear error if exists
      setErrors(prev => {
        const newErrors = { ...prev };
        delete newErrors[uploadId];
        return newErrors;
      });

      message.success(`File "${request.file.name}" uploaded successfully`);
      options.onSuccess?.(document);

      return document;

    } catch (error: any) {
      if (error.name === 'AbortError') {
        // Upload was cancelled
        setProgress(prev => ({
          ...prev,
          [uploadId]: {
            ...prev[uploadId],
            status: UploadStatus.CANCELLED,
            updatedAt: new Date().toISOString()
          }
        }));
        message.warning('Upload cancelled');
      } else {
        // Upload failed
        const errorMessage = error.message || 'Upload failed';
        
        setProgress(prev => ({
          ...prev,
          [uploadId]: {
            ...prev[uploadId],
            status: UploadStatus.FAILED,
            error: errorMessage,
            updatedAt: new Date().toISOString()
          }
        }));
        
        setErrors(prev => ({ ...prev, [uploadId]: errorMessage }));
        message.error(`Upload failed: ${errorMessage}`);
        options.onError?.(errorMessage);
      }

      return null;
    } finally {
      // Clean up
      delete cancelTokensRef.current[uploadId];
      
      // Check if all uploads are done
      const hasActiveUploads = Object.values(progress).some(p => 
        p.status === UploadStatus.UPLOADING || p.status === UploadStatus.PROCESSING
      );
      
      if (!hasActiveUploads) {
        setUploading(false);
      }
    }
  }, [options, validateFile, formatFileSize, getFileType, initWebSocket, progress]);

  // Upload multiple files
  const uploadFiles = useCallback(async (requests: FileUploadRequest[]): Promise<(Document | null)[]> => {
    const maxConcurrent = options.maxConcurrentUploads || 3;
    const results: (Document | null)[] = [];
    
    // Process uploads in batches
    for (let i = 0; i < requests.length; i += maxConcurrent) {
      const batch = requests.slice(i, i + maxConcurrent);
      const batchPromises = batch.map(request => uploadFile(request));
      const batchResults = await Promise.all(batchPromises);
      results.push(...batchResults);
    }
    
    return results;
  }, [uploadFile, options.maxConcurrentUploads]);

  // Cancel upload
  const cancelUpload = useCallback((uploadId: string) => {
    const controller = cancelTokensRef.current[uploadId];
    if (controller) {
      controller.abort();
      delete cancelTokensRef.current[uploadId];
    }
    
    setProgress(prev => ({
      ...prev,
      [uploadId]: {
        ...prev[uploadId],
        status: UploadStatus.CANCELLED,
        updatedAt: new Date().toISOString()
      }
    }));
  }, []);

  // Clear progress
  const clearProgress = useCallback(() => {
    // Cancel all active uploads
    Object.keys(cancelTokensRef.current).forEach(cancelUpload);
    
    setProgress({});
    setErrors({});
    setUploading(false);
  }, [cancelUpload]);

  return {
    uploading,
    progress,
    uploadedFiles,
    errors,
    uploadFile,
    uploadFiles,
    cancelUpload,
    clearProgress,
    validateFile,
    getFileType,
    formatFileSize
  };
};