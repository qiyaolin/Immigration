import { aiService, AIMessage, AITool, AIResponse, AIToolCall } from './aiService';
import { Case, CaseType } from '../models/Case';
import { User } from '../models/User';
import { IRCCFormTools, ToolResult } from './irccFormTools';

/**
 * AI Orchestrator Service
 * Manages AI-powered form filling conversations with state management and tool execution
 */

export interface ConversationSession {
  id: string;
  caseId: string;
  formType: string;
  userId: string;
  status: 'active' | 'paused' | 'completed' | 'error';
  messages: AIMessage[];
  formData: Record<string, any>;
  toolHistory: ToolExecutionRecord[];
  createdAt: Date;
  updatedAt: Date;
  metadata: {
    totalTokensUsed: number;
    averageResponseTime: number;
    confidenceScore: number;
    completionPercentage: number;
  };
}

export interface ToolExecutionRecord {
  id: string;
  toolName: string;
  arguments: Record<string, any>;
  result: ToolExecutionResult;
  executedAt: Date;
  confidence: number;
}

export interface ToolExecutionResult {
  success: boolean;
  data?: Record<string, any>;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
  validationErrors?: ValidationError[];
}

export interface ValidationError {
  field: string;
  message: string;
  code: string;
  severity: 'error' | 'warning' | 'info';
}

export interface ProcessMessageRequest {
  conversationId: string;
  message: string;
  attachments?: {
    type: 'document' | 'image' | 'audio';
    data: Buffer;
    filename: string;
    mimeType: string;
  }[];
  context?: Record<string, any>;
}

export interface ProcessMessageResponse {
  success: boolean;
  conversationId: string;
  aiResponse: {
    content: string;
    confidence: number;
    responseTime: number;
    toolCalls?: AIToolCall[];
  };
  formUpdates?: {
    fieldName: string;
    oldValue: any;
    newValue: any;
    confidence: number;
  }[];
  validationResults?: ValidationError[];
  nextSteps?: string[];
  error?: {
    code: string;
    message: string;
    details?: any;
  };
}

export class AIOrchestrator {
  private conversations: Map<string, ConversationSession> = new Map();
  private toolRegistry: Map<string, AITool> = new Map();
  private conversationStateStorage: ConversationStateManager;
  private toolExecutor: ToolExecutionEngine;

  constructor() {
    this.conversationStateStorage = new ConversationStateManager();
    this.toolExecutor = new ToolExecutionEngine();
    this.initializeTools();
  }

  /**
   * Initialize IRCC form tools
   */
  private initializeTools(): void {
    // Use the comprehensive tool descriptions from IRCCFormTools
    const toolDescriptions = IRCCFormTools.getToolDescriptions();
    
    const tools: AITool[] = Object.values(toolDescriptions);

    tools.forEach(tool => {
      this.toolRegistry.set(tool.name, tool);
    });

    console.log(`Initialized ${tools.length} IRCC form tools:`, tools.map(t => t.name));
  }

