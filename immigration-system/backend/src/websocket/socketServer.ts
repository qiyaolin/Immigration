import { Server, Socket } from 'socket.io';
import { Server as HttpServer } from 'http';
import * as jwt from 'jsonwebtoken';
import { Repository } from 'typeorm';
import { User } from '../models/User';
import { Case } from '../models/Case';
import { AppDataSource } from '../config/database';
import { logger } from '../config/logging';
import ReviewTaskNotificationService from './reviewTaskNotification.websocket';
import CollaborationService from '../services/collaborationService';
import { 
  SocketEvents, 
  CollaborationSession, 
  SessionParticipant, 
  FieldUpdate, 
  SocketUser 
} from '../types/socket';

interface SessionData {
  caseId: string;
  documentId: string;
  participants: Map<string, SessionParticipant>;
  lockedFields: Map<string, string>; // field -> userId
  lastActivity: Date;
}

export class SocketServer {
  private io: Server;
  private sessions: Map<string, SessionData> = new Map();
  private userSockets: Map<string, Socket> = new Map();

  constructor(httpServer: HttpServer) {
    this.io = new Server(httpServer, {
      cors: {
        origin: process.env.FRONTEND_URL || "http://localhost:5173",
        methods: ["GET", "POST"],
        credentials: true
      },
      transports: ['websocket'],
      pingInterval: 30000,
      pingTimeout: 60000,
      connectionStateRecovery: {
        maxDisconnectionDuration: 2 * 60 * 1000,
        skipMiddlewares: true,
      }
    });

    this.setupAuthentication();
    this.setupEventHandlers();
    
    logger.info('✅ SocketServer initialized successfully');
  }

