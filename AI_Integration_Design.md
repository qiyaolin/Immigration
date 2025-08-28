# Phase 4 AI辅助集成方案 - 技术设计文档

## 架构概览

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   前端Chat UI   │ ── │   主后端服务     │ ── │   AI服务节点     │
└─────────────────┘    └─────────────────┘    └─────────────────┘
                                │                        │
                                │                        │
                            ┌─────────────────┐    ┌─────────────────┐
                            │   PostgreSQL    │    │ Ollama+DeepSeek │
                            │   + Redis       │    │ (GPU服务器)      │
                            └─────────────────┘    └─────────────────┘
```

## 1. 系统架构设计

### 1.1 服务分层架构
```typescript
// 主后端服务层
interface MainBackendService {
  chatController: ChatController;        // 处理用户对话
  formService: FormService;             // 表格数据管理
  aiOrchestrator: AIOrchestrator;       // AI服务编排
  toolRegistry: ToolRegistry;           // 工具注册与管理
}

// AI服务节点
interface AIServiceNode {
  modelService: ModelService;           // Ollama模型管理
  promptEngine: PromptEngine;           // 提示词工程
  toolProcessor: ToolProcessor;         // 工具调用处理
  conversationManager: ConversationManager; // 对话状态管理
}
```

### 1.2 数据流架构优化
```typescript
// 完整的数据流定义
interface ConversationFlow {
  // 1. 用户输入处理
  userInput: {
    message: string;
    attachments?: FileAttachment[];
    contextId: string;
  }
  
  // 2. 对话上下文
  conversationContext: {
    formId: string;
    currentStep: string;
    collectedData: Record<string, any>;
    missingFields: string[];
    validationErrors: ValidationError[];
  }
  
  // 3. AI工具定义
  availableTools: FormTool[];
  
  // 4. AI响应
  aiResponse: {
    toolCalls?: ToolCall[];
    message: string;
    nextQuestions?: string[];
    confidence: number;
  }
}
```

## 2. AI服务集成设计

### 2.1 AI服务接口设计
```typescript
// AI服务HTTP接口
interface AIServiceAPI {
  // 主要对话接口
  POST /ai/chat: {
    request: ChatRequest;
    response: ChatResponse;
  }
  
  // 模型状态检查
  GET /ai/health: ModelHealthResponse;
  
  // 批量处理接口
  POST /ai/batch: BatchProcessRequest;
}

interface ChatRequest {
  conversationId: string;
  message: string;
  context: ConversationContext;
  tools: FormTool[];
  modelConfig?: ModelConfig;
}

interface ChatResponse {
  toolCalls: ToolCall[];
  message: string;
  confidence: number;
  reasoning?: string; // DeepSeek-R1的推理过程
  nextSuggestions?: string[];
}
```

### 2.2 工具系统设计
```typescript
// 表格工具定义
interface FormTool {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, FieldSchema>;
    required: string[];
  };
  examples: ToolExample[];
}

