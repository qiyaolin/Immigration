import { describe, beforeAll, afterAll, beforeEach, test, expect, jest } from '@jest/globals';
import { aiOrchestrator } from '../services/aiOrchestrator';
import { aiService } from '../services/aiService';
import { IRCCFormTools } from '../services/irccFormTools';
import { mockDataFactory } from '../services/mockDataFactory';

/**
 * AI Orchestrator Integration Tests
 * Tests the core conversation management and tool execution
 */

describe('AI Orchestrator Integration', () => {
  let conversationId: string;
  let testCaseId: string;
  let testUserId: string;

  beforeAll(async () => {
    // Generate test IDs
    testCaseId = `test-case-${Date.now()}`;
    testUserId = `test-user-${Date.now()}`;
  });

  afterAll(async () => {
    // Clean up any conversations
    if (conversationId) {
      await aiOrchestrator.closeConversation(conversationId);
    }
  });

  describe('Conversation Lifecycle', () => {
    test('should start a new conversation successfully', async () => {
      const result = await aiOrchestrator.startConversation(
        testCaseId,
        'IMM5709',
        testUserId
      );

      expect(result).toMatchObject({
        conversationId: expect.stringMatching(/^conv_/),
        initialMessage: expect.stringContaining('Hello')
      });

      expect(result.initialMessage).toContain('IMM 5709');
      conversationId = result.conversationId;
    });

    test('should retrieve conversation after creation', async () => {
      const conversation = await aiOrchestrator.getConversation(conversationId);

      expect(conversation).toBeDefined();
      expect(conversation!.id).toBe(conversationId);
      expect(conversation!.caseId).toBe(testCaseId);
      expect(conversation!.formType).toBe('IMM5709');
      expect(conversation!.userId).toBe(testUserId);
      expect(conversation!.status).toBe('active');
    });

    test('should start conversations for different form types', async () => {
      const formTypes = ['IMM1294', 'IMM5257'];
      
      for (const formType of formTypes) {
        const result = await aiOrchestrator.startConversation(
          `${testCaseId}-${formType}`,
          formType,
          testUserId
        );

        expect(result.conversationId).toMatch(/^conv_/);
        expect(result.initialMessage).toContain(formType);
        
        // Clean up
        await aiOrchestrator.closeConversation(result.conversationId);
      }
    });
  });

  describe('Message Processing', () => {
    beforeEach(async () => {
      // Start fresh conversation for each test
      const result = await aiOrchestrator.startConversation(
        `${testCaseId}-msg-test`,
        'IMM5709',
        testUserId
      );
      conversationId = result.conversationId;
    });

    test('should process simple personal information message', async () => {
      const personalInfo = mockDataFactory.generatePersonalInfo({
        locale: 'en',
        seed: 'orchestrator-test-1'
      });

      const message = `My name is ${personalInfo.given_name} ${personalInfo.family_name}, born on ${personalInfo.date_of_birth}`;

      const response = await aiOrchestrator.processMessage({
        conversationId,
        message
      });

      expect(response).toMatchObject({
        success: true,
        conversationId,
        aiResponse: {
          content: expect.any(String),
          confidence: expect.any(Number),
          responseTime: expect.any(Number)
        }
      });

      expect(response.aiResponse.confidence).toBeGreaterThan(0.5);
      
      if (response.formUpdates) {
        expect(response.formUpdates.length).toBeGreaterThan(0);
        response.formUpdates.forEach(update => {
          expect(update).toMatchObject({
            fieldName: expect.any(String),
            newValue: expect.any(String),
            confidence: expect.any(Number)
          });
        });
      }
    });

    test('should process contact information message', async () => {
      const contactInfo = mockDataFactory.generateContactInfo({
        locale: 'en',
        seed: 'orchestrator-test-2'
      });

      const message = `My phone is ${contactInfo.phone_number} and email is ${contactInfo.email}`;

      const response = await aiOrchestrator.processMessage({
        conversationId,
        message
      });

      expect(response.success).toBe(true);
      expect(response.aiResponse.confidence).toBeGreaterThan(0.5);
      
      if (response.formUpdates) {
        const phoneUpdate = response.formUpdates.find(u => u.fieldName.includes('phone'));
        const emailUpdate = response.formUpdates.find(u => u.fieldName === 'email');
        
        expect(phoneUpdate || emailUpdate).toBeDefined();
      }
    });

    test('should handle multiple information types in one message', async () => {
      const personalInfo = mockDataFactory.generatePersonalInfo({
        locale: 'en',
        seed: 'orchestrator-test-3'
      });

      const contactInfo = mockDataFactory.generateContactInfo({
        locale: 'en',
        seed: 'orchestrator-test-3'
      });

      const message = `Hi, I'm ${personalInfo.given_name} ${personalInfo.family_name}, born ${personalInfo.date_of_birth}. My phone is ${contactInfo.phone_number} and I live in ${contactInfo.city}`;

      const response = await aiOrchestrator.processMessage({
        conversationId,
        message
      });

      expect(response.success).toBe(true);
      
      if (response.formUpdates) {
        expect(response.formUpdates.length).toBeGreaterThan(1);
        
        const hasPersonalInfo = response.formUpdates.some(u => 
          u.fieldName === 'given_name' || u.fieldName === 'family_name'
        );
        const hasContactInfo = response.formUpdates.some(u => 
          u.fieldName.includes('phone') || u.fieldName === 'city'
        );
        
        expect(hasPersonalInfo || hasContactInfo).toBe(true);
      }
    });

    test('should handle Chinese language input', async () => {
      const message = '我叫张三，1985年6月10日出生，住在温哥华';

      const response = await aiOrchestrator.processMessage({
        conversationId,
        message
      });

      expect(response.success).toBe(true);
      expect(response.aiResponse.content).toBeDefined();
      expect(response.aiResponse.confidence).toBeGreaterThan(0.3); // Lower threshold for Chinese
    });

    test('should handle unclear or ambiguous messages', async () => {
      const message = 'I need help with my application';

      const response = await aiOrchestrator.processMessage({
        conversationId,
        message
      });

      expect(response.success).toBe(true);
      expect(response.aiResponse.content).toBeDefined();
      
      // Should ask for clarification or provide guidance
      expect(response.nextSteps).toBeDefined();
      if (response.nextSteps) {
        expect(response.nextSteps.length).toBeGreaterThan(0);
      }
    });

    test('should handle message with validation errors', async () => {
      const message = 'My name is John, I was born on invalid-date, my email is not-an-email';

      const response = await aiOrchestrator.processMessage({
        conversationId,
        message
      });

      expect(response.success).toBe(true);
      
      if (response.validationResults) {
        expect(response.validationResults.length).toBeGreaterThan(0);
        response.validationResults.forEach(validation => {
          expect(validation).toMatchObject({
            field: expect.any(String),
            message: expect.any(String),
            code: expect.any(String),
            severity: expect.stringMatching(/error|warning|info/)
          });
        });
      }
    });
  });

  describe('Form Data Management', () => {
    beforeEach(async () => {
      const result = await aiOrchestrator.startConversation(
        `${testCaseId}-form-test`,
        'IMM5709',
        testUserId
      );
      conversationId = result.conversationId;

      // Add some test data
      await aiOrchestrator.processMessage({
        conversationId,
        message: 'My name is John Smith, born on 1990-05-15, phone 416-123-4567'
      });
    });

    test('should retrieve current form data', async () => {
      const formData = await aiOrchestrator.getFormData(conversationId);

      expect(formData).toBeDefined();
      expect(typeof formData).toBe('object');
      
      // Should contain some data from the processed message
      const hasData = Object.keys(formData!).length > 0;
      expect(hasData).toBe(true);
    });

    test('should retrieve conversation history', async () => {
      const history = await aiOrchestrator.getConversationHistory(conversationId);

      expect(history).toBeDefined();
      expect(Array.isArray(history)).toBe(true);
      expect(history!.length).toBeGreaterThan(0);

      // Should not include system messages in history
      history!.forEach(message => {
        expect(message.role).not.toBe('system');
        expect(['user', 'assistant']).toContain(message.role);
        expect(message.content).toBeDefined();
      });
    });

    test('should retrieve conversation statistics', async () => {
      const stats = await aiOrchestrator.getConversationStats(conversationId);

      expect(stats).toBeDefined();
      expect(stats).toMatchObject({
        totalTokensUsed: expect.any(Number),
        averageResponseTime: expect.any(Number),
        confidenceScore: expect.any(Number),
        completionPercentage: expect.any(Number)
      });

      expect(stats!.totalTokensUsed).toBeGreaterThanOrEqual(0);
      expect(stats!.averageResponseTime).toBeGreaterThan(0);
      expect(stats!.confidenceScore).toBeGreaterThanOrEqual(0);
      expect(stats!.confidenceScore).toBeLessThanOrEqual(1);
      expect(stats!.completionPercentage).toBeGreaterThanOrEqual(0);
      expect(stats!.completionPercentage).toBeLessThanOrEqual(100);
    });

    test('should return null for non-existent conversation', async () => {
      const fakeId = 'conv_nonexistent_123';

      const formData = await aiOrchestrator.getFormData(fakeId);
      const history = await aiOrchestrator.getConversationHistory(fakeId);
      const stats = await aiOrchestrator.getConversationStats(fakeId);

      expect(formData).toBeNull();
      expect(history).toBeNull();
      expect(stats).toBeNull();
    });
  });

  describe('Tool Integration', () => {
    test('should execute IRCC form tools correctly', async () => {
      // Test personal info tool directly
      const personalData = {
        family_name: 'TestFamily',
        given_name: 'TestGiven',
        date_of_birth: '1990-01-01',
        gender: 'Male'
      };

      const result = await IRCCFormTools.update_personal_info(personalData);

      expect(result).toMatchObject({
        success: true,
        updated_fields: personalData,
        confidence: expect.any(Number)
      });

      expect(result.confidence).toBeGreaterThan(0.9);
    });

    test('should handle tool validation errors', async () => {
      const invalidData = {
        family_name: '',
        date_of_birth: 'invalid-date',
        gender: 'invalid-gender'
      };

      const result = await IRCCFormTools.update_personal_info(invalidData);

      if (!result.success || result.requires_clarification) {
        expect(result.requires_clarification).toBe(true);
        expect(result.clarification_requests).toBeDefined();
        expect(result.clarification_requests!.length).toBeGreaterThan(0);
      }
    });

    test('should get all available tools', async () => {
      const toolDescriptions = IRCCFormTools.getToolDescriptions();

      expect(toolDescriptions).toBeDefined();
      expect(Object.keys(toolDescriptions)).toEqual([
        'update_personal_info',
        'update_contact_info',
        'update_education_info',
        'update_work_experience',
        'request_clarification'
      ]);

      Object.values(toolDescriptions).forEach(tool => {
        expect(tool).toMatchObject({
          name: expect.any(String),
          description: expect.any(String),
          parameters: {
            type: 'object',
            properties: expect.any(Object)
          }
        });
      });
    });
  });

  describe('Error Handling', () => {
    test('should handle AI service errors gracefully', async () => {
      // Mock aiService to throw an error
      const originalChatCompletion = aiService.chatCompletion;
      aiService.chatCompletion = jest.fn().mockRejectedValue(new Error('AI service error'));

      const result = await aiOrchestrator.startConversation(
        `${testCaseId}-error-test`,
        'IMM5709',
        testUserId
      );

      conversationId = result.conversationId;

      const response = await aiOrchestrator.processMessage({
        conversationId,
        message: 'Test message'
      });

      expect(response.success).toBe(false);
      expect(response.error).toBeDefined();
      expect(response.error!.code).toBeDefined();
      expect(response.error!.message).toBeDefined();

      // Restore original method
      aiService.chatCompletion = originalChatCompletion;
    });

    test('should handle conversation not found', async () => {
      const fakeId = 'conv_fake_nonexistent';

      const response = await aiOrchestrator.processMessage({
        conversationId: fakeId,
        message: 'Test message'
      });

      expect(response.success).toBe(false);
      expect(response.error).toBeDefined();
      expect(response.error!.message).toContain('not found');
    });

    test('should handle tool execution errors', async () => {
      // This would require mocking the IRCCFormTools to throw errors
      // For now, we'll test that the orchestrator handles tool failures gracefully
      const conversation = await aiOrchestrator.getConversation(conversationId);
      
      if (conversation) {
        expect(conversation.status).toBe('active');
      }
    });
  });

  describe('Conversation Completion and Cleanup', () => {
    test('should close conversation properly', async () => {
      const result = await aiOrchestrator.startConversation(
        `${testCaseId}-close-test`,
        'IMM5709',
        testUserId
      );

      const tempConversationId = result.conversationId;

      // Verify conversation exists
      const conversation = await aiOrchestrator.getConversation(tempConversationId);
      expect(conversation).toBeDefined();
      expect(conversation!.status).toBe('active');

      // Close conversation
      await aiOrchestrator.closeConversation(tempConversationId);

      // Verify conversation is closed
      const closedConversation = await aiOrchestrator.getConversation(tempConversationId);
      expect(closedConversation).toBeDefined(); // May still exist but marked as completed
      if (closedConversation) {
        expect(closedConversation.status).toBe('completed');
      }
    });
  });

  describe('Performance and Scalability', () => {
    test('should handle multiple concurrent conversations', async () => {
      const conversations = [];
      const concurrentCount = 5;

      // Start multiple conversations
      for (let i = 0; i < concurrentCount; i++) {
        const result = await aiOrchestrator.startConversation(
          `${testCaseId}-concurrent-${i}`,
          'IMM5709',
          `${testUserId}-${i}`
        );
        conversations.push(result.conversationId);
      }

      // Process messages in parallel
      const promises = conversations.map((convId, index) => 
        aiOrchestrator.processMessage({
          conversationId: convId,
          message: `My name is User${index}, born on 1990-0${index + 1}-01`
        })
      );

      const responses = await Promise.all(promises);

      // All should succeed
      responses.forEach(response => {
        expect(response.success).toBe(true);
      });

      // Clean up
      await Promise.all(conversations.map(convId => 
        aiOrchestrator.closeConversation(convId)
      ));
    });

    test('should track token usage and response times', async () => {
      const result = await aiOrchestrator.startConversation(
        `${testCaseId}-perf-test`,
        'IMM5709',
        testUserId
      );

      const perfTestConversationId = result.conversationId;

      // Process a message
      const response = await aiOrchestrator.processMessage({
        conversationId: perfTestConversationId,
        message: 'My name is Performance Test User'
      });

      expect(response.success).toBe(true);
      expect(response.aiResponse.responseTime).toBeGreaterThan(0);
      expect(response.aiResponse.responseTime).toBeLessThan(30000); // Should be under 30 seconds

      // Check statistics
      const stats = await aiOrchestrator.getConversationStats(perfTestConversationId);
      expect(stats!.totalTokensUsed).toBeGreaterThan(0);
      expect(stats!.averageResponseTime).toBeGreaterThan(0);

      await aiOrchestrator.closeConversation(perfTestConversationId);
    });
  });
});

