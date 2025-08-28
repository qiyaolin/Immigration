import { Server as SocketIOServer, Socket } from 'socket.io';
import * as jwt from 'jsonwebtoken';
import { ReviewTask } from '../models/ReviewTask';
import { User } from '../models/User';

/**
 * 通知类型枚举
 */
export enum NotificationType {
  TASK_ASSIGNED = 'task_assigned',
  TASK_REASSIGNED = 'task_reassigned', 
  TASK_ACCEPTED = 'task_accepted',
  TASK_REJECTED = 'task_rejected',
  TASK_COMPLETED = 'task_completed',
  TASK_CANCELLED = 'task_cancelled',
  TASK_OVERDUE = 'task_overdue',
  TASK_PRIORITY_CHANGED = 'task_priority_changed',
  WORKLOAD_ALERT = 'workload_alert',
  SYSTEM_MESSAGE = 'system_message'
}

/**
 * 通知数据接口
 */
interface NotificationData {
  type: NotificationType;
  taskId?: string;
  task?: Partial<ReviewTask>;
  assigneeId?: string;
  assignerId?: string;
  message: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

/**
 * 用户连接信息接口
 */
interface UserConnection {
  userId: string;
  socketId: string;
  role: string;
  email: string;
  connectedAt: Date;
  lastActivity: Date;
}

/**
 * 审核任务通知WebSocket服务
 * 处理审核任务相关的实时通知
 */
export class ReviewTaskNotificationService {
  private io: SocketIOServer;
  private userConnections: Map<string, UserConnection> = new Map();
  private socketToUser: Map<string, string> = new Map();

  constructor(io: SocketIOServer) {
    this.io = io;
    this.setupSocketHandlers();
    this.startHeartbeatCheck();
  }

  /**
   * 设置Socket.IO事件处理器
   */
  private setupSocketHandlers(): void {
    this.io.on('connection', (socket: Socket) => {
      this.handleConnection(socket);
      
      socket.on('disconnect', () => {
        this.handleDisconnection(socket);
      });

      socket.on('heartbeat', () => {
        this.handleHeartbeat(socket);
      });

      socket.on('mark_notification_read', (data) => {
        this.handleMarkNotificationRead(socket, data);
      });

      socket.on('subscribe_to_case', (data) => {
        this.handleSubscribeToCase(socket, data);
      });

      socket.on('unsubscribe_from_case', (data) => {
        this.handleUnsubscribeFromCase(socket, data);
      });
    });
  }

  /**
   * 处理新连接
   */
  private async handleConnection(socket: Socket): Promise<void> {
    try {
      // 验证JWT令牌
      const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.replace('Bearer ', '');
      
      if (!token) {
        socket.emit('auth_error', { message: '未提供认证令牌' });
        socket.disconnect();
        return;
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET!) as any;
      const userId = decoded.id;

      // 验证用户权限（只有审核员和管理员可以接收通知）
      if (!['document_processor', 'admin', 'consultant'].includes(decoded.role)) {
        socket.emit('auth_error', { message: '权限不足' });
        socket.disconnect();
        return;
      }

      // 记录用户连接
      const userConnection: UserConnection = {
        userId,
        socketId: socket.id,
        role: decoded.role,
        email: decoded.email,
        connectedAt: new Date(),
        lastActivity: new Date()
      };

      this.userConnections.set(userId, userConnection);
      this.socketToUser.set(socket.id, userId);

      // 加入用户特定的房间
      socket.join(`user_${userId}`);
      socket.join(`role_${decoded.role}`);

      console.log(`用户 ${decoded.email} 连接到审核任务通知服务`);

      // 发送连接成功确认
      socket.emit('connected', {
        message: '已连接到审核任务通知服务',
        userId,
        connectedAt: new Date()
      });

      // 发送未读通知数量
      const unreadCount = await this.getUnreadNotificationCount(userId);
      socket.emit('unread_count', { count: unreadCount });

    } catch (error) {
      console.error('连接处理失败:', error);
      socket.emit('auth_error', { message: '认证失败' });
      socket.disconnect();
    }
  }