  private setupAuthentication() {
    this.io.use(async (socket, next) => {
      try {
        const token = socket.handshake.auth?.token;
        
        // Log authentication attempt with client info
        const clientIp = socket.handshake.address;
        const userAgent = socket.handshake.headers['user-agent'];
        logger.info(`Socket connection attempt from ${clientIp} (${userAgent})`);

        if (!token) {
          logger.warn(`Socket authentication failed: No token provided from ${clientIp}`);
          return next(new Error('Authentication error: No token provided'));
        }

        // Validate JWT token
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'default-secret') as {
          userId: string;
          email: string;
          role: string;
          iat?: number;
          exp?: number;
        };

        if (!decoded.userId || !decoded.email) {
          logger.warn(`Invalid token structure for socket connection from ${clientIp}`);
          return next(new Error('Authentication error: Invalid token format'));
        }

        const userRepository = AppDataSource.getRepository(User) as Repository<User>;
        const user = await userRepository.findOne({ 
          where: { id: decoded.userId },
          select: ['id', 'email', 'role', 'status']
        });

        if (!user) {
          logger.warn(`Socket authentication failed: User ${decoded.userId} not found`);
          return next(new Error('Authentication error: User not found'));
        }

        if (user.status !== 'active') {
          logger.warn(`Socket authentication failed: User ${decoded.userId} is not active (status: ${user.status})`);
          return next(new Error('Authentication error: User account is not active'));
        }

        // Store user info in socket
        (socket as any).userId = user.id;
        (socket as any).userEmail = user.email;
        (socket as any).userRole = user.role;
        
        logger.info(`Socket authenticated successfully for user ${user.email} (${user.id}) from ${clientIp}`);
        next();
      } catch (error: any) {
        const clientIp = socket.handshake.address;
        
        if (error.name === 'JsonWebTokenError') {
          logger.warn(`Socket authentication failed: Invalid token format from ${clientIp}`);
          return next(new Error('Authentication error: Invalid token format'));
        } else if (error.name === 'TokenExpiredError') {
          logger.warn(`Socket authentication failed: Token expired from ${clientIp}`);
          return next(new Error('Authentication error: Token expired'));
        } else {
          logger.error(`Socket authentication error from ${clientIp}:`, error);
          return next(new Error('Authentication error: Internal server error'));
        }
      }
    });
  }

  private setupEventHandlers() {
    this.io.on('connection', (socket: Socket) => {
      const userId = (socket as any).userId;
      const userEmail = (socket as any).userEmail;
      
      logger.info(`User ${userEmail} connected via WebSocket`);
      
      // Store user socket reference
      this.userSockets.set(userId, socket);

      // Handle heartbeat
      socket.on(SocketEvents.PING, () => {
        logger.debug(`Received ping from ${userEmail}`);
        socket.emit(SocketEvents.PONG);
      });

      // Handle case collaboration join
      socket.on(SocketEvents.JOIN_CASE_SESSION, async (data) => {
        await this.handleJoinCaseSession(socket, data);
      });

      // Handle field updates
      socket.on(SocketEvents.UPDATE_FIELD, async (data) => {
        await this.handleFieldUpdate(socket, data);
      });

      // Handle field lock/unlock
      socket.on(SocketEvents.LOCK_FIELD, async (data) => {
        await this.handleFieldLock(socket, data);
      });

      socket.on(SocketEvents.UNLOCK_FIELD, async (data) => {
        await this.handleFieldUnlock(socket, data);
      });

      // Handle leave session
      socket.on(SocketEvents.LEAVE_CASE_SESSION, async (data) => {
        await this.handleLeaveCaseSession(socket, data);
      });

      // Handle user disconnect
      socket.on('disconnect', (reason) => {
        this.handleDisconnect(socket, reason);
      });

      // Send welcome message
      socket.emit(SocketEvents.CONNECTED, {
        message: 'Connected to case collaboration system',
        userId: userId,
        timestamp: new Date()
      });
    });
  }

  public getActiveSessionsCount(): number {
    return this.sessions.size;
  }

  public getActiveSessions(): CollaborationSession[] {
    const sessions: CollaborationSession[] = [];
    
    this.sessions.forEach((session, sessionKey) => {
      const participants: SessionParticipant[] = Array.from(session.participants.values());
      
      sessions.push({
        caseId: session.caseId,
        documentId: session.documentId,
        participants: participants,
        lockedFields: Object.fromEntries(session.lockedFields),
        lastActivity: session.lastActivity,
        sessionKey: sessionKey
      });
    });

    return sessions;
  }

  public async notifyUser(userId: string, event: string, data: any) {
    const userSocket = this.userSockets.get(userId);
    if (userSocket && userSocket.connected) {
      userSocket.emit(event, data);
      logger.debug(`Notified user ${userId} with event ${event}`);
      return true;
    }
    return false;
  }

  public async broadcastToCase(caseId: string, event: string, data: any, excludeUserId?: string) {
    logger.debug(`Broadcasting ${event} to case ${caseId}`, { data, excludeUserId });
    
    // Find all sessions for this case
    for (const [sessionKey, session] of this.sessions.entries()) {
      if (session.caseId === caseId) {
        // Broadcast to all participants in the session
        for (const participant of session.participants.values()) {
          if (excludeUserId && participant.userId === excludeUserId) {
            continue;
          }
          
          const userSocket = this.userSockets.get(participant.userId);
          if (userSocket && userSocket.connected) {
            userSocket.emit(event, data);
          }
        }
      }
    }
  }

  public async forceDisconnectUser(userId: string, reason: string = 'Administrative disconnect') {
    const userSocket = this.userSockets.get(userId);
    if (userSocket) {
      userSocket.emit(SocketEvents.FORCE_DISCONNECT, { reason });
      userSocket.disconnect(true);
      this.userSockets.delete(userId);
      
      // Clean up user from all sessions
      this.removeUserFromAllSessions(userId);
      
      logger.info(`Force disconnected user ${userId}: ${reason}`);
    }
  }

  public getConnectedUsersCount(): number {
    return Array.from(this.userSockets.values()).filter(socket => socket.connected).length;
  }

  public getSessionParticipants(caseId: string, documentId?: string): SessionParticipant[] {
    const sessionKey = `${caseId}:${documentId || 'general'}`;
    const session = this.sessions.get(sessionKey);
    
    if (!session) {
      return [];
    }

    return Array.from(session.participants.values());
  }

  public async cleanup() {
    // Disconnect all clients
    this.io.disconnectSockets();
    
    // Clear internal state
    this.sessions.clear();
    this.userSockets.clear();
    
    logger.info('SocketServer cleanup completed');
  }

  public getSessionInfo(sessionKey: string) {
    return this.sessions.get(sessionKey);
  }

  public getAllSessions() {
    return Array.from(this.sessions.entries()).map(([key, session]) => ({
      sessionKey: key,
      ...session,
      participants: Array.from(session.participants.values()),
      lockedFields: Object.fromEntries(session.lockedFields)
    }));
  }

  private async handleJoinCaseSession(socket: Socket, data: any) {
    try {
      const { caseId, role } = data;
      
      // Verify case access
      const caseRepository = AppDataSource.getRepository(Case) as Repository<Case>;
      const caseEntity = await caseRepository.findOne({ 
        where: { id: caseId }
      });

      if (!caseEntity) {
        socket.emit('error', { message: 'Case not found' });
        return;
      }

      const userId = (socket as any).userId;
      const userEmail = (socket as any).userEmail;
      const userRole = (socket as any).userRole;
      
      // Create session key and participant info
      const sessionKey = `${caseId}:${data.documentId || 'general'}`;
      
      if (!this.sessions.has(sessionKey)) {
        this.sessions.set(sessionKey, {
          caseId: caseId,
          documentId: data.documentId || 'general',
          participants: new Map(),
          lockedFields: new Map(),
          lastActivity: new Date()
        });
        
        logger.info(`Created new collaboration session for case ${caseId}`);
      }

      const session = this.sessions.get(sessionKey)!;
      
      // Add participant to session
      const participant: SessionParticipant = {
        userId: userId,
        email: userEmail,
        role: role || userRole,
        joinedAt: new Date(),
        isActive: true,
        lastActivity: new Date()
      };

      session.participants.set(userId, participant);
      session.lastActivity = new Date();
      
      // Join socket room
      socket.join(sessionKey);
      
      // Notify others in the session
      socket.to(sessionKey).emit(SocketEvents.USER_JOINED_SESSION, {
        user: participant,
        sessionKey: sessionKey
      });
      
      // Send current session state to the joining user
      socket.emit(SocketEvents.SESSION_STATE, {
        participants: Array.from(session.participants.values()),
        lockedFields: Object.fromEntries(session.lockedFields),
        lastActivity: session.lastActivity
      });

      logger.info(`User ${userEmail} joined collaboration session for case ${caseId}`);
      
    } catch (error: any) {
      logger.error('Error in handleJoinCaseSession:', error);
      socket.emit('error', { message: 'Failed to join collaboration session' });
    }
  }

  private async handleFieldUpdate(socket: Socket, data: any) {
    try {
      const { caseId, documentId, fieldName, fieldValue, sessionKey: providedSessionKey } = data;
      const sessionKey = providedSessionKey || `${caseId}:${documentId || 'general'}`;
      const session = this.sessions.get(sessionKey);

      if (!session) {
        socket.emit('error', { message: 'Session not found' });
        return;
      }

      const userId = (socket as any).userId;
      const userEmail = (socket as any).userEmail;

      // Check if field is locked by another user
      const lockedByUser = session.lockedFields.get(fieldName);
      if (lockedByUser && lockedByUser !== userId) {
        const lockingParticipant = session.participants.get(lockedByUser);
        socket.emit(SocketEvents.FIELD_LOCKED, {
          fieldName: fieldName,
          lockedBy: lockingParticipant
        });
        return;
      }

      // Update session activity
      const participant = session.participants.get(userId);
      if (participant) {
        participant.lastActivity = new Date();
      }
      session.lastActivity = new Date();

      // Broadcast field update to other participants
      const fieldUpdate: FieldUpdate = {
        fieldName: fieldName,
        fieldValue: fieldValue,
        updatedBy: {
          userId: userId,
          email: userEmail,
          role: (socket as any).userRole
        },
        timestamp: new Date(),
        sessionKey: sessionKey
      };

      socket.to(sessionKey).emit(SocketEvents.FIELD_UPDATED, fieldUpdate);
      
      logger.info(`Field ${fieldName} updated by ${userEmail} in session ${sessionKey}`);
      
    } catch (error: any) {
      logger.error('Error in handleFieldUpdate:', error);
      socket.emit('error', { message: 'Failed to update field' });
    }
  }

  private async handleFieldLock(socket: Socket, data: any) {
    try {
      const { fieldName, sessionKey } = data;
      const session = this.sessions.get(sessionKey);

      if (!session) {
        socket.emit('error', { message: 'Session not found' });
        return;
      }

      const userId = (socket as any).userId;
      const existingLock = session.lockedFields.get(fieldName);

      if (existingLock && existingLock !== userId) {
        const lockingParticipant = session.participants.get(existingLock);
        socket.emit(SocketEvents.FIELD_LOCKED, {
          fieldName: fieldName,
          lockedBy: lockingParticipant
        });
        return;
      }

      // Lock the field
      session.lockedFields.set(fieldName, userId);
      
      // Notify all participants
      this.io.to(sessionKey).emit(SocketEvents.FIELD_LOCKED, {
        fieldName: fieldName,
        lockedBy: session.participants.get(userId)
      });

      logger.info(`Field ${fieldName} locked by user ${userId} in session ${sessionKey}`);
      
    } catch (error: any) {
      logger.error('Error in handleFieldLock:', error);
      socket.emit('error', { message: 'Failed to lock field' });
    }
  }

  private async handleFieldUnlock(socket: Socket, data: any) {
    try {
      const { fieldName, sessionKey } = data;
      const session = this.sessions.get(sessionKey);

      if (!session) {
        socket.emit('error', { message: 'Session not found' });
        return;
      }

      const userId = (socket as any).userId;
      const lockedByUser = session.lockedFields.get(fieldName);

      // Only the user who locked the field can unlock it
      if (lockedByUser === userId) {
        session.lockedFields.delete(fieldName);
        
        // Notify all participants
        this.io.to(sessionKey).emit(SocketEvents.FIELD_UNLOCKED, {
          fieldName: fieldName,
          unlockedBy: session.participants.get(userId)
        });

        logger.info(`Field ${fieldName} unlocked by user ${userId} in session ${sessionKey}`);
      } else {
        socket.emit('error', { message: 'Cannot unlock field locked by another user' });
      }
      
    } catch (error: any) {
      logger.error('Error in handleFieldUnlock:', error);
      socket.emit('error', { message: 'Failed to unlock field' });
    }
  }

  private async handleLeaveCaseSession(socket: Socket, data: any) {
    try {
      const { sessionKey } = data;
      const userId = (socket as any).userId;
      const userEmail = (socket as any).userEmail;

      // Leave socket room
      socket.leave(sessionKey);

      const session = this.sessions.get(sessionKey);
      if (session) {
        // Remove participant
        session.participants.delete(userId);
        
        // Unlock all fields locked by this user
        for (const [fieldName, lockUserId] of session.lockedFields.entries()) {
          if (lockUserId === userId) {
            session.lockedFields.delete(fieldName);
            socket.to(sessionKey).emit(SocketEvents.FIELD_UNLOCKED, {
              fieldName: fieldName,
              unlockedBy: { userId, email: userEmail }
            });
          }
        }

        // Notify others about user leaving
        socket.to(sessionKey).emit(SocketEvents.USER_LEFT_SESSION, {
          userId: userId,
          email: userEmail,
          sessionKey: sessionKey
        });

        // Clean up empty sessions
        if (session.participants.size === 0) {
          this.sessions.delete(sessionKey);
          logger.info(`Cleaned up empty collaboration session ${sessionKey}`);
        }
      }

      logger.info(`User ${userEmail} left collaboration session ${sessionKey}`);
      
    } catch (error: any) {
      logger.error('Error in handleLeaveCaseSession:', error);
      socket.emit('error', { message: 'Failed to leave session' });
    }
  }

  private handleDisconnect(socket: Socket, reason: string) {
    const userId = (socket as any).userId;
    const userEmail = (socket as any).userEmail;
    
    // Remove from user sockets map
    this.userSockets.delete(userId);
    
    // Remove from all sessions and unlock fields
    this.removeUserFromAllSessions(userId);
    
    logger.info(`User ${userEmail} disconnected (${reason})`);
  }

  private removeUserFromAllSessions(userId: string) {
    for (const [sessionKey, session] of this.sessions.entries()) {
      if (session.participants.has(userId)) {
        session.participants.delete(userId);
        
        // Unlock fields locked by this user
        for (const [fieldName, lockUserId] of session.lockedFields.entries()) {
          if (lockUserId === userId) {
            session.lockedFields.delete(fieldName);
            
            // Notify remaining participants
            this.io.to(sessionKey).emit(SocketEvents.FIELD_UNLOCKED, {
              fieldName: fieldName,
              unlockedBy: { userId }
            });
          }
        }

        // Notify others about user leaving
        this.io.to(sessionKey).emit(SocketEvents.USER_LEFT_SESSION, {
          userId: userId,
          sessionKey: sessionKey
        });

        // Clean up empty sessions
        if (session.participants.size === 0) {
          this.sessions.delete(sessionKey);
        }
      }
    }
  }

}