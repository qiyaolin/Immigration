import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { Request, Response, NextFunction } from 'express';
import { RedisStore } from 'rate-limit-redis';
import Redis from 'ioredis';
import crypto from 'crypto';

/**
 * Security middleware configuration for the immigration system
 */

// Security headers configuration using Helmet
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
      imgSrc: ["'self'", "data:", "https:", "blob:"],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      connectSrc: ["'self'", process.env.API_URL || 'http://localhost:3001'],
      frameSrc: ["'none'"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
    }
  },
  crossOriginEmbedderPolicy: true,
  crossOriginOpenerPolicy: true,
  crossOriginResourcePolicy: { policy: "cross-origin" },
  dnsPrefetchControl: true,
  frameguard: { action: 'deny' },
  hidePoweredBy: true,
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  },
  ieNoOpen: true,
  noSniff: true,
  originAgentCluster: true,
  permittedCrossDomainPolicies: false,
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  xssFilter: true,
});

// Redis client for rate limiting (if Redis is available)
const getRedisClient = () => {
  if (process.env.REDIS_HOST) {
    return new Redis({
      host: process.env.REDIS_HOST,
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
      retryStrategy: (times: number) => {
        if (times > 3) {
          return null; // Stop retrying after 3 attempts
        }
        return Math.min(times * 100, 3000);
      }
    });
  }
  return null;
};

// Create rate limiter store
const createRateLimiterStore = () => {
  const redisClient = getRedisClient();
  
  if (redisClient) {
    return new RedisStore({
      client: redisClient,
      prefix: 'rl:',
    });
  }
  
  // Fallback to memory store if Redis is not available
  return undefined;
};

// General API rate limiting
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per windowMs
  message: {
    error: 'Too many requests from this IP, please try again later.',
    retryAfter: 15 * 60, // seconds
  },
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
  store: createRateLimiterStore(),
  skip: (req: Request) => {
    // Skip rate limiting for health checks
    return req.path === '/health' || req.path === '/metrics';
  }
});

// Strict rate limiting for authentication endpoints
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Limit each IP to 5 requests per windowMs
  message: {
    error: 'Too many authentication attempts, please try again later.',
    retryAfter: 15 * 60,
  },
  standardHeaders: true,
  legacyHeaders: false,
  store: createRateLimiterStore(),
  skipSuccessfulRequests: true, // Don't count successful requests
});

// File upload rate limiting
export const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20, // Limit each IP to 20 uploads per hour
  message: {
    error: 'Upload limit exceeded, please try again later.',
    retryAfter: 60 * 60,
  },
  standardHeaders: true,
  legacyHeaders: false,
  store: createRateLimiterStore(),
});

// CSRF Protection
export const csrfProtection = (req: Request, res: Response, next: NextFunction) => {
  // Skip CSRF for GET requests
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }

  // Skip for API endpoints that use JWT authentication
  if (req.headers['authorization']) {
    return next();
  }

  const token = req.headers['x-csrf-token'] as string;
  const sessionToken = req.session?.csrfToken;

  if (!token || !sessionToken || token !== sessionToken) {
    return res.status(403).json({ error: 'Invalid CSRF token' });
  }

  next();
};

// Generate CSRF token
export const generateCSRFToken = (): string => {
  return crypto.randomBytes(32).toString('hex');
};

// SQL Injection Prevention Middleware
export const sqlInjectionProtection = (req: Request, res: Response, next: NextFunction) => {
  const sqlPatterns = [
    /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|UNION|CREATE|ALTER|EXEC|EXECUTE|SCRIPT|JAVASCRIPT)\b)/gi,
    /(--|#|\/\*|\*\/)/g,
    /(\bOR\b\s*\d+\s*=\s*\d+)/gi,
    /(\bAND\b\s*\d+\s*=\s*\d+)/gi,
    /(';|";|`)/g,
  ];

  const checkValue = (value: any): boolean => {
    if (typeof value === 'string') {
      return sqlPatterns.some(pattern => pattern.test(value));
    }
    if (typeof value === 'object' && value !== null) {
      return Object.values(value).some(checkValue);
    }
    return false;
  };

  // Check request body
  if (req.body && checkValue(req.body)) {
    return res.status(400).json({ error: 'Invalid input detected' });
  }

  // Check query parameters
  if (req.query && checkValue(req.query)) {
    return res.status(400).json({ error: 'Invalid query parameters' });
  }

  // Check URL parameters
  if (req.params && checkValue(req.params)) {
    return res.status(400).json({ error: 'Invalid URL parameters' });
  }

  next();
};

