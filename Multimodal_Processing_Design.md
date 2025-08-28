# 多模态信息处理能力设计

## 1. 多模态处理架构概述

### 1.1 处理能力矩阵

```
输入类型        │ 处理引擎         │ AI能力          │ 输出格式
──────────────┼──────────────┼──────────────┼─────────────
护照/身份证件    │ OCR + AI分析    │ 信息提取+验证    │ 结构化数据
学历证书        │ OCR + AI分析    │ 教育信息提取     │ 结构化数据  
工作证明        │ OCR + AI分析    │ 工作信息提取     │ 结构化数据
银行流水        │ OCR + AI分析    │ 财务信息提取     │ 结构化数据
语音输入        │ STT + NLP      │ 语音转文字+理解   │ 文本+意图
图片标注        │ 图像识别 + AI   │ 内容理解+描述    │ 文本描述
手写文档        │ OCR + AI纠错   │ 手写识别+校正    │ 结构化数据
```

### 1.2 技术栈架构

```typescript
interface MultiModalStack {
  // OCR引擎
  ocrEngines: {
    tesseract: TesseractOCR;        // 开源OCR，支持多语言
    paddleOCR: PaddleOCR;           // 中文优化OCR
    azureOCR: AzureCognitiveOCR;    // 云端OCR备份
  };

  // 图像处理
  imageProcessing: {
    preprocessing: ImagePreprocessor;  // 图像预处理
    enhancement: ImageEnhancer;        // 图像增强
    segmentation: DocumentSegmenter;   // 文档分割
  };

  // 语音处理
  speechProcessing: {
    speechToText: WhisperSTT;         // 语音识别
    languageDetection: LanguageDetector; // 语言识别
    noiseReduction: AudioProcessor;    // 音频预处理
  };

  // AI理解
  aiUnderstanding: {
    documentAnalyzer: DocumentAI;     // 文档智能分析
    informationExtractor: InfoExtractor; // 信息提取
    validator: DataValidator;         // 数据验证
  };
}
```

## 2. 文档处理引擎

### 2.1 智能文档识别

```typescript
class DocumentClassifier {
  private classificationModels = {
    passport: new PassportClassifier(),
    diploma: new DiplomaClassifier(),
    employmentLetter: new EmploymentLetterClassifier(),
    bankStatement: new BankStatementClassifier(),
    identityCard: new IdentityCardClassifier()
  };

  async classifyDocument(
    imageBuffer: Buffer,
    filename: string
  ): Promise<DocumentClassificationResult> {
    // 1. 初步分类（基于文件名和图像特征）
    const preliminaryClass = await this.preliminaryClassification(imageBuffer, filename);

    // 2. 深度分析（OCR + AI理解）
    const ocrText = await this.performOCR(imageBuffer);
    const deepAnalysis = await this.deepClassification(ocrText, preliminaryClass);

    // 3. 综合判断
    const finalClassification = this.combineClassificationResults(
      preliminaryClass,
      deepAnalysis
    );

    return {
      documentType: finalClassification.type,
      confidence: finalClassification.confidence,
      features: finalClassification.features,
      extractionStrategy: this.selectExtractionStrategy(finalClassification.type)
    };
  }

  private async deepClassification(
    ocrText: string,
    preliminaryClass: PreliminaryClassification
  ): Promise<DeepClassificationResult> {
    // 使用AI分析文档内容特征
    const prompt = `
请分析以下文档内容，判断文档类型：

${ocrText}

可能的文档类型：
- passport（护照）：包含姓名、出生日期、护照号、签发日期等
- diploma（学历证书）：包含学校名称、学位、专业、毕业日期等  
- employment_letter（工作证明）：包含公司信息、职位、薪资、工作时间等
- bank_statement（银行流水）：包含账户信息、交易记录、余额等
- identity_card（身份证）：包含身份证号、姓名、地址等

