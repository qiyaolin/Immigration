// Smart Data Validator - AI驱动的智能数据验证和清洗系统
import { aiService, AIMessage } from './aiService';
import { logger } from '../config/logging';

/**
 * 智能数据验证器
 * 提供AI驱动的数据验证、清洗和质量保证功能
 */

// 验证规则类型定义
export interface ValidationRule {
  id: string;
  name: string;
  field_name: string;
  rule_type: 'format' | 'range' | 'business_logic' | 'consistency' | 'completeness';
  validation_logic: string;
  error_message: string;
  severity: 'error' | 'warning' | 'info';
  auto_fix: boolean;
  confidence_impact: number; // -1.0 到 1.0，表示对置信度的影响
}

// 数据清洗规则
export interface CleaningRule {
  id: string;
  name: string;
  field_name: string;
  cleaning_type: 'normalize' | 'format' | 'extract' | 'standardize' | 'correct';
  cleaning_logic: string;
  preserve_original: boolean;
}

// 质量检查配置
export interface QualityConfig {
  minimum_confidence_threshold: number;
  data_completeness_requirement: number;
  consistency_threshold: number;
  accuracy_target: number;
  enable_ai_suggestions: boolean;
  enable_auto_correction: boolean;
}

// 验证结果
export interface ValidationResult {
  field_name: string;
  original_value: any;
  validated_value: any;
  is_valid: boolean;
  confidence: number;
  quality_score: number;
  validation_details: ValidationDetail[];
  cleaning_applied: CleaningAction[];
  suggestions: ValidationSuggestion[];
  requires_human_review: boolean;
}

export interface ValidationDetail {
  rule_id: string;
  rule_name: string;
  status: 'passed' | 'failed' | 'warning';
  error_message?: string;
  severity: 'error' | 'warning' | 'info';
  confidence_impact: number;
}

export interface CleaningAction {
  rule_id: string;
  action_type: 'normalized' | 'formatted' | 'extracted' | 'standardized' | 'corrected';
  original_value: any;
  cleaned_value: any;
  confidence: number;
}

export interface ValidationSuggestion {
  type: 'correction' | 'completion' | 'clarification' | 'alternative';
  message: string;
  suggested_value?: any;
  confidence: number;
  rationale: string;
}

// 批量验证结果
export interface BatchValidationResult {
  success: boolean;
  total_fields: number;
  validated_fields: number;
  validation_results: ValidationResult[];
  overall_quality_score: number;
  data_completeness: number;
  consistency_score: number;
  fields_requiring_review: string[];
  processing_summary: {
    processing_time_ms: number;
    ai_calls_made: number;
    auto_corrections_applied: number;
    suggestions_generated: number;
  };
  error?: {
    code: string;
    message: string;
    details?: any;
  };
}

/**
 * 智能数据验证器主类
 */
export class SmartDataValidator {
  private validationPrompt: string = '';
  private cleaningPrompt: string = '';
  private qualityAssessmentPrompt: string = '';

  constructor() {
    this.initializeAIPrompts();
  }

