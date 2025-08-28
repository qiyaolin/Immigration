import { AIService, AIServiceError, AIMessage, AITool } from '../services/aiService';

/**
 * AI Service Test Suite
 * Tests the HTTP interface to Ollama API
 */

// Mock axios to avoid hitting real Ollama service during tests
jest.mock('axios');
import axios from 'axios';
const mockedAxios = jest.mocked(axios);

// Mock console methods to reduce test noise
const consoleSpy = {
  log: jest.spyOn(console, 'log').mockImplementation(),
  error: jest.spyOn(console, 'error').mockImplementation(),
  warn: jest.spyOn(console, 'warn').mockImplementation()
};

describe('AIService', () => {
  let aiService: AIService;
  
  beforeEach(() => {
    jest.clearAllMocks();
    aiService = new AIService({
      baseUrl: 'http://localhost:11434',
      model: 'qwen3:4b-instruct-test',
      timeout: 5000,
      maxRetries: 2,
      retryDelay: 100
    });
  });

  afterAll(() => {
    Object.values(consoleSpy).forEach(spy => spy.mockRestore());
  });

  describe('Constructor and Configuration', () => {
    it('should initialize with default configuration', () => {
      const service = new AIService();
      expect(service).toBeInstanceOf(AIService);
    });

    it('should accept custom configuration', () => {
      const config = {
        baseUrl: 'http://test:11434',
        model: 'test-model',
        timeout: 10000,
        maxRetries: 5,
        retryDelay: 2000
      };
      
      const service = new AIService(config);
      expect(service).toBeInstanceOf(AIService);
    });
  });

  describe('Health Check', () => {
    it('should return true when service is available', async () => {
      mockedAxios.create.mockReturnValue({
        get: jest.fn().mockResolvedValue({
          status: 200,
          data: { models: [] }
        }),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.healthCheck();
      expect(result).toBe(true);
    });

    it('should return false when service is unavailable', async () => {
      mockedAxios.create.mockReturnValue({
        get: jest.fn().mockRejectedValue(new Error('Connection refused')),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.healthCheck();
      expect(result).toBe(false);
    });
  });

  describe('Get Models', () => {
    it('should return available models', async () => {
      const mockModels = [
        { name: 'qwen3:4b-instruct' },
        { name: 'llama2:7b' }
      ];

      mockedAxios.create.mockReturnValue({
        get: jest.fn().mockResolvedValue({
          status: 200,
          data: { models: mockModels }
        }),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.getModels();
      expect(result).toEqual(['qwen3:4b-instruct', 'llama2:7b']);
    });

    it('should handle empty models response', async () => {
      mockedAxios.create.mockReturnValue({
        get: jest.fn().mockResolvedValue({
          status: 200,
          data: {}
        }),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.getModels();
      expect(result).toEqual([]);
    });

    it('should throw AIServiceError on failure', async () => {
      mockedAxios.create.mockReturnValue({
        get: jest.fn().mockRejectedValue(new Error('Network error')),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      await expect(aiService.getModels()).rejects.toThrow(AIServiceError);
    });
  });

  describe('Generate Response', () => {
    const mockMessages: AIMessage[] = [
      { role: 'user', content: 'Hello, how are you?' }
    ];

    it('should generate successful response', async () => {
      const mockResponse = {
        status: 200,
        data: {
          response: 'Hello! I am working well and ready to help you.',
          eval_count: 25
        }
      };

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockResolvedValue(mockResponse),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.generateResponse({ messages: mockMessages });
      
      expect(result.content).toBe('Hello! I am working well and ready to help you.');
      expect(result.tokensUsed).toBe(25);
      expect(result.confidence).toBeGreaterThan(0);
      expect(result.responseTime).toBeGreaterThan(0);
    });

    it('should extract tool calls from response', async () => {
      const responseWithToolCall = `I'll help you update your personal information.

<TOOL_CALL>
{"name": "update_personal_info", "arguments": {"family_name": "Smith", "given_name": "John"}}
</TOOL_CALL>

Your name has been updated to John Smith.`;

      const mockResponse = {
        status: 200,
        data: {
          response: responseWithToolCall,
          eval_count: 30
        }
      };

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockResolvedValue(mockResponse),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.generateResponse({ messages: mockMessages });
      
      expect(result.toolCalls).toHaveLength(1);
      expect(result.toolCalls![0].name).toBe('update_personal_info');
      expect(result.toolCalls![0].arguments.family_name).toBe('Smith');
      expect(result.toolCalls![0].arguments.given_name).toBe('John');
    });

    it('should handle malformed tool calls gracefully', async () => {
      const responseWithBadToolCall = `<TOOL_CALL>
invalid json here
</TOOL_CALL>

I tried to call a tool but it failed.`;

      const mockResponse = {
        status: 200,
        data: {
          response: responseWithBadToolCall,
          eval_count: 20
        }
      };

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockResolvedValue(mockResponse),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.generateResponse({ messages: mockMessages });
      
      expect(result.toolCalls).toBeUndefined();
      expect(result.content).toContain('I tried to call a tool but it failed.');
    });

    it('should retry on failure', async () => {
      const mockError = new Error('Connection refused');
      (mockError as any).code = 'ECONNREFUSED';

      mockedAxios.create.mockReturnValue({
        post: jest.fn()
          .mockRejectedValueOnce(mockError)
          .mockResolvedValue({
            status: 200,
            data: { response: 'Success on retry', eval_count: 15 }
          }),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.generateResponse({ messages: mockMessages });
      
      expect(result.content).toBe('Success on retry');
    });

    it('should throw SERVICE_UNAVAILABLE error on connection refused', async () => {
      const mockError = new Error('Connection refused');
      (mockError as any).code = 'ECONNREFUSED';

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockRejectedValue(mockError),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      await expect(aiService.generateResponse({ messages: mockMessages }))
        .rejects.toThrow(AIServiceError);
        
      try {
        await aiService.generateResponse({ messages: mockMessages });
      } catch (error) {
        expect((error as AIServiceError).code).toBe('SERVICE_UNAVAILABLE');
      }
    });

    it('should throw REQUEST_TIMEOUT error on timeout', async () => {
      const mockError = new Error('Request timeout');
      (mockError as any).code = 'ECONNABORTED';

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockRejectedValue(mockError),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      await expect(aiService.generateResponse({ messages: mockMessages }))
        .rejects.toThrow(AIServiceError);
        
      try {
        await aiService.generateResponse({ messages: mockMessages });
      } catch (error) {
        expect((error as AIServiceError).code).toBe('REQUEST_TIMEOUT');
      }
    });

    it('should handle max retries exceeded', async () => {
      const mockError = new Error('Network error');
      (mockError as any).code = 'NETWORK_ERROR';

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockRejectedValue(mockError),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      await expect(aiService.generateResponse({ messages: mockMessages }))
        .rejects.toThrow('MAX_RETRIES_EXCEEDED');
    });
  });

  describe('Chat Completion with Tools', () => {
    const mockMessages: AIMessage[] = [
      { role: 'user', content: 'My name is John Smith' }
    ];

    const mockTools: AITool[] = [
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
    ];

    it('should add tool system prompt when tools are provided', async () => {
      const mockResponse = {
        status: 200,
        data: {
          response: 'I can help you with that.',
          eval_count: 20
        }
      };

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockResolvedValue(mockResponse),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.chatCompletion({ 
        messages: mockMessages,
        tools: mockTools
      });

      expect(result.content).toBe('I can help you with that.');
      
      // Verify the tool system prompt was included
      const postCall = (mockedAxios.create().post as jest.Mock).mock.calls[0][1];
      expect(postCall.prompt).toContain('update_personal_info');
      expect(postCall.prompt).toContain('TOOL_CALL');
    });

    it('should work without tools', async () => {
      const mockResponse = {
        status: 200,
        data: {
          response: 'Hello there!',
          eval_count: 10
        }
      };

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockResolvedValue(mockResponse),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.chatCompletion({ messages: mockMessages });
      
      expect(result.content).toBe('Hello there!');
    });
  });

  describe('Test Connection', () => {
    it('should return success for working connection', async () => {
      const mockResponse = {
        status: 200,
        data: {
          response: 'AI service is working',
          eval_count: 5
        }
      };

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockResolvedValue(mockResponse),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.testConnection();
      
      expect(result.success).toBe(true);
      expect(result.responseTime).toBeGreaterThan(0);
      expect(result.error).toBeUndefined();
    });

    it('should return failure for broken connection', async () => {
      const mockError = new Error('Connection failed');

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockRejectedValue(mockError),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.testConnection();
      
      expect(result.success).toBe(false);
      expect(result.responseTime).toBeGreaterThan(0);
      expect(result.error).toBe('Connection failed');
    });
  });

  describe('Message Formatting', () => {
    it('should format messages correctly for prompt', async () => {
      const messages: AIMessage[] = [
        { role: 'system', content: 'You are a helpful assistant' },
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: 'Hi there!' },
        { role: 'user', content: 'How are you?' }
      ];

      const mockResponse = {
        status: 200,
        data: {
          response: 'I am doing well!',
          eval_count: 8
        }
      };

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockResolvedValue(mockResponse),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      await aiService.generateResponse({ messages });

      const postCall = (mockedAxios.create().post as jest.Mock).mock.calls[0][1];
      expect(postCall.prompt).toContain('System: You are a helpful assistant');
      expect(postCall.prompt).toContain('User: Hello');
      expect(postCall.prompt).toContain('Assistant: Hi there!');
      expect(postCall.prompt).toContain('User: How are you?');
      expect(postCall.prompt.endsWith('Assistant: ')).toBe(true);
    });
  });

  describe('Confidence Calculation', () => {
    it('should calculate higher confidence for longer responses', async () => {
      const longResponse = 'This is a very detailed and comprehensive response that provides a lot of helpful information and demonstrates good understanding of the question.';
      
      const mockResponse = {
        status: 200,
        data: {
          response: longResponse,
          eval_count: 30
        }
      };

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockResolvedValue(mockResponse),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.generateResponse({ 
        messages: [{ role: 'user', content: 'Test' }] 
      });

      expect(result.confidence).toBeGreaterThan(0.8);
    });

    it('should calculate lower confidence for uncertain responses', async () => {
      const uncertainResponse = 'I might be able to help, but perhaps you should maybe check with someone else who could possibly know more.';
      
      const mockResponse = {
        status: 200,
        data: {
          response: uncertainResponse,
          eval_count: 25
        }
      };

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockResolvedValue(mockResponse),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.generateResponse({ 
        messages: [{ role: 'user', content: 'Test' }] 
      });

      expect(result.confidence).toBeLessThan(0.6);
    });
  });

  describe('Performance Tests', () => {
    it('should meet response time requirements (<2000ms)', async () => {
      const mockResponse = {
        status: 200,
        data: {
          response: 'Quick response',
          eval_count: 5
        }
      };

      // Simulate a response that takes some time but meets requirement
      const mockPost = jest.fn().mockImplementation(() => 
        new Promise(resolve => 
          setTimeout(() => resolve(mockResponse), 500)
        )
      );

      mockedAxios.create.mockReturnValue({
        post: mockPost,
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const result = await aiService.generateResponse({ 
        messages: [{ role: 'user', content: 'Test' }] 
      });

      expect(result.responseTime).toBeLessThan(2000);
      expect(result.responseTime).toBeGreaterThan(400); // Should be at least the mock delay
    });

    it('should handle concurrent requests', async () => {
      const mockResponse = {
        status: 200,
        data: {
          response: 'Concurrent response',
          eval_count: 10
        }
      };

      mockedAxios.create.mockReturnValue({
        post: jest.fn().mockResolvedValue(mockResponse),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      } as any);

      const requests = Array.from({ length: 3 }, () =>
        aiService.generateResponse({ 
          messages: [{ role: 'user', content: 'Concurrent test' }] 
        })
      );

      const results = await Promise.all(requests);

      expect(results).toHaveLength(3);
      results.forEach(result => {
        expect(result.content).toBe('Concurrent response');
        expect(result.responseTime).toBeGreaterThan(0);
      });
    });
  });
});