请返回：
1. 最可能的文档类型
2. 置信度评分（0-1）
3. 关键识别特征
`;

    const aiResponse = await this.aiService.analyze(prompt);
    return this.parseClassificationResponse(aiResponse);
  }

  private selectExtractionStrategy(documentType: string): ExtractionStrategy {
    const strategies = {
      'passport': new PassportExtractionStrategy(),
      'diploma': new DiplomaExtractionStrategy(),
      'employment_letter': new EmploymentExtractionStrategy(),
      'bank_statement': new BankStatementExtractionStrategy(),
      'identity_card': new IdentityCardExtractionStrategy()
    };

    return strategies[documentType] || new GenericExtractionStrategy();
  }
}
```

### 2.2 专业文档信息提取器

```typescript
class PassportExtractionStrategy implements ExtractionStrategy {
  async extractInformation(
    ocrText: string,
    imageBuffer: Buffer
  ): Promise<ExtractionResult> {
    // 1. 预处理OCR文本
    const cleanedText = this.preprocessPassportText(ocrText);

    // 2. 模式匹配提取
    const patternExtraction = this.extractWithPatterns(cleanedText);

    // 3. AI辅助提取
    const aiExtraction = await this.extractWithAI(cleanedText);

    // 4. 结果合并与验证
    const mergedResult = this.mergeExtractionResults(patternExtraction, aiExtraction);
    const validatedResult = await this.validatePassportData(mergedResult);

    return {
      extractedData: validatedResult.data,
      confidence: validatedResult.confidence,
      missingFields: validatedResult.missingFields,
      suggestedCorrections: validatedResult.corrections
    };
  }

  private extractWithPatterns(text: string): PatternExtractionResult {
    const patterns = {
      // 护照号模式（各国护照号格式）
      passportNumber: [
        /P\s*<\s*CHN\s*([A-Z0-9]{8,9})/i,        // 中国护照MRZ格式
        /护照号[码]?[:：]?\s*([A-Z0-9]{8,9})/i,    // 中文护照号
        /Passport\s*No\.?\s*[:：]?\s*([A-Z0-9]{8,9})/i // 英文护照号
      ],

      // 姓名模式
      name: [
        /姓名[:：]?\s*([^\n\r]{2,20})/,           // 中文姓名
        /Name[:：]?\s*([A-Z\s]{2,50})/i,         // 英文姓名
        /[A-Z]{2,}<<([A-Z\s<]{2,50})/           // MRZ格式姓名
      ],

      // 出生日期模式
      dateOfBirth: [
        /出生日期[:：]?\s*(\d{4}[年\-\/]\d{1,2}[月\-\/]\d{1,2})/,
        /Date\s*of\s*Birth[:：]?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})/i,
        /(\d{2})(\d{2})(\d{2})\d/               // MRZ日期格式
      ],

      // 签发日期
      issueDate: [
        /签发日期[:：]?\s*(\d{4}[年\-\/]\d{1,2}[月\-\/]\d{1,2})/,
        /Date\s*of\s*Issue[:：]?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})/i
      ],

      // 有效期
      expiryDate: [
        /有效期至[:：]?\s*(\d{4}[年\-\/]\d{1,2}[月\-\/]\d{1,2})/,
        /Valid\s*Until[:：]?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})/i
      ]
    };

    const results = {};
    for (const [field, fieldPatterns] of Object.entries(patterns)) {
      for (const pattern of fieldPatterns) {
        const match = text.match(pattern);
        if (match) {
          results[field] = {
            value: match[1].trim(),
            confidence: this.calculatePatternConfidence(pattern, match),
            source: 'pattern_matching'
          };
          break;
        }
      }
    }

    return results;
  }

  private async extractWithAI(text: string): Promise<AIExtractionResult> {
    const prompt = `
请从以下护照OCR文本中提取信息：

${text}

请提取以下信息（如果存在）：
1. 护照号码 (passport_number)
2. 姓名 (full_name)
3. 出生日期 (date_of_birth) - 格式：YYYY-MM-DD
4. 出生地 (place_of_birth)
5. 国籍 (nationality)
6. 性别 (gender)
7. 签发日期 (issue_date) - 格式：YYYY-MM-DD
8. 有效期 (expiry_date) - 格式：YYYY-MM-DD
9. 签发机关 (issuing_authority)