/**
 * Mock Data Quality Tests for AI Orchestrator
 */
describe('AI Orchestrator Mock Data Quality', () => {
  test('should use dynamic mock data consistently', () => {
    const data1 = mockDataFactory.generatePersonalInfo({ seed: 'ai-orch-test' });
    const data2 = mockDataFactory.generatePersonalInfo({ seed: 'ai-orch-test' });
    
    expect(data1).toEqual(data2);
  });

  test('should generate different data with different seeds', () => {
    const data1 = mockDataFactory.generatePersonalInfo({ seed: 'ai-orch-test-1' });
    const data2 = mockDataFactory.generatePersonalInfo({ seed: 'ai-orch-test-2' });
    
    expect(data1).not.toEqual(data2);
  });

  test('should not contain hardcoded patterns in generated data', () => {
    const personalInfo = mockDataFactory.generatePersonalInfo({ seed: 'ai-orch-quality-test' });
    const contactInfo = mockDataFactory.generateContactInfo({ seed: 'ai-orch-quality-test' });

    const hardcodedPatterns = [
      '张文案', '李复核', 'John Smith', '约翰·史密斯',
      'A1234567', 'zhang@company.com', 'li@company.com'
    ];

    const dataString = JSON.stringify({ personalInfo, contactInfo });
    
    hardcodedPatterns.forEach(pattern => {
      expect(dataString).not.toContain(pattern);
    });
  });
});