import { Request, Response, NextFunction } from 'express';
import * as crypto from 'crypto';
import { AuthRequest } from './auth';
import { AuditService } from '../services/audit.service';

interface CSRFRequest extends AuthRequest {
  csrfToken?: string;
  session?: {
    csrfSecret?: string;
    [key: string]: any;
  };
}

/**
 * CSRF保护配置
 */
export interface CSRFOptions {
  secret?: string;
  tokenLength?: number;
  headerName?: string;
  bodyKey?: string;
  cookieName?: string;
  sessionKey?: string;
  ignoredMethods?: string[];
  maxAge?: number;
  secure?: boolean;
  sameSite?: boolean | 'lax' | 'strict' | 'none';
  skipPaths?: string[];
  skipUserAgent?: RegExp;
}

/**
 * CSRF令牌管理器
 */
export class CSRFTokenManager {
  private options: Required<CSRFOptions>;

  constructor(options: CSRFOptions = {}) {
    this.options = {
      secret: options.secret || crypto.randomBytes(32).toString('hex'),
      tokenLength: options.tokenLength || 32,
      headerName: options.headerName || 'x-csrf-token',
      bodyKey: options.bodyKey || '_csrf',
      cookieName: options.cookieName || 'csrf-token',
      sessionKey: options.sessionKey || 'csrfSecret',
      ignoredMethods: options.ignoredMethods || ['GET', 'HEAD', 'OPTIONS'],
      maxAge: options.maxAge || 3600000, // 1 hour
      secure: options.secure || false,
      sameSite: options.sameSite || 'strict',
      skipPaths: options.skipPaths || ['/health', '/metrics'],
      skipUserAgent: options.skipUserAgent || /^$/
    };
  }

  /**
   * 生成CSRF令牌
   */
  generateToken(req: CSRFRequest): string {
    // 生成会话密钥（如果不存在）
    if (!req.session) {
      req.session = {};
    }
    
    if (!req.session[this.options.sessionKey]) {
      req.session[this.options.sessionKey] = crypto.randomBytes(16).toString('hex');
    }

    const secret = req.session[this.options.sessionKey];
    const token = crypto.randomBytes(this.options.tokenLength).toString('hex');
    
    // 使用HMAC生成签名令牌
    const hmac = crypto.createHmac('sha256', this.options.secret);
    hmac.update(secret + token);
    const signature = hmac.digest('hex');
    
    return `${token}.${signature}`;
  }

  /**
   * 验证CSRF令牌
   */
  verifyToken(req: CSRFRequest, token: string): boolean {
    if (!req.session || !req.session[this.options.sessionKey]) {
      return false;
    }

    const parts = token.split('.');
    if (parts.length !== 2) {
      return false;
    }

    const [tokenPart, signature] = parts;
    const secret = req.session[this.options.sessionKey];

    // 验证签名
    const hmac = crypto.createHmac('sha256', this.options.secret);
    hmac.update(secret + tokenPart);
    const expectedSignature = hmac.digest('hex');

    // 时间安全比较
    return this.safeCompare(signature, expectedSignature);
  }

  /**
   * 从请求中提取CSRF令牌
   */
  extractToken(req: CSRFRequest): string | null {
    // 优先从头部获取
    let token = req.headers[this.options.headerName] as string;
    
    // 然后从请求体获取
    if (!token && req.body && req.body[this.options.bodyKey]) {
      token = req.body[this.options.bodyKey];
    }
    
    // 最后从查询参数获取
    if (!token && req.query[this.options.bodyKey]) {
      token = req.query[this.options.bodyKey] as string;
    }

    return token || null;
  }

  /**
   * 检查是否应该跳过CSRF检查
   */
  shouldSkip(req: CSRFRequest): boolean {
    // 跳过特定HTTP方法
    if (this.options.ignoredMethods.includes(req.method)) {
      return true;
    }

    // 跳过特定路径
    if (this.options.skipPaths.some(path => req.path.startsWith(path))) {
      return true;
    }

    // 跳过特定User-Agent
    const userAgent = req.headers['user-agent'] || '';
    if (this.options.skipUserAgent.test(userAgent)) {
      return true;
    }

    return false;
  }

  /**
   * 时间安全字符串比较
   */
  private safeCompare(a: string, b: string): boolean {
    if (a.length !== b.length) {
      return false;
    }

    let result = 0;
    for (let i = 0; i < a.length; i++) {
      result |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }

    return result === 0;
  }