  /**
   * Start a new conversation session
   */
  async startConversation(
    caseId: string,
    formType: string,
    userId: string
  ): Promise<{ conversationId: string; initialMessage: string }> {
    const conversationId = `conv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const session: ConversationSession = {
      id: conversationId,
      caseId,
      formType,
      userId,
      status: 'active',
      messages: [],
      formData: {},
      toolHistory: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      metadata: {
        totalTokensUsed: 0,
        averageResponseTime: 0,
        confidenceScore: 0,
        completionPercentage: 0
      }
    };

    // Add initial system message based on form type
    const systemMessage: AIMessage = {
      role: 'system',
      content: this.generateSystemPrompt(formType)
    };

    session.messages.push(systemMessage);
    this.conversations.set(conversationId, session);
    await this.conversationStateStorage.saveSession(session);

    const initialMessage = this.generateInitialGreeting(formType);
    
    return {
      conversationId,
      initialMessage
    };
  }

  /**
   * Process user message and generate AI response
   */
  async processMessage(request: ProcessMessageRequest): Promise<ProcessMessageResponse> {
    const startTime = Date.now();

    try {
      const session = await this.getConversation(request.conversationId);
      if (!session) {
        throw new Error(`Conversation ${request.conversationId} not found`);
      }

      // Add user message to conversation
      const userMessage: AIMessage = {
        role: 'user',
        content: request.message
      };
      session.messages.push(userMessage);

      // Process attachments if any
      if (request.attachments && request.attachments.length > 0) {
        const attachmentInfo = await this.processAttachments(request.attachments);
        if (attachmentInfo) {
          userMessage.content += `\n\n[Attachment processed: ${attachmentInfo}]`;
        }
      }

      // Get AI response with tool calling capability
      const tools = Array.from(this.toolRegistry.values());
      const aiResponse = await aiService.chatCompletion({
        messages: session.messages,
        tools,
        maxTokens: 1024,
        temperature: 0.7
      });

      // Add AI response to conversation
      const assistantMessage: AIMessage = {
        role: 'assistant',
        content: aiResponse.content
      };
      session.messages.push(assistantMessage);

      // Execute tool calls if present
      const formUpdates: ProcessMessageResponse['formUpdates'] = [];
      const validationErrors: ValidationError[] = [];

      if (aiResponse.toolCalls && aiResponse.toolCalls.length > 0) {
        for (const toolCall of aiResponse.toolCalls) {
          const executionResult = await this.toolExecutor.executeTool(
            toolCall,
            session.formData,
            session
          );

          // Record tool execution
          const toolRecord: ToolExecutionRecord = {
            id: `tool_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
            toolName: toolCall.name,
            arguments: toolCall.arguments,
            result: executionResult,
            executedAt: new Date(),
            confidence: aiResponse.confidence || 0.8
          };

          session.toolHistory.push(toolRecord);

          // Process successful tool results
          if (executionResult.success && executionResult.data) {
            Object.entries(executionResult.data).forEach(([field, newValue]) => {
              const oldValue = session.formData[field];
              session.formData[field] = newValue;
              
              formUpdates.push({
                fieldName: field,
                oldValue,
                newValue,
                confidence: aiResponse.confidence || 0.8
              });
            });
          }

