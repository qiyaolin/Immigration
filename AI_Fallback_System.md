# AI服务容错和降级机制设计

## 1. 多层容错架构

### 1.1 容错层级设计

```
第1层：主AI服务 (DeepSeek-R1)          │ 99%准确率，2-5秒响应
─────────────────────────────────────┼─────────────────────
第2层：备用AI服务 (GPT-4o/Claude)      │ 95%准确率，3-8秒响应  
─────────────────────────────────────┼─────────────────────
第3层：规则引擎 + NLP                │ 80%准确率，<1秒响应
─────────────────────────────────────┼─────────────────────
第4层：模式匹配 + 人工审核              │ 60%准确率，即时响应
─────────────────────────────────────┼─────────────────────
第5层：手动填写模式                   │ 100%准确率，人工操作
```

### 1.2 智能降级决策引擎

```typescript
class FallbackDecisionEngine {
  private fallbackStrategies: FallbackStrategy[] = [];
  private performanceMonitor: PerformanceMonitor;
  private healthChecker: HealthChecker;

  async decideFallbackStrategy(
    error: ServiceError,
    context: RequestContext,
    previousAttempts: AttemptHistory[]
  ): Promise<FallbackDecision> {
    // 1. 错误分析和分类
    const errorAnalysis = await this.analyzeError(error, context);
    
    // 2. 服务健康状况评估
    const healthStatus = await this.assessServiceHealth();
    
    // 3. 用户上下文考虑
    const userContext = this.analyzeUserContext(context);
    
    // 4. 历史成功率分析
    const historicalData = await this.getHistoricalPerformance(errorAnalysis.type);
    
    // 5. 智能决策
    const decision = this.makeIntelligentDecision(
      errorAnalysis,
      healthStatus,
      userContext,
      historicalData,
      previousAttempts
    );

    return decision;
  }

  private async analyzeError(
    error: ServiceError,
    context: RequestContext
  ): Promise<ErrorAnalysis> {
    const errorTypes = {
      'CONNECTION_TIMEOUT': {
        category: 'network',
        severity: 'medium',
        retryable: true,
        preferredFallback: 'backup_service'
      },
      'MODEL_UNAVAILABLE': {
        category: 'service',
        severity: 'high',
        retryable: false,
        preferredFallback: 'rule_based'
      },
      'RATE_LIMIT_EXCEEDED': {
        category: 'quota',
        severity: 'medium',
        retryable: true,
        preferredFallback: 'delay_retry'
      },
      'PARSING_ERROR': {
        category: 'content',
        severity: 'low',
        retryable: true,
        preferredFallback: 'clarification_request'
      },
      'CONFIDENCE_TOO_LOW': {
        category: 'quality',
        severity: 'medium',
        retryable: false,
        preferredFallback: 'human_verification'
      }
    };

    const errorType = this.classifyError(error);
    const baseAnalysis = errorTypes[errorType] || errorTypes['UNKNOWN'];

    return {
      ...baseAnalysis,
      errorMessage: error.message,
      timestamp: new Date(),
      contextFactors: this.extractContextFactors(context),
      estimatedRecoveryTime: this.estimateRecoveryTime(errorType)
    };
  }

  private makeIntelligentDecision(
    errorAnalysis: ErrorAnalysis,
    healthStatus: ServiceHealthStatus,
    userContext: UserContext,
    historicalData: HistoricalPerformance,
    previousAttempts: AttemptHistory[]
  ): FallbackDecision {
    // 决策权重系统
    const weights = {
      errorSeverity: 0.3,
      serviceHealth: 0.25,
      userUrgency: 0.2,
      historicalSuccess: 0.15,
      attemptCount: 0.1
    };

    // 计算各个策略的得分
    const strategyScores = this.fallbackStrategies.map(strategy => ({
      strategy,
      score: this.calculateStrategyScore(
        strategy,
        errorAnalysis,
        healthStatus,
        userContext,
        historicalData,
        previousAttempts,
        weights
      )
    }));

    // 选择得分最高的策略
    const bestStrategy = strategyScores.reduce((best, current) =>
      current.score > best.score ? current : best
    );

    return {
      selectedStrategy: bestStrategy.strategy,
      confidence: this.calculateDecisionConfidence(bestStrategy.score),
      reasoning: this.generateDecisionReasoning(bestStrategy, strategyScores),
      expectedRecoveryTime: this.estimateRecoveryTime(bestStrategy.strategy),
      fallbackChain: this.buildFallbackChain(bestStrategy.strategy, strategyScores)
    };
  }
}
```

