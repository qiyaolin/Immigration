// Cross Field Validator - 跨字段逻辑验证系统
import { aiService, AIMessage } from './aiService';
import { logger } from '../config/logging';

/**
 * 跨字段逻辑验证器
 * 提供字段间逻辑关系验证、一致性检查和业务规则验证
 */

// 跨字段验证规则定义
export interface CrossFieldRule {
  id: string;
  name: string;
  description: string;
  rule_type: 'temporal' | 'logical' | 'business' | 'consistency' | 'dependency';
  involved_fields: string[];
  primary_field: string; // 主要字段，验证失败时主要影响的字段
  validation_logic: string;
  business_context: string;
  error_message: string;
  severity: 'error' | 'warning' | 'info';
  confidence_impact: number; // 对主要字段置信度的影响 (-1.0 到 1.0)
  auto_fix_possible: boolean;
  fix_strategy?: string;
}

// 验证上下文
export interface ValidationContext {
  form_type: string;
  application_type: string;
  user_profile?: {
    nationality?: string;
    current_status?: string;
    age?: number;
  };
  business_rules?: Record<string, any>;
  temporal_constraints?: {
    current_date?: Date;
    min_age?: number;
    max_processing_time_years?: number;
  };
}

// 跨字段验证结果
export interface CrossFieldValidationResult {
  rule_id: string;
  rule_name: string;
  is_valid: boolean;
  affected_fields: string[];
  primary_field: string;
  validation_type: string;
  error_message?: string;
  severity: 'error' | 'warning' | 'info';
  confidence_impact: number;
  suggested_fix?: {
    fix_type: 'update_field' | 'clarify_information' | 'business_exception';
    target_field?: string;
    suggested_value?: any;
    fix_rationale: string;
    confidence: number;
  };
  business_implications?: string[];
  validation_details: {
    input_values: Record<string, any>;
    expected_relationship: string;
    actual_relationship: string;
    violation_type: string;
  };
}

// 批量跨字段验证结果
export interface BatchCrossFieldValidationResult {
  success: boolean;
  total_rules_applied: number;
  validation_results: CrossFieldValidationResult[];
  overall_consistency_score: number;
  critical_violations: CrossFieldValidationResult[];
  warning_violations: CrossFieldValidationResult[];
  fields_with_issues: string[];
  suggested_corrections: FieldCorrection[];
  processing_summary: {
    processing_time_ms: number;
    ai_calls_made: number;
    auto_fixes_suggested: number;
    business_rule_violations: number;
  };
  error?: {
    code: string;
    message: string;
    details?: any;
  };
}

export interface FieldCorrection {
  field_name: string;
  current_value: any;
  suggested_value: any;
  correction_reason: string;
  confidence: number;
  affects_other_fields: string[];
}

/**
 * 跨字段验证器主类
 */
export class CrossFieldValidator {
  private crossFieldPrompt: string = '';
  private businessRulePrompt: string = '';
  private temporalValidationPrompt: string = '';

  constructor() {
    this.initializeAIPrompts();
  }

