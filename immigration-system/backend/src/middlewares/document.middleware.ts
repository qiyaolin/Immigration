import { Request, Response, NextFunction } from 'express';
import { documentService } from '../services/document.service';
import { AuditService } from '../services/audit.service';
import rateLimit from 'express-rate-limit';
import * as crypto from 'crypto';

// 扩展Request接口
declare global {
  namespace Express {
    interface User {
      id: string;
      role: string;
      email: string;
    }
  }
}

/**
 * 文件上传验证中间件
 */
export const validateFileUpload = (req: Request, res: Response, next: NextFunction) => {
  try {
    // 检查文件大小限制
    const maxFileSize = 100 * 1024 * 1024; // 100MB
    
    if (req.headers['content-length']) {
      const contentLength = parseInt(req.headers['content-length']);
      if (contentLength > maxFileSize) {
        return res.status(413).json({
          success: false,
          error: `File size exceeds limit. Maximum allowed: ${maxFileSize / (1024 * 1024)}MB`
        });
      }
    }

    // 验证必需的表单字段
    const requiredFields = ['caseId', 'documentType', 'documentCategory'];
    const missingFields = requiredFields.filter(field => !req.body[field]);
    
    if (missingFields.length > 0) {
      return res.status(400).json({
        success: false,
        error: `Missing required fields: ${missingFields.join(', ')}`
      });
    }

    // 验证UUID格式
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(req.body.caseId)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid case ID format'
      });
    }

    // 验证文档分类
    const validCategories = [
      'identity', 'education', 'employment', 'financial',
      'medical', 'legal', 'government_form', 'supporting', 'other'
    ];
    
    if (!validCategories.includes(req.body.documentCategory)) {
      return res.status(400).json({
        success: false,
        error: `Invalid document category. Valid categories: ${validCategories.join(', ')}`
      });
    }

    // 验证优先级（如果提供）
    if (req.body.priority) {
      const validPriorities = ['low', 'normal', 'high', 'urgent'];
      if (!validPriorities.includes(req.body.priority)) {
        return res.status(400).json({
          success: false,
          error: `Invalid priority. Valid priorities: ${validPriorities.join(', ')}`
        });
      }
    }

    next();
  } catch (error) {
    console.error('File upload validation error:', error);
    res.status(500).json({
      success: false,
      error: 'File upload validation failed'
    });
  }
};

/**
 * 文档访问权限验证中间件
 */
export const validateDocumentAccess = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const documentId = req.params.id;
    const userId = req.user?.id;
    const userRole = req.user?.role;

    if (!documentId || !userId) {
      return res.status(400).json({
        success: false,
        error: 'Document ID and user authentication required'
      });
    }

    // 获取文档信息（不记录访问日志，因为这只是权限检查）
    const document = await documentService.getDocument(documentId, userId);

    if (!document) {
      return res.status(404).json({
        success: false,
        error: 'Document not found'
      });
    }

    // 权限检查逻辑
    const hasAccess = await checkDocumentAccess(document, userId, userRole || 'guest');
    
    if (!hasAccess) {
      // 记录未授权访问尝试
      await AuditService.logDocumentAccess(
        documentId,
        userId,
        req.method.toLowerCase() as any,
        false,
        'Unauthorized access attempt'
      );

      return res.status(403).json({
        success: false,
        error: 'Access denied. Insufficient permissions to access this document'
      });
    }

    // 将文档信息添加到请求对象中，供后续中间件使用
    (req as any).document = document;
    
    next();
  } catch (error) {
    console.error('Document access validation error:', error);
    res.status(500).json({
      success: false,
      error: 'Document access validation failed'
    });
  }
};

/**
 * 文档访问日志记录中间件
 */
export const logDocumentAccess = (actionType: 'view' | 'download' | 'upload' | 'update' | 'delete' | 'share') => {
  return async (req: Request, res: Response, next: NextFunction) => {
    // 在响应完成后记录访问日志
    const originalSend = res.send;
    res.send = function(data) {
      // 记录访问日志（异步执行，不阻塞响应）
      setImmediate(async () => {
        try {
          const documentId = req.params.id || 'batch-operation';
          const userId = req.user?.id;
          const success = res.statusCode >= 200 && res.statusCode < 300;
          const errorMessage = success ? undefined : data?.toString();

          await AuditService.logDocumentAccess(
            documentId,
            userId!,
            actionType,
            success,
            errorMessage
          );
        } catch (error) {
          console.error('Error logging document access:', error);
        }
      });

      return originalSend.call(this, data);
    };

    next();
  };
};

/**
 * 文档操作频率限制中间件
 */
export const documentRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15分钟
  max: 100, // 限制每个IP每15分钟最多100次请求
  message: {
    success: false,
    error: 'Too many document requests from this IP, please try again later'
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    // 使用IP + 用户ID组合作为限制键
    return `${req.ip}-${req.user?.id || 'anonymous'}`;
  }
});

/**
 * 文件上传频率限制中间件（更严格）
 */
