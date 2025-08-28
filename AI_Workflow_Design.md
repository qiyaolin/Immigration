# AI辅助表格填写工作流程设计

## 1. 完整用户工作流程

### 1.1 用户交互流程图

```
[用户进入案件] → [选择表格类型] → [启动AI助手]
        ↓
[AI问候&分析现有数据] → [生成初始问题清单]
        ↓
[用户自然语言输入] → [AI理解&提取信息] → [确认信息]
        ↓                    ↓
[更新表格字段] ← [用户确认] ← [AI生成确认回复]
        ↓
[AI生成下一问题] → [继续对话] OR [完成填写]
        ↓
[最终确认&生成PDF] → [提交审核]
```

### 1.2 详细交互示例

```typescript
// 完整对话流程示例
interface ConversationExample {
  step1: {
    ai: "您好！我是您的表格填写助手。我看到您需要填写IMM5709工作许可申请表。让我先了解一些基本信息。\n\n请告诉我您的姓名和出生日期？";
    user: "我叫王伟，1998年5月20日出生的";
    ai_processing: {
      tool_call: "update_personal_info",
      extracted_data: {
        family_name: "王",
        given_name: "伟", 
        date_of_birth: "1998-05-20"
      }
    };
    ai_response: "好的，我已经记录了您的姓名是王伟，出生日期是1998-05-20。\n\n接下来请告诉我您的当前居住地址和联系电话？";
  };

  step2: {
    user: "我现在住在多伦多市中心，具体地址是123 King Street West, Toronto, ON M5H 3M9，电话是647-123-4567";
    ai_processing: {
      tool_call: "update_contact_info",
      extracted_data: {
        current_address: "123 King Street West, Toronto, ON M5H 3M9",
        phone_number: "647-123-4567"
      }
    };
    ai_response: "已记录您的地址：多伦多市123 King Street West, M5H 3M9，电话：647-123-4567。\n\n现在让我了解您的教育背景。请告诉我您的最高学历和毕业院校？";
  };

  step3: {
    user: "我是计算机科学本科毕业，2020年从北京理工大学毕业的";
    ai_processing: {
      tool_call: "update_education_info", 
      extracted_data: {
        highest_education: "Bachelor's Degree",
        field_of_study: "Computer Science",
        institution_name: "Beijing Institute of Technology",
        graduation_date: "2020-06-30"
      }
    };
    ai_response: "已记录教育信息：北京理工大学计算机科学本科，2020年毕业。\n\n请告诉我您目前的工作情况？包括职位、公司名称和工作开始时间。";
  };
}
```

## 2. AI对话状态机设计

### 2.1 状态机定义