请以JSON格式返回，并为每个字段标注置信度（0-1）：

{
  "passport_number": {"value": "...", "confidence": 0.95},
  "full_name": {"value": "...", "confidence": 0.90},
  ...
}

如果某个信息不存在或不确定，请设置置信度为0。
`;

    try {
      const response = await this.aiService.extractStructuredInfo(prompt);
      return this.parseAIExtractionResponse(response);
    } catch (error) {
      this.logger.error('AI extraction failed for passport', error);
      return { extractedFields: {}, confidence: 0.1 };
    }
  }

  private async validatePassportData(
    data: ExtractionResult
  ): Promise<ValidationResult> {
    const validations = [];

    // 护照号验证
    if (data.passport_number) {
      const passportValidation = this.validatePassportNumber(data.passport_number);
      validations.push(passportValidation);
    }

    // 日期验证
    if (data.date_of_birth) {
      const birthDateValidation = this.validateBirthDate(data.date_of_birth);
      validations.push(birthDateValidation);
    }

    // 日期逻辑验证
    if (data.issue_date && data.expiry_date) {
      const dateLogicValidation = this.validateDateLogic(data.issue_date, data.expiry_date);
      validations.push(dateLogicValidation);
    }

    return this.combineValidations(validations);
  }
}

class DiplomaExtractionStrategy implements ExtractionStrategy {
  async extractInformation(
    ocrText: string,
    imageBuffer: Buffer
  ): Promise<ExtractionResult> {
    // 学历证书专用提取逻辑
    const cleanedText = this.preprocessDiplomaText(ocrText);

    // 学历证书特征识别
    const diplomaFeatures = this.identifyDiplomaFeatures(cleanedText);

    // 信息提取
    const extractedInfo = await this.extractDiplomaInfo(cleanedText, diplomaFeatures);

    // 验证和标准化
    const validatedInfo = await this.validateDiplomaInfo(extractedInfo);

    return validatedInfo;
  }

  private async extractDiplomaInfo(
    text: string,
    features: DiplomaFeatures
  ): Promise<DiplomaInfo> {
    const prompt = `
请从以下学历证书文本中提取教育信息：

${text}

证书特征：${JSON.stringify(features)}

请提取：
1. 学校全称 (institution_name)
2. 学历层次 (degree_level) - 如：学士、硕士、博士等
3. 专业名称 (field_of_study)
4. 毕业日期 (graduation_date) - 格式：YYYY-MM-DD
5. 学位类型 (degree_type) - 如：工学学士、文学硕士等
6. 学制 (duration) - 如：4年、2年等
7. 证书编号 (certificate_number)
8. 颁发日期 (issue_date) - 格式：YYYY-MM-DD

请考虑中英文对照和不同学历制度的差异。
`;

    const aiResponse = await this.aiService.extractStructuredInfo(prompt);
    return this.parseDiplomaResponse(aiResponse);
  }

  private validateDiplomaInfo(info: DiplomaInfo): Promise<ValidationResult> {
    // 学历证书专用验证逻辑
    const validations = [
      this.validateInstitutionName(info.institution_name),
      this.validateDegreeLevel(info.degree_level),
      this.validateGraduationDate(info.graduation_date),
      this.validateFieldOfStudy(info.field_of_study)
    ];

    return Promise.all(validations).then(results => 
      this.combineValidationResults(results)
    );
  }
}
```

## 3. 语音输入处理

### 3.1 多语言语音识别

