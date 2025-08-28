import { Request, Response, NextFunction } from 'express';
import { 
  DataValidator, 
  SQLInjectionProtector, 
  XSSProtector, 
  InputSanitizer,
  SecurityEnhancer,
  FieldValidation,
  CASE_VALIDATION_RULES,
  CUSTOMER_VALIDATION_RULES,
  TASK_VALIDATION_RULES
} from '../utils/validation';
import { AuditService } from '../services/audit.service';
import { AuthRequest } from './auth';

interface ValidationRequest extends AuthRequest {
  validatedData?: any;
  sanitizedData?: any;
}

/**
 * 创建验证中间件
 */
export function createValidationMiddleware(
  rules: Record<string, FieldValidation>,
  options: {
    sanitizeInput?: boolean;
    auditValidationFailures?: boolean;
    skipValidation?: (req: Request) => boolean;
  } = {}
) {
  const { 
    auditValidationFailures = true,
    skipValidation
  } = options;
  // const _sanitizeInput = true;

  return async (req: ValidationRequest, res: Response, next: NextFunction) => {
    try {
      // 检查是否跳过验证
      if (skipValidation && skipValidation(req)) {
        return next();
      }

      // 获取要验证的数据
      const dataToValidate = req.method === 'GET' ? req.query : req.body;

      // 强制输入清理 - 安全优先
      req.sanitizedData = InputSanitizer.sanitizeObject(dataToValidate, {
        xssProtection: true,
        sqlProtection: true,
        trimWhitespace: true,
        removeControlChars: true
      });

      // 数据验证 - 始终使用清理后的数据
      const validationResult = DataValidator.validate(
        req.sanitizedData, 
        rules
      );

      if (!validationResult.isValid) {
        // 记录验证失败的审计日志
        if (auditValidationFailures && req.user) {
          await AuditService.logAction(
            req.user.id,
            req.user.role,
            'VALIDATION_FAILED',
            'validation',
            req,
            {
              success: false,
              errorMessage: 'Data validation failed',
              details: {
                errors: validationResult.errors,
                endpoint: req.path,
                method: req.method
              }
            }
          );
        }

        return res.status(400).json({
          error: 'Validation failed',
          details: validationResult.errors,
          timestamp: new Date().toISOString()
        });
      }

      // 将验证通过的数据附加到请求对象
      req.validatedData = validationResult.sanitizedData;

      next();
    } catch (error) {
      console.error('Validation middleware error:', error);
      res.status(500).json({
        error: 'Internal validation error',
        message: 'An error occurred during data validation'
      });
    }
  };
}

/**
 * SQL注入检测中间件
 */
export const sqlInjectionProtection = async (req: ValidationRequest, res: Response, next: NextFunction) => {
  try {
    const checkForSQLInjection = (obj: any, path = ''): string[] => {
      const threats: string[] = [];
      
      if (typeof obj === 'string') {
        if (SQLInjectionProtector.detectSQLInjection(obj)) {
          threats.push(`SQL injection detected in ${path || 'input'}: ${obj.substring(0, 50)}...`);
        }
      } else if (typeof obj === 'object' && obj !== null) {
        for (const [key, value] of Object.entries(obj)) {
          const currentPath = path ? `${path}.${key}` : key;
          threats.push(...checkForSQLInjection(value, currentPath));
        }
      }
      
      return threats;
    };

    // 检查查询参数和请求体
    const queryThreats = checkForSQLInjection(req.query, 'query');
    const bodyThreats = checkForSQLInjection(req.body, 'body');
    const allThreats = [...queryThreats, ...bodyThreats];

    if (allThreats.length > 0) {
      // 记录SQL注入尝试
      if (req.user) {
        await AuditService.logAction(
          req.user.id,
          req.user.role,
          'SQL_INJECTION_ATTEMPT',
          'security',
          req,
          {
            success: false,
            errorMessage: 'SQL injection attempt detected',
            details: {
              threats: allThreats,
              endpoint: req.path,
              method: req.method,
              userAgent: req.headers['user-agent']
            }
          }
        );
      }

      return res.status(400).json({
        error: 'Security violation detected',
        message: 'Your request contains potentially malicious content',
        requestId: Date.now().toString()
      });
    }

    next();
  } catch (error) {
    console.error('SQL injection protection error:', error);
    next(error);
  }
};