// 核心表格工具集
const IRCC_FORM_TOOLS: FormTool[] = [
  {
    name: "update_personal_info",
    description: "更新个人基本信息（姓名、生日、国籍等）",
    parameters: {
      type: "object",
      properties: {
        family_name: { type: "string", description: "姓氏" },
        given_name: { type: "string", description: "名字" },
        date_of_birth: { type: "string", format: "date", description: "出生日期 YYYY-MM-DD" },
        country_of_birth: { type: "string", description: "出生国家" },
        citizenship: { type: "string", description: "国籍" }
      },
      required: ["family_name", "given_name"]
    },
    examples: [
      {
        input: "我叫王伟，1998年5月20日出生",
        output: {
          family_name: "王",
          given_name: "伟", 
          date_of_birth: "1998-05-20"
        }
      }
    ]
  },
  
  {
    name: "update_contact_info",
    description: "更新联系信息（地址、电话、邮箱等）",
    parameters: {
      type: "object",
      properties: {
        current_address: { type: "string", description: "当前居住地址" },
        phone_number: { type: "string", description: "电话号码" },
        email: { type: "string", format: "email", description: "邮箱地址" }
      }
    }
  },
  
  {
    name: "update_education_info",
    description: "更新教育背景信息",
    parameters: {
      type: "object",
      properties: {
        highest_education: { type: "string", description: "最高学历" },
        institution_name: { type: "string", description: "学校名称" },
        graduation_date: { type: "string", format: "date", description: "毕业日期" },
        field_of_study: { type: "string", description: "专业领域" }
      }
    }
  },
  
  {
    name: "update_work_experience", 
    description: "更新工作经历信息",
    parameters: {
      type: "object",
      properties: {
        current_job_title: { type: "string", description: "当前职位" },
        employer_name: { type: "string", description: "雇主名称" },
        work_start_date: { type: "string", format: "date", description: "工作开始日期" },
        work_location: { type: "string", description: "工作地点" }
      }
    }
  },
  
  {
    name: "request_clarification",
    description: "当信息不清晰时请求用户澄清",
    parameters: {
      type: "object", 
      properties: {
        field_name: { type: "string", description: "需要澄清的字段" },
        question: { type: "string", description: "具体的澄清问题" },
        suggestions: { type: "array", items: { type: "string" }, description: "可能的选项" }
      }
    }
  }
];
```

### 2.3 提示词工程设计
```typescript
class PromptEngine {
  buildSystemPrompt(formType: string, currentData: any): string {
    return `你是一个专业的加拿大移民表格填写助手。

当前任务：帮助用户填写 ${formType} 表格

已收集信息：
${JSON.stringify(currentData, null, 2)}

工作原则：
1. 友好、专业地与用户交流
2. 一次只询问相关联的信息，避免信息过载
3. 对模糊信息主动要求澄清
4. 确保数据格式符合IRCC官方要求
5. 在收集敏感信息前说明用途

可用工具：
${this.formatToolsForPrompt()}

请根据用户输入选择合适的工具调用，并生成友好的确认回复。`;
  }

  buildUserPrompt(message: string, context: ConversationContext): string {
    return `用户说："${message}"

当前进度：已填写 ${Object.keys(context.collectedData).length} 个字段
还需要：${context.missingFields.join(', ')}

请分析用户输入并：
1. 提取可用信息调用相应工具
2. 生成确认性回复
3. 询问下一个相关信息`;
  }
}
```

## 3. 对话管理系统

### 3.1 对话状态管理
```typescript
interface ConversationState {
  id: string;
  formId: string;
  formType: string;
  currentStep: FormStep;
  collectedData: Record<string, any>;
  validationErrors: ValidationError[];
  userPreferences: UserPreferences;
  createdAt: Date;
  updatedAt: Date;
}

interface FormStep {
  stepId: string;
  stepName: string;
  requiredFields: string[];
  optionalFields: string[];
  nextSteps: string[];
  completionRate: number;
}

class ConversationManager {
  async initializeConversation(caseId: string, formType: string): Promise<ConversationState> {
    // 初始化对话状态
    const existingData = await this.loadExistingFormData(caseId);
    const formTemplate = await this.getFormTemplate(formType);
    
    return {
      id: generateId(),
      formId: caseId,
      formType,
      currentStep: formTemplate.steps[0],
      collectedData: existingData,
      validationErrors: [],
      userPreferences: await this.getUserPreferences(caseId),
      createdAt: new Date(),
      updatedAt: new Date()
    };
  }

  async updateConversationState(
    conversationId: string, 
    toolResult: ToolResult
  ): Promise<ConversationState> {
    // 更新对话状态逻辑
    const state = await this.getConversationState(conversationId);
    
    // 合并新数据
    Object.assign(state.collectedData, toolResult.data);
    
    // 验证数据
    const validationResult = await this.validateFormData(state.collectedData, state.formType);
    state.validationErrors = validationResult.errors;
    
    // 计算下一步
    state.currentStep = await this.determineNextStep(state);
    
    await this.saveConversationState(state);
    return state;
  }
}
```

### 3.2 智能问题生成
```typescript
class QuestionGenerator {
  async generateNextQuestions(
    conversationState: ConversationState
  ): Promise<string[]> {
    const { formType, collectedData, currentStep } = conversationState;
    
    // 分析缺失字段
    const missingFields = this.getMissingRequiredFields(currentStep, collectedData);
    
    // 根据已有信息智能生成问题
    const questions = [];
    
    for (const field of missingFields) {
      const question = await this.generateFieldQuestion(field, collectedData, formType);
      questions.push(question);
    }
    
    return this.prioritizeQuestions(questions, conversationState);
  }

