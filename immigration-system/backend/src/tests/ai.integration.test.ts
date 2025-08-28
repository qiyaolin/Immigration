import request from 'supertest';
import { Express } from 'express';
import { AppDataSource } from '../config/database';
import { User } from '../models/User';
import * as jwt from 'jsonwebtoken';
import { aiService } from '../services/aiService';

/**
 * AI API Integration Tests
 * Tests the complete HTTP API for AI functionality
 */

// Mock the AI service to avoid hitting real Ollama during tests
jest.mock('../services/aiService');
const mockAIService = jest.mocked(aiService);

describe('AI API Integration Tests', () => {
  let app: Express;
  let authToken: string;
  let testUser: User;

  // Global test data constants
  const validChatRequest = {
    messages: [
      { role: 'user', content: 'Hello, I need help filling out an immigration form.' }
    ],
    formType: 'IMM5709',
    caseId: 'test-case-123'
  };

  beforeAll(async () => {
    // Import app after mocking
    const { default: testApp } = await import('../tests/testApp');
    app = testApp;

    // Create test user and generate auth token
    const userRepository = AppDataSource.getRepository(User);
    
    testUser = userRepository.create({
      email: 'ai.test@company.com',
      password_hash: 'hashed_password',
      role: 'consultant',
      status: 'active'
    });
    
    await userRepository.save(testUser);

    // Generate JWT token
    const jwtSecret = process.env.JWT_SECRET || 'test-secret';
    authToken = jwt.sign(
      { 
        userId: testUser.id, 
        email: testUser.email, 
        role: testUser.role 
      },
      jwtSecret,
      { expiresIn: '1h' }
    );
  });

  afterAll(async () => {
    // Clean up test data
    if (testUser?.id) {
      const userRepository = AppDataSource.getRepository(User);
      await userRepository.delete({ id: testUser.id });
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/v1/ai/health', () => {
    it('should return healthy status when AI service is available', async () => {
      mockAIService.healthCheck.mockResolvedValue(true);
      mockAIService.testConnection.mockResolvedValue({
        success: true,
        responseTime: 500
      });

      const response = await request(app)
        .get('/api/v1/ai/health')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.status).toBe('healthy');
      expect(response.body.serviceAvailable).toBe(true);
      expect(response.body.testConnection.success).toBe(true);
      expect(response.body.timestamp).toBeDefined();
    });

    it('should return unhealthy status when AI service is unavailable', async () => {
      mockAIService.healthCheck.mockResolvedValue(false);
      mockAIService.testConnection.mockResolvedValue({
        success: false,
        responseTime: 1000,
        error: 'Connection refused'
      });

      const response = await request(app)
        .get('/api/v1/ai/health')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(503);

      expect(response.body.success).toBe(false);
      expect(response.body.status).toBe('unhealthy');
      expect(response.body.serviceAvailable).toBe(false);
      expect(response.body.testConnection.success).toBe(false);
    });

    it('should require authentication', async () => {
      await request(app)
        .get('/api/v1/ai/health')
        .expect(401);
    });
  });

  describe('GET /api/v1/ai/models', () => {
    it('should return available models', async () => {
      const mockModels = ['qwen3:4b-instruct-2507-q8_0', 'llama2:7b'];
      mockAIService.getModels.mockResolvedValue(mockModels);

      const response = await request(app)
        .get('/api/v1/ai/models')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.models).toEqual(mockModels);
      expect(response.body.data.current).toBeDefined();
      expect(response.body.timestamp).toBeDefined();
    });

    it('should handle AI service errors', async () => {
      const mockError = new Error('Failed to fetch models') as any;
      mockError.code = 'MODEL_FETCH_ERROR';
      mockAIService.getModels.mockRejectedValue(mockError);

      const response = await request(app)
        .get('/api/v1/ai/models')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('MODEL_FETCH_ERROR');
      expect(response.body.error.message).toBe('Failed to fetch models');
    });

    it('should require authentication', async () => {
      await request(app)
        .get('/api/v1/ai/models')
        .expect(401);
    });
  });

  describe('GET /api/v1/ai/status', () => {
    it('should return AI service status and configuration', async () => {
      const mockModels = ['qwen3:4b-instruct-2507-q8_0'];
      mockAIService.healthCheck.mockResolvedValue(true);
      mockAIService.getModels.mockResolvedValue(mockModels);
      mockAIService.testConnection.mockResolvedValue({
        success: true,
        responseTime: 600
      });

      const response = await request(app)
        .get('/api/v1/ai/status')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toBe('online');
      expect(response.body.data.configuration).toBeDefined();
      expect(response.body.data.availableModels).toEqual(mockModels);
      expect(response.body.data.healthCheck.serviceAvailable).toBe(true);
      expect(response.body.data.healthCheck.connectionTest.success).toBe(true);
    });

    it('should require authentication', async () => {
      await request(app)
        .get('/api/v1/ai/status')
        .expect(401);
    });
  });

  describe('POST /api/v1/ai/chat', () => {
    it('should process chat request successfully', async () => {
      const mockResponse = {
        content: 'Hello! I\'d be happy to help you fill out your immigration form. What information do you need to provide?',
        confidence: 0.9,
        responseTime: 800,
        tokensUsed: 25
      };

      mockAIService.chatCompletion.mockResolvedValue(mockResponse);

      const response = await request(app)
        .post('/api/v1/ai/chat')
        .set('Authorization', `Bearer ${authToken}`)
        .send(validChatRequest)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.content).toBe(mockResponse.content);
      expect(response.body.data.confidence).toBe(0.9);
      expect(response.body.data.responseTime).toBe(800);
      expect(response.body.data.tokensUsed).toBe(25);
      expect(response.body.metadata.formType).toBe('IMM5709');
      expect(response.body.metadata.caseId).toBe('test-case-123');
      expect(response.body.metadata.timestamp).toBeDefined();
    });

    it('should handle tool calls in AI response', async () => {
      const mockResponse = {
        content: 'I\'ll update your personal information now.',
        toolCalls: [
          {
            name: 'update_personal_info',
            arguments: { family_name: 'Smith', given_name: 'John' }
          }
        ],
        confidence: 0.95,
        responseTime: 1200,
        tokensUsed: 35
      };

      mockAIService.chatCompletion.mockResolvedValue(mockResponse);

      const chatRequestWithTools = {
        ...validChatRequest,
        messages: [
          { role: 'user', content: 'My name is John Smith' }
        ],
        tools: [
          {
            name: 'update_personal_info',
            description: 'Update personal information in the form',
            parameters: {
              type: 'object',
              properties: {
                family_name: { type: 'string' },
                given_name: { type: 'string' }
              },
              required: ['family_name', 'given_name']
            }
          }
        ]
      };

      const response = await request(app)
        .post('/api/v1/ai/chat')
        .set('Authorization', `Bearer ${authToken}`)
        .send(chatRequestWithTools)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.toolCalls).toHaveLength(1);
      expect(response.body.data.toolCalls[0].name).toBe('update_personal_info');
      expect(response.body.data.toolCalls[0].arguments.family_name).toBe('Smith');
    });

    it('should validate required fields', async () => {
      const invalidRequest = {
        formType: 'IMM5709'
        // Missing messages
      };

      const response = await request(app)
        .post('/api/v1/ai/chat')
        .set('Authorization', `Bearer ${authToken}`)
        .send(invalidRequest)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INVALID_REQUEST');
      expect(response.body.error.message).toContain('Messages array is required');
    });

    it('should validate message format', async () => {
      const invalidRequest = {
        messages: [
          { role: 'user' }, // Missing content
          { content: 'Hello' } // Missing role
        ]
      };

      const response = await request(app)
        .post('/api/v1/ai/chat')
        .set('Authorization', `Bearer ${authToken}`)
        .send(invalidRequest)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INVALID_MESSAGE_FORMAT');
    });

    it('should validate message roles', async () => {
      const invalidRequest = {
        messages: [
          { role: 'invalid_role', content: 'Hello' }
        ]
      };

      const response = await request(app)
        .post('/api/v1/ai/chat')
        .set('Authorization', `Bearer ${authToken}`)
        .send(invalidRequest)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INVALID_MESSAGE_ROLE');
    });

    it('should handle AI service unavailable error', async () => {
      const serviceError = new Error('AI service is unavailable') as any;
      serviceError.code = 'SERVICE_UNAVAILABLE';
      mockAIService.chatCompletion.mockRejectedValue(serviceError);

      const response = await request(app)
        .post('/api/v1/ai/chat')
        .set('Authorization', `Bearer ${authToken}`)
        .send(validChatRequest)
        .expect(503);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('SERVICE_UNAVAILABLE');
    });

    it('should handle request timeout error', async () => {
      const timeoutError = new Error('Request timeout') as any;
      timeoutError.code = 'REQUEST_TIMEOUT';
      mockAIService.chatCompletion.mockRejectedValue(timeoutError);

      const response = await request(app)
        .post('/api/v1/ai/chat')
        .set('Authorization', `Bearer ${authToken}`)
        .send(validChatRequest)
        .expect(408);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('REQUEST_TIMEOUT');
    });

    it('should handle generic AI errors', async () => {
      const genericError = new Error('Unknown AI error');
      mockAIService.chatCompletion.mockRejectedValue(genericError);

      const response = await request(app)
        .post('/api/v1/ai/chat')
        .set('Authorization', `Bearer ${authToken}`)
        .send(validChatRequest)
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('CHAT_ERROR');
    });

    it('should require authentication', async () => {
      await request(app)
        .post('/api/v1/ai/chat')
        .send(validChatRequest)
        .expect(401);
    });

    it('should be rate limited', async () => {
      mockAIService.chatCompletion.mockResolvedValue({
        content: 'Response',
        responseTime: 100
      });

      // Make multiple requests rapidly
      const requests = Array.from({ length: 35 }, () =>
        request(app)
          .post('/api/v1/ai/chat')
          .set('Authorization', `Bearer ${authToken}`)
          .send(validChatRequest)
      );

      const responses = await Promise.all(requests);
      
      // Some requests should be rate limited (429)
      const rateLimitedResponses = responses.filter(r => r.status === 429);
      expect(rateLimitedResponses.length).toBeGreaterThan(0);
    }, 10000); // Longer timeout for rate limiting test
  });

  describe('POST /api/v1/ai/test', () => {
    it('should run test scenarios successfully', async () => {
      // Mock successful responses for all test scenarios
      mockAIService.generateResponse
        .mockResolvedValueOnce({
          content: 'Hello! I am working properly.',
          confidence: 0.9,
          responseTime: 500,
          tokensUsed: 10
        })
        .mockResolvedValueOnce({
          content: 'I understand you provided personal information.',
          confidence: 0.85,
          responseTime: 700,
          tokensUsed: 15
        })
        .mockResolvedValueOnce({
          content: '我理解您提供了个人信息。',
          confidence: 0.8,
          responseTime: 600,
          tokensUsed: 12
        });

      const response = await request(app)
        .post('/api/v1/ai/test')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.testResults).toHaveLength(3);
      expect(response.body.data.summary.totalTests).toBe(3);
      expect(response.body.data.summary.passed).toBe(3);
      expect(response.body.data.summary.failed).toBe(0);
      expect(response.body.data.summary.averageResponseTime).toBeGreaterThan(0);

      // Check individual test results
      const results = response.body.data.testResults;
      expect(results[0].scenario).toBe('Basic Response Test');
      expect(results[0].success).toBe(true);
      expect(results[1].scenario).toBe('Form Information Extraction');
      expect(results[1].success).toBe(true);
      expect(results[2].scenario).toBe('Chinese Language Support');
      expect(results[2].success).toBe(true);
    });

    it('should handle mixed success/failure test results', async () => {
      // Mock mixed responses
      mockAIService.generateResponse
        .mockResolvedValueOnce({
          content: 'Success',
          confidence: 0.9,
          responseTime: 500,
          tokensUsed: 10
        })
        .mockRejectedValueOnce(new Error('Test failure'))
        .mockResolvedValueOnce({
          content: 'Success again',
          confidence: 0.8,
          responseTime: 600,
          tokensUsed: 12
        });

      const response = await request(app)
        .post('/api/v1/ai/test')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.summary.totalTests).toBe(3);
      expect(response.body.data.summary.passed).toBe(2);
      expect(response.body.data.summary.failed).toBe(1);

      const results = response.body.data.testResults;
      expect(results[0].success).toBe(true);
      expect(results[1].success).toBe(false);
      expect(results[1].error).toBe('Test failure');
      expect(results[2].success).toBe(true);
    });

    it('should require authentication', async () => {
      await request(app)
        .post('/api/v1/ai/test')
        .expect(401);
    });

    it('should be rate limited for test endpoint', async () => {
      mockAIService.generateResponse.mockResolvedValue({
        content: 'Test response',
        responseTime: 100
      });

      // Make multiple test requests rapidly
      const requests = Array.from({ length: 7 }, () =>
        request(app)
          .post('/api/v1/ai/test')
          .set('Authorization', `Bearer ${authToken}`)
      );

      const responses = await Promise.all(requests);
      
      // Some requests should be rate limited (429)
      const rateLimitedResponses = responses.filter(r => r.status === 429);
      expect(rateLimitedResponses.length).toBeGreaterThan(0);
    }, 10000); // Longer timeout for rate limiting test
  });

  describe('Performance Requirements', () => {
    it('should meet API response time requirement (<2000ms)', async () => {
      mockAIService.chatCompletion.mockResolvedValue({
        content: 'Quick response',
        confidence: 0.8,
        responseTime: 800,
        tokensUsed: 20
      });

      const startTime = Date.now();
      
      const response = await request(app)
        .post('/api/v1/ai/chat')
        .set('Authorization', `Bearer ${authToken}`)
        .send(validChatRequest)
        .expect(200);

      const apiResponseTime = Date.now() - startTime;
      
      expect(response.body.success).toBe(true);
      expect(apiResponseTime).toBeLessThan(2000);
    });

    it('should maintain low error rate', async () => {
      mockAIService.chatCompletion.mockResolvedValue({
        content: 'Successful response',
        confidence: 0.9,
        responseTime: 500,
        tokensUsed: 15
      });

      const totalRequests = 10;
      const requests = Array.from({ length: totalRequests }, () =>
        request(app)
          .post('/api/v1/ai/chat')
          .set('Authorization', `Bearer ${authToken}`)
          .send(validChatRequest)
      );

      const responses = await Promise.all(requests);
      const successfulResponses = responses.filter(r => r.status === 200);
      const errorRate = (totalRequests - successfulResponses.length) / totalRequests;

      expect(errorRate).toBeLessThan(0.01); // Less than 1% error rate
    });
  });
});