  /**
   * 批量跨字段验证主方法
   */
  async validateCrossFields(
    formData: Record<string, any>,
    crossFieldRules: CrossFieldRule[],
    validationContext: ValidationContext
  ): Promise<BatchCrossFieldValidationResult> {
    const startTime = Date.now();
    logger.info('Starting cross field validation', {
      data_fields: Object.keys(formData).length,
      rules_count: crossFieldRules.length,
      form_type: validationContext.form_type
    });

    try {
      const validationResults: CrossFieldValidationResult[] = [];
      let aiCallsMade = 0;
      let autoFixesSuggested = 0;
      let businessRuleViolations = 0;

      // 按规则类型分组以优化处理顺序
      const ruleGroups = this.groupRulesByType(crossFieldRules);
      
      // 按优先级顺序处理规则组
      const processingOrder: (keyof typeof ruleGroups)[] = ['temporal', 'dependency', 'business', 'logical', 'consistency'];
      
      for (const ruleType of processingOrder) {
        const rules = ruleGroups[ruleType];
        if (rules.length === 0) continue;

        logger.info(`Processing ${ruleType} rules`, { count: rules.length });

        // 并行处理同类型规则（批量处理以控制AI调用）
        const batchSize = 3;
        for (let i = 0; i < rules.length; i += batchSize) {
          const batch = rules.slice(i, i + batchSize);
          const batchPromises = batch.map(async (rule) => {
            const result = await this.validateSingleCrossFieldRule(
              formData,
              rule,
              validationContext
            );
            
            aiCallsMade += result.aiCalls;
            if (result.validationResult.suggested_fix) {
              autoFixesSuggested++;
            }
            if (result.validationResult.validation_type === 'business' && !result.validationResult.is_valid) {
              businessRuleViolations++;
            }
            
            return result.validationResult;
          });

          const batchResults = await Promise.all(batchPromises);
          validationResults.push(...batchResults);
        }
      }

      // 分析结果并生成修正建议
      const suggestedCorrections = this.analyzeCorrectionOpportunities(validationResults, formData);
      const consistencyScore = this.calculateConsistencyScore(validationResults);
      
      const processingTime = Date.now() - startTime;
      
      logger.info('Cross field validation completed', {
        processing_time: processingTime,
        total_validations: validationResults.length,
        violations: validationResults.filter(r => !r.is_valid).length,
        consistency_score: consistencyScore
      });

      return {
        success: true,
        total_rules_applied: crossFieldRules.length,
        validation_results: validationResults,
        overall_consistency_score: consistencyScore,
        critical_violations: validationResults.filter(r => !r.is_valid && r.severity === 'error'),
        warning_violations: validationResults.filter(r => !r.is_valid && r.severity === 'warning'),
        fields_with_issues: [...new Set(
          validationResults
            .filter(r => !r.is_valid)
            .flatMap(r => r.affected_fields)
        )],
        suggested_corrections: suggestedCorrections,
        processing_summary: {
          processing_time_ms: processingTime,
          ai_calls_made: aiCallsMade,
          auto_fixes_suggested: autoFixesSuggested,
          business_rule_violations: businessRuleViolations
        }
      };

    } catch (error: any) {
      logger.error('Cross field validation failed', { error: error.message, stack: error.stack });
      
      return {
        success: false,
        total_rules_applied: 0,
        validation_results: [],
        overall_consistency_score: 0,
        critical_violations: [],
        warning_violations: [],
        fields_with_issues: [],
        suggested_corrections: [],
        processing_summary: {
          processing_time_ms: Date.now() - startTime,
          ai_calls_made: 0,
          auto_fixes_suggested: 0,
          business_rule_violations: 0
        },
        error: {
          code: 'CROSS_FIELD_VALIDATION_ERROR',
          message: error.message,
          details: error
        }
      };
    }
  }