  /**
   * 主验证方法 - 批量验证多个字段
   */
  async validateBatch(
    data: Record<string, any>,
    validationRules: ValidationRule[],
    cleaningRules: CleaningRule[],
    qualityConfig: QualityConfig
  ): Promise<BatchValidationResult> {
    const startTime = Date.now();
    logger.info('Starting batch data validation', {
      field_count: Object.keys(data).length,
      validation_rules: validationRules.length,
      cleaning_rules: cleaningRules.length
    });

    try {
      const validationResults: ValidationResult[] = [];
      let aiCallsMade = 0;
      let autoCorrectionsApplied = 0;
      let suggestionsGenerated = 0;

      // 并行验证各字段（分批处理以控制AI调用频率）
      const fieldEntries = Object.entries(data);
      const batchSize = 5;

      for (let i = 0; i < fieldEntries.length; i += batchSize) {
        const batch = fieldEntries.slice(i, i + batchSize);
        const batchPromises = batch.map(async ([fieldName, value]) => {
          const result = await this.validateSingleField(
            fieldName,
            value,
            validationRules.filter(rule => rule.field_name === fieldName),
            cleaningRules.filter(rule => rule.field_name === fieldName),
            qualityConfig
          );
          
          aiCallsMade += result.aiCalls;
          if (result.autoCorrectionsApplied > 0) autoCorrectionsApplied += result.autoCorrectionsApplied;
          suggestionsGenerated += result.suggestions.length;
          
          return result.validationResult;
        });

        const batchResults = await Promise.all(batchPromises);
        validationResults.push(...batchResults);
      }

      // 计算整体质量指标
      const qualityMetrics = this.calculateQualityMetrics(validationResults, qualityConfig);
      
      const processingTime = Date.now() - startTime;
      
      logger.info('Batch validation completed', {
        processing_time: processingTime,
        overall_quality: qualityMetrics.overall_quality_score,
        fields_validated: validationResults.length,
        ai_calls: aiCallsMade
      });

      return {
        success: true,
        total_fields: Object.keys(data).length,
        validated_fields: validationResults.length,
        validation_results: validationResults,
        overall_quality_score: qualityMetrics.overall_quality_score,
        data_completeness: qualityMetrics.data_completeness,
        consistency_score: qualityMetrics.consistency_score,
        fields_requiring_review: validationResults
          .filter(result => result.requires_human_review)
          .map(result => result.field_name),
        processing_summary: {
          processing_time_ms: processingTime,
          ai_calls_made: aiCallsMade,
          auto_corrections_applied: autoCorrectionsApplied,
          suggestions_generated: suggestionsGenerated
        }
      };

    } catch (error: any) {
      logger.error('Batch validation failed', { error: error.message, stack: error.stack });
      
      return {
        success: false,
        total_fields: Object.keys(data).length,
        validated_fields: 0,
        validation_results: [],
        overall_quality_score: 0,
        data_completeness: 0,
        consistency_score: 0,
        fields_requiring_review: [],
        processing_summary: {
          processing_time_ms: Date.now() - startTime,
          ai_calls_made: 0,
          auto_corrections_applied: 0,
          suggestions_generated: 0
        },
        error: {
          code: 'VALIDATION_ENGINE_ERROR',
          message: error.message,
          details: error
        }
      };
    }
  }

  /**
   * 单字段验证
   */
  private async validateSingleField(
    fieldName: string,
    value: any,
    validationRules: ValidationRule[],
    cleaningRules: CleaningRule[],
    qualityConfig: QualityConfig
  ): Promise<{
    validationResult: ValidationResult;
    aiCalls: number;
    autoCorrectionsApplied: number;
  }> {
    let aiCalls = 0;
    let autoCorrectionsApplied = 0;

    // 阶段1: 数据清洗
    let cleanedValue = value;
    const cleaningActions: CleaningAction[] = [];

    if (cleaningRules.length > 0) {
      const cleaningResult = await this.applyDataCleaning(
        fieldName,
        value,
        cleaningRules,
        qualityConfig
      );
      cleanedValue = cleaningResult.cleaned_value;
      cleaningActions.push(...cleaningResult.actions);
      aiCalls += cleaningResult.ai_calls;
      if (cleaningResult.auto_corrections > 0) autoCorrectionsApplied += cleaningResult.auto_corrections;
    }

    // 阶段2: 规则验证
    const validationDetails: ValidationDetail[] = [];
    let overallConfidence = 1.0;

    for (const rule of validationRules) {
      const ruleResult = await this.applyValidationRule(
        fieldName,
        cleanedValue,
        rule,
        qualityConfig
      );
      
      validationDetails.push(ruleResult.detail);
      overallConfidence *= (1 + ruleResult.detail.confidence_impact);
      aiCalls += ruleResult.ai_calls;
    }

    // 限制置信度在合理范围内
    overallConfidence = Math.max(0, Math.min(1, overallConfidence));

    // 阶段3: AI质量评估和建议生成
    let suggestions: ValidationSuggestion[] = [];
    let qualityScore = overallConfidence;

    if (qualityConfig.enable_ai_suggestions) {
      const suggestionResult = await this.generateAISuggestions(
        fieldName,
        value,
        cleanedValue,
        validationDetails,
        qualityConfig
      );
      suggestions = suggestionResult.suggestions;
      qualityScore = suggestionResult.quality_score;
      aiCalls += suggestionResult.ai_calls;
    }

    // 确定是否需要人工审核
    const requiresHumanReview = this.determineHumanReviewRequirement(
      overallConfidence,
      qualityScore,
      validationDetails,
      qualityConfig
    );

    const validationResult: ValidationResult = {
      field_name: fieldName,
      original_value: value,
      validated_value: cleanedValue,
      is_valid: validationDetails.every(detail => detail.status !== 'failed'),
      confidence: overallConfidence,
      quality_score: qualityScore,
      validation_details: validationDetails,
      cleaning_applied: cleaningActions,
      suggestions,
      requires_human_review: requiresHumanReview
    };

    return {
      validationResult,
      aiCalls,
      autoCorrectionsApplied
    };
  }

