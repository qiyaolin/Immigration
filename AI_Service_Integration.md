# AI服务集成接口设计

## 1. 核心API接口设计

### 1.1 主后端 ↔ AI服务 接口

```typescript
// 主后端AI编排服务
class AIOrchestrator {
  private aiServiceClient: AIServiceClient;
  private conversationManager: ConversationManager;
  private toolRegistry: ToolRegistry;

  async processUserMessage(request: UserMessageRequest): Promise<AIProcessResult> {
    // 1. 加载对话上下文
    const conversation = await this.conversationManager.getOrCreateConversation(
      request.caseId,
      request.formType
    );

    // 2. 构建AI请求
    const aiRequest: AIServiceRequest = {
      conversationId: conversation.id,
      message: request.message,
      context: this.buildConversationContext(conversation),
      tools: await this.toolRegistry.getToolsForForm(request.formType),
      attachments: request.attachments
    };

    // 3. 调用AI服务
    const aiResponse = await this.aiServiceClient.chat(aiRequest);

    // 4. 执行工具调用
    const toolResults = await this.executeToolCalls(aiResponse.toolCalls, conversation);

    // 5. 更新对话状态
    await this.conversationManager.updateConversation(conversation.id, toolResults);

    // 6. 生成用户回复
    const userReply = await this.generateUserReply(aiResponse, toolResults);

    return {
      message: userReply,
      updatedFields: toolResults.updatedFields,
      nextQuestions: aiResponse.nextSuggestions,
      confidence: aiResponse.confidence,
      conversationState: conversation
    };
  }
}
```

### 1.2 AI服务接口规范

```typescript
// AI服务HTTP接口
interface AIServiceAPI {
  // 主对话接口
  'POST /api/v1/chat': {
    request: AIServiceRequest;
    response: AIServiceResponse;
  };

  // 批量处理接口
  'POST /api/v1/batch-process': {
    request: BatchProcessRequest;
    response: BatchProcessResponse;
  };

  // 文档处理接口
  'POST /api/v1/process-document': {
    request: DocumentProcessRequest;
    response: DocumentProcessResponse;
  };

  // 健康检查
  'GET /api/v1/health': HealthResponse;

  // 模型状态
  'GET /api/v1/model-status': ModelStatusResponse;
}

// 核心请求响应类型
interface AIServiceRequest {
  conversationId: string;
  message: string;
  context: ConversationContext;
  tools: FormTool[];
  modelConfig?: ModelConfig;
  attachments?: FileAttachment[];
}

interface AIServiceResponse {
  toolCalls: ToolCall[];
  message: string;
  confidence: number;
  reasoning?: string; // DeepSeek-R1推理过程
  nextSuggestions?: string[];
  processingTime: number;
  modelUsage: {
    inputTokens: number;
    outputTokens: number;
  };
}
```

## 2. 详细工作流程实现

### 2.1 完整数据流实现

```typescript
// Step 1: 前端 -> 主后端
interface ChatMessageRequest {
  caseId: string;
  formType: string;
  message: string;
  attachments?: FileAttachment[];
}

// Step 2: 主后端处理逻辑
@Controller('/api/v1/chat')
class ChatController {
  @Post('/send')
  async sendMessage(@Body() request: ChatMessageRequest): Promise<ChatMessageResponse> {
    try {
      // 1. 验证用户权限
      await this.authService.validateCaseAccess(request.caseId, request.userId);

      // 2. 处理消息
      const result = await this.aiOrchestrator.processUserMessage(request);

      // 3. 记录交互日志
      await this.auditService.logChatInteraction({
        caseId: request.caseId,
        userMessage: request.message,
        aiResponse: result.message,
        toolCalls: result.toolCalls,
        confidence: result.confidence
      });

      // 4. 返回响应
      return {
        success: true,
        message: result.message,
        updatedFields: result.updatedFields,
        nextQuestions: result.nextQuestions,
        conversationState: {
          completionRate: this.calculateCompletionRate(result.conversationState),
          missingFields: result.conversationState.missingFields,
          currentStep: result.conversationState.currentStep
        }
      };

    } catch (error) {
      this.logger.error('Chat processing failed', error);
      
      // 降级处理
      return await this.handleChatError(error, request);
    }
  }
}
```

