import axios, { AxiosResponse } from 'axios';
import { Document, UploadProgress, DocumentType, SecurityLevel } from '../types/document';

const API_BASE_URL = process.env.REACT_APP_API_URL || '/api/v1';

// Create axios instance with default config
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000, // 30 seconds for file uploads
});

// Add request interceptor to include auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor to handle common errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Handle unauthorized access
      localStorage.removeItem('token');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export interface UploadDocumentParams {
  file: File;
  caseId: string;
  documentType: DocumentType;
  securityLevel?: SecurityLevel;
  metadata?: any;
  expiresAt?: Date;
  uploadId?: string;
}

export interface DocumentSearchParams {
  page?: number;
  limit?: number;
  caseId?: string;
  documentType?: DocumentType;
  status?: string;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  uploadedAfter?: string;
  uploadedBefore?: string;
  minFileSize?: number;
  maxFileSize?: number;
  securityLevel?: SecurityLevel;
  hasExpiry?: boolean;
}

export interface DocumentStatistics {
  totalDocuments: number;
  totalSize: number;
  byType: Record<string, number>;
  byStatus: Record<string, number>;
  uploadTrends: {
    date: string;
    count: number;
    size: number;
  }[];
}

class DocumentService {
  // Upload single document
  async uploadDocument(params: UploadDocumentParams): Promise<Document> {
    const formData = new FormData();
    formData.append('file', params.file);
    formData.append('caseId', params.caseId);
    formData.append('documentType', params.documentType);
    
    if (params.securityLevel) {
      formData.append('securityLevel', params.securityLevel);
    }
    
    if (params.metadata) {
      formData.append('metadata', JSON.stringify(params.metadata));
    }
    
    if (params.expiresAt) {
      formData.append('expiresAt', params.expiresAt.toISOString());
    }
    
    if (params.uploadId) {
      formData.append('uploadId', params.uploadId);
    }

    const response: AxiosResponse<{ data: Document }> = await api.post('/documents/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    return response.data.data;
  }

  // Upload multiple documents
  async uploadDocuments(documents: UploadDocumentParams[]): Promise<Document[]> {
    const formData = new FormData();
    
    documents.forEach((doc, index) => {
      formData.append(`files[${index}]`, doc.file);
      formData.append(`caseIds[${index}]`, doc.caseId);
      formData.append(`documentTypes[${index}]`, doc.documentType);
      
      if (doc.securityLevel) {
        formData.append(`securityLevels[${index}]`, doc.securityLevel);
      }
      
      if (doc.metadata) {
        formData.append(`metadata[${index}]`, JSON.stringify(doc.metadata));
      }
      
      if (doc.expiresAt) {
        formData.append(`expiresAt[${index}]`, doc.expiresAt.toISOString());
      }
    });

    const response: AxiosResponse<{ data: Document[] }> = await api.post('/documents/upload-batch', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    return response.data.data;
  }

  // Get documents with search and pagination
  async getDocuments(params: DocumentSearchParams = {}): Promise<{
    documents: Document[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    const response: AxiosResponse<{
      data: Document[];
      pagination: {
        total: number;
        page: number;
        totalPages: number;
      };
    }> = await api.get('/documents', { params });

    return {
      documents: response.data.data,
      total: response.data.pagination.total,
      page: response.data.pagination.page,
      totalPages: response.data.pagination.totalPages,
    };
  }

  // Get document by ID
  async getDocument(id: string): Promise<Document> {
    const response: AxiosResponse<{ data: Document }> = await api.get(`/documents/${id}`);
    return response.data.data;
  }

  // Get document by ID (alternative method name for consistency)
  async getDocumentById(id: string): Promise<AxiosResponse<{ data: Document }>> {
    return await api.get(`/documents/${id}`);
  }

  // Download document
  async downloadDocument(id: string): Promise<Blob> {
    const response: AxiosResponse<Blob> = await api.get(`/documents/${id}/download`, {
      responseType: 'blob',
    });
    return response.data;
  }

  // Get presigned download URL
  async getDownloadUrl(id: string, version?: number, expiresIn?: number): Promise<AxiosResponse<{ data: { downloadUrl: string } }>> {
    const params: any = {};
    if (version !== undefined) params.version = version;
    if (expiresIn) params.expiresIn = expiresIn;
    
    return await api.get(`/documents/${id}/download-url`, { params });
  }

  // Update document
  async updateDocument(id: string, updates: Partial<Document>): Promise<Document> {
    const response: AxiosResponse<{ data: Document }> = await api.put(`/documents/${id}`, updates);
    return response.data.data;
  }

  // Update document status
  async updateDocumentStatus(id: string, status: string, reviewNotes?: string): Promise<Document> {
    const response: AxiosResponse<{ data: Document }> = await api.put(`/documents/${id}/status`, {
      status,
      reviewNotes,
    });
    return response.data.data;
  }

  // Delete document (soft delete)
  async deleteDocument(id: string): Promise<void> {
    await api.delete(`/documents/${id}`);
  }

  // Archive document
  async archiveDocument(id: string): Promise<Document> {
    const response: AxiosResponse<{ data: Document }> = await api.put(`/documents/${id}/archive`);
    return response.data.data;
  }

  // Get document versions
  async getDocumentVersions(id: string): Promise<AxiosResponse<{ data: any[] }>> {
    return await api.get(`/documents/${id}/versions`);
  }

  // Compare document versions
  async compareVersions(documentId: string, version1: number, version2: number): Promise<any> {
    const response: AxiosResponse<{ data: any }> = await api.get(
      `/documents/${documentId}/versions/compare`,
      {
        params: { version1, version2 },
      }
    );
    return response.data.data;
  }

  // Rollback to previous version
  async rollbackVersion(documentId: string, targetVersion: number): Promise<Document> {
    const response: AxiosResponse<{ data: Document }> = await api.post(
      `/documents/${documentId}/rollback`,
      { targetVersion }
    );
    return response.data.data;
  }

  // Get documents by case ID
  async getDocumentsByCase(caseId: string): Promise<Document[]> {
    const response: AxiosResponse<{ data: Document[] }> = await api.get(`/documents/case/${caseId}`);
    return response.data.data;
  }

  // Get document statistics
  async getDocumentStatistics(caseId?: string): Promise<DocumentStatistics> {
    const params = caseId ? { caseId } : {};
    const response: AxiosResponse<{ data: DocumentStatistics }> = await api.get('/documents/statistics', { params });
    return response.data.data;
  }

  // Check for duplicate documents
  async checkDuplicate(fileHash: string, caseId?: string): Promise<Document[]> {
    const response: AxiosResponse<{ data: Document[] }> = await api.post('/documents/check-duplicate', {
      fileHash,
      caseId,
    });
    return response.data.data;
  }

  // Get upload progress
  async getUploadProgress(uploadId: string): Promise<UploadProgress> {
    const response: AxiosResponse<{ data: UploadProgress }> = await api.get(`/documents/upload-progress/${uploadId}`);
    return response.data.data;
  }

  // Get active uploads for current user
  async getActiveUploads(): Promise<UploadProgress[]> {
    const response: AxiosResponse<{ data: UploadProgress[] }> = await api.get('/documents/active-uploads');
    return response.data.data;
  }

  // Cancel upload
  async cancelUpload(uploadId: string): Promise<void> {
    await api.post(`/documents/cancel-upload/${uploadId}`);
  }
}

export const documentService = new DocumentService();
export default documentService;