  private async generateFieldQuestion(
    field: string, 
    existingData: any, 
    formType: string
  ): Promise<string> {
    // 基于上下文生成智能问题
    const questionTemplates = {
      'current_address': {
        simple: '请提供您的当前居住地址',
        contextual: existingData.country_of_birth ? 
          `您现在还住在${existingData.country_of_birth}吗？如果不是，请提供当前地址` :
          '请提供您的当前居住地址'
      },
      'phone_number': {
        simple: '请提供您的联系电话',
        contextual: '请提供一个可以联系到您的电话号码（建议包含国家代码）'
      }
    };
    
    return questionTemplates[field]?.contextual || questionTemplates[field]?.simple || 
           `请提供 ${field} 信息`;
  }
}
```

## 4. 多模态处理能力

### 4.1 文档识别集成
```typescript
interface DocumentProcessor {
  // 证件识别
  processIdentityDocument(file: Buffer, docType: string): Promise<ExtractedInfo>;
  
  // 学历证书识别
  processEducationDocument(file: Buffer): Promise<EducationInfo>;
  
  // 工作证明识别
  processEmploymentDocument(file: Buffer): Promise<EmploymentInfo>;
}

class AIDocumentService {
  async processUploadedDocument(
    conversationId: string,
    file: Buffer,
    filename: string
  ): Promise<DocumentProcessResult> {
    // 1. 文档类型识别
    const docType = await this.detectDocumentType(file, filename);
    
    // 2. OCR + 信息提取
    const extractedInfo = await this.extractInformation(file, docType);
    
    // 3. 数据验证与结构化
    const validatedData = await this.validateExtractedData(extractedInfo, docType);
    
    // 4. 与AI对话集成
    const chatMessage = this.generateDocumentConfirmationMessage(validatedData);
    
    return {
      documentType: docType,
      extractedData: validatedData,
      confidence: extractedInfo.confidence,
      confirmationMessage: chatMessage
    };
  }
}
```

### 4.2 智能验证与确认
```typescript
class DataValidationService {
  async validateWithAI(
    fieldName: string, 
    value: any, 
    context: ConversationContext
  ): Promise<ValidationResult> {
    // 使用AI进行智能验证
    const prompt = `
    验证字段 ${fieldName} 的值："${value}"
    
    上下文：${JSON.stringify(context.collectedData)}
    
    请检查：
    1. 格式是否正确
    2. 是否与其他信息一致
    3. 是否符合IRCC要求
    4. 是否需要澄清
    `;
    
    const aiResponse = await this.aiService.validate(prompt);
    
    return {
      isValid: aiResponse.isValid,
      errors: aiResponse.errors,
      suggestions: aiResponse.suggestions,
      confidence: aiResponse.confidence
    };
  }

  async crossFieldValidation(
    formData: Record<string, any>
  ): Promise<CrossValidationResult> {
    // 跨字段逻辑验证
    const validationRules = [
      this.validateDateConsistency,
      this.validateAddressConsistency,
      this.validateEmploymentConsistency
    ];
    
    const results = await Promise.all(
      validationRules.map(rule => rule(formData))
    );
    
    return this.combineValidationResults(results);
  }
}
```

## 5. 容错与降级机制

### 5.1 AI服务容错设计
```typescript
class AIServiceFallback {
  private fallbackMethods = [
    'primaryAIService',    // DeepSeek主服务
    'backupAIService',     // 备用AI服务
    'ruleBasedFallback',   // 规则引擎降级
    'manualProcessing'     // 人工处理
  ];

  async processWithFallback(request: ChatRequest): Promise<ChatResponse> {
    let lastError: Error;
    
    for (const method of this.fallbackMethods) {
      try {
        return await this[method](request);
      } catch (error) {
        lastError = error;
        this.logFallback(method, error);
        
        // 根据错误类型决定是否继续尝试
        if (this.isFatalError(error)) {
          break;
        }
      }
    }
    
    // 所有方法都失败时的处理
    return this.handleCompleteFallback(request, lastError);
  }