/**
 * XSS防护中间件
 */
export const xssProtection = async (req: ValidationRequest, res: Response, next: NextFunction) => {
  try {
    const checkForXSS = (obj: any, path = ''): string[] => {
      const threats: string[] = [];
      
      if (typeof obj === 'string') {
        if (XSSProtector.detectXSS(obj)) {
          threats.push(`XSS attempt detected in ${path || 'input'}: ${obj.substring(0, 50)}...`);
        }
      } else if (typeof obj === 'object' && obj !== null) {
        for (const [key, value] of Object.entries(obj)) {
          const currentPath = path ? `${path}.${key}` : key;
          threats.push(...checkForXSS(value, currentPath));
        }
      }
      
      return threats;
    };

    // 检查查询参数和请求体
    const queryThreats = checkForXSS(req.query, 'query');
    const bodyThreats = checkForXSS(req.body, 'body');
    const allThreats = [...queryThreats, ...bodyThreats];

    if (allThreats.length > 0) {
      // 记录XSS尝试
      if (req.user) {
        await AuditService.logAction(
          req.user.id,
          req.user.role,
          'XSS_ATTEMPT',
          'security',
          req,
          {
            success: false,
            errorMessage: 'XSS attempt detected',
            details: {
              threats: allThreats,
              endpoint: req.path,
              method: req.method,
              userAgent: req.headers['user-agent']
            }
          }
        );
      }

      return res.status(400).json({
        error: 'Security violation detected',
        message: 'Your request contains potentially malicious content',
        requestId: Date.now().toString()
      });
    }

    next();
  } catch (error) {
    console.error('XSS protection error:', error);
    next(error);
  }
};

/**
 * 增强安全检查中间件
 */
export const enhancedSecurityCheck = async (req: ValidationRequest, res: Response, next: NextFunction) => {
  try {
    const clientIP = req.ip || req.connection.remoteAddress || '0.0.0.0';
    const userAgent = req.headers['user-agent'] || '';
    
    // 检查可疑的User-Agent
    if (SecurityEnhancer.isSuspiciousUserAgent(userAgent)) {
      if (req.user) {
        await AuditService.logAction(
          req.user.id,
          req.user.role,
          'SUSPICIOUS_USER_AGENT',
          'security',
          req,
          {
            success: false,
            errorMessage: 'Suspicious user agent detected',
            details: {
              userAgent,
              clientIP,
              endpoint: req.path,
              method: req.method
            }
          }
        );
      }
      
      return res.status(403).json({
        error: 'Access denied',
        message: 'Your client is not allowed to access this resource',
        requestId: Date.now().toString()
      });
    }
    
    // 检查请求头的完整性
    const requiredHeaders = ['user-agent', 'accept'];
    for (const header of requiredHeaders) {
      if (!req.headers[header]) {
        if (req.user) {
          await AuditService.logAction(
            req.user.id,
            req.user.role,
            'MISSING_REQUIRED_HEADERS',
            'security',
            req,
            {
              success: false,
              errorMessage: 'Missing required headers',
              details: {
                missingHeader: header,
                clientIP,
                endpoint: req.path
              }
            }
          );
        }
        
        return res.status(400).json({
          error: 'Bad request',
          message: 'Required headers are missing',
          requestId: Date.now().toString()
        });
      }
    }
    
    next();
  } catch (error) {
    console.error('Enhanced security check error:', error);
    next(error);
  }
};

/**
 * 综合安全中间件
 */
export const securityValidation = [
  enhancedSecurityCheck,
  sqlInjectionProtection,
  xssProtection
];

/**
 * 文件上传验证中间件
 */
