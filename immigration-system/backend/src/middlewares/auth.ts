import * as jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';
import { getCurrentConfig } from '../config/env';
import { hasPermission } from '../config/permissions';
import { cacheService } from '../services/cache.service';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
  };
}

export const authenticateToken = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ message: 'Access token required' });
  }

  const config = getCurrentConfig();
  jwt.verify(token, config.jwt.secret, async (err, user) => {
    if (err) {
      return res.status(403).json({ message: 'Invalid token' });
    }
    
    req.user = user as any;
    
    // 更新用户会话缓存
    if (req.user) {
      try {
        await cacheService.cacheUserSession(req.user.id, {
          userId: req.user.id,
          lastAccessed: new Date(),
          isActive: true,
          metadata: {
            email: req.user.email,
            role: req.user.role,
            ip: req.ip,
            userAgent: req.get('User-Agent')
          }
        });
      } catch (cacheError) {
        // 缓存失败不应该影响认证流程，只记录错误
        console.warn('Failed to update user session cache:', cacheError);
      }
    }
    
    next();
  });
};

export const authorizeRoles = (...roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Insufficient permissions' });
    }
    next();
  };
};

export const requirePermission = (permission: string) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    if (!hasPermission(req.user.role, permission)) {
      return res.status(403).json({ 
        message: 'Insufficient permissions',
        required: permission,
        userRole: req.user.role
      });
    }
    
    next();
  };
};

export const requireAnyPermission = (...permissions: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    
    const hasAnyPermission = permissions.some(permission => 
      hasPermission(req.user!.role, permission)
    );
    
    if (!hasAnyPermission) {
      return res.status(403).json({ 
        message: 'Insufficient permissions',
        required: permissions,
        userRole: req.user.role
      });
    }
    
    next();
  };
};

// Aliases for backward compatibility
export const authMiddleware = authenticateToken;
export const roleMiddleware = authorizeRoles;