### 2.2 工具调用执行引擎

```typescript
class ToolExecutionEngine {
  private toolHandlers: Map<string, ToolHandler>;

  constructor() {
    this.registerToolHandlers();
  }

  private registerToolHandlers(): void {
    this.toolHandlers.set('update_personal_info', new PersonalInfoHandler());
    this.toolHandlers.set('update_contact_info', new ContactInfoHandler());
    this.toolHandlers.set('update_education_info', new EducationInfoHandler());
    this.toolHandlers.set('update_work_experience', new WorkExperienceHandler());
    this.toolHandlers.set('request_clarification', new ClarificationHandler());
  }

  async executeToolCalls(
    toolCalls: ToolCall[],
    conversation: ConversationState
  ): Promise<ToolExecutionResult[]> {
    const results: ToolExecutionResult[] = [];

    for (const toolCall of toolCalls) {
      try {
        const handler = this.toolHandlers.get(toolCall.name);
        if (!handler) {
          throw new Error(`Unknown tool: ${toolCall.name}`);
        }

        // 验证工具参数
        const validationResult = await handler.validateArguments(toolCall.arguments);
        if (!validationResult.isValid) {
          results.push({
            toolName: toolCall.name,
            success: false,
            error: validationResult.errors.join(', '),
            data: null
          });
          continue;
        }

        // 执行工具
        const executionResult = await handler.execute(toolCall.arguments, conversation);
        
        results.push({
          toolName: toolCall.name,
          success: true,
          error: null,
          data: executionResult.data,
          affectedFields: executionResult.affectedFields
        });

      } catch (error) {
        this.logger.error(`Tool execution failed: ${toolCall.name}`, error);
        results.push({
          toolName: toolCall.name,
          success: false,
          error: error.message,
          data: null
        });
      }
    }

    return results;
  }
}

// 具体工具处理器实现
class PersonalInfoHandler implements ToolHandler {
  async validateArguments(args: any): Promise<ValidationResult> {
    const schema = {
      family_name: { type: 'string', required: false, maxLength: 50 },
      given_name: { type: 'string', required: false, maxLength: 50 },
      date_of_birth: { type: 'string', format: 'date', required: false },
      country_of_birth: { type: 'string', required: false },
      citizenship: { type: 'string', required: false }
    };

    return this.validator.validate(args, schema);
  }

  async execute(args: any, conversation: ConversationState): Promise<ToolExecutionResult> {
    // 1. 数据清洗和标准化
    const cleanedData = this.sanitizePersonalInfo(args);

    // 2. 更新表格数据
    const formId = conversation.formId;
    await this.formService.updateFormData(formId, 'personal_info', cleanedData);

    // 3. 记录变更历史
    await this.changeHistoryService.recordChange({
      formId,
      section: 'personal_info',
      changes: cleanedData,
      source: 'ai_assistant',
      timestamp: new Date()
    });

    return {
      data: cleanedData,
      affectedFields: Object.keys(cleanedData),
      message: `已更新个人信息：${this.formatUpdateSummary(cleanedData)}`
    };
  }

  private sanitizePersonalInfo(data: any): PersonalInfo {
    return {
      family_name: data.family_name?.trim().toUpperCase(),
      given_name: data.given_name?.trim(),
      date_of_birth: this.formatDate(data.date_of_birth),
      country_of_birth: this.standardizeCountryName(data.country_of_birth),
      citizenship: this.standardizeCitizenship(data.citizenship)
    };
  }
}
```

## 3. 对话上下文管理

### 3.1 智能对话状态管理