  /**
   * 单个跨字段规则验证
   */
  private async validateSingleCrossFieldRule(
    formData: Record<string, any>,
    rule: CrossFieldRule,
    context: ValidationContext
  ): Promise<{
    validationResult: CrossFieldValidationResult;
    aiCalls: number;
  }> {
    let aiCalls = 0;

    // 提取相关字段数据
    const relevantData = this.extractRelevantFieldData(formData, rule.involved_fields);
    
    // 检查是否有足够的数据进行验证
    if (Object.keys(relevantData).length < 2) {
      return {
        validationResult: {
          rule_id: rule.id,
          rule_name: rule.name,
          is_valid: true, // 数据不足时默认通过
          affected_fields: rule.involved_fields,
          primary_field: rule.primary_field,
          validation_type: rule.rule_type,
          severity: 'info',
          confidence_impact: 0,
          validation_details: {
            input_values: relevantData,
            expected_relationship: rule.validation_logic,
            actual_relationship: 'insufficient_data',
            violation_type: 'insufficient_data'
          }
        },
        aiCalls: 0
      };
    }

    try {
      // 根据规则类型选择合适的验证策略
      let validationResult: CrossFieldValidationResult;

      switch (rule.rule_type) {
        case 'temporal':
          validationResult = await this.validateTemporalRule(relevantData, rule, context);
          aiCalls++;
          break;
        case 'business':
          validationResult = await this.validateBusinessRule(relevantData, rule, context);
          aiCalls++;
          break;
        case 'logical':
        case 'consistency':
        case 'dependency':
        default:
          validationResult = await this.validateLogicalRule(relevantData, rule, context);
          aiCalls++;
          break;
      }

      // 如果可能自动修复，生成修复建议
      if (!validationResult.is_valid && rule.auto_fix_possible) {
        const fixSuggestion = await this.generateFixSuggestion(relevantData, rule, context);
        if (fixSuggestion) {
          validationResult.suggested_fix = fixSuggestion;
          aiCalls++;
        }
      }

      return { validationResult, aiCalls };

    } catch (error) {
      logger.error('Cross field rule validation failed', { 
        rule_id: rule.id, 
        error: (error as Error).message 
      });
      
      return {
        validationResult: {
          rule_id: rule.id,
          rule_name: rule.name,
          is_valid: false,
          affected_fields: rule.involved_fields,
          primary_field: rule.primary_field,
          validation_type: rule.rule_type,
          error_message: '跨字段验证执行失败，需要人工检查',
          severity: 'warning',
          confidence_impact: -0.2,
          validation_details: {
            input_values: relevantData,
            expected_relationship: rule.validation_logic,
            actual_relationship: 'validation_failed',
            violation_type: 'system_error'
          }
        },
        aiCalls: 0
      };
    }
  }

  /**
   * 时间逻辑验证
   */
  private async validateTemporalRule(
    data: Record<string, any>,
    rule: CrossFieldRule,
    context: ValidationContext
  ): Promise<CrossFieldValidationResult> {
    const messages: AIMessage[] = [
      {
        role: 'system',
        content: this.temporalValidationPrompt
      },
      {
        role: 'user',
        content: JSON.stringify({
          task: 'validate_temporal_relationship',
          field_data: data,
          validation_rule: rule,
          context: context.temporal_constraints,
          current_date: new Date().toISOString()
        })
      }
    ];

    const aiResponse = await aiService.chatCompletion({
      messages,
      maxTokens: 1024,
      temperature: 0.1
    });

    return this.parseValidationResponse(aiResponse.content, rule, data);
  }

  /**
   * 业务规则验证
   */
  private async validateBusinessRule(
    data: Record<string, any>,
    rule: CrossFieldRule,
    context: ValidationContext
  ): Promise<CrossFieldValidationResult> {
    const messages: AIMessage[] = [
      {
        role: 'system',
        content: this.businessRulePrompt
      },
      {
        role: 'user',
        content: JSON.stringify({
          task: 'validate_business_rule',
          field_data: data,
          validation_rule: rule,
          business_context: context.business_rules,
          user_profile: context.user_profile,
          form_type: context.form_type
        })
      }
    ];

    const aiResponse = await aiService.chatCompletion({
      messages,
      maxTokens: 1536,
      temperature: 0.1
    });

    return this.parseValidationResponse(aiResponse.content, rule, data);
  }

  /**
   * 逻辑关系验证
   */
  private async validateLogicalRule(
    data: Record<string, any>,
    rule: CrossFieldRule,
    context: ValidationContext
  ): Promise<CrossFieldValidationResult> {
    const messages: AIMessage[] = [
      {
        role: 'system',
        content: this.crossFieldPrompt
      },
      {
        role: 'user',
        content: JSON.stringify({
          task: 'validate_logical_relationship',
          field_data: data,
          validation_rule: rule,
          validation_context: context
        })
      }
    ];

    const aiResponse = await aiService.chatCompletion({
      messages,
      maxTokens: 1024,
      temperature: 0.1
    });

    return this.parseValidationResponse(aiResponse.content, rule, data);
  }