```typescript
class SpeechToTextProcessor {
  private whisperModel: WhisperModel;
  private languageDetector: LanguageDetector;

  async processAudioInput(
    audioBuffer: Buffer,
    conversationId: string
  ): Promise<SpeechProcessingResult> {
    // 1. 音频预处理
    const processedAudio = await this.preprocessAudio(audioBuffer);

    // 2. 语言检测
    const detectedLanguage = await this.languageDetector.detect(processedAudio);

    // 3. 语音转文字
    const transcription = await this.whisperModel.transcribe(
      processedAudio,
      detectedLanguage
    );

    // 4. 后处理和修正
    const correctedText = await this.correctTranscription(transcription, detectedLanguage);

    // 5. 与AI对话集成
    const conversationIntegration = await this.integrateWithConversation(
      correctedText,
      conversationId
    );

    return {
      originalTranscription: transcription.text,
      correctedText: correctedText,
      confidence: transcription.confidence,
      language: detectedLanguage,
      conversationIntegration: conversationIntegration
    };
  }

  private async preprocessAudio(audioBuffer: Buffer): Promise<ProcessedAudio> {
    // 音频格式转换和质量优化
    return {
      format: 'wav',
      sampleRate: 16000,
      channels: 1,
      buffer: await this.audioConverter.convert(audioBuffer, {
        format: 'wav',
        sampleRate: 16000,
        channels: 1
      })
    };
  }

  private async correctTranscription(
    transcription: TranscriptionResult,
    language: string
  ): Promise<string> {
    // 针对移民表格领域的语音识别修正
    const corrections = {
      'zh': [
        { pattern: /护照号码/, replacement: '护照号码' },
        { pattern: /出生日期/, replacement: '出生日期' },
        { pattern: /毕业证书/, replacement: '毕业证书' }
      ],
      'en': [
        { pattern: /passport number/i, replacement: 'passport number' },
        { pattern: /date of birth/i, replacement: 'date of birth' },
        { pattern: /graduation certificate/i, replacement: 'graduation certificate' }
      ]
    };

    let correctedText = transcription.text;
    const languageCorrections = corrections[language] || [];

    for (const correction of languageCorrections) {
      correctedText = correctedText.replace(correction.pattern, correction.replacement);
    }

    return correctedText;
  }

  private async integrateWithConversation(
    text: string,
    conversationId: string
  ): Promise<ConversationIntegrationResult> {
    // 将语音转文字结果集成到AI对话流程
    const conversation = await this.conversationManager.getConversation(conversationId);
    
    return await this.aiOrchestrator.processUserMessage({
      conversationId,
      message: text,
      source: 'voice_input',
      context: conversation.context
    });
  }
}
```

### 3.2 语音命令识别

```typescript
class VoiceCommandProcessor {
  private commandPatterns = {
    'zh': {
      'save_form': ['保存表格', '保存信息', '暂存'],
      'next_section': ['下一部分', '继续', '下一个'],
      'previous_section': ['上一部分', '返回', '回到上面'],
      'repeat_question': ['重复问题', '再说一遍', '没听清'],
      'clear_field': ['清空字段', '删除信息', '重新输入'],
      'submit_form': ['提交表格', '完成填写', '提交申请']
    },
    'en': {
      'save_form': ['save form', 'save information', 'save progress'],
      'next_section': ['next section', 'continue', 'next'],
      'previous_section': ['previous section', 'go back', 'back'],
      'repeat_question': ['repeat question', 'say again', 'repeat'],
      'clear_field': ['clear field', 'delete information', 'start over'],
      'submit_form': ['submit form', 'complete form', 'submit application']
    }
  };

  async processVoiceCommand(
    text: string,
    language: string,
    conversationId: string
  ): Promise<VoiceCommandResult> {
    // 1. 识别命令类型
    const commandType = this.identifyCommand(text, language);

    if (commandType) {
      // 2. 执行命令
      const executionResult = await this.executeCommand(commandType, conversationId);
      
      return {
        isCommand: true,
        commandType,
        executionResult,
        response: this.generateCommandResponse(commandType, executionResult, language)
      };
    }

    // 3. 不是命令，当作普通对话处理
    return {
      isCommand: false,
      commandType: null,
      response: null
    };
  }

  private identifyCommand(text: string, language: string): string | null {
    const patterns = this.commandPatterns[language] || this.commandPatterns['en'];
    
    for (const [command, phrases] of Object.entries(patterns)) {
      for (const phrase of phrases) {
        if (text.toLowerCase().includes(phrase.toLowerCase())) {
          return command;
        }
      }
    }

    return null;
  }

  private async executeCommand(
    commandType: string,
    conversationId: string
  ): Promise<CommandExecutionResult> {
    switch (commandType) {
      case 'save_form':
        return await this.saveFormProgress(conversationId);
      
      case 'next_section':
        return await this.moveToNextSection(conversationId);
      
      case 'repeat_question':
        return await this.repeatLastQuestion(conversationId);
      
      case 'submit_form':
        return await this.submitForm(conversationId);
      
      default:
        return { success: false, message: '未知命令' };
    }
  }
}
```