```typescript
class ConversationManager {
  async getOrCreateConversation(
    caseId: string,
    formType: string
  ): Promise<ConversationState> {
    // 1. 尝试加载现有对话
    let conversation = await this.loadExistingConversation(caseId, formType);

    if (!conversation) {
      // 2. 创建新对话
      conversation = await this.createNewConversation(caseId, formType);
    }

    // 3. 检查是否需要上下文刷新
    if (this.shouldRefreshContext(conversation)) {
      conversation = await this.refreshConversationContext(conversation);
    }

    return conversation;
  }

  private async createNewConversation(
    caseId: string,
    formType: string
  ): Promise<ConversationState> {
    // 1. 加载表格模板
    const formTemplate = await this.formTemplateService.getTemplate(formType);

    // 2. 加载已有数据
    const existingData = await this.formService.getFormData(caseId) || {};

    // 3. 分析缺失字段
    const missingFields = this.analyzeMissingFields(formTemplate, existingData);

    // 4. 创建对话状态
    const conversation: ConversationState = {
      id: generateId(),
      caseId,
      formType,
      formTemplate,
      collectedData: existingData,
      missingFields,
      currentStep: this.determineInitialStep(formTemplate, existingData),
      createdAt: new Date(),
      updatedAt: new Date(),
      messageHistory: [],
      userPreferences: await this.getUserPreferences(caseId)
    };

    // 5. 保存对话状态
    await this.saveConversationState(conversation);

    return conversation;
  }

  async updateConversation(
    conversationId: string,
    toolResults: ToolExecutionResult[]
  ): Promise<ConversationState> {
    const conversation = await this.getConversationState(conversationId);

    // 1. 合并工具执行结果
    for (const result of toolResults) {
      if (result.success && result.data) {
        Object.assign(conversation.collectedData, result.data);
      }
    }

    // 2. 重新分析缺失字段
    conversation.missingFields = this.analyzeMissingFields(
      conversation.formTemplate,
      conversation.collectedData
    );

    // 3. 更新当前步骤
    conversation.currentStep = this.determineNextStep(conversation);

    // 4. 计算完成度
    conversation.completionRate = this.calculateCompletionRate(conversation);

    // 5. 保存更新
    conversation.updatedAt = new Date();
    await this.saveConversationState(conversation);

    return conversation;
  }

  private determineNextStep(conversation: ConversationState): FormStep {
    const { formTemplate, collectedData, missingFields } = conversation;

    // 基于表格类型和当前数据确定下一步
    const stepPriority = {
      'personal_info': 1,
      'contact_info': 2,
      'education_info': 3,
      'work_experience': 4,
      'immigration_history': 5,
      'family_info': 6,
      'final_review': 7
    };

    // 找到下一个需要填写的步骤
    for (const step of formTemplate.steps) {
      const stepFields = step.requiredFields.concat(step.optionalFields);
      const hasIncompleteFields = stepFields.some(field => 
        missingFields.includes(field) || !collectedData[field]
      );

      if (hasIncompleteFields) {
        return step;
      }
    }

    // 所有必填信息已完成，返回最终审核步骤
    return formTemplate.steps.find(s => s.stepId === 'final_review') || 
           formTemplate.steps[formTemplate.steps.length - 1];
  }
}
```

### 3.2 智能问题生成器

```typescript
class IntelligentQuestionGenerator {
  async generateContextualQuestions(
    conversation: ConversationState
  ): Promise<string[]> {
    const { currentStep, collectedData, missingFields, formType } = conversation;

    // 1. 分析当前步骤的字段优先级
    const fieldPriority = this.calculateFieldPriority(currentStep, collectedData);

    // 2. 生成智能问题
    const questions = [];

    for (const field of fieldPriority.slice(0, 3)) { // 最多3个问题
      const question = await this.generateFieldQuestion(
        field, 
        collectedData, 
        formType
      );
      questions.push(question);
    }

    return questions;
  }

  private async generateFieldQuestion(
    field: string,
    existingData: any,
    formType: string
  ): Promise<string> {
    // 根据字段类型和上下文生成智能问题
    const questionStrategies = {
      // 个人信息相关
      'middle_name': () => this.generateMiddleNameQuestion(existingData),
      'current_address': () => this.generateAddressQuestion(existingData),
      'phone_number': () => this.generatePhoneQuestion(existingData),
      
      // 教育信息相关
      'highest_education': () => this.generateEducationQuestion(existingData),
      'institution_name': () => this.generateInstitutionQuestion(existingData),
      
      // 工作经历相关
      'current_job_title': () => this.generateJobTitleQuestion(existingData),
      'employer_name': () => this.generateEmployerQuestion(existingData),
      
      // 默认问题生成
      'default': () => this.generateGenericQuestion(field)
    };

    const strategy = questionStrategies[field] || questionStrategies['default'];
    return strategy();
  }

  private generateAddressQuestion(existingData: any): string {
    if (existingData.country_of_birth && existingData.country_of_birth !== 'Canada') {
      return `您现在还住在${existingData.country_of_birth}吗？请提供您的当前居住地址（包括街道、城市、省份、邮编）`;
    }
    
    return '请提供您的当前居住地址，包括详细的街道地址、城市、省份和邮编';
  }

  private generateEducationQuestion(existingData: any): string {
    if (existingData.date_of_birth) {
      const age = new Date().getFullYear() - new Date(existingData.date_of_birth).getFullYear();
      if (age < 25) {
        return '请告诉我您的最高学历，比如高中、大专、本科或研究生学历';
      }
    }
    
    return '请提供您的最高教育程度，包括学历层次和专业领域';
  }
}
```

