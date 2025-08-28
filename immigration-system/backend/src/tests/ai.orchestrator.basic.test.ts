import { aiOrchestrator } from '../services/aiOrchestrator';
import { aiService } from '../services/aiService';

// Mock the AI service
jest.mock('../services/aiService');
const mockAiService = aiService as jest.Mocked<typeof aiService>;

describe('AI Orchestrator - Basic Tests', () => {
  beforeEach(() => {
    // Reset all mocks
    jest.clearAllMocks();
    
    // Setup default AI service mock responses
    mockAiService.healthCheck.mockResolvedValue(true);
    mockAiService.chatCompletion.mockResolvedValue({
      content: 'Hello! How can I help you with your application today?',
      confidence: 0.9,
      responseTime: 500,
      tokensUsed: 25
    });
  });

  describe('Conversation Management', () => {
    it('should start a new conversation successfully', async () => {
      const caseId = 'test-case-001';
      const formType = 'IMM5709';
      const userId = 'test-user-001';

      const result = await aiOrchestrator.startConversation(caseId, formType, userId);

      expect(result).toBeDefined();
      expect(result.conversationId).toMatch(/^conv_\d+_[a-z0-9]+$/);
      expect(result.initialMessage).toContain('IMM 5709');
      expect(result.initialMessage).toContain('Application to Change Conditions');
    });

    it('should generate appropriate system prompts for IMM1294', async () => {
      const caseId = 'test-case-002';
      const formType = 'IMM1294';
      const userId = 'test-user-002';

      const result = await aiOrchestrator.startConversation(caseId, formType, userId);

      expect(result.initialMessage).toContain('IMM 1294');
      expect(result.initialMessage).toContain('Application for a Study Permit');
    });

    it('should retrieve conversation after creation', async () => {
      const caseId = 'test-case-003';
      const formType = 'IMM5709';
      const userId = 'test-user-003';

      const { conversationId } = await aiOrchestrator.startConversation(caseId, formType, userId);

      const session = await aiOrchestrator.getConversation(conversationId);
      expect(session).toBeDefined();
      expect(session?.caseId).toBe(caseId);
      expect(session?.formType).toBe(formType);
      expect(session?.userId).toBe(userId);
      expect(session?.status).toBe('active');
      expect(session?.messages).toHaveLength(1); // System message
      expect(session?.messages[0].role).toBe('system');
    });

    it('should return null for non-existent conversation', async () => {
      const nonExistentId = 'conv_nonexistent_12345';
      const session = await aiOrchestrator.getConversation(nonExistentId);
      expect(session).toBeNull();
    });
  });

  describe('Message Processing', () => {
    let conversationId: string;

    beforeEach(async () => {
      const result = await aiOrchestrator.startConversation('test-case-004', 'IMM5709', 'test-user-004');
      conversationId = result.conversationId;
    });

    it('should process simple messages without tool calls', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Hello! I understand you want to start filling out your IMM 5709 form.',
        confidence: 0.9,
        responseTime: 600,
        tokensUsed: 35
      });

      const response = await aiOrchestrator.processMessage({
        conversationId,
        message: 'Hello, I need help with my application'
      });

      expect(response.success).toBe(true);
      expect(response.conversationId).toBe(conversationId);
      expect(response.aiResponse.content).toContain('Hello');
      expect(response.aiResponse.confidence).toBe(0.9);
      expect(response.formUpdates).toBeUndefined();
    });

    it('should process messages with tool calls', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'I understand your name is John Smith. Let me update that information.',
        confidence: 0.95,
        responseTime: 700,
        tokensUsed: 45,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            family_name: 'Smith',
            given_name: 'John'
          }
        }]
      });

      const response = await aiOrchestrator.processMessage({
        conversationId,
        message: 'My name is John Smith'
      });

      expect(response.success).toBe(true);
      expect(response.formUpdates).toBeDefined();
      expect(response.formUpdates).toHaveLength(2);
      expect(response.formUpdates?.map(u => u.fieldName)).toEqual(['family_name', 'given_name']);
      expect(response.aiResponse.toolCalls).toHaveLength(1);
    });

    it('should handle AI service errors gracefully', async () => {
      mockAiService.chatCompletion.mockRejectedValue(new Error('AI service temporarily unavailable'));

      const response = await aiOrchestrator.processMessage({
        conversationId,
        message: 'This should fail gracefully'
      });

      expect(response.success).toBe(false);
      expect(response.error).toBeDefined();
      expect(response.error?.message).toBe('AI service temporarily unavailable');
      expect(response.aiResponse.confidence).toBe(0);
    });
  });

  describe('Form Data Management', () => {
    let conversationId: string;

    beforeEach(async () => {
      const result = await aiOrchestrator.startConversation('test-case-005', 'IMM1294', 'test-user-005');
      conversationId = result.conversationId;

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
            given_name: 'Sarah',
            date_of_birth: '1995-03-15'
          }
        }]
      });

      await aiOrchestrator.processMessage({
        conversationId,
        message: 'My name is Sarah Wilson, born March 15, 1995'
      });
    });

    it('should retrieve form data correctly', async () => {
      const formData = await aiOrchestrator.getFormData(conversationId);
      
      expect(formData).toBeDefined();
      expect(formData?.family_name).toBe('Wilson');
      expect(formData?.given_name).toBe('Sarah');
      expect(formData?.date_of_birth).toBe('1995-03-15');
    });

    it('should retrieve conversation history correctly', async () => {
      const history = await aiOrchestrator.getConversationHistory(conversationId);
      
      expect(history).toBeDefined();
      expect(history).toHaveLength(2); // User message + AI response (system message filtered out)
      expect(history?.[0].role).toBe('user');
      expect(history?.[1].role).toBe('assistant');
    });

    it('should retrieve conversation statistics correctly', async () => {
      const stats = await aiOrchestrator.getConversationStats(conversationId);
      
      expect(stats).toBeDefined();
      expect(stats?.totalTokensUsed).toBe(30);
      expect(stats?.averageResponseTime).toBeGreaterThan(0);
      expect(stats?.confidenceScore).toBe(0.9);
      expect(stats?.completionPercentage).toBeGreaterThan(0);
    });
  });

  describe('Tool Validation', () => {
    let conversationId: string;

    beforeEach(async () => {
      const result = await aiOrchestrator.startConversation('test-case-006', 'IMM5709', 'test-user-006');
      conversationId = result.conversationId;
    });

    it('should validate email format in contact info updates', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'I tried to update your email, but the format seems incorrect.',
        confidence: 0.7,
        responseTime: 600,
        tokensUsed: 25,
        toolCalls: [{
          name: 'update_contact_info',
          arguments: {
            email: 'invalid-email-format'
          }
        }]
      });

      const response = await aiOrchestrator.processMessage({
        conversationId,
        message: 'My email is invalid-email-format'
      });

      expect(response.success).toBe(true);
      expect(response.validationResults).toBeDefined();
      expect(response.validationResults).toHaveLength(1);
      expect(response.validationResults?.[0].field).toBe('email');
      expect(response.validationResults?.[0].severity).toBe('error');
      expect(response.validationResults?.[0].code).toBe('INVALID_EMAIL');
    });

    it('should validate date format in personal info updates', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'I tried to update your birth date, but the format is incorrect.',
        confidence: 0.75,
        responseTime: 550,
        tokensUsed: 28,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            date_of_birth: '15/03/1995' // Invalid format
          }
        }]
      });

      const response = await aiOrchestrator.processMessage({
        conversationId,
        message: 'I was born on 15/03/1995'
      });

      expect(response.success).toBe(true);
      expect(response.validationResults).toBeDefined();
      expect(response.validationResults?.[0].field).toBe('date_of_birth');
      expect(response.validationResults?.[0].code).toBe('INVALID_DATE_FORMAT');
    });

    it('should handle unknown tools gracefully', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'I tried to use an unknown tool.',
        confidence: 0.6,
        responseTime: 400,
        tokensUsed: 20,
        toolCalls: [{
          name: 'unknown_tool',
          arguments: {
            some_field: 'some_value'
          }
        }]
      });

      const response = await aiOrchestrator.processMessage({
        conversationId,
        message: 'Process this with an unknown tool'
      });

      expect(response.success).toBe(true); // Response succeeds but tool execution fails
      expect(response.formUpdates).toBeUndefined();
      
      // Check the conversation session to see tool history
      const session = await aiOrchestrator.getConversation(conversationId);
      expect(session?.toolHistory).toHaveLength(1);
      expect(session?.toolHistory[0].result.success).toBe(false);
      expect(session?.toolHistory[0].result.error?.code).toBe('UNKNOWN_TOOL');
    });
  });
});