## 4. 图像处理和增强

### 4.1 文档图像预处理

```typescript
class DocumentImageProcessor {
  async preprocessDocumentImage(
    imageBuffer: Buffer,
    documentType: string
  ): Promise<ProcessedImageResult> {
    // 1. 图像质量分析
    const qualityAnalysis = await this.analyzeImageQuality(imageBuffer);

    // 2. 自动增强处理
    const enhancedImage = await this.enhanceImage(imageBuffer, qualityAnalysis);

    // 3. 文档分割和区域识别
    const documentRegions = await this.segmentDocument(enhancedImage, documentType);

    // 4. OCR优化预处理
    const ocrOptimizedImage = await this.optimizeForOCR(enhancedImage, documentRegions);

    return {
      originalImage: imageBuffer,
      enhancedImage: ocrOptimizedImage,
      qualityScore: qualityAnalysis.overallScore,
      regions: documentRegions,
      processingSteps: qualityAnalysis.appliedEnhancements
    };
  }

  private async analyzeImageQuality(imageBuffer: Buffer): Promise<ImageQualityAnalysis> {
    const image = await sharp(imageBuffer);
    const metadata = await image.metadata();
    const stats = await image.stats();

    // 分析各项质量指标
    const analysis = {
      resolution: this.analyzeResolution(metadata),
      brightness: this.analyzeBrightness(stats),
      contrast: this.analyzeContrast(stats),
      sharpness: await this.analyzeSharpness(image),
      rotation: await this.detectRotation(image),
      noise: await this.detectNoise(image)
    };

    // 计算综合质量分数
    const overallScore = this.calculateOverallQuality(analysis);

    return {
      ...analysis,
      overallScore,
      needsEnhancement: overallScore < 0.7,
      recommendedEnhancements: this.recommendEnhancements(analysis)
    };
  }

  private async enhanceImage(
    imageBuffer: Buffer,
    qualityAnalysis: ImageQualityAnalysis
  ): Promise<Buffer> {
    let processedImage = sharp(imageBuffer);

    // 根据质量分析结果应用相应的增强处理
    for (const enhancement of qualityAnalysis.recommendedEnhancements) {
      switch (enhancement.type) {
        case 'rotation':
          processedImage = processedImage.rotate(enhancement.angle);
          break;

        case 'brightness':
          processedImage = processedImage.modulate({
            brightness: enhancement.value
          });
          break;

        case 'contrast':
          processedImage = processedImage.modulate({
            contrast: enhancement.value
          });
          break;

        case 'sharpen':
          processedImage = processedImage.sharpen(enhancement.parameters);
          break;

        case 'denoise':
          processedImage = processedImage.blur(enhancement.radius);
          break;

        case 'resize':
          processedImage = processedImage.resize(
            enhancement.width,
            enhancement.height,
            { fit: 'inside', withoutEnlargement: true }
          );
          break;
      }
    }

    return await processedImage.png().toBuffer();
  }

  private async segmentDocument(
    imageBuffer: Buffer,
    documentType: string
  ): Promise<DocumentRegion[]> {
    // 使用计算机视觉技术分割文档区域
    const segmentationStrategies = {
      'passport': this.segmentPassport,
      'diploma': this.segmentDiploma,
      'employment_letter': this.segmentEmploymentLetter,
      'bank_statement': this.segmentBankStatement
    };

    const strategy = segmentationStrategies[documentType] || this.genericSegmentation;
    return await strategy.call(this, imageBuffer);
  }

  private async segmentPassport(imageBuffer: Buffer): Promise<DocumentRegion[]> {
    // 护照特定的区域分割逻辑
    const regions = [
      {
        name: 'personal_info_section',
        bbox: { x: 50, y: 100, width: 300, height: 200 },
        confidence: 0.9,
        expectedContent: ['name', 'date_of_birth', 'place_of_birth']
      },
      {
        name: 'passport_number_section', 
        bbox: { x: 50, y: 320, width: 300, height: 50 },
        confidence: 0.95,
        expectedContent: ['passport_number']
      },
      {
        name: 'photo_section',
        bbox: { x: 400, y: 100, width: 150, height: 180 },
        confidence: 0.8,
        expectedContent: ['photo']
      },
      {
        name: 'mrz_section',
        bbox: { x: 50, y: 450, width: 500, height: 60 },
        confidence: 0.9,
        expectedContent: ['mrz_line1', 'mrz_line2']
      }
    ];

    return regions;
  }
}
```