```typescript
enum ConversationState {
  GREETING = 'greeting',
  COLLECTING_PERSONAL = 'collecting_personal',
  COLLECTING_CONTACT = 'collecting_contact', 
  COLLECTING_EDUCATION = 'collecting_education',
  COLLECTING_WORK = 'collecting_work',
  COLLECTING_IMMIGRATION = 'collecting_immigration',
  COLLECTING_FAMILY = 'collecting_family',
  REVIEWING = 'reviewing',
  CONFIRMING = 'confirming',
  COMPLETED = 'completed',
  ERROR = 'error'
}

interface StateTransition {
  from: ConversationState;
  to: ConversationState;
  trigger: string;
  condition?: (context: ConversationContext) => boolean;
  action?: (context: ConversationContext) => Promise<void>;
}

class ConversationStateMachine {
  private transitions: StateTransition[] = [
    // 初始化状态转换
    {
      from: ConversationState.GREETING,
      to: ConversationState.COLLECTING_PERSONAL,
      trigger: 'start_form_filling',
      action: this.initializePersonalInfoCollection
    },

    // 个人信息收集
    {
      from: ConversationState.COLLECTING_PERSONAL,
      to: ConversationState.COLLECTING_CONTACT,
      trigger: 'personal_info_completed',
      condition: (ctx) => this.hasRequiredPersonalInfo(ctx),
      action: this.startContactInfoCollection
    },

    // 联系信息收集
    {
      from: ConversationState.COLLECTING_CONTACT,
      to: ConversationState.COLLECTING_EDUCATION,
      trigger: 'contact_info_completed',
      condition: (ctx) => this.hasRequiredContactInfo(ctx),
      action: this.startEducationInfoCollection
    },

    // 教育背景收集
    {
      from: ConversationState.COLLECTING_EDUCATION,
      to: ConversationState.COLLECTING_WORK,
      trigger: 'education_info_completed',
      condition: (ctx) => this.hasRequiredEducationInfo(ctx),
      action: this.startWorkInfoCollection
    },

    // 工作经历收集
    {
      from: ConversationState.COLLECTING_WORK,
      to: ConversationState.COLLECTING_IMMIGRATION,
      trigger: 'work_info_completed',
      condition: (ctx) => this.hasRequiredWorkInfo(ctx),
      action: this.startImmigrationHistoryCollection
    },

    // 移民历史收集
    {
      from: ConversationState.COLLECTING_IMMIGRATION,
      to: ConversationState.COLLECTING_FAMILY,
      trigger: 'immigration_info_completed',
      action: this.startFamilyInfoCollection
    },

    // 家庭信息收集
    {
      from: ConversationState.COLLECTING_FAMILY,
      to: ConversationState.REVIEWING,
      trigger: 'family_info_completed',
      action: this.startReviewProcess
    },

    // 最终确认
    {
      from: ConversationState.REVIEWING,
      to: ConversationState.CONFIRMING,
      trigger: 'review_completed',
      action: this.startFinalConfirmation
    },

    // 完成
    {
      from: ConversationState.CONFIRMING,
      to: ConversationState.COMPLETED,
      trigger: 'form_confirmed',
      action: this.finalizeForm
    }
  ];

  async processInput(
    currentState: ConversationState,
    input: string,
    context: ConversationContext
  ): Promise<StateTransitionResult> {
    // 1. 处理用户输入
    const aiResponse = await this.processWithAI(input, context);

    // 2. 更新上下文
    await this.updateContext(context, aiResponse.toolCalls);

    // 3. 检查状态转换条件
    const transition = await this.checkStateTransition(currentState, context);

    // 4. 执行状态转换
    if (transition) {
      await this.executeTransition(transition, context);
      return {
        newState: transition.to,
        message: await this.generateStateMessage(transition.to, context),
        updatedContext: context
      };
    }

    // 5. 保持当前状态，继续收集信息
    return {
      newState: currentState,
      message: aiResponse.message,
      updatedContext: context
    };
  }
}
```

### 2.2 智能状态判断