## 2. 备用AI服务集成

### 2.1 多云AI服务管理

```typescript
class MultiCloudAIManager {
  private aiServices: Map<string, AIServiceProvider> = new Map();
  private loadBalancer: AILoadBalancer;
  private failoverController: FailoverController;

  constructor() {
    this.initializeProviders();
    this.setupHealthMonitoring();
  }

  private initializeProviders(): void {
    // 主要AI服务提供商
    this.aiServices.set('deepseek', new DeepSeekProvider({
      endpoint: process.env.DEEPSEEK_ENDPOINT,
      model: 'deepseek-r1:32b-qwen-distill-q8_0',
      priority: 1,
      maxRetries: 2
    }));

    // 备用AI服务
    this.aiServices.set('openai', new OpenAIProvider({
      apiKey: process.env.OPENAI_API_KEY,
      model: 'gpt-4o-mini',
      priority: 2,
      maxRetries: 3
    }));

    this.aiServices.set('anthropic', new AnthropicProvider({
      apiKey: process.env.ANTHROPIC_API_KEY,  
      model: 'claude-3-haiku-20240307',
      priority: 3,
      maxRetries: 2
    }));

    // 本地备份服务
    this.aiServices.set('local_llm', new LocalLLMProvider({
      modelPath: './models/backup-model',
      priority: 4,
      maxRetries: 1
    }));
  }

  async processWithFailover(
    request: AIServiceRequest
  ): Promise<AIServiceResponse> {
    const availableServices = await this.getHealthyServices();
    let lastError: Error;

    for (const service of availableServices) {
      try {
        const startTime = Date.now();
        const response = await service.process(request);
        const responseTime = Date.now() - startTime;

        // 记录成功指标
        await this.recordSuccess(service.name, responseTime, response.confidence);

        return response;

      } catch (error) {
        lastError = error;
        
        // 记录失败指标
        await this.recordFailure(service.name, error);

        // 判断是否应该继续尝试其他服务
        if (!this.shouldContinueFallback(error, service)) {
          break;
        }

        this.logger.warn(`AI service ${service.name} failed, trying next`, error);
      }
    }

    // 所有AI服务都失败，启用规则引擎
    throw new AllAIServicesFailedError(
      'All AI services failed',
      lastError,
      availableServices.map(s => s.name)
    );
  }

  private async getHealthyServices(): Promise<AIServiceProvider[]> {
    const services = Array.from(this.aiServices.values());
    const healthChecks = await Promise.allSettled(
      services.map(service => this.checkServiceHealth(service))
    );

    const healthyServices = services.filter((service, index) => 
      healthChecks[index].status === 'fulfilled' &&
      (healthChecks[index] as PromiseFulfilledResult<boolean>).value === true
    );

    // 按优先级排序
    return healthyServices.sort((a, b) => a.priority - b.priority);
  }

  private async checkServiceHealth(service: AIServiceProvider): Promise<boolean> {
    try {
      const healthResult = await service.healthCheck();
      return healthResult.status === 'healthy' && healthResult.responseTime < 10000;
    } catch (error) {
      return false;
    }
  }
}
```

### 2.2 智能负载均衡

