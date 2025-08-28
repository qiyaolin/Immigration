import { Request, Response, NextFunction } from 'express';
import { AIServiceError } from '../services/aiService';
import { logger } from '../config/logging';

/**
 * AI Error Handler Middleware
 * Handles AI-specific errors with detailed logging and user-friendly responses
 */

export interface AIErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: any;
    userMessage?: string;
    suggestions?: string[];
    retryable?: boolean;
  };
  timestamp: string;
  requestId?: string;
}

export class AIErrorHandler {
  /**
   * Handle AI service errors with appropriate HTTP status codes and user messages
   */
  static handleAIError(error: any, req: Request, res: Response, next: NextFunction): void {
    const requestId = req.headers['x-request-id'] as string || 'unknown';
    
    // Log the error with context
    logger.error('AI Service Error', {
      error: error.message,
      code: error.code,
      stack: error.stack,
      requestId,
      path: req.path,
      method: req.method,
      userId: (req as any).user?.id,
      conversationId: req.body?.conversationId || req.params?.conversationId
    });

    let statusCode = 500;
    let userMessage = 'An unexpected error occurred. Please try again.';
    let suggestions: string[] = [];
    let retryable = true;

    if (error instanceof AIServiceError) {
      switch (error.code) {
        case 'SERVICE_UNAVAILABLE':
          statusCode = 503;
          userMessage = 'AI service is temporarily unavailable. Please try again in a few moments.';
          suggestions = [
            'Wait a moment and try again',
            'Check if the AI service is running',
            'Contact support if the issue persists'
          ];
          retryable = true;
          break;

        case 'REQUEST_TIMEOUT':
          statusCode = 408;
          userMessage = 'The AI request took too long to process. Please try with a shorter message.';
          suggestions = [
            'Try breaking your message into smaller parts',
            'Simplify your request',
            'Try again in a moment'
          ];
          retryable = true;
          break;

        case 'MODEL_FETCH_ERROR':
          statusCode = 503;
          userMessage = 'AI model is not available. Please contact support.';
          suggestions = [
            'Contact technical support',
            'Try again later'
          ];
          retryable = false;
          break;

        case 'MAX_RETRIES_EXCEEDED':
          statusCode = 503;
          userMessage = 'AI service is experiencing issues. Please try again later.';
          suggestions = [
            'Wait 5-10 minutes before trying again',
            'Contact support if the issue continues',
            'Consider using manual form filling as an alternative'
          ];
          retryable = true;
          break;

        default:
          statusCode = 500;
          userMessage = 'AI service encountered an error. Please try again.';
          suggestions = [
            'Try rephrasing your message',
            'Try again in a moment',
            'Contact support if the issue persists'
          ];
          retryable = true;
      }
    } else if (error.code === 'CONVERSATION_NOT_FOUND') {
      statusCode = 404;
      userMessage = 'Conversation not found. Please start a new conversation.';
      suggestions = [
        'Start a new form filling session',
        'Check if your session has expired'
      ];
      retryable = false;
    } else if (error.code === 'INVALID_REQUEST') {
      statusCode = 400;
      userMessage = 'Invalid request format. Please check your input.';
      suggestions = [
        'Check that all required fields are provided',
        'Ensure message content is not empty',
        'Verify conversation ID is valid'
      ];
      retryable = false;
    } else if (error.code === 'RATE_LIMIT_EXCEEDED') {
      statusCode = 429;
      userMessage = 'Too many requests. Please slow down and try again.';
      suggestions = [
        'Wait a minute before sending another message',
        'Avoid sending multiple requests rapidly'
      ];
      retryable = true;
    } else if (error.code === 'TOOL_EXECUTION_ERROR') {
      statusCode = 500;
      userMessage = 'Failed to update form data. Please try again or contact support.';
      suggestions = [
        'Try rephrasing your information',
        'Provide information in smaller chunks',
        'Contact support if the issue persists'
      ];
      retryable = true;
    }

    const errorResponse: AIErrorResponse = {
      success: false,
      error: {
        code: error.code || 'UNKNOWN_ERROR',
        message: error.message || 'Unknown error occurred',
        userMessage,
        suggestions,
        retryable,
        details: process.env.NODE_ENV === 'development' ? {
          stack: error.stack,
          originalError: error.details
        } : undefined
      },
      timestamp: new Date().toISOString(),
      requestId
    };

    res.status(statusCode).json(errorResponse);
  }

