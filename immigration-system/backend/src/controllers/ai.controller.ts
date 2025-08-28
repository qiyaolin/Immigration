import { Request, Response } from 'express';
import { aiService, AIMessage, ConversationRequest, AITool } from '../services/aiService';
import { aiOrchestrator, ProcessMessageRequest } from '../services/aiOrchestrator';

/**
 * AI Controller for handling form filling conversations
 * Provides REST endpoints for AI interactions
 */

export interface ChatRequest {
  messages: AIMessage[];
  tools?: AITool[];
  maxTokens?: number;
  temperature?: number;
  formType?: string;
  caseId?: string;
}

export interface ChatResponse {
  success: boolean;
  data?: {
    content: string;
    toolCalls?: any[];
    confidence?: number;
    responseTime?: number;
    tokensUsed?: number;
  };
  error?: {
    code: string;
    message: string;
    details?: any;
  };
  metadata?: {
    formType?: string;
    caseId?: string;
    timestamp: string;
  };
}

export class AIController {
  
  /**
   * Health check endpoint for AI service
   */
  async healthCheck(req: Request, res: Response): Promise<void> {
    try {
      const isHealthy = await aiService.healthCheck();
      const testResult = await aiService.testConnection();

      res.status(isHealthy ? 200 : 503).json({
        success: isHealthy,
        status: isHealthy ? 'healthy' : 'unhealthy',
        serviceAvailable: isHealthy,
        testConnection: testResult,
        timestamp: new Date().toISOString()
      });
    } catch (error: any) {
      console.error('AI health check error:', error);
      res.status(500).json({
        success: false,
        status: 'error',
        error: {
          code: 'HEALTH_CHECK_FAILED',
          message: error instanceof Error ? error.message : "Unknown error"
        },
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * Get available AI models
   */
  async getModels(req: Request, res: Response): Promise<void> {
    try {
      const models = await aiService.getModels();
      
      res.status(200).json({
        success: true,
        data: {
          models,
          current: process.env.OLLAMA_MODEL || 'qwen3:4b-instruct-2507-q8_0'
        },
        timestamp: new Date().toISOString()
      });
    } catch (error: any) {
      console.error('Get models error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: error.code || 'GET_MODELS_ERROR',
          message: error instanceof Error ? (error.message || 'Failed to fetch models') : 'Unknown error'
        },
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * Chat with AI for form filling assistance
   */
  async chat(req: Request, res: Response): Promise<void> {
    try {
      const { messages, tools, maxTokens, temperature, formType, caseId }: ChatRequest = req.body;

      // Validate request
      if (!messages || !Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_REQUEST',
            message: 'Messages array is required and cannot be empty'
          },
          timestamp: new Date().toISOString()
        });
        return;
      }

      // Validate message format
      for (const message of messages) {
        if (!message.role || !message.content) {
          res.status(400).json({
            success: false,
            error: {
              code: 'INVALID_MESSAGE_FORMAT',
              message: 'Each message must have role and content'
            },
            timestamp: new Date().toISOString()
          });
          return;
        }

        if (!['system', 'user', 'assistant'].includes(message.role)) {
          res.status(400).json({
            success: false,
            error: {
              code: 'INVALID_MESSAGE_ROLE',
              message: 'Message role must be system, user, or assistant'
            },
            timestamp: new Date().toISOString()
          });
          return;
        }
      }

      const conversationRequest: ConversationRequest = {
        messages,
        tools,
        maxTokens: maxTokens || 1024,
        temperature: temperature || 0.7
      };

      const response = await aiService.chatCompletion(conversationRequest);

      const chatResponse: ChatResponse = {
        success: true,
        data: {
          content: response.content,
          toolCalls: response.toolCalls,
          confidence: response.confidence,
          responseTime: response.responseTime,
          tokensUsed: response.tokensUsed
        },
        metadata: {
          formType,
          caseId,
          timestamp: new Date().toISOString()
        }
      };

      res.status(200).json(chatResponse);
    } catch (error: any) {
      console.error('Chat error:', error);
      
      const statusCode = error.code === 'SERVICE_UNAVAILABLE' ? 503 :
                        error.code === 'REQUEST_TIMEOUT' ? 408 : 500;

      const chatResponse: ChatResponse = {
        success: false,
        error: {
          code: error.code || 'CHAT_ERROR',
          message: error instanceof Error ? (error.message || 'Failed to process chat request') : "Unknown error",
          details: error.details
        },
        metadata: {
          formType: req.body.formType,
          caseId: req.body.caseId,
          timestamp: new Date().toISOString()
        }
      };

      res.status(statusCode).json(chatResponse);
    }
  }

  /**
   * Test AI service with predefined scenarios
   */
  async testScenarios(req: Request, res: Response): Promise<void> {
    try {
      const scenarios = [
        {
          name: 'Basic Response Test',
          messages: [{
            role: 'user' as const,
            content: 'Hello, please confirm you are working properly.'
          }]
        },
        {
          name: 'Form Information Extraction',
          messages: [{
            role: 'user' as const,
            content: 'My name is John Smith, I was born on January 15, 1990, and my phone number is 416-123-4567.'
          }]
        },
        {
          name: 'Chinese Language Support',
          messages: [{
            role: 'user' as const,
            content: '我的名字是王伟，1985年3月20日出生，住在多伦多。'
          }]
        }
      ];

      const results = [];

      for (const scenario of scenarios) {
        try {
          const startTime = Date.now();
          const response = await aiService.generateResponse({
            messages: scenario.messages,
            maxTokens: 512,
            temperature: 0.3
          });
          
          results.push({
            scenario: scenario.name,
            success: true,
            responseTime: Date.now() - startTime,
            response: response.content.substring(0, 200) + (response.content.length > 200 ? '...' : ''),
            confidence: response.confidence,
            tokensUsed: response.tokensUsed
          });
        } catch (error: any) {
          const endTime = Date.now();
          const startTime = Date.now() - 1000;
          results.push({
            scenario: scenario.name,
            success: false,
            error: error instanceof Error ? error.message : "Unknown error",
            responseTime: endTime - startTime
          });
        }
      }

      res.status(200).json({
        success: true,
        data: {
          testResults: results,
          summary: {
            totalTests: scenarios.length,
            passed: results.filter(r => r.success).length,
            failed: results.filter(r => !r.success).length,
            averageResponseTime: results
              .filter(r => r.success)
              .reduce((sum, r) => sum + r.responseTime, 0) / results.filter(r => r.success).length || 0
          }
        },
        timestamp: new Date().toISOString()
      });
    } catch (error: any) {
      console.error('Test scenarios error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'TEST_SCENARIOS_ERROR',
          message: error instanceof Error ? (error.message || 'Failed to run test scenarios') : "Unknown error"
        },
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * Get AI service configuration and status
   */
  async getStatus(req: Request, res: Response): Promise<void> {
    try {
      const isHealthy = await aiService.healthCheck();
      const models = await aiService.getModels();
      const testResult = await aiService.testConnection();

      res.status(200).json({
        success: true,
        data: {
          status: isHealthy ? 'online' : 'offline',
          configuration: {
            baseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
            model: process.env.OLLAMA_MODEL || 'qwen3:4b-instruct-2507-q8_0',
            timeout: parseInt(process.env.AI_TIMEOUT || '30000'),
            maxRetries: parseInt(process.env.AI_MAX_RETRIES || '3')
          },
          availableModels: models,
          healthCheck: {
            serviceAvailable: isHealthy,
            connectionTest: testResult
          }
        },
        timestamp: new Date().toISOString()
      });
    } catch (error: any) {
      console.error('Get status error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'STATUS_ERROR',
          message: error instanceof Error ? (error.message || 'Failed to get AI service status') : "Unknown error"
        },
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * Start a new AI conversation for form filling
   */
  async startConversation(req: Request, res: Response): Promise<void> {
    try {
      const { caseId, formType, userId } = req.body;

      if (!caseId || !formType || !userId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_REQUIRED_FIELDS',
            message: 'caseId, formType, and userId are required'
          },
          timestamp: new Date().toISOString()
        });
        return;
      }

      const result = await aiOrchestrator.startConversation(caseId, formType, userId);

      res.status(201).json({
        success: true,
        data: {
          conversationId: result.conversationId,
          initialMessage: result.initialMessage
        },
        metadata: {
          caseId,
          formType,
          userId,
          timestamp: new Date().toISOString()
        }
      });
    } catch (error: any) {
      console.error('Start conversation error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'START_CONVERSATION_ERROR',
          message: error instanceof Error ? (error.message || 'Failed to start conversation') : "Unknown error"
        },
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * Process user message in conversation context
   */
  async processMessage(req: Request, res: Response): Promise<void> {
    try {
      const { conversationId, message, attachments, context } = req.body;

      if (!conversationId || !message) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_REQUIRED_FIELDS',
            message: 'conversationId and message are required'
          },
          timestamp: new Date().toISOString()
        });
        return;
      }

      const request: ProcessMessageRequest = {
        conversationId,
        message,
        attachments,
        context
      };

      const response = await aiOrchestrator.processMessage(request);

      res.status(200).json({
        success: response.success,
        data: response.success ? {
          conversationId: response.conversationId,
          aiResponse: response.aiResponse,
          formUpdates: response.formUpdates,
          validationResults: response.validationResults,
          nextSteps: response.nextSteps
        } : undefined,
        error: response.error,
        timestamp: new Date().toISOString()
      });
    } catch (error: any) {
      console.error('Process message error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'PROCESS_MESSAGE_ERROR',
          message: error instanceof Error ? (error.message || 'Failed to process message') : "Unknown error"
        },
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * Get current form data for a conversation
   */
  async getFormData(req: Request, res: Response): Promise<void> {
    try {
      const { conversationId } = req.params;

      if (!conversationId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_CONVERSATION_ID',
            message: 'Conversation ID is required'
          },
          timestamp: new Date().toISOString()
        });
        return;
      }

      const formData = await aiOrchestrator.getFormData(conversationId);

      if (!formData) {
        res.status(404).json({
          success: false,
          error: {
            code: 'CONVERSATION_NOT_FOUND',
            message: 'Conversation not found'
          },
          timestamp: new Date().toISOString()
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: {
          conversationId,
          formData
        },
        timestamp: new Date().toISOString()
      });
    } catch (error: any) {
      console.error('Get form data error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'GET_FORM_DATA_ERROR',
          message: error instanceof Error ? (error.message || 'Failed to get form data') : "Unknown error"
        },
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * Get conversation history
   */
  async getConversationHistory(req: Request, res: Response): Promise<void> {
    try {
      const { conversationId } = req.params;

      if (!conversationId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_CONVERSATION_ID',
            message: 'Conversation ID is required'
          },
          timestamp: new Date().toISOString()
        });
        return;
      }

      const messages = await aiOrchestrator.getConversationHistory(conversationId);

      if (!messages) {
        res.status(404).json({
          success: false,
          error: {
            code: 'CONVERSATION_NOT_FOUND',
            message: 'Conversation not found'
          },
          timestamp: new Date().toISOString()
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: {
          conversationId,
          messages
        },
        timestamp: new Date().toISOString()
      });
    } catch (error: any) {
      console.error('Get conversation history error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'GET_CONVERSATION_HISTORY_ERROR',
          message: error instanceof Error ? (error.message || 'Failed to get conversation history') : "Unknown error"
        },
        timestamp: new Date().toISOString()
      });
    }
  }

  /**
   * Get conversation statistics
   */
  async getConversationStats(req: Request, res: Response): Promise<void> {
    try {
      const { conversationId } = req.params;

      if (!conversationId) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_CONVERSATION_ID',
            message: 'Conversation ID is required'
          },
          timestamp: new Date().toISOString()
        });
        return;
      }

      const stats = await aiOrchestrator.getConversationStats(conversationId);

      if (!stats) {
        res.status(404).json({
          success: false,
          error: {
            code: 'CONVERSATION_NOT_FOUND',
            message: 'Conversation not found'
          },
          timestamp: new Date().toISOString()
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: {
          conversationId,
          statistics: stats
        },
        timestamp: new Date().toISOString()
      });
    } catch (error: any) {
      console.error('Get conversation stats error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'GET_CONVERSATION_STATS_ERROR',
          message: error instanceof Error ? (error.message || 'Failed to get conversation statistics') : "Unknown error"
        },
        timestamp: new Date().toISOString()
      });
    }
  }
}

// Export controller instance
export const aiController = new AIController();