```typescript
class StateProgressAnalyzer {
  async analyzeCollectionProgress(
    state: ConversationState,
    context: ConversationContext
  ): Promise<StateAnalysisResult> {
    const requiredFields = this.getRequiredFieldsForState(state);
    const collectedFields = Object.keys(context.collectedData);
    
    const analysis: StateAnalysisResult = {
      currentState: state,
      requiredFields,
      collectedFields,
      missingFields: requiredFields.filter(field => !collectedFields.includes(field)),
      completionRate: collectedFields.length / requiredFields.length,
      canAdvance: false,
      nextQuestions: [],
      suggestedTransition: null
    };

    // 分析是否可以前进到下一状态
    analysis.canAdvance = this.canAdvanceToNextState(state, analysis);

    // 生成下一个问题
    if (!analysis.canAdvance) {
      analysis.nextQuestions = await this.generateNextQuestions(state, context, analysis.missingFields);
    } else {
      analysis.suggestedTransition = this.getNextState(state);
    }

    return analysis;
  }

  private getRequiredFieldsForState(state: ConversationState): string[] {
    const fieldMappings = {
      [ConversationState.COLLECTING_PERSONAL]: [
        'family_name', 'given_name', 'date_of_birth', 'country_of_birth', 'citizenship'
      ],
      [ConversationState.COLLECTING_CONTACT]: [
        'current_address', 'phone_number', 'email'
      ],
      [ConversationState.COLLECTING_EDUCATION]: [
        'highest_education', 'institution_name', 'field_of_study', 'graduation_date'
      ],
      [ConversationState.COLLECTING_WORK]: [
        'current_job_title', 'employer_name', 'work_start_date', 'work_location'
      ],
      [ConversationState.COLLECTING_IMMIGRATION]: [
        'previous_canada_visits', 'visa_refusal_history', 'immigration_status'
      ],
      [ConversationState.COLLECTING_FAMILY]: [
        'marital_status', 'spouse_info', 'children_info'
      ]
    };

    return fieldMappings[state] || [];
  }

  private async generateNextQuestions(
    state: ConversationState,
    context: ConversationContext,
    missingFields: string[]
  ): Promise<string[]> {
    const questionGenerator = new StateSpecificQuestionGenerator();
    return questionGenerator.generateQuestions(state, context, missingFields);
  }
}

class StateSpecificQuestionGenerator {
  async generateQuestions(
    state: ConversationState,
    context: ConversationContext,
    missingFields: string[]
  ): Promise<string[]> {
    switch (state) {
      case ConversationState.COLLECTING_PERSONAL:
        return this.generatePersonalQuestions(context, missingFields);
      
      case ConversationState.COLLECTING_CONTACT:
        return this.generateContactQuestions(context, missingFields);
      
      case ConversationState.COLLECTING_EDUCATION:
        return this.generateEducationQuestions(context, missingFields);
      
      case ConversationState.COLLECTING_WORK:
        return this.generateWorkQuestions(context, missingFields);
      
      default:
        return this.generateGenericQuestions(missingFields);
    }
  }

  private generatePersonalQuestions(
    context: ConversationContext, 
    missingFields: string[]
  ): string[] {
    const questions = [];
    
    if (missingFields.includes('family_name') || missingFields.includes('given_name')) {
      questions.push('请告诉我您的全名（姓和名）？');
    }
    
    if (missingFields.includes('date_of_birth')) {
      questions.push('请提供您的出生日期（年-月-日格式）？');
    }
    
    if (missingFields.includes('country_of_birth')) {
      questions.push('您是在哪个国家出生的？');
    }
    
    if (missingFields.includes('citizenship')) {
      const birthCountry = context.collectedData.country_of_birth;
      if (birthCountry && birthCountry !== 'Canada') {
        questions.push(`您现在还是${birthCountry}国籍吗？还是已经有了其他国籍？`);
      } else {
        questions.push('请告诉我您现在的国籍？');
      }
    }

    return questions;
  }

  private generateEducationQuestions(
    context: ConversationContext,
    missingFields: string[]
  ): string[] {
    const questions = [];
    
    if (missingFields.includes('highest_education')) {
      questions.push('请告诉我您的最高学历是什么？（如：高中、大专、本科、硕士、博士）');
    }
    
    if (missingFields.includes('institution_name')) {
      const education = context.collectedData.highest_education;
      if (education) {
        questions.push(`您的${education}是在哪所学校获得的？`);
      } else {
        questions.push('请提供您最高学历的毕业院校名称？');
      }
    }
    
    if (missingFields.includes('field_of_study')) {
      questions.push('您学习的专业或研究领域是什么？');
    }
    
    if (missingFields.includes('graduation_date')) {
      questions.push('您是什么时候毕业的？请提供具体的毕业日期。');
    }

    return questions;
  }
}
```

## 3. 多模态输入处理工作流

### 3.1 文档上传处理流程