  /**
   * Middleware wrapper for Express error handling
   */
  static middleware() {
    return (error: any, req: Request, res: Response, next: NextFunction) => {
      AIErrorHandler.handleAIError(error, req, res, next);
    };
  }

  /**
   * Validate conversation request payload
   */
  static validateConversationRequest(req: Request, res: Response, next: NextFunction): void {
    const { caseId, formType, userId } = req.body;

    const errors: string[] = [];

    if (!caseId || typeof caseId !== 'string' || caseId.trim().length === 0) {
      errors.push('caseId is required and must be a non-empty string');
    }

    if (!formType || typeof formType !== 'string' || formType.trim().length === 0) {
      errors.push('formType is required and must be a non-empty string');
    }

    if (!userId || typeof userId !== 'string' || userId.trim().length === 0) {
      errors.push('userId is required and must be a non-empty string');
    }

    // Validate supported form types
    const supportedFormTypes = ['IMM5709', 'IMM1294', 'IMM5257', 'IMM0008', 'IMM5406'];
    if (formType && !supportedFormTypes.includes(formType)) {
      errors.push(`formType must be one of: ${supportedFormTypes.join(', ')}`);
    }

    if (errors.length > 0) {
      const errorResponse: AIErrorResponse = {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          userMessage: 'Please check your request and try again.',
          details: errors,
          retryable: false
        },
        timestamp: new Date().toISOString(),
        requestId: req.headers['x-request-id'] as string || 'unknown'
      };

      res.status(400).json(errorResponse);
      return;
    }

    next();
  }

  /**
   * Validate message processing request
   */
  static validateMessageRequest(req: Request, res: Response, next: NextFunction): void {
    const { conversationId, message } = req.body;

    const errors: string[] = [];

    if (!conversationId || typeof conversationId !== 'string' || conversationId.trim().length === 0) {
      errors.push('conversationId is required and must be a non-empty string');
    }

    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      errors.push('message is required and must be a non-empty string');
    }

    // Validate message length
    if (message && message.length > 2000) {
      errors.push('message must be less than 2000 characters');
    }

    // Validate conversation ID format
    if (conversationId && !conversationId.startsWith('conv_')) {
      errors.push('conversationId has invalid format');
    }

    if (errors.length > 0) {
      const errorResponse: AIErrorResponse = {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Message validation failed',
          userMessage: 'Please check your message and try again.',
          details: errors,
          suggestions: [
            'Ensure message is not empty',
            'Keep message under 2000 characters',
            'Use a valid conversation ID'
          ],
          retryable: false
        },
        timestamp: new Date().toISOString(),
        requestId: req.headers['x-request-id'] as string || 'unknown'
      };

      res.status(400).json(errorResponse);
      return;
    }

    next();
  }

  /**
   * Health check validation for critical AI operations
   */
  static async validateAIServiceHealth(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // This could be expanded to include actual health checks
      // For now, we'll assume the service is healthy if we reach this point
      next();
    } catch (error) {
      const errorResponse: AIErrorResponse = {
        success: false,
        error: {
          code: 'SERVICE_UNHEALTHY',
          message: 'AI service health check failed',
          userMessage: 'AI service is currently unavailable. Please try again later.',
          suggestions: [
            'Wait a few minutes and try again',
            'Contact support if the issue persists',
            'Use manual form filling as an alternative'
          ],
          retryable: true
        },
        timestamp: new Date().toISOString(),
        requestId: req.headers['x-request-id'] as string || 'unknown'
      };

      res.status(503).json(errorResponse);
    }
  }

  /**
   * Log successful AI operations for monitoring
   */
  static logSuccess(operation: string, req: Request, metadata?: any): void {
    logger.info(`AI Operation Success: ${operation}`, {
      operation,
      requestId: req.headers['x-request-id'] as string || 'unknown',
      path: req.path,
      method: req.method,
      userId: (req as any).user?.id,
      conversationId: req.body?.conversationId || req.params?.conversationId,
      metadata
    });
  }
}

export default AIErrorHandler;