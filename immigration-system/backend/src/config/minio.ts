import * as Minio from 'minio';
import { getCurrentConfig } from './env';

const config = getCurrentConfig();

export const minioClient = new Minio.Client({
  endPoint: config.storage.endpoint!,
  port: config.storage.port,
  useSSL: config.storage.ssl || false,
  accessKey: config.storage.accessKey!,
  secretKey: config.storage.secretKey!,
});

// MinIO配置
export const minioConfig = {
  buckets: {
    documents: 'immigration-documents',
    temp: 'immigration-temp', 
    archives: 'immigration-archives'
  },
  policies: {
    readOnly: 'ReadOnly',
    readWrite: 'ReadWrite',
    writeOnly: 'WriteOnly'
  },
  maxFileSize: 100 * 1024 * 1024, // 100MB
  allowedFileTypes: [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png',
    'image/gif',
    'text/plain'
  ]
};

// 设置存储桶策略
const setBucketPolicy = async (bucketName: string, policy: string): Promise<void> => {
  const bucketPolicy = {
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Principal: { AWS: ['*'] },
        Action: policy === 'ReadOnly' ? ['s3:GetObject'] : 
                policy === 'WriteOnly' ? ['s3:PutObject'] :
                ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'],
        Resource: [`arn:aws:s3:::${bucketName}/*`]
      }
    ]
  };
  
  try {
    await minioClient.setBucketPolicy(bucketName, JSON.stringify(bucketPolicy));
    console.log(`Bucket policy set for ${bucketName}: ${policy}`);
  } catch (error) {
    console.warn(`Warning: Could not set policy for bucket ${bucketName}:`, error);
  }
};

// 设置生命周期策略（自动清理临时文件）
const setLifecyclePolicy = async (bucketName: string): Promise<void> => {
  if (bucketName === minioConfig.buckets.temp) {
    try {
      // Note: MinIO may not support lifecycle policies in all versions
      console.log(`Lifecycle policy would be set for ${bucketName} (7 days retention)`);
    } catch (error) {
      console.warn(`Warning: Lifecycle policy not supported:`, error);
    }
  }
};

export const initializeMinio = async (): Promise<void> => {
  try {
    // 检查连接
    await minioClient.listBuckets();
    console.log('MinIO connection established');
    
    // 创建所有必需的存储桶
    for (const [key, bucketName] of Object.entries(minioConfig.buckets)) {
      const bucketExists = await minioClient.bucketExists(bucketName);
      
      if (!bucketExists) {
        await minioClient.makeBucket(bucketName, 'us-east-1');
        console.log(`✅ Bucket '${bucketName}' created successfully`);
        
        // 设置存储桶策略
        if (key === 'documents') {
          await setBucketPolicy(bucketName, minioConfig.policies.readWrite);
        } else if (key === 'temp') {
          await setBucketPolicy(bucketName, minioConfig.policies.writeOnly);
          await setLifecyclePolicy(bucketName);
        } else if (key === 'archives') {
          await setBucketPolicy(bucketName, minioConfig.policies.readOnly);
        }
      } else {
        console.log(`✓ Bucket '${bucketName}' already exists`);
      }
    }
    
    console.log('✅ MinIO initialization completed successfully');
  } catch (error) {
    console.error('❌ Error during MinIO initialization:', error);
    throw error;
  }
};

// 验证文件类型
export const validateFileType = (mimeType: string): boolean => {
  return minioConfig.allowedFileTypes.includes(mimeType);
};

// 验证文件大小
export const validateFileSize = (fileSize: number): boolean => {
  return fileSize <= minioConfig.maxFileSize;
};

// 生成唯一文件名
export const generateUniqueFileName = (originalName: string, caseId?: string): string => {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const randomSuffix = Math.random().toString(36).substring(2, 8);
  const fileExtension = originalName.split('.').pop();
  const baseName = originalName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9-_]/g, '-');
  
  const prefix = caseId ? `${caseId}/` : '';
  return `${prefix}${baseName}-${timestamp}-${randomSuffix}.${fileExtension}`;
};

// 健康检查
export const checkMinioHealth = async (): Promise<{ status: string; message: string }> => {
  try {
    await minioClient.listBuckets();
    return { status: 'healthy', message: 'MinIO is accessible and operational' };
  } catch (error) {
    return { status: 'unhealthy', message: `MinIO connection failed: ${error}` };
  }
};