## 4. 错误处理和降级机制

### 4.1 分层错误处理

```typescript
class AIServiceErrorHandler {
  async handleAIServiceError(
    error: Error,
    request: AIServiceRequest
  ): Promise<AIServiceResponse> {
    // 分析错误类型
    const errorType = this.classifyError(error);

    switch (errorType) {
      case 'MODEL_UNAVAILABLE':
        return await this.handleModelUnavailable(request);
      
      case 'TIMEOUT':
        return await this.handleTimeout(request);
      
      case 'RATE_LIMIT':
        return await this.handleRateLimit(request);
      
      case 'PARSING_ERROR':
        return await this.handleParsingError(request);
      
      default:
        return await this.handleGenericError(error, request);
    }
  }

  private async handleModelUnavailable(
    request: AIServiceRequest
  ): Promise<AIServiceResponse> {
    // 1. 尝试备用模型
    try {
      return await this.backupAIService.processRequest(request);
    } catch (backupError) {
      // 2. 降级到规则引擎
      return await this.ruleBasedFallback(request);
    }
  }

  private async ruleBasedFallback(
    request: AIServiceRequest
  ): Promise<AIServiceResponse> {
    const ruleEngine = new RuleBasedExtractor();
    
    // 使用正则表达式和预定义规则提取信息
    const extractionResult = ruleEngine.extractInfo(request.message);

    if (extractionResult.confidence > 0.6) {
      return {
        toolCalls: [{
          name: extractionResult.toolName,
          arguments: extractionResult.arguments
        }],
        message: `我记录了以下信息：${this.formatExtraction(extractionResult)}。请确认是否正确？`,
        confidence: extractionResult.confidence * 0.8, // 降级系数
        nextSuggestions: [],
        processingTime: 100,
        modelUsage: { inputTokens: 0, outputTokens: 0 }
      };
    }

    // 完全失败时的处理
    return {
      toolCalls: [],
      message: '抱歉，我暂时无法理解您的输入。您可以尝试重新描述，或选择手动填写表格。',
      confidence: 0.1,
      nextSuggestions: [
        '请明确指出您要更新哪些信息',
        '尝试分步骤提供信息，比如先说姓名',
        '点击"手动填写"按钮直接编辑表格'
      ],
      processingTime: 50,
      modelUsage: { inputTokens: 0, outputTokens: 0 }
    };
  }
}

class RuleBasedExtractor {
  private patterns: Map<string, RegExp[]>;

  constructor() {
    this.initializePatterns();
  }

  private initializePatterns(): void {
    this.patterns.set('personal_info', [
      /我叫(.+?)[，,。]/, // 姓名提取
      /名字是(.+?)/, 
      /(\d{4})年(\d{1,2})月(\d{1,2})日?出生/, // 出生日期
      /生日[是在]?(\d{4}-\d{1,2}-\d{1,2})/,
    ]);

    this.patterns.set('contact_info', [
      /电话[号码]?[是:]?(\d{10,15})/, // 电话号码
      /手机[号码]?[是:]?(\d{10,15})/,
      /邮箱[地址]?[是:]?([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/, // 邮箱
      /住[在在址]?[是:]?(.+?)$/m, // 地址
    ]);
  }

  extractInfo(message: string): ExtractionResult {
    const results: ExtractionCandidate[] = [];

    // 遍历所有模式进行匹配
    for (const [category, patterns] of this.patterns) {
      for (const pattern of patterns) {
        const match = message.match(pattern);
        if (match) {
          const extraction = this.processMatch(category, pattern, match);
          if (extraction) {
            results.push(extraction);
          }
        }
      }
    }

    // 选择最佳匹配结果
    return this.selectBestExtraction(results);
  }

  private processMatch(
    category: string,
    pattern: RegExp,
    match: RegExpMatchArray
  ): ExtractionCandidate | null {
    switch (category) {
      case 'personal_info':
        return this.processPersonalInfoMatch(pattern, match);
      case 'contact_info':
        return this.processContactInfoMatch(pattern, match);
      default:
        return null;
    }
  }

  private processPersonalInfoMatch(
    pattern: RegExp,
    match: RegExpMatchArray
  ): ExtractionCandidate {
    if (pattern.source.includes('我叫') || pattern.source.includes('名字是')) {
      const fullName = match[1].trim();
      const nameParts = this.parseChineseName(fullName);
      
      return {
        toolName: 'update_personal_info',
        arguments: nameParts,
        confidence: 0.8,
        category: 'personal_info'
      };
    }
    
    if (pattern.source.includes('出生')) {
      const year = match[1];
      const month = match[2].padStart(2, '0');
      const day = match[3].padStart(2, '0');
      
      return {
        toolName: 'update_personal_info',
        arguments: {
          date_of_birth: `${year}-${month}-${day}`
        },
        confidence: 0.9,
        category: 'personal_info'
      };
    }

    return null;
  }
}
```

