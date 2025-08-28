import { Server, Socket } from 'socket.io';
import { Server as HttpServer } from 'http';
import * as jwt from 'jsonwebtoken';
import { uploadProgressService, UploadProgress } from '../services/uploadProgress.service';

export class UploadProgressWebSocket {
  private io: Server;
  private userSockets = new Map<string, Socket[]>(); // userId -> Socket[]

  constructor(httpServer: HttpServer) {
    this.io = new Server(httpServer, {
      cors: {
        origin: process.env.FRONTEND_URL || "http://localhost:3000",
        credentials: true
      },
      path: '/ws-upload-progress'
    });

    this.setupSocketHandlers();
    this.setupProgressListeners();
  }

  /**
   * 设置Socket.io事件处理
   */
  private setupSocketHandlers(): void {
    this.io.use(this.authenticateSocket.bind(this));

    this.io.on('connection', (socket: Socket) => {
      const userId = (socket as any).userId;
      console.log(`Upload progress WebSocket connected: ${userId}`);

      // 将socket添加到用户socket映射
      if (!this.userSockets.has(userId)) {
        this.userSockets.set(userId, []);
      }
      this.userSockets.get(userId)!.push(socket);

      // 发送当前用户的所有活跃上传进度
      this.sendActiveUploadsToUser(userId);

      // 处理客户端请求特定上传的进度
      socket.on('get-upload-progress', (uploadId: string) => {
        const progress = uploadProgressService.getProgress(uploadId);
        if (progress) {
          socket.emit('upload-progress', progress);
        }
      });

      // 处理取消上传请求
      socket.on('cancel-upload', (uploadId: string) => {
        const success = uploadProgressService.cancelUpload(uploadId);
        socket.emit('upload-cancelled', { uploadId, success });
      });

      // 连接断开处理
      socket.on('disconnect', () => {
        this.removeSocketFromUser(userId, socket);
        console.log(`Upload progress WebSocket disconnected: ${userId}`);
      });
    });
  }

  /**
   * 设置进度服务事件监听
   */
  private setupProgressListeners(): void {
    uploadProgressService.on('progress-started', (progress: UploadProgress) => {
      this.broadcastToUser(progress.uploadId, 'upload-started', progress);
    });

    uploadProgressService.on('progress-updated', (progress: UploadProgress) => {
      this.broadcastToUser(progress.uploadId, 'upload-progress', progress);
    });

    uploadProgressService.on('progress-processing', (progress: UploadProgress) => {
      this.broadcastToUser(progress.uploadId, 'upload-processing', progress);
    });

    uploadProgressService.on('progress-completed', (progress: UploadProgress) => {
      this.broadcastToUser(progress.uploadId, 'upload-completed', progress);
    });

    uploadProgressService.on('progress-failed', (progress: UploadProgress) => {
      this.broadcastToUser(progress.uploadId, 'upload-failed', progress);
    });

    uploadProgressService.on('progress-cancelled', (progress: UploadProgress) => {
      this.broadcastToUser(progress.uploadId, 'upload-cancelled', progress);
    });
  }

  /**
   * Socket认证中间件
   */
  private async authenticateSocket(socket: Socket, next: (err?: Error) => void): Promise<void> {
    try {
      const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.replace('Bearer ', '');
      
      if (!token) {
        return next(new Error('Authentication error: No token provided'));
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key') as any;
      (socket as any).userId = decoded.userId;
      
      next();
    } catch (error) {
      next(new Error('Authentication error: Invalid token'));
    }
  }

  /**
   * 向特定用户广播消息
   */
  private broadcastToUser(uploadId: string, event: string, data: any): void {
    // 这里需要根据uploadId找到对应的用户ID
    // 简化实现：向所有连接的用户广播（实际应用中需要根据上传ID找到对应用户）
    this.io.emit(event, data);
  }

  /**
   * 发送活跃上传列表给用户
   */
  private sendActiveUploadsToUser(userId: string): void {
    const userSockets = this.userSockets.get(userId);
    if (!userSockets) return;

    const activeUploads = uploadProgressService.getAllActiveUploads();
    userSockets.forEach(socket => {
      socket.emit('active-uploads', activeUploads);
    });
  }

  /**
   * 从用户socket映射中移除socket
   */
  private removeSocketFromUser(userId: string, socket: Socket): void {
    const userSockets = this.userSockets.get(userId);
    if (userSockets) {
      const index = userSockets.indexOf(socket);
      if (index > -1) {
        userSockets.splice(index, 1);
      }
      
      if (userSockets.length === 0) {
        this.userSockets.delete(userId);
      }
    }
  }

  /**
   * 获取连接统计
   */
  getConnectionStats(): {
    totalConnections: number;
    uniqueUsers: number;
    activeUploads: number;
  } {
    const totalConnections = Array.from(this.userSockets.values())
      .reduce((sum, sockets) => sum + sockets.length, 0);
    
    return {
      totalConnections,
      uniqueUsers: this.userSockets.size,
      activeUploads: uploadProgressService.getAllActiveUploads().length
    };
  }

  /**
   * 向特定socket发送消息
   */
  sendToSocket(socketId: string, event: string, data: any): boolean {
    const socket = this.io.sockets.sockets.get(socketId);
    if (socket) {
      socket.emit(event, data);
      return true;
    }
    return false;
  }

  /**
   * 广播给所有连接的客户端
   */
  broadcast(event: string, data: any): void {
    this.io.emit(event, data);
  }
}

// 导出WebSocket实例创建函数
export function createUploadProgressWebSocket(httpServer: HttpServer): UploadProgressWebSocket {
  return new UploadProgressWebSocket(httpServer);
}