```typescript
class AILoadBalancer {
  private serviceMetrics: Map<string, ServiceMetrics> = new Map();
  private circuitBreakers: Map<string, CircuitBreaker> = new Map();

  async selectService(
    request: AIServiceRequest,
    availableServices: AIServiceProvider[]
  ): Promise<AIServiceProvider> {
    // 1. 过滤断路器打开的服务
    const operationalServices = availableServices.filter(service => 
      !this.isCircuitBreakerOpen(service.name)
    );

    if (operationalServices.length === 0) {
      throw new Error('No operational AI services available');
    }

    // 2. 基于多因素选择最佳服务
    const scoredServices = operationalServices.map(service => ({
      service,
      score: this.calculateServiceScore(service, request)
    }));

    // 3. 选择得分最高的服务
    const bestService = scoredServices.reduce((best, current) =>
      current.score > best.score ? current : best
    );

    return bestService.service;
  }

  private calculateServiceScore(
    service: AIServiceProvider,
    request: AIServiceRequest
  ): number {
    const metrics = this.serviceMetrics.get(service.name);
    if (!metrics) {
      return service.priority; // 新服务使用基础优先级
    }

    // 多因素评分算法
    const factors = {
      reliability: this.calculateReliabilityScore(metrics),
      performance: this.calculatePerformanceScore(metrics),
      capacity: this.calculateCapacityScore(service, metrics),
      specialization: this.calculateSpecializationScore(service, request),
      cost: this.calculateCostScore(service)
    };

    const weights = {
      reliability: 0.3,
      performance: 0.25,
      capacity: 0.2,
      specialization: 0.15,
      cost: 0.1
    };

    return Object.entries(factors).reduce((total, [factor, score]) => 
      total + score * weights[factor], 0
    );
  }

  private calculateSpecializationScore(
    service: AIServiceProvider,
    request: AIServiceRequest
  ): number {
    // 根据请求类型和服务特长计算专业化分数
    const specializations = {
      'deepseek': {
        'complex_reasoning': 0.9,
        'multilingual': 0.8,
        'structured_extraction': 0.85,
        'document_analysis': 0.8
      },
      'openai': {
        'complex_reasoning': 0.85,
        'multilingual': 0.7,
        'structured_extraction': 0.9,
        'document_analysis': 0.75
      },
      'anthropic': {
        'complex_reasoning': 0.8,
        'multilingual': 0.75,
        'structured_extraction': 0.8,
        'document_analysis': 0.85
      }
    };

    const requestType = this.classifyRequestType(request);
    const serviceSpecs = specializations[service.name] || {};
    
    return serviceSpecs[requestType] || 0.5;
  }

  async recordServiceMetrics(
    serviceName: string,
    request: AIServiceRequest,
    response: AIServiceResponse | null,
    error: Error | null,
    responseTime: number
  ): Promise<void> {
    const metrics = this.serviceMetrics.get(serviceName) || this.createEmptyMetrics();

    // 更新指标
    metrics.totalRequests++;
    metrics.totalResponseTime += responseTime;
    metrics.averageResponseTime = metrics.totalResponseTime / metrics.totalRequests;

    if (error) {
      metrics.errorCount++;
      metrics.errorRate = metrics.errorCount / metrics.totalRequests;
      
      // 更新断路器
      await this.updateCircuitBreaker(serviceName, false);
    } else {
      metrics.successCount++;
      metrics.successRate = metrics.successCount / metrics.totalRequests;
      
      // 记录置信度
      if (response && response.confidence) {
        metrics.totalConfidence += response.confidence;
        metrics.averageConfidence = metrics.totalConfidence / metrics.successCount;
      }
      
      // 更新断路器
      await this.updateCircuitBreaker(serviceName, true);
    }

    // 更新时间窗口指标
    this.updateTimeWindowMetrics(metrics, error === null, responseTime);

    this.serviceMetrics.set(serviceName, metrics);
  }

  private async updateCircuitBreaker(
    serviceName: string,
    success: boolean
  ): Promise<void> {
    let circuitBreaker = this.circuitBreakers.get(serviceName);
    
    if (!circuitBreaker) {
      circuitBreaker = new CircuitBreaker({
        failureThreshold: 5,      // 5次连续失败后打开断路器
        recoveryTimeout: 30000,   // 30秒后尝试半开状态
        monitoringWindow: 60000   // 1分钟监控窗口
      });
      this.circuitBreakers.set(serviceName, circuitBreaker);
    }

    if (success) {
      await circuitBreaker.recordSuccess();
    } else {
      await circuitBreaker.recordFailure();
    }
  }
}
```

## 3. 规则引擎降级系统

### 3.1 高级规则引擎