          // Collect validation errors
          if (executionResult.validationErrors) {
            validationErrors.push(...executionResult.validationErrors);
          }
        }
      }

      // Update session metadata
      const responseTime = Date.now() - startTime;
      session.metadata.totalTokensUsed += aiResponse.tokensUsed || 0;
      session.metadata.averageResponseTime = this.updateAverageResponseTime(
        session.metadata.averageResponseTime,
        responseTime,
        session.messages.length
      );
      session.metadata.confidenceScore = aiResponse.confidence || 0.8;
      session.metadata.completionPercentage = this.calculateCompletionPercentage(session);
      session.updatedAt = new Date();

      // Save updated session
      await this.conversationStateStorage.saveSession(session);

      const response: ProcessMessageResponse = {
        success: true,
        conversationId: request.conversationId,
        aiResponse: {
          content: aiResponse.content,
          confidence: aiResponse.confidence || 0.8,
          responseTime,
          toolCalls: aiResponse.toolCalls
        },
        formUpdates: formUpdates.length > 0 ? formUpdates : undefined,
        validationResults: validationErrors.length > 0 ? validationErrors : undefined,
        nextSteps: this.generateNextSteps(session)
      };

      return response;

    } catch (error: any) {
      console.error('AI Orchestrator process message error:', error);
      
      return {
        success: false,
        conversationId: request.conversationId,
        aiResponse: {
          content: 'I apologize, but I encountered an error processing your message. Please try again.',
          confidence: 0,
          responseTime: Date.now() - startTime
        },
        error: {
          code: error.code || 'ORCHESTRATOR_ERROR',
          message: error.message || 'Unknown error occurred',
          details: error
        }
      };
    }
  }

  /**
   * Get conversation by ID
   */
  async getConversation(conversationId: string): Promise<ConversationSession | null> {
    // Try to get from memory first
    let session: ConversationSession | undefined = this.conversations.get(conversationId);
    
    if (!session) {
      // Load from persistent storage
      const loadedSession = await this.conversationStateStorage.loadSession(conversationId);
      if (loadedSession) {
        session = loadedSession;
        this.conversations.set(conversationId, session);
      }
    }

    return session || null;
  }

  /**
   * Get current form data for a conversation
   */
  async getFormData(conversationId: string): Promise<Record<string, any> | null> {
    const session = await this.getConversation(conversationId);
    return session ? session.formData : null;
  }

  /**
   * Get conversation history
   */
  async getConversationHistory(conversationId: string): Promise<AIMessage[] | null> {
    const session = await this.getConversation(conversationId);
    return session ? session.messages.filter(msg => msg.role !== 'system') : null;
  }

  /**
   * Generate system prompt based on form type
   */
  private generateSystemPrompt(formType: string): string {
    const basePrompt = `You are an AI assistant specialized in helping users fill out Canadian immigration forms. You are knowledgeable about IRCC requirements and can guide users through the form completion process.

Your role:
1. Help users understand what information is needed for their ${formType} application
2. Extract information from their responses and use appropriate tools to update form fields
3. Ask clarifying questions when information is unclear or incomplete
4. Provide guidance on IRCC requirements and documentation needed
5. Maintain a friendly, professional, and supportive tone throughout the conversation

Important guidelines:
- Always validate that extracted information makes sense before updating form fields
- If you're unsure about any information, ask for clarification rather than making assumptions
- Provide helpful context about why certain information is needed
- Suggest what documents might be needed to support the application
- Be patient and break down complex questions into simpler ones when needed

Current form type: ${formType}`;

    return basePrompt;
  }

  /**
   * Generate initial greeting message
   */
  private generateInitialGreeting(formType: string): string {
    const greetings = {
      'IMM5709': `Hello! I'm your AI assistant for the IMM 5709 (Application to Change Conditions, Extend My Stay or Remain in Canada as a Worker). I'll help you fill out this form step by step.

To get started, please tell me a bit about yourself - your name, current status in Canada, and what changes you'd like to make to your status. I'll guide you through each section and make sure we have all the required information.

What would you like to tell me first?`,
      
      'IMM1294': `Hello! I'm here to help you with the IMM 1294 (Application for a Study Permit Made Outside of Canada). I'll guide you through the application process and help gather all the necessary information.

Let's start with some basic information about yourself - your name, date of birth, and the educational program you're planning to pursue in Canada. 

What information would you like to share first?`,

      'default': `Hello! I'm your AI assistant for immigration form completion. I'll help you fill out your ${formType} application accurately and efficiently.

Please start by sharing some basic information about yourself, and I'll guide you through each section of the form. Don't worry if you don't have all the information right now - we can work through it step by step.

What would you like to tell me about yourself to get started?`
    };

    return greetings[formType as keyof typeof greetings] || greetings.default;
  }

  /**
   * Process attachments (placeholder for future implementation)
   */
  private async processAttachments(attachments: ProcessMessageRequest['attachments']): Promise<string | null> {
    // TODO: Implement document processing, OCR, etc.
    if (!attachments || attachments.length === 0) return null;

    const attachmentTypes = attachments.map(att => att.type).join(', ');
    const attachmentNames = attachments.map(att => att.filename).join(', ');
    
    return `${attachments.length} attachment(s) received: ${attachmentNames} (${attachmentTypes})`;
  }

  /**
   * Calculate completion percentage based on form data
   */
  private calculateCompletionPercentage(session: ConversationSession): number {
    const formType = session.formType;
    const formData = session.formData;
    
    // Define required fields for different form types
    const requiredFields = {
      'IMM5709': ['family_name', 'given_name', 'date_of_birth', 'current_occupation'],
      'IMM1294': ['family_name', 'given_name', 'date_of_birth', 'field_of_study'],
      'default': ['family_name', 'given_name', 'date_of_birth']
    };

    const fields = requiredFields[formType as keyof typeof requiredFields] || requiredFields.default;
    const completedFields = fields.filter(field => formData[field] && formData[field] !== '');
    
    return Math.round((completedFields.length / fields.length) * 100);
  }

  /**
   * Generate next steps suggestions
   */
  private generateNextSteps(session: ConversationSession): string[] {
    const completionPercentage = session.metadata.completionPercentage;
    const formType = session.formType;

    if (completionPercentage < 30) {
      return [
        'Continue providing basic personal information',
        'Share your current contact details',
        'Tell me about your current status in Canada'
      ];
    } else if (completionPercentage < 70) {
      return [
        'Provide education background information',
        'Share work experience details',
        'Upload supporting documents if available'
      ];
    } else {
      return [
        'Review all entered information for accuracy',
        'Prepare required supporting documents',
        'Ready to generate the completed form'
      ];
    }
  }

  /**
   * Update running average response time
   */
  private updateAverageResponseTime(currentAverage: number, newTime: number, messageCount: number): number {
    if (messageCount <= 1) return newTime;
    return ((currentAverage * (messageCount - 1)) + newTime) / messageCount;
  }

  /**
   * Close conversation and clean up
   */
  async closeConversation(conversationId: string): Promise<void> {
    const session = await this.getConversation(conversationId);
    if (session) {
      session.status = 'completed';
      session.updatedAt = new Date();
      await this.conversationStateStorage.saveSession(session);
      this.conversations.delete(conversationId);
    }
  }

  /**
   * Get conversation statistics
   */
  async getConversationStats(conversationId: string): Promise<ConversationSession['metadata'] | null> {
    const session = await this.getConversation(conversationId);
    return session ? session.metadata : null;
  }
}