  /**
   * 应用数据清洗规则
   */
  private async applyDataCleaning(
    fieldName: string,
    value: any,
    cleaningRules: CleaningRule[],
    qualityConfig: QualityConfig
  ): Promise<{
    cleaned_value: any;
    actions: CleaningAction[];
    ai_calls: number;
    auto_corrections: number;
  }> {
    let cleanedValue = value;
    const actions: CleaningAction[] = [];
    let aiCalls = 0;
    let autoCorrections = 0;

    for (const rule of cleaningRules) {
      if (!qualityConfig.enable_auto_correction && rule.cleaning_type === 'correct') {
        continue; // 跳过自动纠正如果未启用
      }

      try {
        const messages: AIMessage[] = [
          {
            role: 'system',
            content: this.cleaningPrompt
          },
          {
            role: 'user',
            content: JSON.stringify({
              task: 'apply_cleaning_rule',
              field_name: fieldName,
              current_value: cleanedValue,
              cleaning_rule: rule,
              preserve_original: rule.preserve_original
            })
          }
        ];

        const aiResponse = await aiService.chatCompletion({
          messages,
          maxTokens: 1024,
          temperature: 0.2
        });

        aiCalls++;

        const cleaningResult = this.parseCleaningResponse(aiResponse.content);
        
        if (cleaningResult.success && cleaningResult.cleaned_value !== cleanedValue) {
          actions.push({
            rule_id: rule.id,
            action_type: this.mapCleaningTypeToAction(rule.cleaning_type),
            original_value: cleanedValue,
            cleaned_value: cleaningResult.cleaned_value,
            confidence: cleaningResult.confidence || 0.8
          });

          cleanedValue = cleaningResult.cleaned_value;
          
          if (rule.cleaning_type === 'correct') {
            autoCorrections++;
          }
        }

      } catch (error) {
        logger.error('Data cleaning rule failed', { 
          rule_id: rule.id, 
          field_name: fieldName, 
          error: (error as Error).message 
        });
        
        // 降级到基本清洗
        const basicCleaned = this.applyBasicCleaning(cleanedValue, rule.cleaning_type);
        if (basicCleaned !== cleanedValue) {
          actions.push({
            rule_id: rule.id,
            action_type: this.mapCleaningTypeToAction(rule.cleaning_type),
            original_value: cleanedValue,
            cleaned_value: basicCleaned,
            confidence: 0.6
          });
          cleanedValue = basicCleaned;
        }
      }
    }

    return {
      cleaned_value: cleanedValue,
      actions,
      ai_calls: aiCalls,
      auto_corrections: autoCorrections
    };
  }

  /**
   * 应用验证规则
   */
  private async applyValidationRule(
    fieldName: string,
    value: any,
    rule: ValidationRule,
    qualityConfig: QualityConfig
  ): Promise<{
    detail: ValidationDetail;
    ai_calls: number;
  }> {
    let aiCalls = 0;

    try {
      // 如果是简单的格式验证，优先使用本地验证
      if (rule.rule_type === 'format' && this.canValidateLocally(rule)) {
        return {
          detail: this.applyLocalValidation(fieldName, value, rule),
          ai_calls: 0
        };
      }

      // 使用AI进行复杂验证
      const messages: AIMessage[] = [
        {
          role: 'system',
          content: this.validationPrompt
        },
        {
          role: 'user',
          content: JSON.stringify({
            task: 'apply_validation_rule',
            field_name: fieldName,
            field_value: value,
            validation_rule: rule,
            quality_config: qualityConfig
          })
        }
      ];

      const aiResponse = await aiService.chatCompletion({
        messages,
        maxTokens: 1024,
        temperature: 0.1
      });

      aiCalls++;

      const validationResult = this.parseValidationResponse(aiResponse.content);
      
      return {
        detail: {
          rule_id: rule.id,
          rule_name: rule.name,
          status: validationResult.is_valid ? 'passed' : 'failed',
          error_message: validationResult.error_message,
          severity: rule.severity,
          confidence_impact: validationResult.is_valid ? 0 : rule.confidence_impact
        },
        ai_calls: aiCalls
      };

    } catch (error) {
      logger.error('Validation rule failed', { 
        rule_id: rule.id, 
        field_name: fieldName, 
        error: (error as Error).message 
      });
      
      // 降级处理
      return {
        detail: {
          rule_id: rule.id,
          rule_name: rule.name,
          status: 'warning',
          error_message: '验证规则执行失败，需要人工确认',
          severity: 'warning',
          confidence_impact: -0.3
        },
        ai_calls: aiCalls
      };
    }
  }