export const fileUploadValidation = (options: {
  allowedTypes?: string[];
  maxSize?: number; // in bytes
  maxFiles?: number;
} = {}) => {
  const {
    allowedTypes = ['image/jpeg', 'image/png', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    maxSize = 10 * 1024 * 1024, // 10MB
    maxFiles = 5
  } = options;

  return async (req: ValidationRequest, res: Response, next: NextFunction) => {
    try {
      const files = req.files as Express.Multer.File[] | undefined;
      
      if (!files || files.length === 0) {
        return next();
      }

      // 检查文件数量
      if (files.length > maxFiles) {
        return res.status(400).json({
          error: 'Too many files',
          message: `Maximum ${maxFiles} files allowed`,
          received: files.length
        });
      }

      // 验证每个文件
      for (const file of files) {
        // 检查文件类型
        if (!allowedTypes.includes(file.mimetype)) {
          return res.status(400).json({
            error: 'Invalid file type',
            message: `File type ${file.mimetype} not allowed`,
            allowedTypes
          });
        }

        // 检查文件大小
        if (file.size > maxSize) {
          return res.status(400).json({
            error: 'File too large',
            message: `File size ${file.size} exceeds maximum ${maxSize} bytes`,
            fileName: file.originalname
          });
        }

        // 加强文件名安全检查
        const fileName = file.originalname;
        
        // 检查路径遍历攻击
        if (fileName.includes('../') || fileName.includes('..\\') || fileName.includes('/') || fileName.includes('\\')) {
          return res.status(400).json({
            error: 'Invalid file name',
            message: 'File name contains path traversal characters',
            fileName: fileName
          });
        }
        
        // 检查危险文件扩展名
        const dangerousExtensions = ['.exe', '.bat', '.cmd', '.com', '.scr', '.pif', '.vbs', '.js', '.jar', '.php', '.asp', '.jsp', '.sh', '.ps1', '.msi'];
        const fileExt = fileName.toLowerCase().substring(fileName.lastIndexOf('.'));
        if (dangerousExtensions.includes(fileExt)) {
          return res.status(400).json({
            error: 'Dangerous file type',
            message: 'File extension is not allowed for security reasons',
            fileName: fileName,
            extension: fileExt
          });
        }
        
        // 检查文件名格式（更严格）
        if (!/^[a-zA-Z0-9._\-\u4e00-\u9fa5\s]+$/.test(fileName) || fileName.length > 255) {
          return res.status(400).json({
            error: 'Invalid file name',
            message: 'File name contains invalid characters or is too long',
            fileName: fileName
          });
        }

        // 检查文件内容（基本检查）
        if (file.buffer) {
          const headerBytes = file.buffer.slice(0, 10);
          if (headerBytes && containsSuspiciousContent(headerBytes)) {
            return res.status(400).json({
              error: 'Suspicious file content',
              message: 'File may contain malicious content',
              fileName: file.originalname
            });
          }
        }
      }

      // 记录文件上传审计日志
      if (req.user) {
        await AuditService.logAction(
          req.user.id,
          req.user.role,
          'FILE_UPLOAD',
          'document',
          req,
          {
            details: {
              fileCount: files.length,
              files: files.map(f => ({
                name: f.originalname,
                type: f.mimetype,
                size: f.size
              }))
            }
          }
        );
      }

      next();
    } catch (error) {
      console.error('File upload validation error:', error);
      res.status(500).json({
        error: 'File validation failed',
        message: 'An error occurred during file validation'
      });
    }
  };

  /**
   * 检查可疑的文件内容
   */
  function containsSuspiciousContent(buffer: Buffer): boolean {
    // 扩展恶意文件类型检测
    const suspicious = [
      // 可执行文件
      Buffer.from([0x4D, 0x5A]), // MZ (Windows executable)
      Buffer.from([0x7F, 0x45, 0x4C, 0x46]), // ELF (Linux executable)
      Buffer.from([0xCE, 0xFA, 0xED, 0xFE]), // Mach-O (macOS executable)
      Buffer.from([0xFE, 0xED, 0xFA, 0xCE]), // Mach-O (reverse)
      
      // 压缩文件（可能包含恶意内容）
      Buffer.from([0x50, 0x4B]), // PK (zip-based)
      Buffer.from([0x52, 0x61, 0x72, 0x21]), // RAR archive
      
      // 脚本文件
      Buffer.from('<?php'),       // PHP script
      Buffer.from('#!/bin/sh'),   // Shell script
      Buffer.from('#!/bin/bash'), // Bash script
      Buffer.from('<script'),     // JavaScript
      Buffer.from('javascript:'), // JavaScript URL
      Buffer.from('vbscript:'),   // VBScript URL
      Buffer.from('<iframe'),     // HTML iframe
      Buffer.from('<object'),     // HTML object
      Buffer.from('<embed'),      // HTML embed
      
      // Office 宏文件标识
      Buffer.from('Microsoft Office'), // Office files with macros
      Buffer.from('xl/vbaProject'),     // Excel VBA project
      Buffer.from('word/vbaProject'),   // Word VBA project
      
      // 其他危险模式
      Buffer.from('\x00\x00\x00\x20ftypM4A'), // M4A with suspicious header
      Buffer.from('EICAR'),                    // EICAR test virus
    ];

    for (const pattern of suspicious) {
      if (buffer.includes(pattern)) {
        return true;
      }
    }

    return false;
  }
};

/**
 * 预定义的验证中间件
 */
export const ValidationMiddlewares = {
  // 案件数据验证
  caseValidation: createValidationMiddleware(CASE_VALIDATION_RULES, {
    sanitizeInput: true,
    auditValidationFailures: true
  }),

  // 客户数据验证
  customerValidation: createValidationMiddleware(CUSTOMER_VALIDATION_RULES, {
    sanitizeInput: true,
    auditValidationFailures: true
  }),

  // 任务数据验证
  taskValidation: createValidationMiddleware(TASK_VALIDATION_RULES, {
    sanitizeInput: true,
    auditValidationFailures: true
  }),

  // 用户数据验证
  userValidation: createValidationMiddleware({
    email: {
      required: true,
      type: 'email' as const,
      maxLength: 255
    },
    role: {
      required: true,
      type: 'string' as const,
      allowedValues: ['customer', 'consultant', 'document_processor', 'manager', 'admin']
    }
  }),

  // ID参数验证
  idValidation: createValidationMiddleware({
    id: {
      required: true,
      type: 'string' as const,
      pattern: /^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$/
    }
  }),

  // 分页参数验证
  paginationValidation: createValidationMiddleware({
    page: {
      required: false,
      type: 'number' as const,
      min: 1
    },
    limit: {
      required: false,
      type: 'number' as const,
      min: 1,
      max: 100
    },
    sortBy: {
      required: false,
      type: 'string' as const,
      maxLength: 50
    },
    sortOrder: {
      required: false,
      type: 'string' as const,
      allowedValues: ['asc', 'desc']
    }
  }),

  // 文件上传验证
  fileUpload: fileUploadValidation({
    allowedTypes: [
      'image/jpeg', 'image/png', 'image/gif',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ],
    maxSize: 10 * 1024 * 1024, // 10MB
    maxFiles: 5
  }),

  // 安全验证（组合）
  security: securityValidation
};

/**
 * 错误处理中间件
 */
export const validationErrorHandler = (err: any, req: Request, res: Response, next: NextFunction) => {
  if (err.type === 'validation') {
    return res.status(400).json({
      error: 'Validation error',
      message: err.message,
      details: err.details || [],
      timestamp: new Date().toISOString()
    });
  }

  if (err.type === 'security') {
    return res.status(400).json({
      error: 'Security violation',
      message: 'Request blocked due to security concerns',
      requestId: Date.now().toString(),
      timestamp: new Date().toISOString()
    });
  }

  next(err);
};