```typescript
class AdvancedRuleEngine {
  private rules: Map<string, ExtractionRule[]> = new Map();
  private nlpProcessor: NLPProcessor;
  private patternMatcher: PatternMatcher;

  constructor() {
    this.initializeRules();
    this.nlpProcessor = new NLPProcessor();
    this.patternMatcher = new PatternMatcher();
  }

  async processWithRules(
    message: string,
    context: ConversationContext
  ): Promise<RuleBasedResult> {
    // 1. 文本预处理和标准化
    const processedText = await this.preprocessText(message);

    // 2. NLP分析
    const nlpAnalysis = await this.nlpProcessor.analyze(processedText);

    // 3. 意图识别
    const intentAnalysis = await this.classifyIntent(nlpAnalysis, context);

    // 4. 实体提取
    const entityExtraction = await this.extractEntities(nlpAnalysis, intentAnalysis);

    // 5. 规则匹配和数据提取
    const ruleMatching = await this.applyRules(
      processedText,
      intentAnalysis,
      entityExtraction,
      context
    );

    // 6. 结果验证和置信度评估
    const validatedResult = await this.validateAndScore(ruleMatching, context);

    return validatedResult;
  }

  private initializeRules(): void {
    // 个人信息提取规则
    this.rules.set('personal_info', [
      {
        name: 'chinese_name_extraction',
        patterns: [
          /我叫(.{2,4})/,
          /名字[是叫](.{2,4})/,
          /姓名[:：]?(.{2,10})/
        ],
        entityType: 'name',
        confidence: 0.8,
        processor: this.processChineseName.bind(this),
        validators: [this.validateChineseName.bind(this)]
      },
      {
        name: 'birth_date_extraction',
        patterns: [
          /(\d{4})年(\d{1,2})月(\d{1,2})日?出生/,
          /生日[是在]?(\d{4})[年\-\/](\d{1,2})[月\-\/](\d{1,2})/,
          /(\d{4})\-(\d{1,2})\-(\d{1,2})出生/
        ],
        entityType: 'date_of_birth',
        confidence: 0.9,
        processor: this.processDateOfBirth.bind(this),
        validators: [this.validateDateOfBirth.bind(this)]
      }
    ]);

    // 联系信息提取规则
    this.rules.set('contact_info', [
      {
        name: 'phone_extraction',
        patterns: [
          /电话[号码]?[是:]?\s*(\d{3}[\-\s]?\d{3}[\-\s]?\d{4})/,
          /手机[号码]?[是:]?\s*(\d{3}[\-\s]?\d{3}[\-\s]?\d{4})/,
          /(\d{3}[\-\s]?\d{3}[\-\s]?\d{4})/
        ],
        entityType: 'phone_number',
        confidence: 0.85,
        processor: this.processPhoneNumber.bind(this),
        validators: [this.validatePhoneNumber.bind(this)]
      },
      {
        name: 'email_extraction', 
        patterns: [
          /邮箱[地址]?[是:]?\s*([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/,
          /email[地址]?[是:]?\s*([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/i,
          /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/
        ],
        entityType: 'email',
        confidence: 0.9,
        processor: this.processEmail.bind(this),
        validators: [this.validateEmail.bind(this)]
      }
    ]);

    // 教育信息提取规则
    this.rules.set('education_info', [
      {
        name: 'university_extraction',
        patterns: [
          /毕业于(.{2,20}[大学院校])/,
          /从(.{2,20}[大学院校])毕业/,
          /学校[是叫](.{2,20})/
        ],
        entityType: 'institution_name',
        confidence: 0.8,
        processor: this.processInstitutionName.bind(this),
        validators: [this.validateInstitutionName.bind(this)]
      }
    ]);
  }

  private async applyRules(
    text: string,
    intent: IntentAnalysis,
    entities: EntityExtraction,
    context: ConversationContext
  ): Promise<RuleMatchingResult> {
    const results: RuleResult[] = [];
    const categoryRules = this.rules.get(intent.category) || [];

    for (const rule of categoryRules) {
      try {
        const matches = await this.matchRule(text, rule, entities, context);
        if (matches.length > 0) {
          results.push({
            rule: rule.name,
            matches,
            confidence: rule.confidence,
            entityType: rule.entityType
          });
        }
      } catch (error) {
        this.logger.warn(`Rule ${rule.name} failed`, error);
      }
    }

    return {
      category: intent.category,
      results,
      overallConfidence: this.calculateOverallConfidence(results),
      extractedData: this.combineExtractionResults(results)
    };
  }

  private async matchRule(
    text: string,
    rule: ExtractionRule,
    entities: EntityExtraction,
    context: ConversationContext
  ): Promise<RuleMatch[]> {
    const matches: RuleMatch[] = [];

    for (const pattern of rule.patterns) {
      const regex = pattern instanceof RegExp ? pattern : new RegExp(pattern, 'gi');
      const regexMatches = Array.from(text.matchAll(regex));

      for (const match of regexMatches) {
        try {
          // 处理匹配结果
          const processedValue = await rule.processor(match, context);
          
          // 验证结果
          const validationResults = await Promise.all(
            rule.validators.map(validator => validator(processedValue, context))
          );

          const isValid = validationResults.every(result => result.isValid);
          const confidence = isValid ? 
            rule.confidence : 
            rule.confidence * 0.5; // 验证失败降低置信度

          matches.push({
            value: processedValue,
            originalMatch: match[0],
            confidence,
            isValid,
            validationIssues: validationResults.filter(r => !r.isValid)
          });

        } catch (error) {
          this.logger.warn(`Processing failed for rule ${rule.name}`, error);
        }
      }
    }

    return matches;
  }

  // 具体处理器实现
  private processChineseName(match: RegExpMatchArray, context: ConversationContext): ProcessedValue {
    const fullName = match[1].trim();
    
    // 中文姓名分割逻辑
    if (fullName.length === 2) {
      return {
        family_name: fullName[0],
        given_name: fullName[1],
        full_name: fullName
      };
    } else if (fullName.length === 3) {
      return {
        family_name: fullName[0],
        given_name: fullName.substring(1),
        full_name: fullName
      };
    } else if (fullName.length > 3) {
      // 复杂姓名处理（复姓等）
      return {
        family_name: fullName.substring(0, 2),
        given_name: fullName.substring(2),
        full_name: fullName
      };
    }

    return {
      full_name: fullName
    };
  }

  private processDateOfBirth(match: RegExpMatchArray, context: ConversationContext): ProcessedValue {
    const year = parseInt(match[1]);
    const month = parseInt(match[2]);
    const day = parseInt(match[3]);

    // 日期标准化
    const date = new Date(year, month - 1, day);
    
    return {
      date_of_birth: `${year}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`,
      age: new Date().getFullYear() - year,
      birth_year: year,
      birth_month: month,
      birth_day: day
    };
  }

  private processPhoneNumber(match: RegExpMatchArray, context: ConversationContext): ProcessedValue {
    let phone = match[1].replace(/[\s\-]/g, '');

    // 加拿大电话号码格式标准化
    if (phone.length === 10) {
      phone = `+1${phone}`;
    } else if (phone.length === 11 && phone.startsWith('1')) {
      phone = `+${phone}`;
    }

    return {
      phone_number: phone,
      formatted_phone: this.formatPhoneNumber(phone),
      country_code: this.extractCountryCode(phone)
    };
  }

  private async validateChineseName(value: ProcessedValue, context: ConversationContext): Promise<ValidationResult> {
    const name = value.full_name;
    
    const issues = [];
    
    // 长度验证
    if (!name || name.length < 2 || name.length > 10) {
      issues.push('姓名长度不符合常规');
    }

    // 字符验证
    if (!/^[\u4e00-\u9fa5]+$/.test(name)) {
      issues.push('包含非中文字符');
    }

    return {
      isValid: issues.length === 0,
      confidence: issues.length === 0 ? 0.9 : 0.6,
      issues
    };
  }
}
```