  private async ruleBasedFallback(request: ChatRequest): Promise<ChatResponse> {
    // 基于规则的简单信息提取
    const extractor = new RuleBasedExtractor();
    const extractedInfo = extractor.extractInfo(request.message);
    
    if (extractedInfo.confidence > 0.7) {
      return {
        toolCalls: [{
          name: extractedInfo.toolName,
          arguments: extractedInfo.data
        }],
        message: `我记录了这些信息：${this.formatExtractedInfo(extractedInfo)}`,
        confidence: extractedInfo.confidence
      };
    }
    
    throw new Error('Rule-based extraction confidence too low');
  }
}
```

### 5.2 服务健康监控
```typescript
interface HealthCheck {
  serviceStatus: 'healthy' | 'degraded' | 'unavailable';
  responseTime: number;
  errorRate: number;
  modelLoadStatus: 'loaded' | 'loading' | 'failed';
  lastChecked: Date;
}

class HealthMonitor {
  async checkAIServiceHealth(): Promise<HealthCheck> {
    const startTime = Date.now();
    
    try {
      // 发送测试请求
      const testResponse = await this.aiService.healthCheck();
      const responseTime = Date.now() - startTime;
      
      return {
        serviceStatus: 'healthy',
        responseTime,
        errorRate: await this.calculateErrorRate(),
        modelLoadStatus: testResponse.modelStatus,
        lastChecked: new Date()
      };
    } catch (error) {
      return {
        serviceStatus: 'unavailable',
        responseTime: Date.now() - startTime,
        errorRate: 1.0,
        modelLoadStatus: 'failed',
        lastChecked: new Date()
      };
    }
  }

  async setupHealthMonitoring(): Promise<void> {
    // 定期健康检查
    setInterval(async () => {
      const health = await this.checkAIServiceHealth();
      await this.recordHealthMetrics(health);
      
      if (health.serviceStatus === 'unavailable') {
        await this.triggerAlert('AI service unavailable', health);
      }
    }, 30000); // 30秒检查一次
  }
}
```

## 6. 性能优化策略

### 6.1 对话缓存策略
```typescript
class ConversationCache {
  private redis: Redis;
  
  async cacheConversationState(
    conversationId: string, 
    state: ConversationState
  ): Promise<void> {
    await this.redis.setex(
      `conversation:${conversationId}`,
      3600, // 1小时过期
      JSON.stringify(state)
    );
  }

  async getCachedFormSuggestions(
    formType: string, 
    partialData: any
  ): Promise<string[]> {
    // 基于表格类型和部分数据缓存建议
    const cacheKey = `suggestions:${formType}:${this.hashPartialData(partialData)}`;
    const cached = await this.redis.get(cacheKey);
    
    if (cached) {
      return JSON.parse(cached);
    }
    
    return [];
  }
}
```

### 6.2 模型响应优化
```typescript
interface ModelConfig {
  temperature: number;
  maxTokens: number;
  topP: number;
  frequencyPenalty: number;
  presencePenalty: number;
  streamResponse: boolean;
}

class ModelOptimizer {
  getOptimalConfig(conversationLength: number, complexity: number): ModelConfig {
    return {
      temperature: conversationLength > 10 ? 0.3 : 0.7, // 长对话降低随机性
      maxTokens: complexity > 0.8 ? 1500 : 800,
      topP: 0.9,
      frequencyPenalty: 0.1,
      presencePenalty: 0.1,
      streamResponse: true // 提升用户体验
    };
  }

  async optimizePrompt(basePrompt: string, context: any): Promise<string> {
    // 动态优化提示词，减少token消耗
    const optimizedPrompt = this.compressContextInfo(basePrompt, context);
    return this.addRelevantExamples(optimizedPrompt, context);
  }
}
```

## 7. 安全与隐私保护

### 7.1 数据加密传输
```typescript
class SecureAIConnector {
  private encryptionKey: string;
  
