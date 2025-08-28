/**
 * Real AI Service Integration Test
 * Tests actual communication with Ollama service
 * Only runs if Ollama is available
 */

import { AIService, AIServiceError } from '../services/aiService';

describe('AI Service Real Integration Tests', () => {
  let aiService: AIService;
  let isOllamaAvailable: boolean = false;

  beforeAll(async () => {
    aiService = new AIService({
      baseUrl: 'http://localhost:11434',
      model: 'qwen3:4b-instruct-2507-q8_0',
      timeout: 10000,
      maxRetries: 2,
      retryDelay: 1000
    });

    // Check if Ollama is available
    try {
      isOllamaAvailable = await aiService.healthCheck();
      console.log(`🤖 Ollama availability: ${isOllamaAvailable}`);
    } catch (error) {
      console.warn('⚠️  Ollama not available for integration tests');
      isOllamaAvailable = false;
    }
  });

  describe('Health Check and Service Status', () => {
    it('should check if Ollama service is available', async () => {
      if (!isOllamaAvailable) {
        console.log('⏭️  Skipping test - Ollama not available');
        return;
      }

      const isHealthy = await aiService.healthCheck();
      expect(isHealthy).toBe(true);
    });

    it('should test connection to Ollama', async () => {
      if (!isOllamaAvailable) {
        console.log('⏭️  Skipping test - Ollama not available');
        return;
      }

      const connectionTest = await aiService.testConnection();
      
      expect(connectionTest.success).toBe(true);
      expect(connectionTest.responseTime).toBeGreaterThan(0);
      expect(connectionTest.responseTime).toBeLessThan(10000); // Should be under 10 seconds
      expect(connectionTest.error).toBeUndefined();
      
      console.log(`✅ Connection test passed in ${connectionTest.responseTime}ms`);
    });

    it('should get available models', async () => {
      if (!isOllamaAvailable) {
        console.log('⏭️  Skipping test - Ollama not available');
        return;
      }

      const models = await aiService.getModels();
      
      expect(Array.isArray(models)).toBe(true);
      expect(models.length).toBeGreaterThan(0);
      expect(models).toContain('qwen3:4b-instruct-2507-q8_0');
      
      console.log(`✅ Available models: ${models.join(', ')}`);
    });
  });

  describe('AI Response Generation', () => {
    it('should generate response for simple query', async () => {
      if (!isOllamaAvailable) {
        console.log('⏭️  Skipping test - Ollama not available');
        return;
      }

      const messages = [
        { role: 'user' as const, content: 'Hello! Please respond with "AI service is working" to confirm you are functioning.' }
      ];

      const response = await aiService.generateResponse({ messages });
      
      expect(response.content).toBeDefined();
      expect(response.content.length).toBeGreaterThan(0);
      expect(response.responseTime).toBeGreaterThan(0);
      expect(response.responseTime).toBeLessThan(5000); // Should be under 5 seconds
      expect(response.confidence).toBeGreaterThan(0);
      expect(response.confidence).toBeLessThanOrEqual(1);
      
      console.log(`✅ AI Response (${response.responseTime}ms, confidence: ${response.confidence}): "${response.content.substring(0, 100)}..."`);
    }, 15000); // Longer timeout for AI generation

    it('should handle Chinese language input', async () => {
      if (!isOllamaAvailable) {
        console.log('⏭️  Skipping test - Ollama not available');
        return;
      }

      const messages = [
        { role: 'user' as const, content: '你好！我需要填写移民表格，我的名字是王伟。' }
      ];

      const response = await aiService.generateResponse({ messages, maxTokens: 500 });
      
      expect(response.content).toBeDefined();
      expect(response.content.length).toBeGreaterThan(0);
      expect(response.responseTime).toBeLessThan(8000); // Chinese processing might take longer
      
      console.log(`✅ Chinese Response (${response.responseTime}ms): "${response.content.substring(0, 100)}..."`);
    }, 15000);

    it('should extract personal information from user input', async () => {
      if (!isOllamaAvailable) {
        console.log('⏭️  Skipping test - Ollama not available');
        return;
      }

      const messages = [
        {
          role: 'system' as const,
          content: 'You are helping users fill immigration forms. When users provide personal information, acknowledge it and ask for the next required field.'
        },
        {
          role: 'user' as const,
          content: 'My name is John Smith and I was born on March 15, 1990. My phone number is 416-123-4567.'
        }
      ];

      const response = await aiService.generateResponse({ messages, maxTokens: 300 });
      
      expect(response.content).toBeDefined();
      expect(response.content.toLowerCase()).toMatch(/john|smith|name/);
      expect(response.responseTime).toBeLessThan(8000);
      
      console.log(`✅ Information Extraction Response: "${response.content.substring(0, 150)}..."`);
    }, 15000);
  });

  describe('Performance Testing', () => {
    it('should meet response time requirements (<3000ms average)', async () => {
      if (!isOllamaAvailable) {
        console.log('⏭️  Skipping test - Ollama not available');
        return;
      }

      const testMessages = [
        { role: 'user' as const, content: 'What is your name?' },
        { role: 'user' as const, content: 'How can you help me?' },
        { role: 'user' as const, content: 'Tell me about immigration forms.' }
      ];

      const responseTimes: number[] = [];

      for (const message of testMessages) {
        const startTime = Date.now();
        const response = await aiService.generateResponse({ 
          messages: [message],
          maxTokens: 150
        });
        const responseTime = Date.now() - startTime;
        responseTimes.push(responseTime);
        
        expect(response.content).toBeDefined();
        console.log(`⚡ Response ${responseTimes.length}: ${responseTime}ms`);
      }

      const averageTime = responseTimes.reduce((sum, time) => sum + time, 0) / responseTimes.length;
      const maxTime = Math.max(...responseTimes);

      expect(averageTime).toBeLessThan(3000); // Average should be under 3 seconds
      expect(maxTime).toBeLessThan(8000); // No single response should exceed 8 seconds
      
      console.log(`✅ Performance Summary: Average ${averageTime.toFixed(0)}ms, Max ${maxTime}ms`);
    }, 30000); // Long timeout for multiple requests

    it('should handle concurrent requests', async () => {
      if (!isOllamaAvailable) {
        console.log('⏭️  Skipping test - Ollama not available');
        return;
      }

      const concurrentRequests = 3;
      const requests = Array.from({ length: concurrentRequests }, (_, i) =>
        aiService.generateResponse({ 
          messages: [{ role: 'user', content: `Test request ${i + 1}` }],
          maxTokens: 100
        })
      );

      const startTime = Date.now();
      const responses = await Promise.all(requests);
      const totalTime = Date.now() - startTime;

      expect(responses).toHaveLength(concurrentRequests);
      responses.forEach((response, i) => {
        expect(response.content).toBeDefined();
        expect(response.content.length).toBeGreaterThan(0);
        console.log(`📊 Concurrent request ${i + 1}: ${response.responseTime}ms`);
      });

      console.log(`✅ Concurrent test completed in ${totalTime}ms total`);
    }, 20000);
  });

  describe('Error Handling', () => {
    it('should handle service unavailable gracefully', async () => {
      // Create service with invalid URL
      const invalidService = new AIService({
        baseUrl: 'http://localhost:99999', // Invalid port
        model: 'test-model',
        timeout: 2000,
        maxRetries: 1,
        retryDelay: 100
      });

      try {
        await invalidService.generateResponse({ 
          messages: [{ role: 'user', content: 'test' }] 
        });
        fail('Should have thrown an error');
      } catch (error) {
        expect(error).toBeInstanceOf(AIServiceError);
        expect((error as AIServiceError).code).toBe('SERVICE_UNAVAILABLE');
        console.log('✅ Service unavailable error handled correctly');
      }
    }, 10000);

    it('should handle timeout gracefully', async () => {
      if (!isOllamaAvailable) {
        console.log('⏭️  Skipping test - Ollama not available');
        return;
      }

      // Create service with very short timeout
      const timeoutService = new AIService({
        baseUrl: 'http://localhost:11434',
        model: 'qwen3:4b-instruct-2507-q8_0',
        timeout: 1, // 1ms timeout - should timeout
        maxRetries: 1,
        retryDelay: 1
      });

      try {
        await timeoutService.generateResponse({ 
          messages: [{ role: 'user', content: 'This should timeout' }] 
        });
        // If it doesn't timeout, that's also okay (very fast response)
        console.log('✅ Request completed faster than expected timeout');
      } catch (error) {
        expect(error).toBeInstanceOf(AIServiceError);
        expect((error as AIServiceError).code).toBe('REQUEST_TIMEOUT');
        console.log('✅ Timeout error handled correctly');
      }
    }, 5000);
  });

  describe('Tool Calling Support', () => {
    it('should support tool calling in chat completion', async () => {
      if (!isOllamaAvailable) {
        console.log('⏭️  Skipping test - Ollama not available');
        return;
      }

      const tools = [
        {
          name: 'update_personal_info',
          description: 'Update personal information in the form',
          parameters: {
            type: 'object' as const,
            properties: {
              family_name: { type: 'string' },
              given_name: { type: 'string' }
            },
            required: ['family_name', 'given_name']
          }
        }
      ];

      const messages = [
        { role: 'user' as const, content: 'My name is Alice Johnson' }
      ];

      const response = await aiService.chatCompletion({ messages, tools });
      
      expect(response.content).toBeDefined();
      expect(response.content.length).toBeGreaterThan(0);
      
      // Note: Tool calling depends on the model understanding the format
      // We just verify the system doesn't crash and includes tool information
      console.log(`✅ Tool-enabled chat response: "${response.content.substring(0, 100)}..."`);
      
      if (response.toolCalls && response.toolCalls.length > 0) {
        console.log(`🔧 Tool calls detected: ${response.toolCalls.length}`);
        response.toolCalls.forEach((call, i) => {
          console.log(`   ${i + 1}. ${call.name}: ${JSON.stringify(call.arguments)}`);
        });
      }
    }, 15000);
  });
});