export const uploadRateLimit = rateLimit({
  windowMs: 5 * 60 * 1000, // 5分钟
  max: 20, // 限制每个用户每5分钟最多20次上传
  message: {
    success: false,
    error: 'Too many upload requests, please try again later'
  },
  keyGenerator: (req) => {
    return `upload-${req.user?.id || req.ip}`;
  }
});

/**
 * 病毒扫描中间件（模拟实现）
 */
export const virusScan = async (req: Request, res: Response, next: NextFunction) => {
  try {
    // 在实际实施中，这里应该集成真正的病毒扫描引擎
    // 如ClamAV、Windows Defender API等
    
    const files = req.file ? [req.file] : (req.files as Express.Multer.File[] || []);
    
    for (const file of files) {
      // 模拟病毒扫描
      const isSafe = await performVirusScan(file.buffer);
      
      if (!isSafe) {
        return res.status(400).json({
          success: false,
          error: `File "${file.originalname}" failed virus scan. Upload rejected for security reasons.`
        });
      }
    }

    next();
  } catch (error) {
    console.error('Virus scan error:', error);
    res.status(500).json({
      success: false,
      error: 'Virus scan failed. Please try again later.'
    });
  }
};

/**
 * 文件完整性验证中间件
 */
export const validateFileIntegrity = (req: Request, res: Response, next: NextFunction) => {
  try {
    const files = req.file ? [req.file] : (req.files as Express.Multer.File[] || []);
    
    for (const file of files) {
      // 验证文件不为空
      if (!file.buffer || file.buffer.length === 0) {
        return res.status(400).json({
          success: false,
          error: `File "${file.originalname}" is empty or corrupted`
        });
      }

      // 验证文件头部魔数（基本的文件类型验证）
      if (!validateFileMagicNumbers(file.buffer, file.mimetype)) {
        return res.status(400).json({
          success: false,
          error: `File "${file.originalname}" has invalid file format or is corrupted`
        });
      }
    }

    next();
  } catch (error) {
    console.error('File integrity validation error:', error);
    res.status(500).json({
      success: false,
      error: 'File integrity validation failed'
    });
  }
};

// 辅助函数

/**
 * 检查用户对文档的访问权限
 */
async function checkDocumentAccess(document: any, userId: string, userRole: string): Promise<boolean> {
  // 管理员有所有权限
  if (userRole === 'admin' || userRole === 'manager') {
    return true;
  }

  // 文档上传者有访问权限
  if (document.uploaded_by === userId) {
    return true;
  }

  // 案件相关人员有访问权限
  if (document.case && (
    document.case.assigned_consultant === userId ||
    document.case.assigned_processor === userId ||
    document.case.customer_id === userId
  )) {
    return true;
  }

  // 文档处理员对所有文档有访问权限
  if (userRole === 'document_processor') {
    return true;
  }

  // 顾问对其负责的案件文档有访问权限
  if (userRole === 'consultant' && document.case && document.case.assigned_consultant === userId) {
    return true;
  }

  // 客户只能访问自己案件的文档
  if (userRole === 'customer' && document.case && document.case.customer_id === userId) {
    return true;
  }

  return false;
}

/**
 * 模拟病毒扫描（实际实施时应该集成真正的扫描引擎）
 */
async function performVirusScan(buffer: Buffer): Promise<boolean> {
  // 简单的恶意文件模式检测
  const maliciousPatterns = [
    Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'), // EICAR测试病毒
    // 在实际环境中，这里应该调用专业的病毒扫描API
  ];

  for (const pattern of maliciousPatterns) {
    if (buffer.includes(pattern)) {
      return false;
    }
  }

  // 检查文件大小异常（可能的压缩炸弹）
  if (buffer.length > 500 * 1024 * 1024) { // 500MB+
    return false;
  }

  return true;
}

/**
 * 验证文件魔数（文件头部标识）
 */
function validateFileMagicNumbers(buffer: Buffer, mimeType: string): boolean {
  const magicNumbers: Record<string, Buffer[]> = {
    'application/pdf': [Buffer.from([0x25, 0x50, 0x44, 0x46])], // %PDF
    'image/jpeg': [Buffer.from([0xFF, 0xD8, 0xFF])],
    'image/png': [Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])],
    'image/gif': [Buffer.from([0x47, 0x49, 0x46, 0x38])], // GIF8
    'application/msword': [Buffer.from([0xD0, 0xCF, 0x11, 0xE0])],
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [Buffer.from([0x50, 0x4B])], // PK (ZIP)
    'text/plain': [] // 文本文件不需要特定魔数验证
  };

  const expectedMagics = magicNumbers[mimeType];
  if (!expectedMagics || expectedMagics.length === 0) {
    return true; // 如果没有定义魔数，则跳过验证
  }

  return expectedMagics.some(magic => {
    return buffer.length >= magic.length && buffer.subarray(0, magic.length).equals(magic);
  });
}

/**
 * 计算文件哈希值
 */
export function calculateFileHash(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * 安全的文件名清理
 */
export function sanitizeFileName(fileName: string): string {
  return fileName
    .replace(/[^a-zA-Z0-9.-_]/g, '_')  // 替换特殊字符
    .replace(/_{2,}/g, '_')             // 合并连续下划线
    .substring(0, 255);                 // 限制长度
}