  /**
   * 获取配置选项（公共方法）
   */
  getOptions() {
    return this.options;
  }
}

/**
 * 创建CSRF保护中间件
 */
export function createCSRFProtection(options: CSRFOptions = {}) {
  const tokenManager = new CSRFTokenManager(options);

  return {
    /**
     * 生成CSRF令牌的中间件
     */
    generateToken: (req: CSRFRequest, res: Response, next: NextFunction) => {
      try {
        const token = tokenManager.generateToken(req);
        req.csrfToken = token;

        // 设置响应头
        res.set('X-CSRF-Token', token);

        // 设置Cookie（如果配置了）
        if (options.cookieName) {
          const opts = tokenManager.getOptions();
          res.cookie(options.cookieName, token, {
            maxAge: opts.maxAge,
            secure: opts.secure,
            sameSite: opts.sameSite,
            httpOnly: true
          });
        }

        next();
      } catch (error) {
        console.error('CSRF token generation error:', error);
        res.status(500).json({
          error: 'CSRF token generation failed',
          message: 'Unable to generate security token'
        });
      }
    },

    /**
     * 验证CSRF令牌的中间件
     */
    verifyToken: async (req: CSRFRequest, res: Response, next: NextFunction) => {
      try {
        // 检查是否应该跳过验证
        if (tokenManager.shouldSkip(req)) {
          return next();
        }

        // 提取令牌
        const token = tokenManager.extractToken(req);
        
        if (!token) {
          // 记录CSRF令牌缺失
          if (req.user) {
            await AuditService.logAction(
              req.user.id,
              req.user.role,
              'CSRF_TOKEN_MISSING',
              'security',
              req,
              {
                success: false,
                errorMessage: 'CSRF token missing',
                details: {
                  method: req.method,
                  path: req.path,
                  headers: {
                    'user-agent': req.headers['user-agent'],
                    'referer': req.headers.referer
                  }
                }
              }
            );
          }

          return res.status(403).json({
            error: 'CSRF token missing',
            message: 'CSRF protection requires a valid token',
            code: 'CSRF_TOKEN_MISSING'
          });
        }

        // 验证令牌
        const isValid = tokenManager.verifyToken(req, token);
        
        if (!isValid) {
          // 记录CSRF令牌验证失败
          if (req.user) {
            await AuditService.logAction(
              req.user.id,
              req.user.role,
              'CSRF_TOKEN_INVALID',
              'security',
              req,
              {
                success: false,
                errorMessage: 'Invalid CSRF token',
                details: {
                  method: req.method,
                  path: req.path,
                  tokenPreview: token.substring(0, 8) + '...',
                  headers: {
                    'user-agent': req.headers['user-agent'],
                    'referer': req.headers.referer
                  }
                }
              }
            );
          }

          return res.status(403).json({
            error: 'Invalid CSRF token',
            message: 'CSRF token validation failed',
            code: 'CSRF_TOKEN_INVALID'
          });
        }

        next();
      } catch (error) {
        console.error('CSRF verification error:', error);
        res.status(500).json({
          error: 'CSRF verification failed',
          message: 'Security token verification encountered an error'
        });
      }
    },

    /**
     * 获取令牌的路由处理器
     */
    getToken: (req: CSRFRequest, res: Response) => {
      try {
        if (!req.csrfToken) {
          const token = tokenManager.generateToken(req);
          req.csrfToken = token;
        }

        res.json({
          csrfToken: req.csrfToken,
          expires: Date.now() + tokenManager.getOptions().maxAge
        });
      } catch (error) {
        console.error('CSRF get token error:', error);
        res.status(500).json({
          error: 'Token generation failed',
          message: 'Unable to generate CSRF token'
        });
      }
    }
  };
}

/**
 * 双重提交Cookie CSRF保护
 */