## 4. 人机协作降级模式

### 4.1 智能人工接管系统

```typescript
class HumanHandoffSystem {
  private handoffQueue: PriorityQueue<HandoffRequest>;
  private humanAgents: Map<string, HumanAgent>;
  private handoffDecisionEngine: HandoffDecisionEngine;

  async evaluateHandoffNeed(
    conversationId: string,
    error: ServiceError,
    context: ConversationContext,
    attemptHistory: AttemptHistory[]
  ): Promise<HandoffDecision> {
    // 1. 评估自动处理失败的严重程度
    const failureSeverity = this.assessFailureSeverity(error, attemptHistory);

    // 2. 分析用户期望和紧急程度
    const userExpectations = this.analyzeUserExpectations(context);

    // 3. 评估人工介入的价值
    const handoffValue = this.calculateHandoffValue(
      failureSeverity,
      userExpectations,
      context
    );

    // 4. 决策是否需要人工接管
    const shouldHandoff = this.shouldInitiateHandoff(handoffValue);

    if (shouldHandoff) {
      return await this.prepareHandoff(conversationId, context, handoffValue);
    }

    return {
      needsHandoff: false,
      recommendation: 'continue_automated',
      confidence: handoffValue.confidence
    };
  }

  private async prepareHandoff(
    conversationId: string,
    context: ConversationContext,
    handoffValue: HandoffValue
  ): Promise<HandoffDecision> {
    // 1. 创建人工接管请求
    const handoffRequest: HandoffRequest = {
      id: generateId(),
      conversationId,
      priority: this.calculatePriority(handoffValue),
      context,
      issue: handoffValue.primaryIssue,
      customerExpectation: handoffValue.userExpectations,
      aiAttemptSummary: this.summarizeAIAttempts(context),
      estimatedComplexity: handoffValue.complexity,
      requiredSkills: this.identifyRequiredSkills(context),
      createdAt: new Date()
    };

    // 2. 分配合适的人工代理
    const assignedAgent = await this.assignHumanAgent(handoffRequest);

    // 3. 准备上下文交接
    const handoffPackage = await this.prepareHandoffPackage(
      conversationId,
      context,
      handoffRequest
    );

    // 4. 通知用户和代理
    await Promise.all([
      this.notifyUser(conversationId, assignedAgent),
      this.notifyAgent(assignedAgent, handoffPackage)
    ]);

    return {
      needsHandoff: true,
      assignedAgent,
      estimatedWaitTime: this.estimateWaitTime(handoffRequest.priority),
      handoffId: handoffRequest.id,
      recommendation: 'human_takeover'
    };
  }

  private async assignHumanAgent(request: HandoffRequest): Promise<HumanAgent> {
    // 1. 筛选合适的代理
    const suitableAgents = await this.findSuitableAgents(request);

    // 2. 基于技能、负载和可用性评分
    const scoredAgents = suitableAgents.map(agent => ({
      agent,
      score: this.calculateAgentScore(agent, request)
    }));

    // 3. 选择最佳代理
    const bestAgent = scoredAgents.reduce((best, current) =>
      current.score > best.score ? current : best
    );

    if (!bestAgent) {
      throw new Error('No suitable human agent available');
    }

    // 4. 分配代理并更新状态
    await this.assignAgentToRequest(bestAgent.agent, request);

    return bestAgent.agent;
  }

  private calculateAgentScore(agent: HumanAgent, request: HandoffRequest): number {
    const factors = {
      skillMatch: this.calculateSkillMatch(agent.skills, request.requiredSkills),
      availability: agent.currentLoad < agent.maxLoad ? 1.0 : 0.3,
      experience: Math.min(agent.experienceYears / 10, 1.0),
      recentSuccess: agent.recentSuccessRate || 0.8,
      languageMatch: this.calculateLanguageMatch(agent.languages, request.context.preferredLanguage)
    };

    const weights = {
      skillMatch: 0.3,
      availability: 0.25,
      experience: 0.2,
      recentSuccess: 0.15,
      languageMatch: 0.1
    };

    return Object.entries(factors).reduce((total, [factor, score]) => 
      total + score * weights[factor], 0
    );
  }

  private async prepareHandoffPackage(
    conversationId: string,
    context: ConversationContext,
    request: HandoffRequest
  ): Promise<HandoffPackage> {
    return {
      conversationSummary: await this.generateConversationSummary(context),
      collectedData: context.collectedData,
      remainingFields: this.identifyRemainingFields(context),
      aiAttemptLog: this.formatAIAttemptLog(context),
      userProfile: await this.getUserProfile(context.userId),
      urgencyLevel: request.priority,
      suggestedNextSteps: await this.generateSuggestedSteps(context),
      escalationReason: request.issue,
      handoffTime: new Date()
    };
  }
}
```