```typescript
class MultiModalProcessor {
  async processDocumentUpload(
    conversationId: string,
    file: Buffer,
    filename: string
  ): Promise<DocumentProcessingResult> {
    // 1. 文档类型识别
    const docType = await this.detectDocumentType(file, filename);
    
    // 2. OCR文字识别
    const ocrResult = await this.performOCR(file, docType);
    
    // 3. AI信息提取
    const extractionResult = await this.extractInfoWithAI(ocrResult.text, docType);
    
    // 4. 数据验证和清洗
    const validatedData = await this.validateExtractedData(extractionResult, docType);
    
    // 5. 生成用户确认对话
    const confirmationMessage = await this.generateConfirmationMessage(
      validatedData, 
      docType
    );
    
    return {
      documentType: docType,
      extractedData: validatedData,
      confidence: extractionResult.confidence,
      confirmationMessage,
      needsReview: validatedData.confidence < 0.8
    };
  }

  private async extractInfoWithAI(
    ocrText: string, 
    docType: string
  ): Promise<ExtractionResult> {
    const prompt = this.buildDocumentExtractionPrompt(ocrText, docType);
    
    const aiRequest: AIServiceRequest = {
      conversationId: 'document_processing',
      message: prompt,
      context: { currentStep: 'document_processing' },
      tools: this.getDocumentExtractionTools(docType)
    };

    const aiResponse = await this.aiService.chat(aiRequest);
    
    return {
      extractedData: this.processToolCalls(aiResponse.toolCalls),
      confidence: aiResponse.confidence,
      reasoning: aiResponse.reasoning
    };
  }

  private buildDocumentExtractionPrompt(ocrText: string, docType: string): string {
    const prompts = {
      'passport': `
请从以下护照OCR文本中提取个人信息：

${ocrText}

请提取：姓名、出生日期、出生地、国籍、护照号码等信息。
如果某些信息不清晰或无法确定，请标注不确定性。`,

      'diploma': `
请从以下学历证书OCR文本中提取教育信息：

${ocrText}

请提取：学校名称、学历层次、专业、毕业日期、学位等信息。`,

      'employment_letter': `
请从以下工作证明OCR文本中提取工作信息：

${ocrText}

请提取：公司名称、职位、工作开始日期、工资、工作地点等信息。`
    };

    return prompts[docType] || `请分析以下文档内容并提取相关信息：\n${ocrText}`;
  }
}
```

### 3.2 智能信息验证工作流

```typescript
class InformationValidator {
  async validateExtractedData(
    data: any, 
    source: 'user_input' | 'document_ocr',
    context: ConversationContext
  ): Promise<ValidationResult> {
    const validationResults: FieldValidation[] = [];
    
    // 1. 单字段验证
    for (const [field, value] of Object.entries(data)) {
      const fieldValidation = await this.validateField(field, value, source);
      validationResults.push(fieldValidation);
    }
    
    // 2. 跨字段逻辑验证
    const crossValidation = await this.crossValidateFields(data, context);
    
    // 3. 历史数据一致性验证
    const consistencyValidation = await this.validateConsistency(data, context);
    
    // 4. 生成综合验证结果
    return this.generateValidationResult(
      validationResults, 
      crossValidation, 
      consistencyValidation
    );
  }

  private async validateField(
    field: string, 
    value: any, 
    source: string
  ): Promise<FieldValidation> {
    const validators = {
      'date_of_birth': this.validateDateOfBirth,
      'phone_number': this.validatePhoneNumber,
      'email': this.validateEmail,
      'passport_number': this.validatePassportNumber,
      'postal_code': this.validatePostalCode
    };

    const validator = validators[field];
    if (validator) {
      return validator(value, source);
    }

    // 通用验证
    return {
      field,
      value,
      isValid: true,
      confidence: source === 'document_ocr' ? 0.8 : 0.9,
      suggestions: []
    };
  }

  private async crossValidateFields(
    data: any, 
    context: ConversationContext
  ): Promise<CrossValidationResult> {
    const issues = [];
    
    // 年龄与教育背景一致性
    if (data.date_of_birth && data.graduation_date) {
      const birthDate = new Date(data.date_of_birth);
      const gradDate = new Date(data.graduation_date);
      const ageAtGraduation = gradDate.getFullYear() - birthDate.getFullYear();
      
      if (ageAtGraduation < 16) {
        issues.push({
          type: 'age_education_inconsistency',
          message: '毕业时年龄似乎过小，请核实出生日期或毕业日期',
          fields: ['date_of_birth', 'graduation_date'],
          severity: 'warning'
        });
      }
    }
    
    // 地址与电话号码一致性
    if (data.current_address && data.phone_number) {
      const addressCountry = this.extractCountryFromAddress(data.current_address);
      const phoneCountry = this.extractCountryFromPhone(data.phone_number);
      
      if (addressCountry !== phoneCountry) {
        issues.push({
          type: 'location_inconsistency',
          message: '居住地址与电话号码的国家/地区不匹配',
          fields: ['current_address', 'phone_number'],
          severity: 'info'
        });
      }
    }

    return {
      hasIssues: issues.length > 0,
      issues,
      overallConfidence: issues.length > 0 ? 0.7 : 0.9
    };
  }
}
```

