import { aiOrchestrator, AIOrchestrator, ConversationSession, ProcessMessageRequest } from '../services/aiOrchestrator';
import { aiService } from '../services/aiService';
import { mockDataFactory } from '../services/mockDataFactory';

// Mock the AI service
jest.mock('../services/aiService');
const mockAiService = aiService as jest.Mocked<typeof aiService>;

describe('AI Orchestrator - Conversation Flow Integrity', () => {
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

  describe('Conversation Lifecycle Management', () => {
    it('should start a new conversation with proper initialization', async () => {
      const caseData = mockDataFactory.generateCaseData();
      const caseId = caseData.id || 'test-case-001';
      const formType = 'IMM5709';
      const userData = mockDataFactory.generateUserData();
      const userId = userData.id || 'test-user-001';

      const result = await aiOrchestrator.startConversation(caseId, formType, userId);

      expect(result).toBeDefined();
      expect(result.conversationId).toMatch(/^conv_\d+_[a-z0-9]+$/);
      expect(result.initialMessage).toContain('IMM 5709');
      expect(result.initialMessage).toContain('Application to Change Conditions');

      // Verify conversation is created and retrievable
      const session = await aiOrchestrator.getConversation(result.conversationId);
      expect(session).toBeDefined();
      expect(session?.caseId).toBe(caseId);
      expect(session?.formType).toBe(formType);
      expect(session?.userId).toBe(userId);
      expect(session?.status).toBe('active');
      expect(session?.messages).toHaveLength(1); // System message
      expect(session?.messages[0].role).toBe('system');
    });

    it('should handle conversation state persistence across multiple interactions', async () => {
      const caseData = mockDataFactory.generateCaseData();
      const caseId = caseData.id || 'test-case-002';
      const formType = 'IMM1294';
      const userData = mockDataFactory.generateUserData();
      const userId = userData.id || 'test-user-002';

      // Start conversation
      const { conversationId } = await aiOrchestrator.startConversation(caseId, formType, userId);

      // Mock AI response with tool call
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'I understand your name is John Smith. Let me update that information for you.',
        confidence: 0.95,
        responseTime: 600,
        tokensUsed: 45,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            family_name: 'Smith',
            given_name: 'John'
          }
        }]
      });

      // Process first message
      const firstRequest: ProcessMessageRequest = {
        conversationId,
        message: 'My name is John Smith'
      };

      const firstResponse = await aiOrchestrator.processMessage(firstRequest);
      expect(firstResponse.success).toBe(true);
      expect(firstResponse.formUpdates).toBeDefined();
      expect(firstResponse.formUpdates).toHaveLength(2);
      expect(firstResponse.aiResponse.toolCalls).toHaveLength(1);

      // Verify form data was updated
      const formData = await aiOrchestrator.getFormData(conversationId);
      expect(formData?.family_name).toBe('Smith');
      expect(formData?.given_name).toBe('John');

      // Process second message
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Thank you for providing your date of birth. I have updated your information.',
        confidence: 0.92,
        responseTime: 550,
        tokensUsed: 38,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            date_of_birth: '1985-03-15'
          }
        }]
      });

      const secondRequest: ProcessMessageRequest = {
        conversationId,
        message: 'I was born on March 15, 1985'
      };

      const secondResponse = await aiOrchestrator.processMessage(secondRequest);
      expect(secondResponse.success).toBe(true);

      // Verify conversation state maintains all information
      const session = await aiOrchestrator.getConversation(conversationId);
      expect(session?.messages).toHaveLength(5); // System + User1 + AI1 + User2 + AI2
      expect(session?.formData).toEqual({
        family_name: 'Smith',
        given_name: 'John',
        date_of_birth: '1985-03-15'
      });
      expect(session?.toolHistory).toHaveLength(2);

      // Verify metadata updates
      expect(session?.metadata.totalTokensUsed).toBe(83); // 45 + 38
      expect(session?.metadata.averageResponseTime).toBeCloseTo(575, 0); // (600 + 550) / 2
      expect(session?.metadata.completionPercentage).toBeGreaterThan(0);
    });

    it('should handle conversation retrieval for non-existent conversations', async () => {
      const nonExistentId = 'conv_nonexistent_12345';
      const session = await aiOrchestrator.getConversation(nonExistentId);
      expect(session).toBeNull();

      const formData = await aiOrchestrator.getFormData(nonExistentId);
      expect(formData).toBeNull();

      const history = await aiOrchestrator.getConversationHistory(nonExistentId);
      expect(history).toBeNull();
    });
  });

  describe('Tool Execution Flow Integrity', () => {
    let conversationId: string;

    beforeEach(async () => {
      const caseData = mockDataFactory.generateCaseData({ seed: 'test-case' });
      const userData = mockDataFactory.generateUserData({ seed: 'test-doc' });
      const result = await aiOrchestrator.startConversation(
        caseData.id || 'test-case-003', 
        'IMM5709', 
        userData.id || 'test-user-003'
      );
      conversationId = result.conversationId;
    });

    it('should execute personal info update tools correctly', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'I have updated your personal information.',
        confidence: 0.93,
        responseTime: 700,
        tokensUsed: 52,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            family_name: 'Johnson',
            given_name: 'Sarah',
            date_of_birth: '1990-07-20',
            gender: 'female',
            marital_status: 'single'
          }
        }]
      });

      const request: ProcessMessageRequest = {
        conversationId,
        message: 'My name is Sarah Johnson, born July 20, 1990. I am female and single.'
      };

      const response = await aiOrchestrator.processMessage(request);

      expect(response.success).toBe(true);
      expect(response.formUpdates).toHaveLength(5);
      expect(response.formUpdates?.map(u => u.fieldName)).toEqual(
        expect.arrayContaining(['family_name', 'given_name', 'date_of_birth', 'gender', 'marital_status'])
      );

      // Verify tool execution record
      const session = await aiOrchestrator.getConversation(conversationId);
      expect(session?.toolHistory).toHaveLength(1);
      expect(session?.toolHistory[0].toolName).toBe('update_personal_info');
      expect(session?.toolHistory[0].result.success).toBe(true);
    });

    it('should execute contact info update tools correctly', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'I have updated your contact information.',
        confidence: 0.88,
        responseTime: 650,
        tokensUsed: 41,
        toolCalls: [{
          name: 'update_contact_info',
          arguments: {
            address: '123 Main St',
            city: 'Toronto',
            province: 'Ontario',
            postal_code: 'M5V 3A8',
            country: 'Canada',
            phone_number: '416-555-0123',
            email: 'sarah.johnson@email.com'
          }
        }]
      });

      const request: ProcessMessageRequest = {
        conversationId,
        message: 'I live at 123 Main St, Toronto, Ontario, M5V 3A8, Canada. My phone is 416-555-0123 and email is sarah.johnson@email.com'
      };

      const response = await aiOrchestrator.processMessage(request);

      expect(response.success).toBe(true);
      expect(response.formUpdates).toHaveLength(7);
      expect(response.validationResults).toBeUndefined(); // No validation errors

      const formData = await aiOrchestrator.getFormData(conversationId);
      expect(formData?.email).toBe('sarah.johnson@email.com');
      expect(formData?.postal_code).toBe('M5V 3A8');
    });

    it('should handle tool execution validation errors', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'I tried to update your information, but there seems to be an issue with the email format.',
        confidence: 0.75,
        responseTime: 800,
        tokensUsed: 38,
        toolCalls: [{
          name: 'update_contact_info',
          arguments: {
            email: 'invalid-email-format',
            phone_number: '123' // Invalid phone
          }
        }]
      });

      const request: ProcessMessageRequest = {
        conversationId,
        message: 'My email is invalid-email-format and phone is 123'
      };

      const response = await aiOrchestrator.processMessage(request);

      expect(response.success).toBe(true); // Request succeeds but tool has validation errors
      expect(response.validationResults).toBeDefined();
      expect(response.validationResults).toHaveLength(1);
      expect(response.validationResults?.[0].field).toBe('email');
      expect(response.validationResults?.[0].severity).toBe('error');
      expect(response.validationResults?.[0].code).toBe('INVALID_EMAIL');

      // Form data should not be updated with invalid values
      const formData = await aiOrchestrator.getFormData(conversationId);
      expect(formData?.email).toBeUndefined();
    });

    it('should execute clarification requests correctly', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Could you please clarify your work experience? I need more specific details about your current job.',
        confidence: 0.85,
        responseTime: 550,
        tokensUsed: 33,
        toolCalls: [{
          name: 'request_clarification',
          arguments: {
            field: 'current_occupation',
            question: 'What is your specific job title and main responsibilities?',
            context: 'I need more detailed information to properly fill out the work experience section.'
          }
        }]
      });

      const request: ProcessMessageRequest = {
        conversationId,
        message: 'I work in IT'
      };

      const response = await aiOrchestrator.processMessage(request);

      expect(response.success).toBe(true);
      expect(response.aiResponse.content).toContain('clarify');
      expect(response.formUpdates).toBeDefined();
      expect(response.formUpdates?.[0].fieldName).toBe('clarification_requested');

      const session = await aiOrchestrator.getConversation(conversationId);
      expect(session?.toolHistory[0].toolName).toBe('request_clarification');
      expect(session?.toolHistory[0].arguments.field).toBe('current_occupation');
    });

    it('should handle multiple tool calls in a single response', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'I have updated both your personal and contact information.',
        confidence: 0.91,
        responseTime: 900,
        tokensUsed: 67,
        toolCalls: [
          {
            name: 'update_personal_info',
            arguments: {
              family_name: 'Wilson',
              given_name: 'Michael'
            }
          },
          {
            name: 'update_contact_info',
            arguments: {
              email: 'michael.wilson@email.com',
              phone_number: '647-555-0456'
            }
          }
        ]
      });

      const request: ProcessMessageRequest = {
        conversationId,
        message: 'My name is Michael Wilson and my email is michael.wilson@email.com, phone 647-555-0456'
      };

      const response = await aiOrchestrator.processMessage(request);

      expect(response.success).toBe(true);
      expect(response.formUpdates).toHaveLength(4); // 2 + 2
      expect(response.aiResponse.toolCalls).toHaveLength(2);

      const session = await aiOrchestrator.getConversation(conversationId);
      expect(session?.toolHistory).toHaveLength(2);
      expect(session?.formData.family_name).toBe('Wilson');
      expect(session?.formData.email).toBe('michael.wilson@email.com');
    });
  });

  describe('Error Handling and Recovery', () => {
    let conversationId: string;

    beforeEach(async () => {
      const caseData = mockDataFactory.generateCaseData({ seed: 'error-test-case' });
      const userData = mockDataFactory.generateUserData({ seed: 'error-test-doc' });
      const result = await aiOrchestrator.startConversation(
        caseData.id || 'error-test-case-004', 
        'IMM5709', 
        userData.id || 'error-test-user-004'
      );
      conversationId = result.conversationId;
    });

    it('should handle AI service failures gracefully', async () => {
      mockAiService.chatCompletion.mockRejectedValue(new Error('AI service temporarily unavailable'));

      const request: ProcessMessageRequest = {
        conversationId,
        message: 'My name is John Doe'
      };

      const response = await aiOrchestrator.processMessage(request);

      expect(response.success).toBe(false);
      expect(response.error).toBeDefined();
      expect(response.error?.message).toContain('error processing your message');
      expect(response.aiResponse.confidence).toBe(0);

      // Conversation should still exist
      const session = await aiOrchestrator.getConversation(conversationId);
      expect(session).toBeDefined();
      expect(session?.status).toBe('active'); // Should remain active for retry
    });

    it('should handle unknown tool calls gracefully', async () => {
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

      const request: ProcessMessageRequest = {
        conversationId,
        message: 'Process this with an unknown tool'
      };

      const response = await aiOrchestrator.processMessage(request);

      expect(response.success).toBe(true); // Response succeeds but tool fails
      expect(response.formUpdates).toBeUndefined();

      const session = await aiOrchestrator.getConversation(conversationId);
      expect(session?.toolHistory).toHaveLength(1);
      expect(session?.toolHistory[0].result.success).toBe(false);
      expect(session?.toolHistory[0].result.error?.code).toBe('UNKNOWN_TOOL');
    });

    it('should handle malformed tool call arguments', async () => {
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'I tried to update your information.',
        confidence: 0.7,
        responseTime: 500,
        tokensUsed: 25,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            date_of_birth: 'invalid-date-format',
            family_name: '', // Empty string
            given_name: 123 // Wrong type
          }
        }]
      });

      const request: ProcessMessageRequest = {
        conversationId,
        message: 'Update my info with invalid data'
      };

      const response = await aiOrchestrator.processMessage(request);

      expect(response.success).toBe(true);
      expect(response.validationResults).toBeDefined();
      expect(response.validationResults?.length).toBeGreaterThan(0);

      // Check specific validation errors
      const errors = response.validationResults || [];
      expect(errors.some(e => e.field === 'date_of_birth')).toBe(true);
      expect(errors.some(e => e.field === 'family_name')).toBe(true);
    });
  });

  describe('Conversation Statistics and Metadata', () => {
    let conversationId: string;

    beforeEach(async () => {
      const caseData = mockDataFactory.generateCaseData({ seed: 'stats-test-case' });
      const userData = mockDataFactory.generateUserData({ seed: 'stats-test-doc' });
      const result = await aiOrchestrator.startConversation(
        caseData.id || 'stats-test-case-005', 
        'IMM1294', 
        userData.id || 'stats-test-user-005'
      );
      conversationId = result.conversationId;
    });

    it('should track conversation statistics correctly', async () => {
      // First interaction
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Hello! How can I help you?',
        confidence: 0.9,
        responseTime: 600,
        tokensUsed: 30
      });

      await aiOrchestrator.processMessage({
        conversationId,
        message: 'Hello'
      });

      // Second interaction  
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'I have updated your name.',
        confidence: 0.95,
        responseTime: 800,
        tokensUsed: 45,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            family_name: 'Smith',
            given_name: 'Jane'
          }
        }]
      });

      await aiOrchestrator.processMessage({
        conversationId,
        message: 'My name is Jane Smith'
      });

      const stats = await aiOrchestrator.getConversationStats(conversationId);
      
      expect(stats).toBeDefined();
      expect(stats?.totalTokensUsed).toBe(75); // 30 + 45
      expect(stats?.averageResponseTime).toBeCloseTo(700, 0); // (600 + 800) / 2
      expect(stats?.confidenceScore).toBe(0.95); // Latest confidence
      expect(stats?.completionPercentage).toBeGreaterThan(0);
    });

    it('should calculate completion percentage based on form data', async () => {
      // Start with minimal info
      let stats = await aiOrchestrator.getConversationStats(conversationId);
      expect(stats?.completionPercentage).toBe(0); // No form data yet

      // Add basic personal info (IMM1294 requires: family_name, given_name, date_of_birth, field_of_study)
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Updated your name.',
        confidence: 0.9,
        responseTime: 500,
        tokensUsed: 25,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            family_name: 'Johnson',
            given_name: 'Alex'
          }
        }]
      });

      await aiOrchestrator.processMessage({
        conversationId,
        message: 'My name is Alex Johnson'
      });

      stats = await aiOrchestrator.getConversationStats(conversationId);
      expect(stats?.completionPercentage).toBe(50); // 2/4 required fields

      // Add more info
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Updated your personal and education info.',
        confidence: 0.92,
        responseTime: 600,
        tokensUsed: 35,
        toolCalls: [
          {
            name: 'update_personal_info',
            arguments: {
              date_of_birth: '1995-05-10'
            }
          },
          {
            name: 'update_education_info',
            arguments: {
              field_of_study: 'Computer Science'
            }
          }
        ]
      });

      await aiOrchestrator.processMessage({
        conversationId,
        message: 'I was born May 10, 1995 and I study Computer Science'
      });

      stats = await aiOrchestrator.getConversationStats(conversationId);
      expect(stats?.completionPercentage).toBe(100); // 4/4 required fields
    });

    it('should provide meaningful next steps suggestions', async () => {
      // Early stage - basic info needed
      const response1 = await aiOrchestrator.processMessage({
        conversationId,
        message: 'I want to apply for a study permit'
      });

      expect(response1.nextSteps).toBeDefined();
      expect(response1.nextSteps?.some(step => step.includes('personal information'))).toBe(true);

      // Add some basic info
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Got your basic info.',
        confidence: 0.85,
        responseTime: 500,
        tokensUsed: 20,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            family_name: 'Wilson',
            given_name: 'Chris',
            date_of_birth: '1992-11-15'
          }
        }]
      });

      const response2 = await aiOrchestrator.processMessage({
        conversationId,
        message: 'My name is Chris Wilson, born November 15, 1992'
      });

      expect(response2.nextSteps?.some(step => step.includes('education'))).toBe(true);
    });
  });

  describe('Form Type Specific Behavior', () => {
    it('should generate appropriate system prompts for different form types', async () => {
      // Test IMM5709 (Work Permit)
      const workPermitResult = await aiOrchestrator.startConversation(
        'case-work-permit',
        'IMM5709',
        'user-123'
      );

      expect(workPermitResult.initialMessage).toContain('IMM 5709');
      expect(workPermitResult.initialMessage).toContain('Application to Change Conditions');

      // Test IMM1294 (Study Permit)
      const studyPermitResult = await aiOrchestrator.startConversation(
        'case-study-permit',
        'IMM1294',
        'user-456'
      );

      expect(studyPermitResult.initialMessage).toContain('IMM 1294');
      expect(studyPermitResult.initialMessage).toContain('Application for a Study Permit');

      // Test generic form
      const genericResult = await aiOrchestrator.startConversation(
        'case-generic',
        'CUSTOM_FORM',
        'user-789'
      );

      expect(genericResult.initialMessage).toContain('CUSTOM_FORM');
      expect(genericResult.initialMessage).toContain('immigration form completion');
    });

    it('should use form-specific completion criteria', async () => {
      // Test that different form types have different completion requirements
      const imm5709Session = await aiOrchestrator.startConversation('case1', 'IMM5709', 'user1');
      const imm1294Session = await aiOrchestrator.startConversation('case2', 'IMM1294', 'user2');

      // Add same basic info to both
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Updated your info.',
        confidence: 0.9,
        responseTime: 500,
        tokensUsed: 25,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            family_name: 'Test',
            given_name: 'User',
            date_of_birth: '1990-01-01'
          }
        }]
      });

      await aiOrchestrator.processMessage({
        conversationId: imm5709Session.conversationId,
        message: 'My name is User Test, born January 1, 1990'
      });

      await aiOrchestrator.processMessage({
        conversationId: imm1294Session.conversationId,
        message: 'My name is User Test, born January 1, 1990'
      });

      const stats5709 = await aiOrchestrator.getConversationStats(imm5709Session.conversationId);
      const stats1294 = await aiOrchestrator.getConversationStats(imm1294Session.conversationId);

      // Both should have same completion percentage for basic info, but may differ based on required fields
      expect(stats5709?.completionPercentage).toBe(75); // 3/4 for IMM5709 (needs current_occupation)
      expect(stats1294?.completionPercentage).toBe(75); // 3/4 for IMM1294 (needs field_of_study)
    });
  });

  describe('Data Integrity and Validation', () => {
    let conversationId: string;

    beforeEach(async () => {
      const caseData = mockDataFactory.generateCaseData({ seed: 'validation-test' });
      const userData = mockDataFactory.generateUserData({ seed: 'validation-doc' });
      const result = await aiOrchestrator.startConversation(
        caseData.id || 'validation-test-006',
        'IMM5709',
        userData.id || 'validation-test-user-006'
      );
      conversationId = result.conversationId;
    });

    it('should maintain data consistency across tool executions', async () => {
      // First update
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Updated your name.',
        confidence: 0.9,
        responseTime: 500,
        tokensUsed: 25,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            family_name: 'Original',
            given_name: 'Name'
          }
        }]
      });

      await aiOrchestrator.processMessage({
        conversationId,
        message: 'My name is Name Original'
      });

      let formData = await aiOrchestrator.getFormData(conversationId);
      expect(formData?.family_name).toBe('Original');
      expect(formData?.given_name).toBe('Name');

      // Second update (correction)
      mockAiService.chatCompletion.mockResolvedValue({
        content: 'Corrected your name.',
        confidence: 0.95,
        responseTime: 550,
        tokensUsed: 30,
        toolCalls: [{
          name: 'update_personal_info',
          arguments: {
            family_name: 'Corrected',
            // Note: given_name not provided, should keep existing value
          }
        }]
      });

      await aiOrchestrator.processMessage({
        conversationId,
        message: 'Actually, my last name is Corrected'
      });

      formData = await aiOrchestrator.getFormData(conversationId);
      expect(formData?.family_name).toBe('Corrected');
      expect(formData?.given_name).toBe('Name'); // Should retain previous value

      // Verify tool history maintains both operations
      const session = await aiOrchestrator.getConversation(conversationId);
      expect(session?.toolHistory).toHaveLength(2);
      expect(session?.toolHistory[0].arguments.family_name).toBe('Original');
      expect(session?.toolHistory[1].arguments.family_name).toBe('Corrected');
    });

    it('should validate data types and formats correctly', async () => {
      const testCases = [
        {
          name: 'Valid email',
          args: { email: 'user@example.com' },
          expectSuccess: true,
          expectValidation: false
        },
        {
          name: 'Invalid email',
          args: { email: 'not-an-email' },
          expectSuccess: false,
          expectValidation: true
        },
        {
          name: 'Valid date',
          args: { date_of_birth: '1990-12-25' },
          expectSuccess: true,
          expectValidation: false
        },
        {
          name: 'Invalid date format',
          args: { date_of_birth: '25/12/1990' },
          expectSuccess: false,
          expectValidation: true
        },
        {
          name: 'Future date',
          args: { date_of_birth: '2050-01-01' },
          expectSuccess: false,
          expectValidation: true
        }
      ];

      for (const testCase of testCases) {
        mockAiService.chatCompletion.mockResolvedValue({
          content: `Testing ${testCase.name}`,
          confidence: 0.8,
          responseTime: 400,
          tokensUsed: 20,
          toolCalls: [{
            name: testCase.args.email ? 'update_contact_info' : 'update_personal_info',
            arguments: testCase.args
          }]
        });

        const response = await aiOrchestrator.processMessage({
          conversationId,
          message: `Test case: ${testCase.name}`
        });

        expect(response.success).toBe(true); // Response succeeds regardless

        if (testCase.expectValidation) {
          expect(response.validationResults).toBeDefined();
          expect(response.validationResults?.length).toBeGreaterThan(0);
        } else {
          expect(response.validationResults).toBeUndefined();
        }

        // Clear form data for next test
        const session = await aiOrchestrator.getConversation(conversationId);
        if (session) {
          Object.keys(testCase.args).forEach(key => {
            delete session.formData[key];
          });
        }
      }
    });
  });
});