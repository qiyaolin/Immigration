import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';

/**
 * AI Service for communicating with Ollama API
 * Handles form filling conversations and tool calling
 */

export interface AIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AIToolCall {
  name: string;
  arguments: Record<string, any>;
}

export interface AIResponse {
  content: string;
  toolCalls?: AIToolCall[];
  confidence?: number;
  tokensUsed?: number;
  responseTime?: number;
}

export interface ConversationRequest {
  messages: AIMessage[];
  tools?: AITool[];
  maxTokens?: number;
  temperature?: number;
  stream?: boolean;
}

export interface AITool {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, any>;
    required?: string[];
  };
}

export interface AIServiceConfig {
  baseUrl: string;
  model: string;
  timeout: number;
  maxRetries: number;
  retryDelay: number;
}

export class AIServiceError extends Error {
  constructor(
    message: string,
    public code: string,
    public details?: any
  ) {
    super(message);
    this.name = 'AIServiceError';
  }
}

export class AIService {
  private client: AxiosInstance;
  private config: AIServiceConfig;

  constructor(config?: Partial<AIServiceConfig>) {
    this.config = {
      baseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
      model: process.env.OLLAMA_MODEL || 'qwen3:4b-instruct-2507-q8_0',
      timeout: parseInt(process.env.AI_TIMEOUT || '30000'), // 30 seconds
      maxRetries: parseInt(process.env.AI_MAX_RETRIES || '3'),
      retryDelay: parseInt(process.env.AI_RETRY_DELAY || '1000'), // 1 second
      ...config
    };

    this.client = axios.create({
      baseURL: this.config.baseUrl,
      timeout: this.config.timeout,
      headers: {
        'Content-Type': 'application/json',
      }
    });

    // Add request/response interceptors for logging and error handling
    this.setupInterceptors();
  }

  private setupInterceptors(): void {
    // Request interceptor
    this.client.interceptors.request.use(
      (config) => {
        console.log(`AI Service Request: ${config.method?.toUpperCase()} ${config.url}`);
        return config;
      },
      (error) => {
        console.error('AI Service Request Error:', error);
        return Promise.reject(error);
      }
    );

    // Response interceptor
    this.client.interceptors.response.use(
      (response) => {
        console.log(`AI Service Response: ${response.status} ${response.config.url}`);
        return response;
      },
      (error) => {
        console.error('AI Service Response Error:', error);
        return Promise.reject(error);
      }
    );
  }

  /**
   * Check if the AI service is available
   */
  async healthCheck(): Promise<boolean> {
    try {
      const response = await this.client.get('/api/tags');
      return response.status === 200;
    } catch (error) {
      console.error('AI Service health check failed:', error);
      return false;
    }
  }

  /**
   * Get available models
   */
  async getModels(): Promise<string[]> {
    try {
      const response = await this.client.get('/api/tags');
      return response.data.models?.map((model: any) => model.name) || [];
    } catch (error) {
      throw new AIServiceError(
        'Failed to fetch available models',
        'MODEL_FETCH_ERROR',
        error
      );
    }
  }

  /**
   * Generate AI response with conversation context
   */
  async generateResponse(request: ConversationRequest): Promise<AIResponse> {
    const startTime = Date.now();
    
    try {
      // Prepare the prompt from conversation messages
      const prompt = this.formatMessagesAsPrompt(request.messages);
      
      const requestData = {
        model: this.config.model,
        prompt: prompt,
        stream: request.stream || false,
        options: {
          temperature: request.temperature || 0.7,
          top_p: 0.9,
          max_tokens: request.maxTokens || 2048
        }
      };

      let response;
      let retryCount = 0;

      // Retry logic
      while (retryCount < this.config.maxRetries) {
        try {
          response = await this.client.post('/api/generate', requestData);
          break;
        } catch (error: any) {
          retryCount++;
          if (retryCount >= this.config.maxRetries) {
            throw error;
          }
          
          console.warn(`AI Service retry ${retryCount}/${this.config.maxRetries} after error:`, error.message);
          await this.sleep(this.config.retryDelay * retryCount);
        }
      }

      if (!response) {
        throw new AIServiceError(
          'Failed to get response after all retries',
          'MAX_RETRIES_EXCEEDED'
        );
      }

      const responseTime = Date.now() - startTime;
      
      // Parse tool calls if present
      const toolCalls = this.extractToolCalls(response.data.response);

      return {
        content: response.data.response,
        toolCalls,
        confidence: this.calculateConfidence(response.data.response),
        tokensUsed: response.data.eval_count || 0,
        responseTime
      };

    } catch (error: any) {
      const responseTime = Date.now() - startTime;
      console.error('AI Service generate response error:', error);

      if (error.code === 'ECONNREFUSED') {
        throw new AIServiceError(
          'AI service is unavailable',
          'SERVICE_UNAVAILABLE',
          { responseTime }
        );
      }

      if (error.code === 'ECONNABORTED') {
        throw new AIServiceError(
          'AI service request timeout',
          'REQUEST_TIMEOUT',
          { responseTime, timeout: this.config.timeout }
        );
      }

      throw new AIServiceError(
        error.message || 'Unknown AI service error',
        error.code || 'UNKNOWN_ERROR',
        { responseTime, originalError: error }
      );
    }
  }