  /**
   * 处理连接断开
   */
  private handleDisconnection(socket: Socket): void {
    const userId = this.socketToUser.get(socket.id);
    
    if (userId) {
      const userConnection = this.userConnections.get(userId);
      if (userConnection) {
        console.log(`用户 ${userConnection.email} 断开审核任务通知服务连接`);
      }
      
      this.userConnections.delete(userId);
      this.socketToUser.delete(socket.id);
    }
  }

  /**
   * 处理心跳
   */
  private handleHeartbeat(socket: Socket): void {
    const userId = this.socketToUser.get(socket.id);
    if (userId) {
      const userConnection = this.userConnections.get(userId);
      if (userConnection) {
        userConnection.lastActivity = new Date();
        socket.emit('heartbeat_ack', { timestamp: new Date() });
      }
    }
  }

  /**
   * 处理标记通知为已读
   */
  private handleMarkNotificationRead(socket: Socket, data: { notificationId: string }): void {
    const userId = this.socketToUser.get(socket.id);
    if (userId) {
      // 这里可以实现标记通知为已读的逻辑
      console.log(`用户 ${userId} 标记通知 ${data.notificationId} 为已读`);
    }
  }

  /**
   * 处理订阅案例通知
   */
  private handleSubscribeToCase(socket: Socket, data: { caseId: string }): void {
    socket.join(`case_${data.caseId}`);
    socket.emit('subscribed_to_case', { caseId: data.caseId });
  }

  /**
   * 处理取消订阅案例通知
   */
  private handleUnsubscribeFromCase(socket: Socket, data: { caseId: string }): void {
    socket.leave(`case_${data.caseId}`);
    socket.emit('unsubscribed_from_case', { caseId: data.caseId });
  }

  /**
   * 发送任务分配通知
   */
  async notifyTaskAssigned(task: ReviewTask, assignee: User, assigner?: User): Promise<void> {
    const notification: NotificationData = {
      type: NotificationType.TASK_ASSIGNED,
      taskId: task.id,
      task: {
        id: task.id,
        task_type: task.task_type,
        priority: task.priority,
        due_date: task.due_date,
        document_id: task.document_id,
        case_id: task.case_id
      },
      assigneeId: assignee.id,
      assignerId: assigner?.id,
      message: `您收到一个新的${task.getTaskTypeDescription()}任务`,
      timestamp: new Date(),
      metadata: {
        taskTypeDescription: task.getTaskTypeDescription(),
        priorityDescription: task.getPriorityDescription(),
        urgencyScore: task.getUrgencyScore()
      }
    };

    // 发送给被分配的审核员
    this.io.to(`user_${assignee.id}`).emit('notification', notification);

    // 如果有分配者，也发送确认通知
    if (assigner) {
      const assignerNotification: NotificationData = {
        ...notification,
        message: `您的任务已分配给 ${assignee.email}`,
        assigneeId: assignee.id
      };
      this.io.to(`user_${assigner.id}`).emit('notification', assignerNotification);
    }

    // 发送给案例相关的所有用户
    this.io.to(`case_${task.case_id}`).emit('case_task_update', notification);
  }

  /**
   * 发送任务重新分配通知
   */
  async notifyTaskReassigned(task: ReviewTask, newAssignee: User, oldAssignee: User, reason?: string): Promise<void> {
    const notification: NotificationData = {
      type: NotificationType.TASK_REASSIGNED,
      taskId: task.id,
      task: {
        id: task.id,
        task_type: task.task_type,
        priority: task.priority,
        due_date: task.due_date
      },
      assigneeId: newAssignee.id,
      message: `任务已重新分配给您`,
      timestamp: new Date(),
      metadata: {
        oldAssigneeEmail: oldAssignee.email,
        reason: reason || '未提供原因'
      }
    };

    // 通知新的分配者
    this.io.to(`user_${newAssignee.id}`).emit('notification', notification);

    // 通知原分配者
    const oldAssigneeNotification: NotificationData = {
      ...notification,
      message: `您的任务已重新分配给 ${newAssignee.email}`,
      assigneeId: oldAssignee.id
    };
    this.io.to(`user_${oldAssignee.id}`).emit('notification', oldAssigneeNotification);

    // 通知管理员
    this.io.to('role_admin').emit('admin_notification', {
      ...notification,
      message: `任务从 ${oldAssignee.email} 重新分配给 ${newAssignee.email}`
    });
  }