/**
 * Conversation State Manager
 * Handles persistence of conversation sessions
 */
class ConversationStateManager {
  private sessions: Map<string, ConversationSession> = new Map();

  async saveSession(session: ConversationSession): Promise<void> {
    // In a real implementation, this would save to database/Redis
    this.sessions.set(session.id, { ...session });
    console.log(`Conversation session ${session.id} saved`);
  }

  async loadSession(conversationId: string): Promise<ConversationSession | null> {
    // In a real implementation, this would load from database/Redis
    const session = this.sessions.get(conversationId);
    return session ? { ...session } : null;
  }

  async deleteSession(conversationId: string): Promise<void> {
    this.sessions.delete(conversationId);
    console.log(`Conversation session ${conversationId} deleted`);
  }

  async getActiveSessions(): Promise<ConversationSession[]> {
    return Array.from(this.sessions.values()).filter(session => session.status === 'active');
  }
}

/**
 * Tool Execution Engine
 * Handles execution of AI tool calls using IRCCFormTools
 */
class ToolExecutionEngine {
  
  async executeTool(
    toolCall: AIToolCall,
    currentFormData: Record<string, any>,
    session: ConversationSession
  ): Promise<ToolExecutionResult> {
    try {
      console.log(`Executing tool: ${toolCall.name} with arguments:`, toolCall.arguments);

      let toolResult: ToolResult;

      switch (toolCall.name) {
        case 'update_personal_info':
          toolResult = await IRCCFormTools.update_personal_info(toolCall.arguments);
          break;
        
        case 'update_contact_info':
          toolResult = await IRCCFormTools.update_contact_info(toolCall.arguments);
          break;
        
        case 'update_education_info':
          toolResult = await IRCCFormTools.update_education_info(toolCall.arguments);
          break;
        
        case 'update_work_experience':
          toolResult = await IRCCFormTools.update_work_experience(toolCall.arguments);
          break;
        
        case 'request_clarification':
          toolResult = await IRCCFormTools.request_clarification(toolCall.arguments);
          break;
        
        default:
          return {
            success: false,
            error: {
              code: 'UNKNOWN_TOOL',
              message: `Unknown tool: ${toolCall.name}`
            }
          };
      }

      // Convert IRCCFormTools result to ToolExecutionResult
      return this.convertToolResult(toolResult);

    } catch (error: any) {
      console.error(`Tool execution error for ${toolCall.name}:`, error);
      return {
        success: false,
        error: {
          code: 'TOOL_EXECUTION_ERROR',
          message: error.message || 'Tool execution failed',
          details: error
        }
      };
    }
  }

  /**
   * Convert IRCCFormTools ToolResult to ToolExecutionResult
   */
  private convertToolResult(toolResult: ToolResult): ToolExecutionResult {
    const result: ToolExecutionResult = {
      success: toolResult.success,
      data: toolResult.updated_fields
    };

    if (!toolResult.success) {
      result.error = {
        code: 'TOOL_EXECUTION_FAILED',
        message: toolResult.message
      };
    }

    if (toolResult.clarification_requests && toolResult.clarification_requests.length > 0) {
      result.validationErrors = toolResult.clarification_requests.map(cr => ({
        field: cr.field_name,
        message: cr.question,
        code: cr.required ? 'REQUIRED_FIELD' : 'CLARIFICATION_NEEDED',
        severity: cr.required ? 'error' : 'warning' as 'error' | 'warning' | 'info'
      }));
    }

    return result;
  }

}

// Export singleton instance
export const aiOrchestrator = new AIOrchestrator();