## 4. 表格完成度智能跟踪

### 4.1 动态进度计算

```typescript
class FormCompletionTracker {
  async calculateCompletionStatus(
    formType: string,
    collectedData: any,
    formTemplate: FormTemplate
  ): Promise<CompletionStatus> {
    // 1. 基础完成度计算
    const basicCompletion = this.calculateBasicCompletion(collectedData, formTemplate);
    
    // 2. 权重完成度计算
    const weightedCompletion = this.calculateWeightedCompletion(collectedData, formTemplate);
    
    // 3. 质量得分计算
    const qualityScore = await this.calculateQualityScore(collectedData);
    
    // 4. 准确性评估
    const accuracyScore = await this.calculateAccuracyScore(collectedData);
    
    return {
      basicCompletionRate: basicCompletion.rate,
      weightedCompletionRate: weightedCompletion.rate,
      qualityScore: qualityScore,
      accuracyScore: accuracyScore,
      overallScore: this.calculateOverallScore(
        weightedCompletion.rate,
        qualityScore,
        accuracyScore
      ),
      missingFields: basicCompletion.missingFields,
      problematicFields: weightedCompletion.problematicFields,
      nextSteps: await this.generateNextSteps(collectedData, formTemplate),
      canSubmit: this.canSubmitForm(basicCompletion, qualityScore, accuracyScore)
    };
  }

  private calculateWeightedCompletion(
    collectedData: any,
    formTemplate: FormTemplate
  ): WeightedCompletionResult {
    const fieldWeights = {
      // 个人信息 - 高权重
      'family_name': 10,
      'given_name': 10,
      'date_of_birth': 10,
      'citizenship': 8,
      
      // 联系信息 - 中权重  
      'current_address': 7,
      'phone_number': 6,
      'email': 6,
      
      // 教育背景 - 高权重
      'highest_education': 8,
      'institution_name': 7,
      'graduation_date': 6,
      
      // 工作信息 - 高权重
      'current_job_title': 8,
      'employer_name': 8,
      'work_start_date': 6,
      
      // 可选信息 - 低权重
      'middle_name': 2,
      'preferred_name': 1
    };

    let totalWeight = 0;
    let completedWeight = 0;
    const problematicFields = [];

    for (const [field, weight] of Object.entries(fieldWeights)) {
      totalWeight += weight;
      
      const value = collectedData[field];
      if (value && value !== '') {
        // 检查数据质量
        const quality = this.assessFieldQuality(field, value);
        if (quality.score > 0.7) {
          completedWeight += weight;
        } else {
          completedWeight += weight * quality.score;
          problematicFields.push({
            field,
            issue: quality.issues,
            weight
          });
        }
      }
    }

    return {
      rate: completedWeight / totalWeight,
      problematicFields,
      details: {
        totalWeight,
        completedWeight,
        weightedScore: completedWeight / totalWeight
      }
    };
  }

  private async generateNextSteps(
    collectedData: any,
    formTemplate: FormTemplate
  ): Promise<NextStep[]> {
    const nextSteps = [];
    
    // 1. 识别最重要的缺失信息
    const criticalMissing = this.identifyCriticalMissingFields(collectedData, formTemplate);
    if (criticalMissing.length > 0) {
      nextSteps.push({
        type: 'collect_critical_info',
        priority: 'high',
        description: '收集关键缺失信息',
        fields: criticalMissing,
        estimatedTime: criticalMissing.length * 2 // 每个字段2分钟
      });
    }
    
    // 2. 验证可疑信息
    const suspiciousFields = this.identifySuspiciousFields(collectedData);
    if (suspiciousFields.length > 0) {
      nextSteps.push({
        type: 'verify_suspicious_info',
        priority: 'medium',
        description: '验证可疑信息',
        fields: suspiciousFields,
        estimatedTime: suspiciousFields.length * 1.5
      });
    }
    
    // 3. 补充可选但有价值的信息
    const valuableOptional = this.identifyValuableOptionalFields(collectedData, formTemplate);
    if (valuableOptional.length > 0) {
      nextSteps.push({
        type: 'collect_optional_info',
        priority: 'low',
        description: '补充有价值的可选信息',
        fields: valuableOptional,
        estimatedTime: valuableOptional.length * 1
      });
    }

    return nextSteps;
  }
}
```

