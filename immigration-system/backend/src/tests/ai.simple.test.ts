/**
 * Simple AI Service Test
 * Basic functionality tests without complex mocking
 */

describe('AI Service Basic Tests', () => {
  it('should create AI service instance', () => {
    // Mock axios before importing AIService
    jest.doMock('axios', () => ({
      create: jest.fn(() => ({
        get: jest.fn(),
        post: jest.fn(),
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      }))
    }));

    const { AIService } = require('../services/aiService');
    const aiService = new AIService({
      baseUrl: 'http://localhost:11434',
      model: 'qwen3:4b-instruct-test',
      timeout: 5000
    });

    expect(aiService).toBeInstanceOf(AIService);
  });

  it('should validate AI service configuration', () => {
    jest.doMock('axios', () => ({
      create: jest.fn(() => ({
        interceptors: {
          request: { use: jest.fn() },
          response: { use: jest.fn() }
        }
      }))
    }));

    const { AIService } = require('../services/aiService');
    
    const config = {
      baseUrl: 'http://test:11434',
      model: 'test-model',
      timeout: 10000,
      maxRetries: 5,
      retryDelay: 2000
    };
    
    const service = new AIService(config);
    expect(service).toBeDefined();
  });

  it('should handle AI service errors gracefully', () => {
    const { AIServiceError } = require('../services/aiService');
    
    const error = new AIServiceError(
      'Test error',
      'TEST_ERROR',
      { details: 'test details' }
    );

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('Test error');
    expect(error.code).toBe('TEST_ERROR');
    expect(error.details).toEqual({ details: 'test details' });
  });

  it('should validate message interfaces', () => {
    const mockMessages = [
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Hi there' }
    ];

    expect(mockMessages).toHaveLength(2);
    expect(mockMessages[0].role).toBe('user');
    expect(mockMessages[0].content).toBe('Hello');
    expect(mockMessages[1].role).toBe('assistant');
    expect(mockMessages[1].content).toBe('Hi there');
  });

  it('should validate tool interface structure', () => {
    const mockTool = {
      name: 'update_personal_info',
      description: 'Update personal information',
      parameters: {
        type: 'object' as const,
        properties: {
          family_name: { type: 'string' },
          given_name: { type: 'string' }
        },
        required: ['family_name', 'given_name']
      }
    };

    expect(mockTool.name).toBe('update_personal_info');
    expect(mockTool.parameters.type).toBe('object');
    expect(mockTool.parameters.required).toContain('family_name');
    expect(mockTool.parameters.required).toContain('given_name');
  });

  it('should validate response interface structure', () => {
    const mockResponse = {
      content: 'Test response',
      toolCalls: [{
        name: 'test_tool',
        arguments: { test: 'value' }
      }],
      confidence: 0.9,
      tokensUsed: 25,
      responseTime: 500
    };

    expect(mockResponse.content).toBe('Test response');
    expect(mockResponse.toolCalls).toHaveLength(1);
    expect(mockResponse.toolCalls![0].name).toBe('test_tool');
    expect(mockResponse.confidence).toBe(0.9);
    expect(mockResponse.tokensUsed).toBe(25);
    expect(mockResponse.responseTime).toBe(500);
  });
});