  /**
   * 发送任务接受通知
   */
  async notifyTaskAccepted(task: ReviewTask, assignee: User): Promise<void> {
    const notification: NotificationData = {
      type: NotificationType.TASK_ACCEPTED,
      taskId: task.id,
      assigneeId: assignee.id,
      message: `${assignee.email} 已接受${task.getTaskTypeDescription()}任务`,
      timestamp: new Date()
    };

    // 通知分配者
    if (task.assigned_by) {
      this.io.to(`user_${task.assigned_by}`).emit('notification', notification);
    }

    // 通知案例相关用户
    this.io.to(`case_${task.case_id}`).emit('case_task_update', notification);
  }

  /**
   * 发送任务拒绝通知
   */
  async notifyTaskRejected(task: ReviewTask, assignee: User, reason?: string): Promise<void> {
    const notification: NotificationData = {
      type: NotificationType.TASK_REJECTED,
      taskId: task.id,
      assigneeId: assignee.id,
      message: `${assignee.email} 拒绝了${task.getTaskTypeDescription()}任务`,
      timestamp: new Date(),
      metadata: {
        reason: reason || '未提供原因'
      }
    };

    // 通知分配者
    if (task.assigned_by) {
      this.io.to(`user_${task.assigned_by}`).emit('notification', notification);
    }

    // 通知管理员
    this.io.to('role_admin').emit('admin_notification', notification);

    // 通知案例相关用户
    this.io.to(`case_${task.case_id}`).emit('case_task_update', notification);
  }

  /**
   * 发送任务完成通知
   */
  async notifyTaskCompleted(task: ReviewTask, assignee: User): Promise<void> {
    const notification: NotificationData = {
      type: NotificationType.TASK_COMPLETED,
      taskId: task.id,
      assigneeId: assignee.id,
      message: `${task.getTaskTypeDescription()}任务已完成 - ${task.getReviewResultDescription()}`,
      timestamp: new Date(),
      metadata: {
        reviewResult: task.review_result,
        reviewComments: task.review_comments
      }
    };

    // 通知分配者
    if (task.assigned_by) {
      this.io.to(`user_${task.assigned_by}`).emit('notification', notification);
    }

    // 通知案例相关用户
    this.io.to(`case_${task.case_id}`).emit('case_task_update', notification);

    // 如果需要后续审核，通知管理员
    if (task.review_result === 'needs_revision' || task.review_result === 'requires_clarification') {
      this.io.to('role_admin').emit('admin_notification', {
        ...notification,
        message: `任务完成但需要进一步处理: ${task.review_result}`
      });
    }
  }

  /**
   * 发送任务取消通知
   */
  async notifyTaskCancelled(task: ReviewTask, cancelledBy: User, reason?: string): Promise<void> {
    const notification: NotificationData = {
      type: NotificationType.TASK_CANCELLED,
      taskId: task.id,
      message: `${task.getTaskTypeDescription()}任务已被取消`,
      timestamp: new Date(),
      metadata: {
        cancelledBy: cancelledBy.email,
        reason: reason || '未提供原因'
      }
    };

    // 通知被分配的审核员
    this.io.to(`user_${task.assigned_to}`).emit('notification', notification);

    // 通知案例相关用户
    this.io.to(`case_${task.case_id}`).emit('case_task_update', notification);
  }

  /**
   * 发送任务逾期提醒
   */
  async notifyTaskOverdue(task: ReviewTask): Promise<void> {
    const notification: NotificationData = {
      type: NotificationType.TASK_OVERDUE,
      taskId: task.id,
      assigneeId: task.assigned_to,
      message: `${task.getTaskTypeDescription()}任务已逾期`,
      timestamp: new Date(),
      metadata: {
        dueDate: task.due_date,
        overdueDays: task.due_date ? Math.ceil((new Date().getTime() - task.due_date.getTime()) / (1000 * 60 * 60 * 24)) : 0
      }
    };

    // 通知被分配的审核员
    this.io.to(`user_${task.assigned_to}`).emit('notification', notification);

    // 通知分配者
    if (task.assigned_by) {
      this.io.to(`user_${task.assigned_by}`).emit('notification', notification);
    }

    // 通知管理员
    this.io.to('role_admin').emit('admin_notification', notification);
  }

