export interface Document {
  id: string;
  caseId: string;
  uploadedBy: string;
  fileName: string;
  originalName: string;
  filePath: string;
  fileSize: number;
  mimeType: string;
  documentType: DocumentType;
  status: DocumentStatus;
  version: number;
  parentDocumentId?: string;
  metadata?: DocumentMetadata;
  ocrText?: string;
  fileHash: string;
  securityLevel: SecurityLevel;
  expiresAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export enum DocumentType {
  PASSPORT = 'passport',
  BIRTH_CERTIFICATE = 'birth_certificate',
  EDUCATION = 'education',
  EDUCATION_DIPLOMA = 'education_diploma',
  WORK_EXPERIENCE = 'work_experience',
  LANGUAGE_TEST = 'language_test',
  MEDICAL_EXAM = 'medical_exam',
  POLICE_CERTIFICATE = 'police_certificate',
  FINANCIAL_PROOF = 'financial_proof',
  IMMIGRATION_PHOTO = 'immigration_photo',
  MARRIAGE_CERTIFICATE = 'marriage_certificate',
  DIVORCE_CERTIFICATE = 'divorce_certificate',
  EMPLOYMENT_LETTER = 'employment_letter',
  BANK_STATEMENT = 'bank_statement',
  PROPERTY_OWNERSHIP = 'property_ownership',
  INSURANCE_DOCUMENT = 'insurance_document',
  TRAVEL_HISTORY = 'travel_history',
  FAMILY_INFORMATION = 'family_information',
  CONTRACT = 'contract',
  FORM = 'form',
  PHOTO = 'photo',
  RECEIPT = 'receipt',
  LETTER = 'letter',
  REPORT = 'report',
  APPLICATION = 'application',
  SUPPORT = 'support',
  OTHER = 'other'
}

export enum DocumentStatus {
  UPLOADED = 'uploaded',
  UNDER_REVIEW = 'under_review',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  NEEDS_REVISION = 'needs_revision',
  EXPIRED = 'expired',
  ARCHIVED = 'archived'
}

export enum SecurityLevel {
  PUBLIC = 'public',
  INTERNAL = 'internal',
  CONFIDENTIAL = 'confidential',
  RESTRICTED = 'restricted'
}

export interface DocumentMetadata {
  size?: {
    width?: number;
    height?: number;
  };
  dimensions?: {
    width: number;
    height: number;
  };
  pages?: number;
  author?: string;
  subject?: string;
  keywords?: string[];
  creationDate?: string;
  modificationDate?: string;
  producer?: string;
  creator?: string;
  language?: string;
  title?: string;
  software?: string;
  [key: string]: any;
}

export interface UploadProgress {
  id: string;
  fileName: string;
  fileSize: number;
  uploadedBytes: number;
  percentage: number;
  status: UploadStatus;
  uploadSpeed?: number;
  estimatedTimeRemaining?: number;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export enum UploadStatus {
  PENDING = 'pending',
  UPLOADING = 'uploading',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled'
}

export interface FileUploadRequest {
  file: File;
  caseId: string;
  documentType: DocumentType;
  securityLevel?: SecurityLevel;
  metadata?: Partial<DocumentMetadata>;
  expiresAt?: Date;
}

export interface BatchUploadRequest {
  files: FileUploadRequest[];
}

export interface FileTypeConfig {
  extensions: string[];
  mimeTypes: string[];
  maxSize: number;
  icon: string;
  color: string;
  description: string;
}

export const SUPPORTED_FILE_TYPES: Record<string, FileTypeConfig> = {
  pdf: {
    extensions: ['.pdf'],
    mimeTypes: ['application/pdf'],
    maxSize: 100 * 1024 * 1024, // 100MB
    icon: 'file-pdf',
    color: '#d73027',
    description: 'PDF Document'
  },
  doc: {
    extensions: ['.doc', '.docx'],
    mimeTypes: [
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ],
    maxSize: 100 * 1024 * 1024, // 100MB
    icon: 'file-word',
    color: '#2b6cb8',
    description: 'Word Document'
  },
  image: {
    extensions: ['.jpg', '.jpeg', '.png', '.bmp', '.tiff', '.gif'],
    mimeTypes: [
      'image/jpeg',
      'image/png',
      'image/bmp',
      'image/tiff',
      'image/gif'
    ],
    maxSize: 50 * 1024 * 1024, // 50MB
    icon: 'file-image',
    color: '#52c41a',
    description: 'Image File'
  },
  excel: {
    extensions: ['.xls', '.xlsx'],
    mimeTypes: [
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ],
    maxSize: 50 * 1024 * 1024, // 50MB
    icon: 'file-excel',
    color: '#217346',
    description: 'Excel Spreadsheet'
  }
};

export interface DropZoneProps {
  accept?: string[];
  multiple?: boolean;
  maxSize?: number;
  onDrop: (files: File[]) => void;
  className?: string;
  children?: React.ReactNode;
}

export interface FilePreviewProps {
  file: File | Document;
  onRemove?: () => void;
  showActions?: boolean;
}

export interface FileListItemProps {
  file: File | Document;
  progress?: UploadProgress;
  onRemove?: () => void;
  onRetry?: () => void;
  showActions?: boolean;
}