## 5. 实时协作和同步

### 5.1 多模态输入协调

```typescript
class MultiModalCoordinator {
  private activeInputs: Map<string, ActiveInput> = new Map();

  async coordinateMultiModalInput(
    conversationId: string,
    inputType: 'text' | 'voice' | 'document' | 'image',
    inputData: any
  ): Promise<CoordinationResult> {
    // 1. 检查当前活跃输入
    const currentInputs = this.getActiveInputs(conversationId);

    // 2. 处理输入冲突
    const conflictResolution = await this.resolveInputConflicts(
      currentInputs,
      inputType,
      inputData
    );

    // 3. 协调处理策略
    const processingStrategy = this.determineProcessingStrategy(
      conflictResolution,
      inputType
    );

    // 4. 执行协调处理
    const result = await this.executeCoordinatedProcessing(
      processingStrategy,
      conversationId,
      inputData
    );

    return result;
  }

  private async resolveInputConflicts(
    currentInputs: ActiveInput[],
    newInputType: string,
    newInputData: any
  ): Promise<ConflictResolution> {
    const conflicts = [];

    for (const activeInput of currentInputs) {
      if (this.hasConflict(activeInput, newInputType, newInputData)) {
        conflicts.push({
          activeInput,
          conflictType: this.identifyConflictType(activeInput, newInputType),
          resolution: this.suggestResolution(activeInput, newInputType)
        });
      }
    }

    return {
      hasConflicts: conflicts.length > 0,
      conflicts,
      recommendedAction: this.determineRecommendedAction(conflicts)
    };
  }

  private determineProcessingStrategy(
    conflictResolution: ConflictResolution,
    inputType: string
  ): ProcessingStrategy {
    if (!conflictResolution.hasConflicts) {
      return {
        type: 'direct_processing',
        priority: this.getInputPriority(inputType),
        concurrency: 'allow'
      };
    }

    switch (conflictResolution.recommendedAction) {
      case 'queue_input':
        return {
          type: 'queued_processing',
          priority: this.getInputPriority(inputType),
          concurrency: 'queue'
        };

      case 'merge_inputs':
        return {
          type: 'merged_processing',
          priority: 'high',
          concurrency: 'synchronized'
        };

      case 'replace_input':
        return {
          type: 'replacement_processing',
          priority: 'high',
          concurrency: 'exclusive'
        };

      default:
        return {
          type: 'fallback_processing',
          priority: 'normal',
          concurrency: 'allow'
        };
    }
  }
}
```

## 6. 性能优化和缓存

### 6.1 多模态处理优化