  /**
   * 发送工作负载警告
   */
  async notifyWorkloadAlert(userId: string, currentLoad: number, maxLoad: number): Promise<void> {
    const utilization = (currentLoad / maxLoad) * 100;
    const notification: NotificationData = {
      type: NotificationType.WORKLOAD_ALERT,
      message: `工作负载较高：当前 ${currentLoad}/${maxLoad} 任务 (${utilization.toFixed(1)}%)`,
      timestamp: new Date(),
      metadata: {
        currentLoad,
        maxLoad,
        utilization
      }
    };

    // 通知用户
    this.io.to(`user_${userId}`).emit('notification', notification);

    // 如果负载过高，通知管理员
    if (utilization > 85) {
      this.io.to('role_admin').emit('admin_notification', {
        ...notification,
        message: `审核员工作负载过高 - ${utilization.toFixed(1)}%`
      });
    }
  }

  /**
   * 发送系统消息
   */
  async notifySystemMessage(message: string, targetUsers?: string[], targetRoles?: string[]): Promise<void> {
    const notification: NotificationData = {
      type: NotificationType.SYSTEM_MESSAGE,
      message,
      timestamp: new Date()
    };

    if (targetUsers && targetUsers.length > 0) {
      targetUsers.forEach(userId => {
        this.io.to(`user_${userId}`).emit('system_message', notification);
      });
    }

    if (targetRoles && targetRoles.length > 0) {
      targetRoles.forEach(role => {
        this.io.to(`role_${role}`).emit('system_message', notification);
      });
    }

    // 如果没有指定目标，发送给所有连接的用户
    if (!targetUsers && !targetRoles) {
      this.io.emit('system_message', notification);
    }
  }

  /**
   * 获取在线用户列表
   */
  getOnlineUsers(): UserConnection[] {
    return Array.from(this.userConnections.values());
  }

  /**
   * 获取特定用户的连接状态
   */
  getUserConnectionStatus(userId: string): UserConnection | null {
    return this.userConnections.get(userId) || null;
  }

  /**
   * 检查用户是否在线
   */
  isUserOnline(userId: string): boolean {
    return this.userConnections.has(userId);
  }

  /**
   * 启动心跳检查
   */
  private startHeartbeatCheck(): void {
    setInterval(() => {
      const now = new Date();
      const timeoutThreshold = 5 * 60 * 1000; // 5分钟超时

      this.userConnections.forEach((connection, userId) => {
        if (now.getTime() - connection.lastActivity.getTime() > timeoutThreshold) {
          console.log(`用户 ${connection.email} 连接超时，断开连接`);
          const socket = this.io.sockets.sockets.get(connection.socketId);
          if (socket) {
            socket.disconnect();
          }
          this.userConnections.delete(userId);
          this.socketToUser.delete(connection.socketId);
        }
      });
    }, 60 * 1000); // 每分钟检查一次
  }

  /**
   * 获取未读通知数量（模拟实现）
   */
  private async getUnreadNotificationCount(_userId: string): Promise<number> {
    // 这里应该从数据库查询未读通知数量
    // 当前返回模拟数据
    return Math.floor(Math.random() * 10);
  }

  /**
   * 广播任务状态更新
   */
  async broadcastTaskStatusUpdate(task: ReviewTask, action: string, userId?: string): Promise<void> {
    const updateData = {
      taskId: task.id,
      status: task.status,
      action,
      updatedBy: userId,
      timestamp: new Date(),
      task: {
        id: task.id,
        task_type: task.task_type,
        priority: task.priority,
        status: task.status,
        review_result: task.review_result,
        case_id: task.case_id,
        document_id: task.document_id
      }
    };

    // 发送给案例相关的所有用户
    this.io.to(`case_${task.case_id}`).emit('task_status_update', updateData);

    // 发送给审核员
    this.io.to(`user_${task.assigned_to}`).emit('task_status_update', updateData);

    // 如果有分配者，也发送给分配者
    if (task.assigned_by) {
      this.io.to(`user_${task.assigned_by}`).emit('task_status_update', updateData);
    }
  }
}

export default ReviewTaskNotificationService;