## 5. 智能错误恢复工作流

### 5.1 上下文恢复机制

```typescript
class ConversationRecovery {
  async recoverFromError(
    conversationId: string,
    error: ConversationError,
    lastKnownState: ConversationState
  ): Promise<RecoveryResult> {
    // 1. 错误分析
    const errorAnalysis = this.analyzeError(error);
    
    // 2. 状态恢复策略选择
    const recoveryStrategy = this.selectRecoveryStrategy(errorAnalysis, lastKnownState);
    
    // 3. 执行恢复流程
    const recoveryResult = await this.executeRecovery(recoveryStrategy, conversationId);
    
    return recoveryResult;
  }

  private selectRecoveryStrategy(
    errorAnalysis: ErrorAnalysis,
    lastKnownState: ConversationState
  ): RecoveryStrategy {
    switch (errorAnalysis.type) {
      case 'AI_SERVICE_UNAVAILABLE':
        return {
          type: 'fallback_to_manual',
          steps: [
            'save_current_context',
            'switch_to_manual_mode', 
            'notify_user_of_fallback'
          ],
          estimatedRecoveryTime: 30000 // 30秒
        };
        
      case 'PARSING_ERROR':
        return {
          type: 'clarification_request',
          steps: [
            'analyze_unclear_input',
            'generate_clarification_questions',
            'prompt_user_for_clarification'
          ],
          estimatedRecoveryTime: 5000
        };
        
      case 'STATE_CORRUPTION':
        return {
          type: 'state_reconstruction',
          steps: [
            'load_last_valid_checkpoint',
            'replay_valid_interactions',
            'verify_state_consistency'
          ],
          estimatedRecoveryTime: 10000
        };
        
      default:
        return {
          type: 'graceful_restart',
          steps: [
            'preserve_collected_data',
            'restart_conversation',
            'brief_user_on_restart'
          ],
          estimatedRecoveryTime: 15000
        };
    }
  }

  private async executeRecovery(
    strategy: RecoveryStrategy,
    conversationId: string
  ): Promise<RecoveryResult> {
    const startTime = Date.now();
    
    try {
      for (const step of strategy.steps) {
        await this.executeRecoveryStep(step, conversationId);
      }
      
      return {
        success: true,
        recoveryTime: Date.now() - startTime,
        strategy: strategy.type,
        message: this.generateRecoverySuccessMessage(strategy.type)
      };
      
    } catch (recoveryError) {
      return {
        success: false,
        recoveryTime: Date.now() - startTime,
        strategy: strategy.type,
        error: recoveryError.message,
        message: "很抱歉，遇到了技术问题。请刷新页面重新开始，您之前填写的信息已被保存。"
      };
    }
  }

  private generateRecoverySuccessMessage(strategyType: string): string {
    const messages = {
      'fallback_to_manual': '由于AI助手暂时不可用，已切换到手动填写模式。您可以直接编辑表格字段。',
      'clarification_request': '我需要更多信息来准确理解您的输入。请查看下面的具体问题。',
      'state_reconstruction': '已恢复您的对话状态，让我们继续之前的进度。',
      'graceful_restart': '已重新启动对话，您之前的信息已保存。让我们重新开始吧。'
    };
    
    return messages[strategyType] || '系统已恢复正常，让我们继续。';
  }
}
```