  /**
   * 生成AI建议
   */
  private async generateAISuggestions(
    fieldName: string,
    originalValue: any,
    validatedValue: any,
    validationDetails: ValidationDetail[],
    qualityConfig: QualityConfig
  ): Promise<{
    suggestions: ValidationSuggestion[];
    quality_score: number;
    ai_calls: number;
  }> {
    try {
      const messages: AIMessage[] = [
        {
          role: 'system',
          content: this.qualityAssessmentPrompt
        },
        {
          role: 'user',
          content: JSON.stringify({
            task: 'generate_quality_suggestions',
            field_name: fieldName,
            original_value: originalValue,
            validated_value: validatedValue,
            validation_details: validationDetails,
            quality_requirements: qualityConfig
          })
        }
      ];

      const aiResponse = await aiService.chatCompletion({
        messages,
        maxTokens: 1536,
        temperature: 0.3
      });

      const suggestionResult = this.parseSuggestionResponse(aiResponse.content);
      
      return {
        suggestions: suggestionResult.suggestions || [],
        quality_score: suggestionResult.quality_score || 0.8,
        ai_calls: 1
      };

    } catch (error) {
      logger.error('AI suggestion generation failed', { 
        field_name: fieldName, 
        error: (error as Error).message 
      });
      
      return {
        suggestions: [],
        quality_score: 0.7,
        ai_calls: 1
      };
    }
  }

  // ==== 辅助方法 ====

  private initializeAIPrompts(): void {
    this.validationPrompt = `你是一个专业的数据验证专家。你的任务是根据给定的验证规则检查数据的有效性。

验证原则：
1. 严格按照规则逻辑进行验证
2. 考虑数据的业务含义和上下文
3. 提供详细的验证失败原因
4. 评估数据质量和可信度

响应格式（必须返回有效的JSON）：
{
  "is_valid": true/false,
  "error_message": "详细的错误描述（如果验证失败）",
  "confidence": 0.95,
  "quality_indicators": ["指标1", "指标2"],
  "validation_notes": "验证过程说明"
}`;

    this.cleaningPrompt = `你是一个专业的数据清洗专家。你的任务是根据给定的清洗规则处理和改善数据质量。

清洗原则：
1. 保持数据的原始含义
2. 标准化格式和表示
3. 纠正明显的错误
4. 提高数据的一致性

响应格式（必须返回有效的JSON）：
{
  "success": true/false,
  "cleaned_value": "清洗后的值",
  "confidence": 0.95,
  "cleaning_actions": ["执行的清洗操作"],
  "notes": "清洗过程说明"
}`;

    this.qualityAssessmentPrompt = `你是一个专业的数据质量评估专家。你的任务是评估数据质量并提供改进建议。

评估维度：
1. 准确性 - 数据是否正确
2. 完整性 - 是否缺少必要信息
3. 一致性 - 格式和表示是否统一
4. 可靠性 - 数据来源的可信度

响应格式（必须返回有效的JSON）：
{
  "quality_score": 0.95,
  "suggestions": [
    {
      "type": "correction/completion/clarification/alternative",
      "message": "建议描述",
      "suggested_value": "建议的值",
      "confidence": 0.9,
      "rationale": "建议的理由"
    }
  ],
  "quality_assessment": "整体质量评价"
}`;
  }

