import { minioClient, minioConfig, validateFileType, validateFileSize, generateUniqueFileName } from '../config/minio';
import { Readable } from 'stream';

export interface UploadResult {
  fileName: string;
  filePath: string;
  fileSize: number;
  etag: string;
  bucket: string;
}

export interface FileMetadata {
  originalName: string;
  mimeType: string;
  size: number;
  uploadedBy: string;
  caseId?: string;
  uploadedAt: Date;
  tags?: Record<string, string>;
}

export class MinioService {
  // 上传文件到指定存储桶
  async uploadFile(
    file: Buffer | Readable,
    fileName: string,
    metadata: FileMetadata,
    bucketType: 'documents' | 'temp' | 'archives' = 'documents'
  ): Promise<UploadResult> {
    const bucket = minioConfig.buckets[bucketType];
    
    try {
      // 验证文件类型和大小
      if (!validateFileType(metadata.mimeType)) {
        throw new Error(`Unsupported file type: ${metadata.mimeType}`);
      }
      
      if (!validateFileSize(metadata.size)) {
        throw new Error(`File size exceeds limit: ${metadata.size} bytes`);
      }
      
      // 生成唯一文件名
      const uniqueFileName = generateUniqueFileName(fileName, metadata.caseId);
      
      // 准备元数据
      const minioMetadata = {
        'Content-Type': metadata.mimeType,
        'Original-Name': metadata.originalName,
        'Uploaded-By': metadata.uploadedBy,
        'Uploaded-At': metadata.uploadedAt.toISOString(),
        'Case-Id': metadata.caseId || '',
        ...metadata.tags
      };
      
      // 上传文件
      const result = await minioClient.putObject(
        bucket,
        uniqueFileName,
        file,
        metadata.size,
        minioMetadata
      );
      
      return {
        fileName: uniqueFileName,
        filePath: `${bucket}/${uniqueFileName}`,
        fileSize: metadata.size,
        etag: result.etag,
        bucket
      };
    } catch (error) {
      console.error('MinIO upload error:', error);
      throw new Error(`Failed to upload file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  // 下载文件
  async downloadFile(bucket: string, fileName: string): Promise<Readable> {
    try {
      const stream = await minioClient.getObject(bucket, fileName);
      return stream;
    } catch (error) {
      console.error('MinIO download error:', error);
      throw new Error(`Failed to download file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  // 获取文件信息
  async getFileInfo(bucket: string, fileName: string): Promise<any> {
    try {
      const stat = await minioClient.statObject(bucket, fileName);
      return stat;
    } catch (error) {
      console.error('MinIO stat error:', error);
      throw new Error(`Failed to get file info: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  // 生成预签名URL用于下载
  async generatePresignedUrl(
    bucket: string, 
    fileName: string, 
    expiresIn: number = 3600
  ): Promise<string> {
    try {
      const url = await minioClient.presignedGetObject(bucket, fileName, expiresIn);
      return url;
    } catch (error) {
      console.error('MinIO presigned URL error:', error);
      throw new Error(`Failed to generate presigned URL: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  // 生成预签名URL用于上传
  async generateUploadUrl(
    bucket: string,
    fileName: string,
    expiresIn: number = 3600
  ): Promise<string> {
    try {
      const url = await minioClient.presignedPutObject(bucket, fileName, expiresIn);
      return url;
    } catch (error) {
      console.error('MinIO upload URL error:', error);
      throw new Error(`Failed to generate upload URL: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  // 删除文件
  async deleteFile(bucket: string, fileName: string): Promise<void> {
    try {
      await minioClient.removeObject(bucket, fileName);
    } catch (error) {
      console.error('MinIO delete error:', error);
      throw new Error(`Failed to delete file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  // 批量删除文件
  async deleteFiles(bucket: string, fileNames: string[]): Promise<void> {
    try {
      // 逐个删除文件（MinIO客户端的批量删除API可能有版本差异）
      for (const fileName of fileNames) {
        await minioClient.removeObject(bucket, fileName);
      }
    } catch (error) {
      console.error('MinIO batch delete error:', error);
      throw new Error(`Failed to delete files: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  // 列出文件
  async listFiles(
    bucket: string, 
    prefix?: string, 
    recursive: boolean = false
  ): Promise<Array<{ name: string; lastModified: Date; etag: string; size: number }>> {
    try {
      const objects: Array<any> = [];
      
      return new Promise((resolve, reject) => {
        const stream = minioClient.listObjects(bucket, prefix, recursive);
        
        stream.on('data', (obj) => {
          objects.push({
            name: obj.name,
            lastModified: obj.lastModified,
            etag: obj.etag,
            size: obj.size
          });
        });
        
        stream.on('end', () => {
          resolve(objects);
        });
        
        stream.on('error', (error) => {
          console.error('MinIO list error:', error);
          reject(new Error(`Failed to list files: ${error.message}`));
        });
      });
    } catch (error) {
      console.error('MinIO list error:', error);
      throw new Error(`Failed to list files: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  // 复制文件
  async copyFile(
    sourceBucket: string,
    sourceFileName: string,
    destBucket: string,
    destFileName: string
  ): Promise<void> {
    try {
      // 使用简单的复制方法：先下载再上传
      const sourceStream = await this.downloadFile(sourceBucket, sourceFileName);
      const fileInfo = await this.getFileInfo(sourceBucket, sourceFileName);
      
      // 创建简单的元数据
      const metadata: FileMetadata = {
        originalName: destFileName,
        mimeType: 'application/octet-stream',
        size: fileInfo.size,
        uploadedBy: 'system',
        uploadedAt: new Date()
      };
      
      await this.uploadFile(sourceStream, destFileName, metadata, 'documents');
    } catch (error) {
      console.error('MinIO copy error:', error);
      throw new Error(`Failed to copy file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  // 移动文件（复制后删除原文件）
  async moveFile(
    sourceBucket: string,
    sourceFileName: string,
    destBucket: string,
    destFileName: string
  ): Promise<void> {
    try {
      await this.copyFile(sourceBucket, sourceFileName, destBucket, destFileName);
      await this.deleteFile(sourceBucket, sourceFileName);
    } catch (error) {
      console.error('MinIO move error:', error);
      throw new Error(`Failed to move file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  // 归档文件到archives存储桶
  async archiveFile(
    sourceBucket: string,
    fileName: string,
    archivePrefix?: string
  ): Promise<void> {
    try {
      const archiveBucket = minioConfig.buckets.archives;
      const archiveFileName = archivePrefix 
        ? `${archivePrefix}/${fileName}`
        : `archived-${new Date().toISOString().split('T')[0]}/${fileName}`;
      
      await this.moveFile(sourceBucket, fileName, archiveBucket, archiveFileName);
    } catch (error) {
      console.error('MinIO archive error:', error);
      throw new Error(`Failed to archive file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  // 检查文件是否存在
  async fileExists(bucket: string, fileName: string): Promise<boolean> {
    try {
      await minioClient.statObject(bucket, fileName);
      return true;
    } catch (error) {
      return false;
    }
  }
  
  // 获取存储桶使用统计
  async getBucketStats(bucket: string): Promise<{
    fileCount: number;
    totalSize: number;
    lastModified?: Date;
  }> {
    try {
      const files = await this.listFiles(bucket, undefined, true);
      
      return {
        fileCount: files.length,
        totalSize: files.reduce((sum, file) => sum + file.size, 0),
        lastModified: files.length > 0 
          ? new Date(Math.max(...files.map(f => f.lastModified.getTime())))
          : undefined
      };
    } catch (error) {
      console.error('MinIO stats error:', error);
      throw new Error(`Failed to get bucket stats: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  // 清理临时文件（删除超过指定天数的文件）
  async cleanupTempFiles(daysOld: number = 7): Promise<number> {
    try {
      const tempBucket = minioConfig.buckets.temp;
      const files = await this.listFiles(tempBucket);
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysOld);
      
      const filesToDelete = files.filter(file => file.lastModified < cutoffDate);
      
      if (filesToDelete.length > 0) {
        await this.deleteFiles(tempBucket, filesToDelete.map(f => f.name));
      }
      
      return filesToDelete.length;
    } catch (error) {
      console.error('MinIO cleanup error:', error);
      throw new Error(`Failed to cleanup temp files: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
}

// 单例实例
export const minioService = new MinioService();