### 4.2 渐进式人工协助

```typescript
class ProgressiveHumanAssistance {
  private assistanceLevels = [
    'ai_self_correction',      // AI自我修正
    'human_review',            // 人工审查
    'human_guidance',          // 人工指导
    'human_collaboration',     // 人机协作
    'human_takeover'          // 完全人工接管
  ];

  async determineAssistanceLevel(
    context: ConversationContext,
    errorHistory: ErrorHistory[],
    userFrustrationLevel: number
  ): Promise<AssistanceRecommendation> {
    // 1. 分析错误模式
    const errorPattern = this.analyzeErrorPattern(errorHistory);

    // 2. 评估AI能力边界
    const aiCapabilityAssessment = this.assessAICapability(context, errorPattern);

    // 3. 用户满意度评估
    const userSatisfaction = this.assessUserSatisfaction(userFrustrationLevel, context);

    // 4. 确定最适合的协助级别
    const recommendedLevel = this.selectAssistanceLevel(
      errorPattern,
      aiCapabilityAssessment,
      userSatisfaction
    );

    return {
      level: recommendedLevel,
      reasoning: this.generateAssistanceReasoning(
        recommendedLevel,
        errorPattern,
        aiCapabilityAssessment,
        userSatisfaction
      ),
      implementation: await this.prepareAssistanceImplementation(recommendedLevel, context),
      expectedOutcome: this.predictAssistanceOutcome(recommendedLevel, context)
    };
  }

  private async implementHumanGuidance(
    context: ConversationContext
  ): Promise<GuidanceImplementation> {
    // 人工指导模式：专家提供指导，AI执行
    const guidance = await this.requestExpertGuidance(context);

    return {
      type: 'human_guidance',
      guidanceInstructions: guidance.instructions,
      aiExecutionPlan: guidance.executionPlan,
      monitoringStrategy: guidance.monitoringStrategy,
      fallbackPlan: guidance.fallbackPlan
    };
  }

  private async implementHumanCollaboration(
    context: ConversationContext
  ): Promise<CollaborationImplementation> {
    // 人机协作模式：人工和AI同时工作
    const collaborationPlan = await this.designCollaborationPlan(context);

    return {
      type: 'human_collaboration',
      taskDistribution: collaborationPlan.taskDistribution,
      communicationProtocol: collaborationPlan.communicationProtocol,
      qualityCheckpoints: collaborationPlan.qualityCheckpoints,
      escalationTriggers: collaborationPlan.escalationTriggers
    };
  }

  private async requestExpertGuidance(
    context: ConversationContext
  ): Promise<ExpertGuidance> {
    // 向人工专家请求指导
    const expertRequest = {
      context,
      specificIssues: this.identifySpecificIssues(context),
      aiCapabilityLimits: this.identifyAILimitations(context),
      userRequirements: this.extractUserRequirements(context)
    };

    const expert = await this.findAvailableExpert(expertRequest);
    return await expert.provideGuidance(expertRequest);
  }
}
```