export function createDoubleSubmitCSRF(options: {
  cookieName?: string;
  headerName?: string;
  secret?: string;
  maxAge?: number;
} = {}) {
  const {
    cookieName = 'csrf-token',
    headerName = 'x-csrf-token',
    maxAge = 3600000
  } = options;
  // const _secret = crypto.randomBytes(32).toString('hex');

  return {
    /**
     * 设置CSRF Cookie
     */
    setCookie: (req: Request, res: Response, next: NextFunction) => {
      const token = crypto.randomBytes(32).toString('hex');
      
      // 设置安全的Cookie
      res.cookie(cookieName, token, {
        maxAge,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        httpOnly: false // 允许JavaScript读取用于发送头部
      });

      next();
    },

    /**
     * 验证双重提交
     */
    verify: async (req: CSRFRequest, res: Response, next: NextFunction) => {
      // 跳过安全的方法
      if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        return next();
      }

      const cookieToken = req.cookies[cookieName];
      const headerToken = req.headers[headerName] as string;

      if (!cookieToken || !headerToken) {
        if (req.user) {
          await AuditService.logAction(
            req.user.id,
            req.user.role,
            'DOUBLE_SUBMIT_CSRF_MISSING',
            'security',
            req,
            {
              success: false,
              errorMessage: 'Double submit CSRF token missing',
              details: {
                hasCookie: !!cookieToken,
                hasHeader: !!headerToken
              }
            }
          );
        }

        return res.status(403).json({
          error: 'CSRF protection failed',
          message: 'Missing CSRF tokens for double-submit verification'
        });
      }

      if (cookieToken !== headerToken) {
        if (req.user) {
          await AuditService.logAction(
            req.user.id,
            req.user.role,
            'DOUBLE_SUBMIT_CSRF_MISMATCH',
            'security',
            req,
            {
              success: false,
              errorMessage: 'Double submit CSRF token mismatch',
              details: {
                cookiePreview: cookieToken.substring(0, 8) + '...',
                headerPreview: headerToken.substring(0, 8) + '...'
              }
            }
          );
        }

        return res.status(403).json({
          error: 'CSRF protection failed',
          message: 'CSRF tokens do not match'
        });
      }

      next();
    }
  };
}

/**
 * 来源验证CSRF保护
 */
export function createOriginCSRF(options: {
  allowedOrigins?: string[];
  strictMode?: boolean;
} = {}) {
  const {
    allowedOrigins = [],
    strictMode = true
  } = options;

  return async (req: CSRFRequest, res: Response, next: NextFunction) => {
    // 跳过安全的方法
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      return next();
    }

    const origin = req.headers.origin;
    const referer = req.headers.referer;
    
    // 检查Origin头
    if (origin) {
      const isAllowed = allowedOrigins.some(allowed => 
        origin === allowed || origin.endsWith('.' + allowed)
      );

      if (!isAllowed) {
        if (req.user) {
          await AuditService.logAction(
            req.user.id,
            req.user.role,
            'ORIGIN_CSRF_VIOLATION',
            'security',
            req,
            {
              success: false,
              errorMessage: 'Origin CSRF protection violation',
              details: {
                origin,
                allowedOrigins
              }
            }
          );
        }

        return res.status(403).json({
          error: 'Origin not allowed',
          message: 'Request origin is not in the allowed list'
        });
      }
    } else if (strictMode) {
      // 严格模式下要求Origin头
      if (req.user) {
        await AuditService.logAction(
          req.user.id,
          req.user.role,
          'ORIGIN_HEADER_MISSING',
          'security',
          req,
          {
            success: false,
            errorMessage: 'Origin header missing in strict mode',
            details: {
              referer,
              userAgent: req.headers['user-agent']
            }
          }
        );
      }

      return res.status(403).json({
        error: 'Origin header required',
        message: 'Origin header is required for this request'
      });
    }

    next();
  };
}

/**
 * 预配置的CSRF保护中间件
 */
export const CSRFProtection = {
  // 标准CSRF保护
  standard: createCSRFProtection({
    tokenLength: 32,
    maxAge: 3600000,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict'
  }),

  // 双重提交Cookie保护
  doubleSubmit: createDoubleSubmitCSRF({
    maxAge: 3600000
  }),

  // 来源验证保护
  origin: createOriginCSRF({
    allowedOrigins: process.env.ALLOWED_ORIGINS?.split(',') || ['localhost'],
    strictMode: process.env.NODE_ENV === 'production'
  }),

  // 组合保护（推荐用于生产环境）
  comprehensive: [
    createOriginCSRF({
      allowedOrigins: process.env.ALLOWED_ORIGINS?.split(',') || ['localhost'],
      strictMode: true
    }),
    createDoubleSubmitCSRF().verify
  ]
};