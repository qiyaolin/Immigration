import jwt from 'jsonwebtoken';
import { ExtendedError } from 'socket.io/dist/namespace';
import { User } from '../models/User';
import { AppDataSource } from '../config/database';
import { logger } from '../config/logging';
import { AuthenticatedSocket } from '../types/socket';

/**
 * WebSocket authentication middleware
 * Verifies JWT token and attaches user information to socket
 */
export const socketAuthMiddleware = async (
  socket: AuthenticatedSocket, 
  next: (err?: ExtendedError) => void
): Promise<void> => {
  try {
    // Extract token from auth or headers
    let token = socket.handshake.auth?.token;
    
    // Fallback to Authorization header
    if (!token) {
      const authHeader = socket.handshake.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.substring(7);
      }
    }

    // Fallback to query parameter (for development/testing)
    if (!token) {
      token = socket.handshake.query?.token as string;
    }

    if (!token) {
      logger.warn('WebSocket connection attempt without token', {
        socketId: socket.id,
        clientIp: socket.handshake.address
      });
      return next(new Error('Authentication error: No token provided'));
    }

    // Verify JWT token
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      logger.error('JWT_SECRET not configured');
      return next(new Error('Server configuration error'));
    }

    let decoded: any;
    try {
      decoded = jwt.verify(token, jwtSecret);
    } catch (jwtError: any) {
      logger.warn('Invalid JWT token for WebSocket connection', {
        socketId: socket.id,
        error: jwtError.message,
        clientIp: socket.handshake.address
      });
      return next(new Error('Authentication error: Invalid token'));
    }

    // Validate token payload
    if (!decoded.userId || !decoded.email) {
      logger.warn('Invalid JWT payload for WebSocket connection', {
        socketId: socket.id,
        decoded: JSON.stringify(decoded)
      });
      return next(new Error('Authentication error: Invalid token payload'));
    }

    // Fetch user from database
    const userRepository = AppDataSource.getRepository(User);
    const user = await userRepository.findOne({ 
      where: { id: decoded.userId },
      select: ['id', 'email', 'role', 'status']
    });

    if (!user) {
      logger.warn('User not found for WebSocket connection', {
        socketId: socket.id,
        userId: decoded.userId,
        email: decoded.email
      });
      return next(new Error('Authentication error: User not found'));
    }

    if (user.status !== 'active') {
      logger.warn('Inactive user attempted WebSocket connection', {
        socketId: socket.id,
        userId: user.id,
        email: user.email,
        status: user.status
      });
      return next(new Error('Authentication error: User account is not active'));
    }

    // Check if user has required role for WebSocket connections
    const allowedRoles = ['document_processor', 'consultant', 'manager', 'admin'];
    if (!allowedRoles.includes(user.role)) {
      logger.warn('User with insufficient role attempted WebSocket connection', {
        socketId: socket.id,
        userId: user.id,
        email: user.email,
        role: user.role
      });
      return next(new Error('Authentication error: Insufficient permissions for real-time collaboration'));
    }

    // Attach user information to socket
    socket.userId = user.id;
    socket.user = user;

    logger.info('WebSocket connection authenticated successfully', {
      socketId: socket.id,
      userId: user.id,
      email: user.email,
      role: user.role,
      clientIp: socket.handshake.address
    });

    // Continue to next middleware or connection handler
    next();

  } catch (error: any) {
    logger.error('Error in WebSocket authentication middleware', {
      socketId: socket.id,
      error: error.message,
      stack: error.stack,
      clientIp: socket.handshake.address
    });
    next(new Error('Authentication error: Internal server error'));
  }
};

/**
 * Validate user permissions for specific review operations
 */
export const validateReviewPermissions = (
  user: User, 
  operation: 'join_review' | 'lock_field' | 'update_field',
  context: { caseId?: string; role?: 'processor' | 'reviewer' }
): boolean => {
  try {
    // Admin and manager have all permissions
    if (['admin', 'manager'].includes(user.role)) {
      return true;
    }

    // Document processors can participate in reviews
    if (user.role === 'document_processor') {
      return true;
    }

    // Consultants can review but with limited permissions
    if (user.role === 'consultant' && operation === 'join_review') {
      return true;
    }

    logger.warn('User permission denied for review operation', {
      userId: user.id,
      userRole: user.role,
      operation,
      context
    });

    return false;

  } catch (error: any) {
    logger.error('Error validating review permissions', {
      userId: user.id,
      operation,
      error: error.message
    });
    return false;
  }
};

/**
 * Rate limiting for WebSocket events
 */
export class SocketRateLimiter {
  private eventCounts: Map<string, Map<string, number>> = new Map();
  private resetTimers: Map<string, NodeJS.Timeout> = new Map();

  constructor(
    private maxEventsPerMinute: number = 60,
    private windowMs: number = 60000
  ) {}

  public checkLimit(socketId: string, eventType: string): boolean {
    try {
      // const _key = `${socketId}:${eventType}`;
      
      if (!this.eventCounts.has(socketId)) {
        this.eventCounts.set(socketId, new Map());
      }

      const userEventCounts = this.eventCounts.get(socketId)!;
      const currentCount = userEventCounts.get(eventType) || 0;

      if (currentCount >= this.maxEventsPerMinute) {
        logger.warn('Socket rate limit exceeded', {
          socketId,
          eventType,
          currentCount,
          limit: this.maxEventsPerMinute
        });
        return false;
      }

      // Increment count
      userEventCounts.set(eventType, currentCount + 1);

      // Set reset timer if not already set
      const resetKey = `${socketId}:${eventType}`;
      if (!this.resetTimers.has(resetKey)) {
        const timer = setTimeout(() => {
          if (this.eventCounts.has(socketId)) {
            this.eventCounts.get(socketId)!.delete(eventType);
          }
          this.resetTimers.delete(resetKey);
        }, this.windowMs);

        this.resetTimers.set(resetKey, timer);
      }

      return true;

    } catch (error: any) {
      logger.error('Error in socket rate limiting', {
        socketId,
        eventType,
        error: error.message
      });
      return true; // Allow on error to avoid blocking legitimate users
    }
  }

  public cleanup(socketId: string): void {
    try {
      // Clean up event counts for disconnected socket
      this.eventCounts.delete(socketId);

      // Clear associated timers
      for (const [key, timer] of this.resetTimers.entries()) {
        if (key.startsWith(`${socketId}:`)) {
          clearTimeout(timer);
          this.resetTimers.delete(key);
        }
      }

      logger.debug('Rate limiter cleaned up for socket', { socketId });

    } catch (error: any) {
      logger.error('Error cleaning up rate limiter', {
        socketId,
        error: error.message
      });
    }
  }
}

// Global rate limiter instance
export const socketRateLimiter = new SocketRateLimiter();