## 5. 性能优化和缓存策略

### 5.1 多级缓存系统

```typescript
class AIResponseCache {
  private redis: Redis;
  private localCache: LRUCache<string, any>;

  constructor() {
    this.localCache = new LRUCache<string, any>({
      max: 1000,
      ttl: 300000 // 5分钟
    });
  }

  async getCachedResponse(
    messageHash: string,
    contextHash: string
  ): Promise<AIServiceResponse | null> {
    // 1. 检查本地缓存
    const localKey = `${messageHash}:${contextHash}`;
    const localCached = this.localCache.get(localKey);
    if (localCached) {
      return localCached;
    }

    // 2. 检查Redis缓存
    const redisKey = `ai_response:${messageHash}:${contextHash}`;
    const redisCached = await this.redis.get(redisKey);
    if (redisCached) {
      const parsed = JSON.parse(redisCached);
      this.localCache.set(localKey, parsed);
      return parsed;
    }

    return null;
  }

  async cacheResponse(
    messageHash: string,
    contextHash: string,
    response: AIServiceResponse
  ): Promise<void> {
    const key = `${messageHash}:${contextHash}`;
    
    // 本地缓存
    this.localCache.set(key, response);
    
    // Redis缓存 (较长时间)
    await this.redis.setex(
      `ai_response:${key}`,
      3600, // 1小时
      JSON.stringify(response)
    );
  }

  generateMessageHash(message: string): string {
    // 标准化消息后生成哈希
    const normalized = this.normalizeMessage(message);
    return crypto.createHash('md5').update(normalized).digest('hex');
  }

  private normalizeMessage(message: string): string {
    return message
      .toLowerCase()
      .replace(/[^\w\s\u4e00-\u9fa5]/g, '') // 保留中英文和数字
      .replace(/\s+/g, ' ')
      .trim();
  }
}
```

### 5.2 请求批处理优化