  /**
   * 生成修复建议
   */
  private async generateFixSuggestion(
    data: Record<string, any>,
    rule: CrossFieldRule,
    context: ValidationContext
  ): Promise<CrossFieldValidationResult['suggested_fix'] | null> {
    try {
      const messages: AIMessage[] = [
        {
          role: 'system',
          content: `你是一个专业的数据修复顾问。根据给定的验证规则和数据，提供智能的修复建议。

修复原则：
1. 最小变更 - 尽量少改动现有数据
2. 业务合理 - 确保修复后的数据符合业务逻辑
3. 用户友好 - 提供清晰的修复理由
4. 风险最小 - 避免引入新的错误

响应格式（必须返回有效的JSON）：
{
  "fix_type": "update_field/clarify_information/business_exception",
  "target_field": "需要修复的字段名",
  "suggested_value": "建议的新值",
  "fix_rationale": "修复的理由和解释",
  "confidence": 0.95
}`
        },
        {
          role: 'user',
          content: JSON.stringify({
            task: 'generate_fix_suggestion',
            field_data: data,
            failed_rule: rule,
            fix_strategy: rule.fix_strategy,
            context
          })
        }
      ];

      const aiResponse = await aiService.chatCompletion({
        messages,
        maxTokens: 1024,
        temperature: 0.2
      });

      return this.parseFixSuggestionResponse(aiResponse.content);

    } catch (error) {
      logger.error('Fix suggestion generation failed', { 
        rule_id: rule.id, 
        error: (error as Error).message 
      });
      return null;
    }
  }

  // ==== 辅助方法 ====

  private initializeAIPrompts(): void {
    this.crossFieldPrompt = `你是一个专业的跨字段验证专家。你的任务是验证多个表格字段之间的逻辑关系。

验证原则：
1. 逻辑一致性 - 检查字段间的逻辑关系是否合理
2. 数据完整性 - 确保相关字段的数据完整
3. 关系正确性 - 验证字段间的依赖关系
4. 常识合理性 - 应用常识判断数据的合理性

响应格式（必须返回有效的JSON）：
{
  "is_valid": true/false,
  "error_message": "错误描述（如果验证失败）",
  "violation_type": "违规类型",
  "severity": "error/warning/info",
  "business_implications": ["业务影响1", "业务影响2"],
  "validation_notes": "验证过程说明"
}`;

    this.businessRulePrompt = `你是一个专业的移民法规和业务规则专家。你的任务是验证表格数据是否符合IRCC的业务规则。

验证原则：
1. 法规符合性 - 确保符合加拿大移民法规
2. 申请一致性 - 检查申请信息的内部一致性
3. 资格要求 - 验证是否满足相应类别的申请要求
4. 文件完整性 - 确保提供了必要的支持文件

响应格式（必须返回有效的JSON）：
{
  "is_valid": true/false,
  "error_message": "错误描述（如果验证失败）",
  "violation_type": "违规类型",
  "severity": "error/warning/info",
  "business_implications": ["对申请的影响"],
  "regulatory_reference": "相关法规条款",
  "validation_notes": "验证过程说明"
}`;

    this.temporalValidationPrompt = `你是一个专业的时间逻辑验证专家。你的任务是验证时间相关字段的逻辑关系。

验证原则：
1. 时间顺序 - 确保时间的先后顺序合理
2. 时间间隔 - 检查时间间隔的合理性
3. 年龄计算 - 验证年龄相关的计算
4. 有效期检查 - 确保证件和状态的有效性

响应格式（必须返回有效的JSON）：
{
  "is_valid": true/false,
  "error_message": "错误描述（如果验证失败）",
  "violation_type": "违规类型",
  "severity": "error/warning/info",
  "temporal_analysis": {
    "time_sequence": "时间序列分析",
    "duration_check": "持续时间检查",
    "age_verification": "年龄验证"
  },
  "validation_notes": "验证过程说明"
}`;
  }

