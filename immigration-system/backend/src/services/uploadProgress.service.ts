import { EventEmitter } from 'events';
// import { Request } from 'express';

export interface UploadProgress {
  uploadId: string;
  fileName: string;
  totalSize: number;
  uploadedSize: number;
  percentage: number;
  status: 'uploading' | 'processing' | 'completed' | 'failed';
  startTime: Date;
  endTime?: Date;
  speed?: number; // bytes per second
  estimatedTimeRemaining?: number; // seconds
  error?: string;
}

export class UploadProgressService extends EventEmitter {
  private progressMap = new Map<string, UploadProgress>();

  /**
   * 开始跟踪上传进度
   */
  startTracking(uploadId: string, fileName: string, totalSize: number): UploadProgress {
    const progress: UploadProgress = {
      uploadId,
      fileName,
      totalSize,
      uploadedSize: 0,
      percentage: 0,
      status: 'uploading',
      startTime: new Date()
    };

    this.progressMap.set(uploadId, progress);
    this.emit('progress-started', progress);
    return progress;
  }

  /**
   * 更新上传进度
   */
  updateProgress(uploadId: string, uploadedSize: number): UploadProgress | null {
    const progress = this.progressMap.get(uploadId);
    if (!progress) {
      return null;
    }

    progress.uploadedSize = uploadedSize;
    progress.percentage = Math.round((uploadedSize / progress.totalSize) * 100);

    // 计算上传速度和预估剩余时间
    const elapsed = (new Date().getTime() - progress.startTime.getTime()) / 1000;
    if (elapsed > 0.001) { // 确保至少有1ms的时间差
      progress.speed = Math.round(uploadedSize / elapsed);
      
      if (progress.speed > 0) {
        const remainingBytes = progress.totalSize - uploadedSize;
        progress.estimatedTimeRemaining = Math.round(remainingBytes / progress.speed);
      }
    }

    this.progressMap.set(uploadId, progress);
    this.emit('progress-updated', progress);
    return progress;
  }

  /**
   * 设置处理状态
   */
  setProcessing(uploadId: string): UploadProgress | null {
    const progress = this.progressMap.get(uploadId);
    if (!progress) {
      return null;
    }

    progress.status = 'processing';
    progress.percentage = 100;
    this.progressMap.set(uploadId, progress);
    this.emit('progress-processing', progress);
    return progress;
  }

  /**
   * 完成上传
   */
  completeUpload(uploadId: string): UploadProgress | null {
    const progress = this.progressMap.get(uploadId);
    if (!progress) {
      return null;
    }

    progress.status = 'completed';
    progress.percentage = 100;
    progress.endTime = new Date();
    this.progressMap.set(uploadId, progress);
    this.emit('progress-completed', progress);

    // 30秒后清理进度记录
    setTimeout(() => {
      this.progressMap.delete(uploadId);
    }, 30000);

    return progress;
  }

  /**
   * 标记上传失败
   */
  failUpload(uploadId: string, error: string): UploadProgress | null {
    const progress = this.progressMap.get(uploadId);
    if (!progress) {
      return null;
    }

    progress.status = 'failed';
    progress.endTime = new Date();
    progress.error = error;
    this.progressMap.set(uploadId, progress);
    this.emit('progress-failed', progress);

    // 5分钟后清理进度记录
    setTimeout(() => {
      this.progressMap.delete(uploadId);
    }, 300000);

    return progress;
  }

  /**
   * 获取上传进度
   */
  getProgress(uploadId: string): UploadProgress | null {
    return this.progressMap.get(uploadId) || null;
  }

  /**
   * 获取所有进行中的上传
   */
  getAllActiveUploads(): UploadProgress[] {
    return Array.from(this.progressMap.values()).filter(
      progress => progress.status === 'uploading' || progress.status === 'processing'
    );
  }

  /**
   * 取消上传
   */
  cancelUpload(uploadId: string): boolean {
    const progress = this.progressMap.get(uploadId);
    if (!progress || progress.status === 'completed') {
      return false;
    }

    progress.status = 'failed';
    progress.error = 'Upload cancelled by user';
    progress.endTime = new Date();
    this.emit('progress-cancelled', progress);

    // 立即清理取消的上传记录
    setTimeout(() => {
      this.progressMap.delete(uploadId);
    }, 5000);

    return true;
  }

  /**
   * 清理过期的进度记录
   */
  cleanupExpiredProgress(): number {
    let cleaned = 0;
    const now = new Date();

    for (const [uploadId, progress] of this.progressMap.entries()) {
      const age = now.getTime() - progress.startTime.getTime();
      
      // 清理超过1小时的记录
      if (age > 3600000) {
        this.progressMap.delete(uploadId);
        cleaned++;
      }
    }

    return cleaned;
  }
}

// 导出单例实例
export const uploadProgressService = new UploadProgressService();

// 每10分钟清理一次过期记录
setInterval(() => {
  uploadProgressService.cleanupExpiredProgress();
}, 600000);