```typescript
class MultiModalOptimizer {
  private processingCache: LRUCache<string, ProcessingResult>;
  private modelCache: Map<string, any>;

  async optimizeProcessing(
    inputType: string,
    inputData: any,
    context: ProcessingContext
  ): Promise<OptimizedProcessingPlan> {
    // 1. 缓存检查
    const cachedResult = await this.checkCache(inputType, inputData);
    if (cachedResult) {
      return {
        useCache: true,
        cachedResult,
        processingTime: 10, // 缓存命中，极快返回
        confidence: cachedResult.confidence
      };
    }

    // 2. 资源可用性检查
    const resourceStatus = await this.checkResourceAvailability();

    // 3. 处理策略优化
    const optimizedStrategy = this.optimizeStrategy(
      inputType,
      resourceStatus,
      context
    );

    // 4. 批处理机会识别
    const batchOpportunity = await this.identifyBatchOpportunity(
      inputType,
      context
    );

    return {
      useCache: false,
      strategy: optimizedStrategy,
      batchProcessing: batchOpportunity,
      estimatedTime: this.estimateProcessingTime(optimizedStrategy),
      recommendedConcurrency: this.recommendConcurrency(resourceStatus)
    };
  }

  private async checkCache(
    inputType: string,
    inputData: any
  ): Promise<ProcessingResult | null> {
    const cacheKey = this.generateCacheKey(inputType, inputData);
    
    // 检查内存缓存
    const memoryCached = this.processingCache.get(cacheKey);
    if (memoryCached && this.isCacheValid(memoryCached)) {
      return memoryCached;
    }

    // 检查Redis缓存
    const redisCached = await this.redis.get(`multimodal:${cacheKey}`);
    if (redisCached) {
      const parsed = JSON.parse(redisCached);
      if (this.isCacheValid(parsed)) {
        // 回填内存缓存
        this.processingCache.set(cacheKey, parsed);
        return parsed;
      }
    }

    return null;
  }

  private optimizeStrategy(
    inputType: string,
    resourceStatus: ResourceStatus,
    context: ProcessingContext
  ): OptimizedStrategy {
    const strategies = {
      'document_ocr': {
        lowResource: 'lightweight_ocr',
        normalResource: 'standard_ocr',
        highResource: 'premium_ocr_with_ai'
      },
      'speech_processing': {
        lowResource: 'basic_stt',
        normalResource: 'whisper_small',
        highResource: 'whisper_large_with_enhancement'
      },
      'image_processing': {
        lowResource: 'basic_enhancement',
        normalResource: 'standard_enhancement',
        highResource: 'ai_powered_enhancement'
      }
    };

    const resourceLevel = this.determineResourceLevel(resourceStatus);
    return strategies[inputType]?.[resourceLevel] || 'fallback_strategy';
  }

  async processWithOptimization(
    plan: OptimizedProcessingPlan,
    inputData: any
  ): Promise<ProcessingResult> {
    if (plan.useCache) {
      return plan.cachedResult;
    }

    // 执行优化后的处理流程
    const startTime = Date.now();
    
    try {
      let result: ProcessingResult;

      if (plan.batchProcessing?.enabled) {
        result = await this.executeBatchProcessing(plan, inputData);
      } else {
        result = await this.executeSingleProcessing(plan, inputData);
      }

      const processingTime = Date.now() - startTime;
      result.processingTime = processingTime;

      // 缓存结果
      await this.cacheResult(result, inputData);

      return result;

    } catch (error) {
      this.logger.error('Optimized processing failed', error);
      
      // 降级处理
      return await this.executeFallbackProcessing(inputData);
    }
  }

  private async cacheResult(
    result: ProcessingResult,
    inputData: any
  ): Promise<void> {
    const cacheKey = this.generateCacheKey(result.inputType, inputData);
    
    // 内存缓存
    this.processingCache.set(cacheKey, result);

    // Redis缓存（较长时间）
    await this.redis.setex(
      `multimodal:${cacheKey}`,
      this.getCacheTTL(result),
      JSON.stringify(result)
    );
  }
}
```

这个多模态处理设计提供了：

✅ **完整的文档处理能力** - 支持护照、学历证书、工作证明等多种文档  
✅ **智能文档分类** - 自动识别文档类型和提取策略  
✅ **专业信息提取** - 针对不同文档类型的专用提取逻辑  
✅ **多语言语音处理** - 支持中英文语音输入和命令识别  
✅ **图像质量优化** - 自动图像增强和OCR优化  
✅ **实时协作协调** - 多模态输入的冲突处理和协调  
✅ **性能优化策略** - 缓存机制和资源优化  

这个方案能够显著提升用户体验，让用户可以通过多种方式便捷地输入信息。