// XSS Protection Middleware
export const xssProtection = (req: Request, res: Response, next: NextFunction) => {
  const xssPatterns = [
    /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
    /<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi,
    /javascript:/gi,
    /on\w+\s*=/gi,
    /<img[^>]+src[\\s]*=[\\s]*["\']javascript:/gi,
  ];

  const sanitizeValue = (value: any): any => {
    if (typeof value === 'string') {
      let sanitized = value;
      xssPatterns.forEach(pattern => {
        sanitized = sanitized.replace(pattern, '');
      });
      // HTML encode special characters
      sanitized = sanitized
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#x27;')
        .replace(/\//g, '&#x2F;');
      return sanitized;
    }
    if (Array.isArray(value)) {
      return value.map(sanitizeValue);
    }
    if (typeof value === 'object' && value !== null) {
      const sanitized: any = {};
      for (const key in value) {
        sanitized[key] = sanitizeValue(value[key]);
      }
      return sanitized;
    }
    return value;
  };

  // Sanitize request body
  if (req.body) {
    req.body = sanitizeValue(req.body);
  }

  next();
};

// Request Validation Middleware
export const requestValidation = (req: Request, res: Response, next: NextFunction) => {
  // Validate Content-Type for POST/PUT requests
  if ((req.method === 'POST' || req.method === 'PUT') && 
      !req.is('application/json') && 
      !req.is('multipart/form-data')) {
    return res.status(415).json({ error: 'Unsupported Media Type' });
  }

  // Validate request size
  const maxSize = parseInt(process.env.MAX_REQUEST_SIZE || '10485760'); // 10MB default
  if (req.headers['content-length'] && 
      parseInt(req.headers['content-length']) > maxSize) {
    return res.status(413).json({ error: 'Request Entity Too Large' });
  }

  next();
};

// IP Whitelist/Blacklist Middleware
export const ipFilter = (options?: {
  whitelist?: string[],
  blacklist?: string[]
}) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const clientIP = req.ip || req.connection.remoteAddress || '';
    
    // Check blacklist first
    if (options?.blacklist && options.blacklist.includes(clientIP)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    // Check whitelist if provided
    if (options?.whitelist && options.whitelist.length > 0) {
      if (!options.whitelist.includes(clientIP)) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    
    next();
  };
};

// Security Logging Middleware
export const securityLogger = (req: Request, res: Response, next: NextFunction) => {
  const startTime = Date.now();
  
  // Log security-relevant information
  const logData = {
    timestamp: new Date().toISOString(),
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
    userAgent: req.headers['user-agent'],
    referer: req.headers['referer'],
    userId: (req as any).user?.id,
  };

  // Log response
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    const extendedLogData = {
      ...logData,
      statusCode: res.statusCode,
      duration,
    };

    // Log security events
    if (res.statusCode === 401 || res.statusCode === 403) {
      console.warn('Security Event:', extendedLogData);
    }
    
    // Log slow requests
    if (duration > 3000) {
      console.warn('Slow Request:', extendedLogData);
    }
  });

  next();
};

// Combined security middleware
export const applySecurity = (app: any) => {
  // Apply security headers
  app.use(securityHeaders);
  
  // Apply general rate limiting
  app.use('/api/', apiLimiter);
  
  // Apply auth-specific rate limiting
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);
  
  // Apply upload rate limiting
  app.use('/api/upload', uploadLimiter);
  
  // Apply SQL injection protection
  app.use(sqlInjectionProtection);
  
  // Apply XSS protection
  app.use(xssProtection);
  
  // Apply request validation
  app.use(requestValidation);
  
  // Apply security logging
  app.use(securityLogger);
  
  console.log('✅ Security middleware applied successfully');
};