```typescript
class AIRequestBatcher {
  private batchQueue: AIServiceRequest[] = [];
  private batchTimeout: NodeJS.Timeout | null = null;
  private readonly BATCH_SIZE = 5;
  private readonly BATCH_TIMEOUT = 100; // 100ms

  async processBatchedRequest(request: AIServiceRequest): Promise<AIServiceResponse> {
    return new Promise((resolve, reject) => {
      // 添加到批处理队列
      request._resolve = resolve;
      request._reject = reject;
      this.batchQueue.push(request);

      // 检查是否需要立即处理
      if (this.batchQueue.length >= this.BATCH_SIZE) {
        this.processBatch();
      } else if (!this.batchTimeout) {
        // 设置超时处理
        this.batchTimeout = setTimeout(() => {
          this.processBatch();
        }, this.BATCH_TIMEOUT);
      }
    });
  }

  private async processBatch(): Promise<void> {
    if (this.batchQueue.length === 0) return;

    // 清除超时
    if (this.batchTimeout) {
      clearTimeout(this.batchTimeout);
      this.batchTimeout = null;
    }

    // 获取当前批次
    const currentBatch = this.batchQueue.splice(0, this.BATCH_SIZE);

    try {
      // 批量调用AI服务
      const batchRequest: BatchProcessRequest = {
        requests: currentBatch.map(req => ({
          conversationId: req.conversationId,
          message: req.message,
          context: req.context,
          tools: req.tools
        }))
      };

      const batchResponse = await this.aiServiceClient.batchProcess(batchRequest);

      // 分发响应
      batchResponse.responses.forEach((response, index) => {
        const request = currentBatch[index];
        if (response.success) {
          request._resolve(response.data);
        } else {
          request._reject(new Error(response.error));
        }
      });

    } catch (error) {
      // 批处理失败，回退到单独处理
      await this.fallbackToIndividualProcessing(currentBatch, error);
    }
  }

  private async fallbackToIndividualProcessing(
    batch: AIServiceRequest[],
    batchError: Error
  ): Promise<void> {
    for (const request of batch) {
      try {
        const response = await this.aiServiceClient.chat(request);
        request._resolve(response);
      } catch (error) {
        request._reject(error);
      }
    }
  }
}
```

## 6. 监控和日志系统

### 6.1 详细的性能监控

```typescript
class AIServiceMonitoring {
  private metricsCollector: MetricsCollector;

  async recordInteraction(interaction: AIInteractionMetrics): Promise<void> {
    // 记录响应时间
    this.metricsCollector.recordHistogram('ai_response_time', interaction.responseTime, {
      model: interaction.modelName,
      form_type: interaction.formType
    });

    // 记录置信度分布
    this.metricsCollector.recordGauge('ai_confidence', interaction.confidence, {
      conversation_id: interaction.conversationId
    });

    // 记录工具使用情况
    interaction.toolCalls.forEach(tool => {
      this.metricsCollector.recordCounter('ai_tool_usage', 1, {
        tool_name: tool.name,
        success: tool.success.toString()
      });
    });

    // 记录token使用
    this.metricsCollector.recordCounter('ai_token_usage', 
      interaction.inputTokens + interaction.outputTokens, {
        type: 'total',
        model: interaction.modelName
      });
  }

  async generatePerformanceReport(timeRange: TimeRange): Promise<PerformanceReport> {
    const [
      responseTimeStats,
      confidenceStats, 
      toolUsageStats,
      errorRateStats
    ] = await Promise.all([
      this.getResponseTimeStats(timeRange),
      this.getConfidenceStats(timeRange),
      this.getToolUsageStats(timeRange),
      this.getErrorRateStats(timeRange)
    ]);

    return {
      timeRange,
      responseTime: {
        average: responseTimeStats.avg,
        p50: responseTimeStats.p50,
        p95: responseTimeStats.p95,
        p99: responseTimeStats.p99
      },
      confidence: {
        average: confidenceStats.avg,
        distribution: confidenceStats.distribution
      },
      toolUsage: toolUsageStats,
      errorRate: errorRateStats,
      generatedAt: new Date()
    };
  }
}
```

这个详细的AI集成方案提供了完整的架构设计，包括：

✅ **完整的API接口设计** - 规范化的请求响应格式  
✅ **智能对话管理** - 上下文感知的多轮对话  
✅ **工具执行引擎** - 结构化的表格操作  
✅ **分层错误处理** - 多重降级机制保证稳定性  
✅ **性能优化策略** - 缓存和批处理提升效率  
✅ **完善监控体系** - 全方位的性能和质量监控  

这个方案能够实现您设想的智能表格填写体验，同时保证系统的稳定性和可维护性。