  private calculateQualityMetrics(
    results: ValidationResult[],
    config: QualityConfig
  ): {
    overall_quality_score: number;
    data_completeness: number;
    consistency_score: number;
  } {
    if (results.length === 0) {
      return { overall_quality_score: 0, data_completeness: 0, consistency_score: 0 };
    }

    const qualityScores = results.map(r => r.quality_score);
    const overallQuality = qualityScores.reduce((sum, score) => sum + score, 0) / qualityScores.length;

    const validResults = results.filter(r => r.is_valid).length;
    const completeness = validResults / results.length;

    const consistencyScores = results.map(r => r.confidence);
    const consistencyScore = consistencyScores.reduce((sum, score) => sum + score, 0) / consistencyScores.length;

    return {
      overall_quality_score: overallQuality,
      data_completeness: completeness,
      consistency_score: consistencyScore
    };
  }

  private determineHumanReviewRequirement(
    confidence: number,
    qualityScore: number,
    validationDetails: ValidationDetail[],
    config: QualityConfig
  ): boolean {
    // 低置信度需要人工审核
    if (confidence < config.minimum_confidence_threshold) return true;
    
    // 低质量分数需要人工审核
    if (qualityScore < config.accuracy_target) return true;
    
    // 有错误级别的验证失败需要人工审核
    if (validationDetails.some(detail => detail.severity === 'error' && detail.status === 'failed')) {
      return true;
    }
    
    return false;
  }

  private canValidateLocally(rule: ValidationRule): boolean {
    // 简单的格式验证可以在本地执行
    return rule.rule_type === 'format' && 
           (rule.validation_logic.includes('regex') || 
            rule.validation_logic.includes('pattern') ||
            rule.validation_logic.includes('email') ||
            rule.validation_logic.includes('phone'));
  }

  private applyLocalValidation(fieldName: string, value: any, rule: ValidationRule): ValidationDetail {
    let isValid = true;
    let errorMessage = '';

    try {
      // 基本本地验证逻辑
      if (rule.validation_logic.includes('email')) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        isValid = emailRegex.test(String(value));
        if (!isValid) errorMessage = '邮箱格式不正确';
      } else if (rule.validation_logic.includes('phone')) {
        const phoneRegex = /^[\+]?[\d\s\-\(\)]{10,}$/;
        isValid = phoneRegex.test(String(value));
        if (!isValid) errorMessage = '电话号码格式不正确';
      }
    } catch (error) {
      isValid = false;
      errorMessage = '本地验证失败';
    }

    return {
      rule_id: rule.id,
      rule_name: rule.name,
      status: isValid ? 'passed' : 'failed',
      error_message: isValid ? undefined : errorMessage,
      severity: rule.severity,
      confidence_impact: isValid ? 0 : rule.confidence_impact
    };
  }

  private applyBasicCleaning(value: any, cleaningType: string): any {
    if (!value || typeof value !== 'string') return value;

    switch (cleaningType) {
      case 'normalize':
        return value.trim().toLowerCase();
      case 'format':
        return value.trim();
      case 'standardize':
        return value.trim().replace(/\s+/g, ' ');
      default:
        return value;
    }
  }

  private mapCleaningTypeToAction(cleaningType: string): CleaningAction['action_type'] {
    const mapping: Record<string, CleaningAction['action_type']> = {
      'normalize': 'normalized',
      'format': 'formatted',
      'extract': 'extracted',
      'standardize': 'standardized',
      'correct': 'corrected'
    };
    return mapping[cleaningType] || 'formatted';
  }

  // AI响应解析方法
  private parseCleaningResponse(response: string): {
    success: boolean;
    cleaned_value?: any;
    confidence?: number;
  } {
    try {
      return JSON.parse(response);
    } catch (error) {
      logger.error('Failed to parse cleaning response', { response, error });
      return { success: false };
    }
  }

  private parseValidationResponse(response: string): {
    is_valid: boolean;
    error_message?: string;
    confidence?: number;
  } {
    try {
      return JSON.parse(response);
    } catch (error) {
      logger.error('Failed to parse validation response', { response, error });
      return { is_valid: false, error_message: 'Failed to parse validation response' };
    }
  }

  private parseSuggestionResponse(response: string): {
    suggestions: ValidationSuggestion[];
    quality_score: number;
  } {
    try {
      return JSON.parse(response);
    } catch (error) {
      logger.error('Failed to parse suggestion response', { response, error });
      return { suggestions: [], quality_score: 0.7 };
    }
  }
}

// 导出单例实例
export const smartDataValidator = new SmartDataValidator();
export default SmartDataValidator;