## 5. 服务恢复和学习机制

### 5.1 自适应恢复系统

```typescript
class AdaptiveRecoverySystem {
  private recoveryStrategies: Map<string, RecoveryStrategy>;
  private learningEngine: RecoveryLearningEngine;
  private performanceTracker: RecoveryPerformanceTracker;

  async executeRecovery(
    error: ServiceError,
    context: RequestContext,
    previousAttempts: AttemptHistory[]
  ): Promise<RecoveryResult> {
    // 1. 分析错误和历史恢复数据
    const recoveryContext = await this.analyzeRecoveryContext(
      error,
      context,
      previousAttempts
    );

    // 2. 选择最佳恢复策略
    const selectedStrategy = await this.selectOptimalStrategy(recoveryContext);

    // 3. 执行恢复流程
    const recoveryResult = await this.executeRecoveryStrategy(
      selectedStrategy,
      recoveryContext
    );

    // 4. 学习和更新策略
    await this.updateRecoveryKnowledge(
      selectedStrategy,
      recoveryResult,
      recoveryContext
    );

    return recoveryResult;
  }

  private async selectOptimalStrategy(
    context: RecoveryContext
  ): Promise<RecoveryStrategy> {
    // 1. 获取候选策略
    const candidateStrategies = this.getCandidateStrategies(context.error.type);

    // 2. 基于历史成功率评估策略
    const strategyEvaluations = await Promise.all(
      candidateStrategies.map(strategy => 
        this.evaluateStrategy(strategy, context)
      )
    );

    // 3. 选择最佳策略
    const bestStrategy = strategyEvaluations.reduce((best, current) =>
      current.score > best.score ? current : best
    );

    return bestStrategy.strategy;
  }

  private async executeRecoveryStrategy(
    strategy: RecoveryStrategy,
    context: RecoveryContext
  ): Promise<RecoveryResult> {
    const startTime = Date.now();
    
    try {
      // 执行恢复步骤
      const steps = strategy.getRecoverySteps(context);
      const stepResults = [];

      for (const step of steps) {
        const stepResult = await this.executeRecoveryStep(step, context);
        stepResults.push(stepResult);

        if (stepResult.success && stepResult.shouldStop) {
          break;
        }

        if (!stepResult.success && step.critical) {
          throw new Error(`Critical recovery step failed: ${step.name}`);
        }
      }

      const overallSuccess = stepResults.some(result => result.success);
      
      return {
        success: overallSuccess,
        strategy: strategy.name,
        executionTime: Date.now() - startTime,
        stepResults,
        finalResult: this.extractFinalResult(stepResults),
        confidence: this.calculateRecoveryConfidence(stepResults)
      };

    } catch (error) {
      return {
        success: false,
        strategy: strategy.name,
        executionTime: Date.now() - startTime,
        error: error.message,
        stepResults: [],
        confidence: 0
      };
    }
  }

  private async updateRecoveryKnowledge(
    strategy: RecoveryStrategy,
    result: RecoveryResult,
    context: RecoveryContext
  ): Promise<void> {
    // 1. 记录恢复尝试结果
    await this.performanceTracker.recordRecoveryAttempt(
      strategy.name,
      result,
      context
    );

    // 2. 更新策略成功率
    await this.learningEngine.updateStrategyPerformance(
      strategy.name,
      result.success,
      result.confidence,
      context
    );

    // 3. 学习新的恢复模式
    if (result.success) {
      await this.learningEngine.analyzeSuccessPattern(strategy, result, context);
    } else {
      await this.learningEngine.analyzeFailurePattern(strategy, result, context);
    }

    // 4. 调整未来决策权重
    await this.learningEngine.adjustStrategyWeights(
      context.error.type,
      strategy.name,
      result
    );
  }
}

class RecoveryLearningEngine {
  private strategyPerformance: Map<string, StrategyPerformance>;
  private contextPatterns: Map<string, ContextPattern[]>;

  async analyzeSuccessPattern(
    strategy: RecoveryStrategy,
    result: RecoveryResult,
    context: RecoveryContext
  ): Promise<void> {
    // 分析成功恢复的模式
    const successPattern = {
      errorType: context.error.type,
      contextFeatures: this.extractContextFeatures(context),
      strategyUsed: strategy.name,
      successMetrics: {
        executionTime: result.executionTime,
        confidence: result.confidence,
        stepCount: result.stepResults.length
      },
      timestamp: new Date()
    };

    // 更新成功模式数据库
    await this.updateSuccessPatterns(successPattern);

    // 强化相似上下文的策略选择
    await this.reinforceStrategyForContext(
      context.error.type,
      successPattern.contextFeatures,
      strategy.name,
      result.confidence
    );
  }

  async adjustStrategyWeights(
    errorType: string,
    strategyName: string,
    result: RecoveryResult
  ): Promise<void> {
    const currentPerformance = this.strategyPerformance.get(strategyName) ||
      this.createEmptyPerformance();

    // 更新性能指标
    currentPerformance.attempts++;
    
    if (result.success) {
      currentPerformance.successes++;
      currentPerformance.totalConfidence += result.confidence;
      currentPerformance.totalExecutionTime += result.executionTime;
    } else {
      currentPerformance.failures++;
    }

    // 计算新的权重
    const successRate = currentPerformance.successes / currentPerformance.attempts;
    const avgConfidence = currentPerformance.totalConfidence / currentPerformance.successes || 0;
    const avgExecutionTime = currentPerformance.totalExecutionTime / currentPerformance.successes || 0;

    currentPerformance.weight = this.calculateStrategyWeight(
      successRate,
      avgConfidence,
      avgExecutionTime
    );

    this.strategyPerformance.set(strategyName, currentPerformance);
  }

  private calculateStrategyWeight(
    successRate: number,
    avgConfidence: number,
    avgExecutionTime: number
  ): number {
    // 综合评分算法
    const timeScore = Math.max(0, 1 - (avgExecutionTime / 10000)); // 10秒为基准
    const combinedScore = (successRate * 0.5) + (avgConfidence * 0.3) + (timeScore * 0.2);
    
    return Math.min(Math.max(combinedScore, 0.1), 1.0); // 限制在0.1-1.0范围
  }
}
```

这个完整的容错和降级系统提供了：

✅ **多层智能降级** - 从AI到规则引擎到人工的完整降级链  
✅ **多云AI备份** - 支持多个AI服务提供商的智能切换  
✅ **高级规则引擎** - 基于NLP和模式匹配的智能信息提取  
✅ **人机协作模式** - 渐进式人工协助，从审查到接管  
✅ **自适应恢复** - 学习型恢复系统，不断优化策略  
✅ **完整监控体系** - 性能指标跟踪和智能决策支持  

该系统确保了即使在AI服务不可用的情况下，仍能为用户提供可靠的表格填写服务。