  /**
   * Generate chat completion with tool calling support
   */
  async chatCompletion(request: ConversationRequest): Promise<AIResponse> {
    // Add system message for tool calling if tools are provided
    if (request.tools && request.tools.length > 0) {
      const toolsMessage: AIMessage = {
        role: 'system',
        content: this.generateToolSystemPrompt(request.tools)
      };

      const messagesWithTools = [toolsMessage, ...request.messages];
      return this.generateResponse({
        ...request,
        messages: messagesWithTools
      });
    }

    return this.generateResponse(request);
  }

  /**
   * Format messages as a single prompt for Ollama
   */
  private formatMessagesAsPrompt(messages: AIMessage[]): string {
    let prompt = '';
    
    for (const message of messages) {
      switch (message.role) {
        case 'system':
          prompt += `System: ${message.content}\n\n`;
          break;
        case 'user':
          prompt += `User: ${message.content}\n\n`;
          break;
        case 'assistant':
          prompt += `Assistant: ${message.content}\n\n`;
          break;
      }
    }

    prompt += 'Assistant: ';
    return prompt;
  }

  /**
   * Generate system prompt for tool calling
   */
  private generateToolSystemPrompt(tools: AITool[]): string {
    let prompt = 'You are an AI assistant that can use tools to help users fill out IRCC immigration forms. ';
    prompt += 'When you need to update form data, use the appropriate tools. ';
    prompt += 'Always respond in a helpful, conversational manner.\n\n';
    prompt += 'Available tools:\n';

    for (const tool of tools) {
      prompt += `- ${tool.name}: ${tool.description}\n`;
      prompt += `  Parameters: ${JSON.stringify(tool.parameters, null, 2)}\n`;
    }

    prompt += '\nTo use a tool, format your response with TOOL_CALL markers:\n';
    prompt += '<TOOL_CALL>\n';
    prompt += '{"name": "tool_name", "arguments": {"param": "value"}}\n';
    prompt += '</TOOL_CALL>\n';
    prompt += 'Then continue with your conversational response.';

    return prompt;
  }

  /**
   * Extract tool calls from AI response
   */
  private extractToolCalls(response: string): AIToolCall[] | undefined {
    const toolCalls: AIToolCall[] = [];
    const toolCallRegex = /<TOOL_CALL>\s*(.*?)\s*<\/TOOL_CALL>/gs;
    let match;

    while ((match = toolCallRegex.exec(response)) !== null) {
      try {
        const toolCall = JSON.parse(match[1]);
        if (toolCall.name && toolCall.arguments) {
          toolCalls.push(toolCall);
        }
      } catch (error) {
        console.warn('Failed to parse tool call:', match[1]);
      }
    }

    return toolCalls.length > 0 ? toolCalls : undefined;
  }

  /**
   * Calculate confidence score based on response characteristics
   */
  private calculateConfidence(response: string): number {
    // Simple heuristic-based confidence calculation
    let confidence = 0.8; // Base confidence

    // Increase confidence for longer, more detailed responses
    if (response.length > 100) confidence += 0.1;
    if (response.length > 300) confidence += 0.05;

    // Decrease confidence for uncertain language
    const uncertainWords = ['maybe', 'perhaps', 'might', 'could', 'possibly'];
    const uncertainCount = uncertainWords.reduce((count, word) => {
      return count + (response.toLowerCase().split(word).length - 1);
    }, 0);

    confidence -= uncertainCount * 0.1;

    // Ensure confidence is between 0 and 1
    return Math.max(0, Math.min(1, confidence));
  }

  /**
   * Sleep utility for retry delays
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Test the AI service with a simple query
   */
  async testConnection(): Promise<{ success: boolean; responseTime: number; error?: string }> {
    const startTime = Date.now();
    
    try {
      const response = await this.generateResponse({
        messages: [{
          role: 'user',
          content: 'Hello, please respond with "AI service is working" to test the connection.'
        }]
      });

      return {
        success: true,
        responseTime: response.responseTime || (Date.now() - startTime)
      };
    } catch (error: any) {
      return {
        success: false,
        responseTime: Date.now() - startTime,
        error: error.message
      };
    }
  }
}

// Export singleton instance
export const aiService = new AIService();