## 6. 工作流程监控和分析

### 6.1 实时工作流分析

```typescript
class WorkflowAnalytics {
  async analyzeConversationFlow(
    conversationId: string
  ): Promise<ConversationAnalytics> {
    const conversation = await this.getConversationHistory(conversationId);
    
    return {
      efficiency: this.calculateEfficiency(conversation),
      userSatisfaction: await this.estimateUserSatisfaction(conversation),
      completionPrediction: await this.predictCompletion(conversation),
      bottlenecks: this.identifyBottlenecks(conversation),
      recommendations: await this.generateRecommendations(conversation)
    };
  }

  private calculateEfficiency(conversation: ConversationHistory): EfficiencyMetrics {
    const totalInteractions = conversation.messages.length;
    const informationExtractions = conversation.messages.filter(
      msg => msg.toolCalls && msg.toolCalls.length > 0
    ).length;
    
    return {
      extractionRate: informationExtractions / totalInteractions,
      averageConfidence: this.calculateAverageConfidence(conversation),
      timePerField: this.calculateTimePerField(conversation),
      errorRate: this.calculateErrorRate(conversation)
    };
  }

  private async predictCompletion(
    conversation: ConversationHistory
  ): Promise<CompletionPrediction> {
    const currentProgress = this.calculateCurrentProgress(conversation);
    const averageInteractionTime = this.calculateAverageInteractionTime(conversation);
    const remainingFields = this.estimateRemainingFields(conversation);
    
    return {
      estimatedCompletion: currentProgress,
      estimatedRemainingTime: remainingFields * averageInteractionTime * 2,
      confidence: this.calculatePredictionConfidence(conversation),
      suggestedActions: this.generateCompletionSuggestions(conversation)
    };
  }

  private identifyBottlenecks(conversation: ConversationHistory): Bottleneck[] {
    const bottlenecks = [];
    
    // 识别重复澄清的字段
    const clarificationFields = this.findRepeatedClarifications(conversation);
    if (clarificationFields.length > 0) {
      bottlenecks.push({
        type: 'repeated_clarifications',
        fields: clarificationFields,
        impact: 'medium',
        suggestion: '考虑提供更清晰的示例或格式说明'
      });
    }
    
    // 识别长时间无响应的阶段
    const stalls = this.findConversationStalls(conversation);
    if (stalls.length > 0) {
      bottlenecks.push({
        type: 'conversation_stalls',
        occurrences: stalls,
        impact: 'high',
        suggestion: '在复杂问题前提供更多背景信息'
      });
    }
    
    return bottlenecks;
  }
}
```

这个详细的工作流程设计涵盖了：

✅ **完整用户交互流程** - 从开始到完成的每个步骤  
✅ **智能状态机管理** - 自动状态转换和进度跟踪  
✅ **多模态输入处理** - 文档上传和OCR集成  
✅ **智能验证机制** - 跨字段逻辑验证和一致性检查  
✅ **动态完成度跟踪** - 权重化进度计算和质量评估  
✅ **错误恢复机制** - 多种恢复策略和用户体验保障  
✅ **实时分析监控** - 工作流效率分析和瓶颈识别  

这个工作流程确保了AI助手能够提供流畅、智能、可靠的表格填写体验。