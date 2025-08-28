import request from 'supertest';
import app from '../app';
import { aiService } from '../services/aiService';
import { mockDataFactory } from '../services/mockDataFactory';
// Mock the AI service
jest.mock('../services/aiService');
const mockAiService = aiService as jest.Mocked<typeof aiService>;

// Mock authentication middleware
jest.mock('../middlewares/auth', () => ({
  authenticateToken: (req: any, res: any, next: any) => {
    // Mock successful authentication
    req.user = { id: 'test-user-001', email: 'test@example.com', role: 'consultant' };
    next();
  }
}));

describe('AI Controller Integration Tests - Conversation Flow', () => {
  let authToken: string;
  let testUser: any;
  let testCase: any;

  beforeAll(async () => {
    // Skip database operations for now - focus on AI controller logic
    
    // Create mock test data - skip actual database operations
    const userData = mockDataFactory.generateUserData();
    testUser = {
      id: userData.id || 'test-user-001',
      email: userData.email,
      role: 'consultant'
    };
    
    // Mock auth token for testing
    authToken = 'mock-test-token-12345';

    // Create mock test case
    const caseData = mockDataFactory.generateCaseData();
    testCase = {
      id: caseData.id || 'test-case-001',
      customer_id: testUser.id,
      case_type: 'study_permit',
      priority: 'normal'
    };
  });

  beforeEach(() => {
    // Reset all mocks
    jest.clearAllMocks();
    
    // Setup default AI service mock responses
    mockAiService.healthCheck.mockResolvedValue(true);
    mockAiService.getModels.mockResolvedValue(['qwen3:4b-instruct-2507-q8_0']);
    mockAiService.testConnection.mockResolvedValue({
      success: true,
      responseTime: 600
    });
  });

  afterAll(async () => {
    // No cleanup needed for mock tests
  });

  describe('AI Service Status Endpoints', () => {
    it('should return AI service health status', async () => {
      const response = await request(app)
        .get('/api/v1/ai/health')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.status).toBe('healthy');
      expect(response.body.serviceAvailable).toBe(true);
      expect(response.body.testConnection).toBeDefined();
      expect(response.body.testConnection.success).toBe(true);
    });

    it('should return available AI models', async () => {
      const response = await request(app)
        .get('/api/v1/ai/models')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.models).toEqual(['qwen3:4b-instruct-2507-q8_0']);
      expect(response.body.data.current).toBe('qwen3:4b-instruct-2507-q8_0');
    });

    it('should return comprehensive AI service status', async () => {
      const response = await request(app)
        .get('/api/v1/ai/status')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toBe('online');
      expect(response.body.data.configuration).toBeDefined();
      expect(response.body.data.availableModels).toEqual(['qwen3:4b-instruct-2507-q8_0']);
      expect(response.body.data.healthCheck).toBeDefined();
    });

    it('should handle AI service health check failures', async () => {
      mockAiService.healthCheck.mockResolvedValue(false);
      mockAiService.testConnection.mockResolvedValue({
        success: false,
        responseTime: 5000,
        error: 'Connection timeout'
      });

      const response = await request(app)
        .get('/api/v1/ai/health')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(503);

      expect(response.body.success).toBe(false);
      expect(response.body.status).toBe('unhealthy');
      expect(response.body.testConnection.success).toBe(false);
    });
  });

  describe('Conversation Management Endpoints', () => {
    it('should start a new conversation successfully', async () => {
      const response = await request(app)
        .post('/api/v1/ai/conversations')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          caseId: testCase.id,
          formType: 'IMM1294',
          userId: testUser.id
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.conversationId).toMatch(/^conv_\d+_[a-z0-9]+$/);
      expect(response.body.data.initialMessage).toContain('IMM 1294');
      expect(response.body.data.initialMessage).toContain('Study Permit');
      expect(response.body.metadata.caseId).toBe(testCase.id);
      expect(response.body.metadata.formType).toBe('IMM1294');
    });

    it('should validate required fields for starting conversation', async () => {
      const response = await request(app)
        .post('/api/v1/ai/conversations')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          caseId: testCase.id,
          // Missing formType and userId
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('MISSING_REQUIRED_FIELDS');
      expect(response.body.error.message).toContain('caseId, formType, and userId are required');
    });

    it('should require authentication for conversation endpoints', async () => {
      await request(app)
        .post('/api/v1/ai/conversations')
        .send({
          caseId: testCase.id,
          formType: 'IMM1294',
          userId: testUser.id
        })
        .expect(401);
    });
  });

  describe('Message Processing Endpoints', () => {
    let conversationId: string;

    beforeEach(async () => {
      // Start a conversation for testing
      const startResponse = await request(app)
        .post('/api/v1/ai/conversations')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          caseId: testCase.id,
          formType: 'IMM5709',
          userId: testUser.id
        })
        .expect(201);

      conversationId = startResponse.body.data.conversationId;
    });

    it('should process user messages successfully', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Hello! I understand you want to update your personal information. Let me help you with that.',
        confidence: 0.92,
        responseTime: 650,
        tokensUsed: 48,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            family_name: 'Smith',
            given_name: 'John',
            date_of_birth: '1985-06-15'
          }
        }]
      });

      const response = await request(app)
        .post(`/api/v1/ai/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          message: 'Hi, my name is John Smith and I was born on June 15, 1985'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.conversationId).toBe(conversationId);
      expect(response.body.data.aiResponse.content).toContain('Hello');
      expect(response.body.data.aiResponse.confidence).toBe(0.92);
      expect(response.body.data.aiResponse.toolCalls).toHaveLength(1);
      expect(response.body.data.formUpdates).toHaveLength(3);
      expect(response.body.data.nextSteps).toBeDefined();
    });

    it('should handle messages with validation errors', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'I tried to update your information but encountered some validation issues.',
        confidence: 0.75,
        responseTime: 700,
        tokensUsed: 35,
        toolCalls: [{
          name: 'update_contact_info',
          arguments: {
            email: 'invalid-email-format'
          }
        }]
      });

      const response = await request(app)
        .post(`/api/v1/ai/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          message: 'My email is invalid-email-format'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.validationResults).toBeDefined();
      expect(response.body.data.validationResults).toHaveLength(1);
      expect(response.body.data.validationResults[0].field).toBe('email');
      expect(response.body.data.validationResults[0].severity).toBe('error');
    });

    it('should validate required fields for message processing', async () => {
      const response = await request(app)
        .post(`/api/v1/ai/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          // Missing message
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('MISSING_REQUIRED_FIELDS');
    });

    it('should handle AI service errors during message processing', async () => {
      mockAiService.chatCompletion.mockRejectedValue(new Error('AI service timeout'));

      const response = await request(app)
        .post(`/api/v1/ai/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          message: 'This should fail'
        })
        .expect(200); // Still returns 200 but with success: false

      expect(response.body.success).toBe(false);
      expect(response.body.error).toBeDefined();
      expect(response.body.error.message).toContain('error processing your message');
    });

    it('should handle multiple tool calls in a single message', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'I have updated both your personal and contact information based on what you told me.',
        confidence: 0.89,
        responseTime: 850,
        tokensUsed: 67,
        toolCalls: [
          {
            name: 'update_personal_info',
            arguments: {
              family_name: 'Johnson',
              given_name: 'Sarah'
            }
          },
          {
            name: 'update_contact_info',
            arguments: {
              email: 'sarah.johnson@email.com',
              phone_number: '647-555-0123'
            }
          }
        ]
      });

      const response = await request(app)
        .post(`/api/v1/ai/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          message: 'My name is Sarah Johnson, email sarah.johnson@email.com, phone 647-555-0123'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.aiResponse.toolCalls).toHaveLength(2);
      expect(response.body.data.formUpdates).toHaveLength(4); // 2 + 2
      
      // Check that all fields were updated
      const formUpdates = response.body.data.formUpdates;
      const fieldNames = formUpdates.map((update: any) => update.fieldName);
      expect(fieldNames).toContain('family_name');
      expect(fieldNames).toContain('given_name');
      expect(fieldNames).toContain('email');
      expect(fieldNames).toContain('phone_number');
    });
  });

  describe('Form Data Retrieval Endpoints', () => {
    let conversationId: string;

    beforeEach(async () => {
      // Start conversation and add some data
      const startResponse = await request(app)
        .post('/api/v1/ai/conversations')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          caseId: testCase.id,
          formType: 'IMM5709',
          userId: testUser.id
        });

      conversationId = startResponse.body.data.conversationId;

      // Add some form data
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Updated your information.',
        confidence: 0.9,
        responseTime: 500,
        tokensUsed: 30,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            family_name: 'Wilson',
            given_name: 'Michael',
            date_of_birth: '1988-12-03'
          }
        }]
      });

      await request(app)
        .post(`/api/v1/ai/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          message: 'My name is Michael Wilson, born December 3, 1988'
        });
    });

    it('should retrieve form data successfully', async () => {
      const response = await request(app)
        .get(`/api/v1/ai/conversations/${conversationId}/form-data`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.conversationId).toBe(conversationId);
      expect(response.body.data.formData).toBeDefined();
      expect(response.body.data.formData.family_name).toBe('Wilson');
      expect(response.body.data.formData.given_name).toBe('Michael');
      expect(response.body.data.formData.date_of_birth).toBe('1988-12-03');
    });

    it('should retrieve conversation history', async () => {
      const response = await request(app)
        .get(`/api/v1/ai/conversations/${conversationId}/history`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.conversationId).toBe(conversationId);
      expect(response.body.data.messages).toBeDefined();
      expect(response.body.data.messages).toHaveLength(2); // User message + AI response
      expect(response.body.data.messages[0].role).toBe('user');
      expect(response.body.data.messages[1].role).toBe('assistant');
    });

    it('should retrieve conversation statistics', async () => {
      const response = await request(app)
        .get(`/api/v1/ai/conversations/${conversationId}/stats`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.conversationId).toBe(conversationId);
      expect(response.body.data.statistics).toBeDefined();
      expect(response.body.data.statistics.totalTokensUsed).toBe(30);
      expect(response.body.data.statistics.averageResponseTime).toBe(500);
      expect(response.body.data.statistics.confidenceScore).toBe(0.9);
      expect(response.body.data.statistics.completionPercentage).toBeGreaterThan(0);
    });

    it('should return 404 for non-existent conversations', async () => {
      const nonExistentId = 'conv_nonexistent_12345';

      await request(app)
        .get(`/api/v1/ai/conversations/${nonExistentId}/form-data`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      await request(app)
        .get(`/api/v1/ai/conversations/${nonExistentId}/history`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      await request(app)
        .get(`/api/v1/ai/conversations/${nonExistentId}/stats`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);
    });
  });

  describe('Rate Limiting', () => {
    let conversationId: string;

    beforeEach(async () => {
      const startResponse = await request(app)
        .post('/api/v1/ai/conversations')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          caseId: testCase.id,
          formType: 'IMM5709',
          userId: testUser.id
        });

      conversationId = startResponse.body.data.conversationId;
    });

    it('should enforce rate limits on conversation creation', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Hello!',
        confidence: 0.9,
        responseTime: 500,
        tokensUsed: 20
      });

      // Make multiple requests quickly (should hit rate limit at 10/minute)
      const promises = [];
      for (let i = 0; i < 12; i++) {
        promises.push(
          request(app)
            .post('/api/v1/ai/conversations')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              caseId: testCase.id,
              formType: 'IMM5709',
              userId: testUser.id
            })
        );
      }

      const responses = await Promise.all(promises);
      
      // First 10 should succeed, remainder should be rate limited
      const successCount = responses.filter(r => r.status === 201).length;
      const rateLimitedCount = responses.filter(r => r.status === 429).length;
      
      expect(successCount).toBeLessThanOrEqual(10);
      expect(rateLimitedCount).toBeGreaterThan(0);
      
      // Check rate limit error message
      const rateLimitedResponse = responses.find(r => r.status === 429);
      if (rateLimitedResponse) {
        expect(rateLimitedResponse.body.error.code).toBe('CONVERSATION_RATE_LIMIT_EXCEEDED');
      }
    }, 10000); // Increase timeout for this test

    it('should enforce rate limits on message processing', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Processing message.',
        confidence: 0.8,
        responseTime: 300,
        tokensUsed: 15
      });

      // Make multiple message requests quickly (should hit rate limit at 50/minute)
      const promises = [];
      for (let i = 0; i < 55; i++) {
        promises.push(
          request(app)
            .post(`/api/v1/ai/conversations/${conversationId}/messages`)
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              message: `Test message ${i}`
            })
        );
      }

      const responses = await Promise.all(promises);
      
      // First 50 should succeed, remainder should be rate limited
      const successCount = responses.filter(r => r.status === 200).length;
      const rateLimitedCount = responses.filter(r => r.status === 429).length;
      
      expect(successCount).toBeLessThanOrEqual(50);
      expect(rateLimitedCount).toBeGreaterThan(0);
      
      // Check rate limit error message
      const rateLimitedResponse = responses.find(r => r.status === 429);
      if (rateLimitedResponse) {
        expect(rateLimitedResponse.body.error.code).toBe('MESSAGE_RATE_LIMIT_EXCEEDED');
      }
    }, 15000); // Increase timeout for this test
  });

  describe('End-to-End Conversation Flow', () => {
    it('should handle complete form filling conversation flow', async () => {
      // Start conversation
      const startResponse = await request(app)
        .post('/api/v1/ai/conversations')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          caseId: testCase.id,
          formType: 'IMM1294',
          userId: testUser.id
        })
        .expect(201);

      const conversationId = startResponse.body.data.conversationId;

      // Step 1: Provide basic personal information
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Thank you for providing your basic information. I have recorded your name and date of birth.',
        confidence: 0.94,
        responseTime: 600,
        tokensUsed: 45,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            family_name: 'Anderson',
            given_name: 'Lisa',
            date_of_birth: '1995-08-22'
          }
        }]
      });

      const step1Response = await request(app)
        .post(`/api/v1/ai/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          message: 'Hi! My name is Lisa Anderson and I was born on August 22, 1995.'
        })
        .expect(200);

      expect(step1Response.body.data.formUpdates).toHaveLength(3);
      expect(step1Response.body.data.nextSteps).toBeDefined();

      // Step 2: Add education information  
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Perfect! I have updated your education information. Now I have all the basic details needed.',
        confidence: 0.91,
        responseTime: 550,
        tokensUsed: 38,
        toolCalls: [{
          name: 'update_education_info',
          arguments: {
            field_of_study: 'Computer Science',
            institution_name: 'University of Toronto',
            highest_education: 'bachelor'
          }
        }]
      });

      const step2Response = await request(app)
        .post(`/api/v1/ai/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          message: 'I want to study Computer Science at University of Toronto. I have a bachelor\'s degree.'
        })
        .expect(200);

      expect(step2Response.body.data.formUpdates).toHaveLength(3);

      // Step 3: Add contact information
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Excellent! I have all your contact information now. Your application form is nearly complete.',
        confidence: 0.88,
        responseTime: 650,
        tokensUsed: 42,
        toolCalls: [{
          name: 'update_contact_info',
          arguments: {
            email: 'lisa.anderson@email.com',
            phone_number: '416-555-7890',
            address: '456 College Street',
            city: 'Toronto',
            province: 'Ontario'
          }
        }]
      });

      const step3Response = await request(app)
        .post(`/api/v1/ai/conversations/${conversationId}/messages`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          message: 'My email is lisa.anderson@email.com, phone 416-555-7890. I live at 456 College Street, Toronto, Ontario.'
        })
        .expect(200);

      expect(step3Response.body.data.formUpdates).toHaveLength(5);

      // Verify final form data
      const finalFormDataResponse = await request(app)
        .get(`/api/v1/ai/conversations/${conversationId}/form-data`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      const finalFormData = finalFormDataResponse.body.data.formData;
      expect(finalFormData.family_name).toBe('Anderson');
      expect(finalFormData.given_name).toBe('Lisa');
      expect(finalFormData.date_of_birth).toBe('1995-08-22');
      expect(finalFormData.field_of_study).toBe('Computer Science');
      expect(finalFormData.institution_name).toBe('University of Toronto');
      expect(finalFormData.email).toBe('lisa.anderson@email.com');
      expect(finalFormData.phone_number).toBe('416-555-7890');

      // Verify conversation statistics
      const statsResponse = await request(app)
        .get(`/api/v1/ai/conversations/${conversationId}/stats`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      const stats = statsResponse.body.data.statistics;
      expect(stats.totalTokensUsed).toBe(125); // 45 + 38 + 42
      expect(stats.completionPercentage).toBe(100); // All required fields filled
      expect(stats.confidenceScore).toBeGreaterThan(0.8);

      // Verify conversation history
      const historyResponse = await request(app)
        .get(`/api/v1/ai/conversations/${conversationId}/history`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(historyResponse.body.data.messages).toHaveLength(6); // 3 user + 3 AI
      expect(historyResponse.body.data.messages.filter((m: any) => m.role === 'user')).toHaveLength(3);
      expect(historyResponse.body.data.messages.filter((m: any) => m.role === 'assistant')).toHaveLength(3);
    }, 15000);
  });
});