  async securelyTransmitData(data: any): Promise<any> {
    // 1. 敏感数据加密
    const encryptedData = this.encryptSensitiveFields(data);
    
    // 2. 添加请求签名
    const signature = this.signRequest(encryptedData);
    
    // 3. HTTPS传输
    const response = await this.httpsClient.post('/ai/chat', {
      data: encryptedData,
      signature
    });
    
    // 4. 验证响应
    return this.validateAndDecryptResponse(response);
  }

  private encryptSensitiveFields(data: any): any {
    const sensitiveFields = ['passport_number', 'sin', 'phone_number', 'email'];
    const encrypted = { ...data };
    
    sensitiveFields.forEach(field => {
      if (encrypted[field]) {
        encrypted[field] = this.encrypt(encrypted[field]);
      }
    });
    
    return encrypted;
  }
}
```

### 7.2 审计日志
```typescript
interface AIInteractionLog {
  conversationId: string;
  timestamp: Date;
  userInput: string;
  aiResponse: string;
  toolCalls: ToolCall[];
  processingTime: number;
  confidence: number;
  userId: string;
  ipAddress: string;
}

class AIAuditLogger {
  async logInteraction(interaction: AIInteractionLog): Promise<void> {
    // 记录AI交互日志，用于审计和优化
    await this.auditDb.insertInteractionLog({
      ...interaction,
      userInputHash: this.hashSensitiveData(interaction.userInput), // 脱敏处理
      responseHash: this.hashSensitiveData(interaction.aiResponse)
    });
  }

  async generateAuditReport(dateRange: DateRange): Promise<AuditReport> {
    return {
      totalInteractions: await this.countInteractions(dateRange),
      averageConfidence: await this.calculateAverageConfidence(dateRange),
      errorRate: await this.calculateErrorRate(dateRange),
      commonQueries: await this.getCommonQueries(dateRange),
      performanceMetrics: await this.getPerformanceMetrics(dateRange)
    };
  }
}
```

## 8. 部署与运维

### 8.1 AI服务部署配置
```yaml
# AI服务Docker配置
version: '3.8'
services:
  ai-service:
    image: ai-form-assistant:latest
    environment:
      - OLLAMA_HOST=gpu-server:11434
      - MODEL_NAME=deepseek-r1:32b-qwen-distill-q8_0
      - REDIS_URL=redis://redis:6379
      - LOG_LEVEL=info
    ports:
      - "8080:8080"
    deploy:
      resources:
        limits:
          memory: 4G
        reservations:
          memory: 2G
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8080/health"]
      interval: 30s
      timeout: 10s
      retries: 3
    restart: unless-stopped

  ollama-service:
    image: ollama/ollama:latest
    ports:
      - "11434:11434"
    volumes:
      - ollama-data:/root/.ollama
    environment:
      - OLLAMA_HOST=0.0.0.0
      - OLLAMA_MODELS=/root/.ollama/models
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]
```

### 8.2 监控告警配置
```typescript
interface AIServiceMetrics {
  responseTime: number[];
  throughput: number;
  errorRate: number;
  modelMemoryUsage: number;
  gpuUtilization: number;
  queueLength: number;
}

class AIMonitoring {
  setupPrometheusMetrics(): void {
    // AI服务性能指标
    const responseTimeHistogram = new prometheus.Histogram({
      name: 'ai_response_time_seconds',
      help: 'AI service response time in seconds',
      buckets: [0.5, 1, 2, 5, 10]
    });

    const errorCounter = new prometheus.Counter({
      name: 'ai_errors_total',
      help: 'Total number of AI service errors'
    });

    const modelMemoryGauge = new prometheus.Gauge({
      name: 'ai_model_memory_usage_bytes',
      help: 'AI model memory usage in bytes'
    });
  }
}
```

## 总结

这个AI集成方案通过以下关键设计实现了高度智能化的表格填写体验：

1. **智能对话管理**: 基于上下文的多轮对话，自然语言理解用户意图
2. **工具化架构**: 将表格操作抽象为工具调用，AI自主选择合适工具
3. **多模态处理**: 支持文本、图像等多种输入方式
4. **容错机制**: 多级降级策略，确保服务稳定性
5. **性能优化**: 缓存策略和模型优化，提升响应速度
6. **安全保护**: 数据加密和审计日志，保障隐私安全

该方案大幅简化了传统的字段映射复杂性，提供了更智能、更友好的用户体验。