  private groupRulesByType(rules: CrossFieldRule[]): Record<string, CrossFieldRule[]> {
    const groups: Record<string, CrossFieldRule[]> = {
      temporal: [],
      logical: [],
      business: [],
      consistency: [],
      dependency: []
    };

    rules.forEach(rule => {
      if (groups[rule.rule_type]) {
        groups[rule.rule_type].push(rule);
      } else {
        groups.logical.push(rule); // 默认归类为逻辑验证
      }
    });

    return groups;
  }

  private extractRelevantFieldData(formData: Record<string, any>, fieldNames: string[]): Record<string, any> {
    const relevantData: Record<string, any> = {};
    fieldNames.forEach(fieldName => {
      if (formData[fieldName] !== undefined && formData[fieldName] !== null && formData[fieldName] !== '') {
        relevantData[fieldName] = formData[fieldName];
      }
    });
    return relevantData;
  }

  private calculateConsistencyScore(results: CrossFieldValidationResult[]): number {
    if (results.length === 0) return 1.0;
    
    const validResults = results.filter(r => r.is_valid).length;
    return validResults / results.length;
  }

  private analyzeCorrectionOpportunities(
    results: CrossFieldValidationResult[], 
    formData: Record<string, any>
  ): FieldCorrection[] {
    const corrections: FieldCorrection[] = [];
    
    // 分析有修复建议的验证失败结果
    const fixableIssues = results.filter(r => !r.is_valid && r.suggested_fix);
    
    for (const issue of fixableIssues) {
      if (issue.suggested_fix && issue.suggested_fix.target_field) {
        corrections.push({
          field_name: issue.suggested_fix.target_field,
          current_value: formData[issue.suggested_fix.target_field],
          suggested_value: issue.suggested_fix.suggested_value,
          correction_reason: issue.suggested_fix.fix_rationale,
          confidence: issue.suggested_fix.confidence,
          affects_other_fields: issue.affected_fields.filter(f => f !== issue.suggested_fix!.target_field)
        });
      }
    }
    
    return corrections;
  }

  // AI响应解析方法
  private parseValidationResponse(
    response: string, 
    rule: CrossFieldRule, 
    data: Record<string, any>
  ): CrossFieldValidationResult {
    try {
      const parsed = JSON.parse(response);
      
      return {
        rule_id: rule.id,
        rule_name: rule.name,
        is_valid: parsed.is_valid || false,
        affected_fields: rule.involved_fields,
        primary_field: rule.primary_field,
        validation_type: rule.rule_type,
        error_message: parsed.error_message,
        severity: parsed.severity || rule.severity,
        confidence_impact: parsed.is_valid ? 0 : rule.confidence_impact,
        business_implications: parsed.business_implications || [],
        validation_details: {
          input_values: data,
          expected_relationship: rule.validation_logic,
          actual_relationship: parsed.validation_notes || '',
          violation_type: parsed.violation_type || 'unknown'
        }
      };
    } catch (error) {
      logger.error('Failed to parse validation response', { response, error });
      
      return {
        rule_id: rule.id,
        rule_name: rule.name,
        is_valid: false,
        affected_fields: rule.involved_fields,
        primary_field: rule.primary_field,
        validation_type: rule.rule_type,
        error_message: '验证响应解析失败',
        severity: 'warning',
        confidence_impact: -0.2,
        validation_details: {
          input_values: data,
          expected_relationship: rule.validation_logic,
          actual_relationship: 'parse_error',
          violation_type: 'system_error'
        }
      };
    }
  }

  private parseFixSuggestionResponse(response: string): CrossFieldValidationResult['suggested_fix'] | null {
    try {
      const parsed = JSON.parse(response);
      return {
        fix_type: parsed.fix_type,
        target_field: parsed.target_field,
        suggested_value: parsed.suggested_value,
        fix_rationale: parsed.fix_rationale,
        confidence: parsed.confidence || 0.7
      };
    } catch (error) {
      logger.error('Failed to parse fix suggestion response', { response, error });
      return null;
    }
  }
}

// 导出单例实例
export const crossFieldValidator = new CrossFieldValidator();
export default CrossFieldValidator;