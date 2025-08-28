// Smart Data Mapping Engine - AI驱动的智能数据映射系统
import { aiService, AIMessage, AITool, AIResponse } from './aiService';
import { IRCCFormTools, ToolResult } from './irccFormTools';
import { logger } from '../config/logging';

/**
 * 智能数据映射引擎
 * 使用AI技术替代硬编码规则进行表格字段映射和数据验证
 */

// 数据源类型定义
export interface DataSource {
  type: 'conversation' | 'document' | 'form_input' | 'api_response';
  content: string;
  metadata?: {
    filename?: string;
    document_type?: string;
    confidence?: number;
    source_language?: string;
    extraction_method?: string;
  };
  timestamp: Date;
}

// 映射配置
export interface MappingConfiguration {
  form_type: string;
  target_schema: FormSchema;
  mapping_rules: MappingRule[];
  validation_rules: ValidationRule[];
  quality_thresholds: QualityThresholds;
}

// 表格字段架构
export interface FormSchema {
  fields: FormField[];
  required_fields: string[];
  field_groups: FieldGroup[];
  cross_field_validations: CrossFieldValidation[];
}

export interface FormField {
  name: string;
  type: 'string' | 'number' | 'date' | 'boolean' | 'select' | 'text';
  required: boolean;
  format?: string;
  validation_pattern?: RegExp;
  possible_values?: string[];
  min_length?: number;
  max_length?: number;
  description: string;
  ai_extraction_hints: string[];
}

export interface FieldGroup {
  name: string;
  fields: string[];
  description: string;
  priority: 'high' | 'medium' | 'low';
}

// 映射规则
export interface MappingRule {
  id: string;
  name: string;
  source_patterns: string[];
  target_field: string;
  confidence_threshold: number;
  transformation_logic?: string;
  fallback_strategy: 'ignore' | 'request_clarification' | 'use_default';
  priority: number;
}

// 验证规则
export interface ValidationRule {
  field_name: string;
  rule_type: 'format' | 'range' | 'dependency' | 'business_logic' | 'cross_field';
  validation_logic: string;
  error_message: string;
  severity: 'error' | 'warning' | 'info';
}

export interface CrossFieldValidation {
  name: string;
  dependent_fields: string[];
  validation_logic: string;
  error_message: string;
}

// 质量阈值
export interface QualityThresholds {
  minimum_confidence: number;
  data_completeness_threshold: number;
  consistency_threshold: number;
  accuracy_target: number;
}

// 映射结果
export interface MappingResult {
  success: boolean;
  mapped_data: Record<string, any>;
  confidence_scores: Record<string, number>;
  validation_results: ValidationResult[];
  quality_metrics: QualityMetrics;
  clarifications_needed: ClarificationRequest[];
  processing_summary: ProcessingSummary;
  error?: {
    code: string;
    message: string;
    details?: any;
  };
}

export interface ValidationResult {
  field_name: string;
  is_valid: boolean;
  validation_type: string;
  error_message?: string;
  severity: 'error' | 'warning' | 'info';
  suggested_correction?: string;
}

export interface QualityMetrics {
  overall_confidence: number;
  data_completeness: number;
  validation_pass_rate: number;
  field_accuracy_scores: Record<string, number>;
  extraction_quality: number;
}

export interface ClarificationRequest {
  field_name: string;
  reason: string;
  question: string;
  current_value?: any;
  suggested_values?: any[];
  priority: 'high' | 'medium' | 'low';
}

export interface ProcessingSummary {
  total_fields_processed: number;
  successful_mappings: number;
  failed_mappings: number;
  clarifications_requested: number;
  processing_time_ms: number;
  ai_calls_made: number;
  confidence_distribution: Record<string, number>;
}

/**
 * 智能数据映射引擎主类
 */
export class SmartDataMapper {
  private aiMappingPrompt: string = '';
  private validationPrompt: string = '';
  private crossFieldValidationPrompt: string = '';

  constructor() {
    this.initializeAIPrompts();
  }

  /**
   * 主要映射方法 - AI驱动的智能数据映射
   */
  async mapData(
    dataSources: DataSource[],
    configuration: MappingConfiguration
  ): Promise<MappingResult> {
    const startTime = Date.now();
    logger.info('Starting smart data mapping', {
      form_type: configuration.form_type,
      source_count: dataSources.length,
      target_fields: configuration.target_schema.fields.length
    });

    try {
      // 阶段1: AI驱动的字段识别和提取
      const extractionResult = await this.aiFieldExtraction(dataSources, configuration);
      
      // 阶段2: 智能数据验证和清洗
      const validationResult = await this.smartValidation(extractionResult, configuration);
      
      // 阶段3: 跨字段逻辑验证
      const crossFieldResult = await this.crossFieldValidation(validationResult, configuration);
      
      // 阶段4: 质量评估和置信度计算
      const qualityMetrics = this.calculateQualityMetrics(crossFieldResult, configuration);
      
      // 阶段5: 生成澄清请求
      const clarifications = this.generateClarificationRequests(crossFieldResult, configuration);

      const processingTime = Date.now() - startTime;
      
      logger.info('Smart data mapping completed', {
        processing_time: processingTime,
        overall_confidence: qualityMetrics.overall_confidence,
        successful_mappings: Object.keys(crossFieldResult.mapped_data).length,
        clarifications_count: clarifications.length
      });

      return {
        success: true,
        mapped_data: crossFieldResult.mapped_data,
        confidence_scores: crossFieldResult.confidence_scores,
        validation_results: crossFieldResult.validation_results,
        quality_metrics: qualityMetrics,
        clarifications_needed: clarifications,
        processing_summary: {
          total_fields_processed: configuration.target_schema.fields.length,
          successful_mappings: Object.keys(crossFieldResult.mapped_data).length,
          failed_mappings: configuration.target_schema.fields.length - Object.keys(crossFieldResult.mapped_data).length,
          clarifications_requested: clarifications.length,
          processing_time_ms: processingTime,
          ai_calls_made: extractionResult.ai_calls_made + validationResult.ai_calls_made + crossFieldResult.ai_calls_made,
          confidence_distribution: this.calculateConfidenceDistribution(crossFieldResult.confidence_scores)
        }
      };

    } catch (error: any) {
      logger.error('Smart data mapping failed', { error: error.message, stack: error.stack });
      
      return {
        success: false,
        mapped_data: {},
        confidence_scores: {},
        validation_results: [],
        quality_metrics: {
          overall_confidence: 0,
          data_completeness: 0,
          validation_pass_rate: 0,
          field_accuracy_scores: {},
          extraction_quality: 0
        },
        clarifications_needed: [],
        processing_summary: {
          total_fields_processed: 0,
          successful_mappings: 0,
          failed_mappings: 0,
          clarifications_requested: 0,
          processing_time_ms: Date.now() - startTime,
          ai_calls_made: 0,
          confidence_distribution: {}
        },
        error: {
          code: 'MAPPING_ENGINE_ERROR',
          message: error.message,
          details: error
        }
      };
    }
  }

  /**
   * 阶段1: AI驱动的字段识别和提取
   */
  private async aiFieldExtraction(
    dataSources: DataSource[],
    configuration: MappingConfiguration
  ): Promise<{
    mapped_data: Record<string, any>;
    confidence_scores: Record<string, number>;
    ai_calls_made: number;
  }> {
    const mapped_data: Record<string, any> = {};
    const confidence_scores: Record<string, number> = {};
    let ai_calls_made = 0;

    // 构建数据源内容
    const sourceContent = dataSources.map(source => ({
      type: source.type,
      content: source.content,
      metadata: source.metadata
    }));

    // 分批处理字段组以提高效率
    const fieldGroups = this.groupFieldsByCategory(configuration.target_schema.fields);
    
    for (const group of fieldGroups) {
      const messages: AIMessage[] = [
        {
          role: 'system',
          content: this.aiMappingPrompt
        },
        {
          role: 'user',
          content: JSON.stringify({
            task: 'extract_and_map_fields',
            form_type: configuration.form_type,
            target_fields: group.fields,
            data_sources: sourceContent,
            mapping_rules: configuration.mapping_rules.filter(rule => 
              group.fields.some(field => field.name === rule.target_field)
            )
          })
        }
      ];

      try {
        const aiResponse = await aiService.chatCompletion({
          messages,
          maxTokens: 2048,
          temperature: 0.3
        });

        ai_calls_made++;

        // 解析AI响应
        const extractedData = this.parseAIExtractionResponse(aiResponse.content);
        
        // 合并提取的数据
        Object.assign(mapped_data, extractedData.fields);
        Object.assign(confidence_scores, extractedData.confidences);

      } catch (error) {
        logger.error('AI field extraction failed for group', { 
          group_name: group.name, 
          error: (error as Error).message 
        });
        
        // 降级到规则引擎
        const fallbackResult = await this.fallbackRuleBasedExtraction(sourceContent, group.fields);
        Object.assign(mapped_data, fallbackResult.fields);
        Object.assign(confidence_scores, fallbackResult.confidences);
      }
    }

    return { mapped_data, confidence_scores, ai_calls_made };
  }

  /**
   * 阶段2: 智能数据验证和清洗
   */
  private async smartValidation(
    extractionResult: { mapped_data: Record<string, any>; confidence_scores: Record<string, number>; ai_calls_made: number },
    configuration: MappingConfiguration
  ): Promise<{
    mapped_data: Record<string, any>;
    confidence_scores: Record<string, number>;
    validation_results: ValidationResult[];
    ai_calls_made: number;
  }> {
    const validation_results: ValidationResult[] = [];
    let ai_calls_made = 0;

    // 对每个字段进行智能验证
    for (const [fieldName, value] of Object.entries(extractionResult.mapped_data)) {
      const fieldSchema = configuration.target_schema.fields.find(f => f.name === fieldName);
      if (!fieldSchema) continue;

      const validationRules = configuration.validation_rules.filter(rule => rule.field_name === fieldName);
      
      if (validationRules.length > 0) {
        const messages: AIMessage[] = [
          {
            role: 'system',
            content: this.validationPrompt
          },
          {
            role: 'user',
            content: JSON.stringify({
              task: 'validate_and_clean_field',
              field_name: fieldName,
              field_schema: fieldSchema,
              current_value: value,
              validation_rules: validationRules,
              confidence: extractionResult.confidence_scores[fieldName]
            })
          }
        ];

        try {
          const aiResponse = await aiService.chatCompletion({
            messages,
            maxTokens: 1024,
            temperature: 0.2
          });

          ai_calls_made++;

          // 解析验证结果
          const validationResult = this.parseAIValidationResponse(aiResponse.content);
          
          if (validationResult.is_valid) {
            // 更新清洗后的数据
            if (validationResult.cleaned_value !== undefined) {
              extractionResult.mapped_data[fieldName] = validationResult.cleaned_value;
            }
            
            // 更新置信度
            if (validationResult.confidence !== undefined) {
              extractionResult.confidence_scores[fieldName] = validationResult.confidence;
            }
          }

          validation_results.push({
            field_name: fieldName,
            is_valid: validationResult.is_valid,
            validation_type: 'ai_smart_validation',
            error_message: validationResult.error_message,
            severity: validationResult.severity || 'error',
            suggested_correction: validationResult.suggested_correction
          });

        } catch (error) {
          logger.error('Smart validation failed for field', { 
            field_name: fieldName, 
            error: (error as Error).message 
          });
          
          // 降级到基础验证
          const basicValidation = this.basicFieldValidation(fieldName, value, fieldSchema);
          validation_results.push(basicValidation);
        }
      }
    }

    return {
      mapped_data: extractionResult.mapped_data,
      confidence_scores: extractionResult.confidence_scores,
      validation_results,
      ai_calls_made
    };
  }

  /**
   * 阶段3: 跨字段逻辑验证
   */
  private async crossFieldValidation(
    validationResult: {
      mapped_data: Record<string, any>;
      confidence_scores: Record<string, number>;
      validation_results: ValidationResult[];
      ai_calls_made: number;
    },
    configuration: MappingConfiguration
  ): Promise<{
    mapped_data: Record<string, any>;
    confidence_scores: Record<string, number>;
    validation_results: ValidationResult[];
    ai_calls_made: number;
  }> {
    let ai_calls_made = 0;

    // 执行跨字段逻辑验证
    for (const crossValidation of configuration.target_schema.cross_field_validations) {
      const relevantData = this.extractRelevantFields(
        validationResult.mapped_data,
        crossValidation.dependent_fields
      );

      if (Object.keys(relevantData).length < 2) continue; // 需要至少2个字段才能进行跨字段验证

      const messages: AIMessage[] = [
        {
          role: 'system',
          content: this.crossFieldValidationPrompt
        },
        {
          role: 'user',
          content: JSON.stringify({
            task: 'cross_field_validation',
            validation_name: crossValidation.name,
            validation_logic: crossValidation.validation_logic,
            field_data: relevantData,
            dependent_fields: crossValidation.dependent_fields
          })
        }
      ];

      try {
        const aiResponse = await aiService.chatCompletion({
          messages,
          maxTokens: 1024,
          temperature: 0.1
        });

        ai_calls_made++;

        // 解析跨字段验证结果
        const crossValidationResult = this.parseAICrossValidationResponse(aiResponse.content);
        
        if (!crossValidationResult.is_valid) {
          validationResult.validation_results.push({
            field_name: crossValidation.dependent_fields.join(', '),
            is_valid: false,
            validation_type: 'cross_field_validation',
            error_message: crossValidationResult.error_message || crossValidation.error_message,
            severity: crossValidationResult.severity || 'error',
            suggested_correction: crossValidationResult.suggested_correction
          });

          // 降低相关字段的置信度
          crossValidation.dependent_fields.forEach(field => {
            if (validationResult.confidence_scores[field]) {
              validationResult.confidence_scores[field] *= 0.8;
            }
          });
        }

      } catch (error) {
        logger.error('Cross field validation failed', { 
          validation_name: crossValidation.name, 
          error: (error as Error).message 
        });
      }
    }

    return {
      ...validationResult,
      ai_calls_made: validationResult.ai_calls_made + ai_calls_made
    };
  }

  /**
   * 质量评估和置信度计算
   */
  private calculateQualityMetrics(
    result: {
      mapped_data: Record<string, any>;
      confidence_scores: Record<string, number>;
      validation_results: ValidationResult[];
    },
    configuration: MappingConfiguration
  ): QualityMetrics {
    const totalFields = configuration.target_schema.fields.length;
    const mappedFields = Object.keys(result.mapped_data).length;
    const validFields = result.validation_results.filter(v => v.is_valid).length;
    
    const confidenceValues = Object.values(result.confidence_scores);
    const overallConfidence = confidenceValues.length > 0 
      ? confidenceValues.reduce((sum, conf) => sum + conf, 0) / confidenceValues.length 
      : 0;

    return {
      overall_confidence: overallConfidence,
      data_completeness: mappedFields / totalFields,
      validation_pass_rate: result.validation_results.length > 0 
        ? validFields / result.validation_results.length 
        : 1,
      field_accuracy_scores: result.confidence_scores,
      extraction_quality: this.calculateExtractionQuality(result.confidence_scores, configuration)
    };
  }

  /**
   * 生成澄清请求
   */
  private generateClarificationRequests(
    result: {
      mapped_data: Record<string, any>;
      confidence_scores: Record<string, number>;
      validation_results: ValidationResult[];
    },
    configuration: MappingConfiguration
  ): ClarificationRequest[] {
    const clarifications: ClarificationRequest[] = [];

    // 基于低置信度字段生成澄清请求
    Object.entries(result.confidence_scores).forEach(([field, confidence]) => {
      if (confidence < configuration.quality_thresholds.minimum_confidence) {
        const fieldSchema = configuration.target_schema.fields.find(f => f.name === field);
        if (fieldSchema) {
          clarifications.push({
            field_name: field,
            reason: 'low_confidence',
            question: `请确认或更正字段"${fieldSchema.description}"的信息`,
            current_value: result.mapped_data[field],
            suggested_values: fieldSchema.possible_values,
            priority: fieldSchema.required ? 'high' : 'medium'
          });
        }
      }
    });

    // 基于验证失败生成澄清请求
    result.validation_results.forEach(validation => {
      if (!validation.is_valid && validation.severity === 'error') {
        clarifications.push({
          field_name: validation.field_name,
          reason: 'validation_failed',
          question: validation.error_message || `字段"${validation.field_name}"验证失败，请提供正确信息`,
          current_value: result.mapped_data[validation.field_name],
          suggested_values: validation.suggested_correction ? [validation.suggested_correction] : undefined,
          priority: 'high'
        });
      }
    });

    return clarifications;
  }

  // ==== 辅助方法 ====

  private initializeAIPrompts(): void {
    this.aiMappingPrompt = `你是一个专业的IRCC移民表格数据提取专家。你的任务是从给定的数据源中智能提取和映射表格字段信息。

核心原则：
1. 准确性优先 - 只提取你有高置信度的信息
2. 智能理解 - 能够理解不同的表达方式和格式
3. 上下文关联 - 考虑字段之间的逻辑关系
4. 格式标准化 - 将提取的数据转换为标准格式

响应格式（必须返回有效的JSON）：
{
  "extracted_fields": {
    "field_name": "extracted_value",
    ...
  },
  "confidence_scores": {
    "field_name": 0.95,
    ...
  },
  "extraction_notes": "提取过程的说明"
}`;

    this.validationPrompt = `你是一个专业的数据验证和清洗专家。你的任务是验证和清洗IRCC表格字段数据。

验证原则：
1. 格式验证 - 检查数据格式是否符合要求
2. 逻辑验证 - 检查数据的逻辑合理性
3. 完整性验证 - 检查必需信息是否完整
4. 一致性验证 - 检查数据的内部一致性

响应格式（必须返回有效的JSON）：
{
  "is_valid": true/false,
  "cleaned_value": "清洗后的值",
  "confidence": 0.95,
  "error_message": "错误描述（如果有）",
  "severity": "error/warning/info",
  "suggested_correction": "建议的修正值（如果有）"
}`;

    this.crossFieldValidationPrompt = `你是一个专业的跨字段逻辑验证专家。你的任务是验证IRCC表格中多个字段之间的逻辑一致性。

验证原则：
1. 时间逻辑 - 检查日期字段的先后顺序
2. 关联逻辑 - 检查相关字段的逻辑关系
3. 业务规则 - 应用IRCC的具体业务规则
4. 常识验证 - 应用常识进行合理性检查

响应格式（必须返回有效的JSON）：
{
  "is_valid": true/false,
  "error_message": "错误描述（如果有）",
  "severity": "error/warning/info",
  "suggested_correction": "建议的修正方法（如果有）",
  "affected_fields": ["field1", "field2"]
}`;
  }

  private groupFieldsByCategory(fields: FormField[]): { name: string; fields: FormField[] }[] {
    return [
      {
        name: 'personal_info',
        fields: fields.filter(f => f.name.includes('name') || f.name.includes('birth') || f.name.includes('gender') || f.name.includes('marital'))
      },
      {
        name: 'contact_info',
        fields: fields.filter(f => f.name.includes('address') || f.name.includes('phone') || f.name.includes('email'))
      },
      {
        name: 'education_info',
        fields: fields.filter(f => f.name.includes('education') || f.name.includes('degree') || f.name.includes('institution'))
      },
      {
        name: 'work_info',
        fields: fields.filter(f => f.name.includes('work') || f.name.includes('job') || f.name.includes('employer'))
      },
      {
        name: 'other_fields',
        fields: fields.filter(f => 
          !f.name.includes('name') && !f.name.includes('birth') && !f.name.includes('gender') && 
          !f.name.includes('marital') && !f.name.includes('address') && !f.name.includes('phone') && 
          !f.name.includes('email') && !f.name.includes('education') && !f.name.includes('degree') && 
          !f.name.includes('institution') && !f.name.includes('work') && !f.name.includes('job') && 
          !f.name.includes('employer')
        )
      }
    ].filter(group => group.fields.length > 0);
  }

  private parseAIExtractionResponse(response: string): { fields: Record<string, any>; confidences: Record<string, number> } {
    try {
      const parsed = JSON.parse(response);
      return {
        fields: parsed.extracted_fields || {},
        confidences: parsed.confidence_scores || {}
      };
    } catch (error) {
      logger.error('Failed to parse AI extraction response', { response, error });
      return { fields: {}, confidences: {} };
    }
  }

  private parseAIValidationResponse(response: string): {
    is_valid: boolean;
    cleaned_value?: any;
    confidence?: number;
    error_message?: string;
    severity?: 'error' | 'warning' | 'info';
    suggested_correction?: string;
  } {
    try {
      return JSON.parse(response);
    } catch (error) {
      logger.error('Failed to parse AI validation response', { response, error });
      return { is_valid: false, error_message: 'Failed to parse validation response' };
    }
  }

  private parseAICrossValidationResponse(response: string): {
    is_valid: boolean;
    error_message?: string;
    severity?: 'error' | 'warning' | 'info';
    suggested_correction?: string;
    affected_fields?: string[];
  } {
    try {
      return JSON.parse(response);
    } catch (error) {
      logger.error('Failed to parse AI cross validation response', { response, error });
      return { is_valid: false, error_message: 'Failed to parse cross validation response' };
    }
  }

  private async fallbackRuleBasedExtraction(
    sources: any[],
    fields: FormField[]
  ): Promise<{ fields: Record<string, any>; confidences: Record<string, number> }> {
    const fields_result: Record<string, any> = {};
    const confidences: Record<string, number> = {};

    // 简单的规则引擎实现作为降级方案
    for (const source of sources) {
      const content = source.content.toLowerCase();
      
      for (const field of fields) {
        if (!fields_result[field.name]) {
          for (const hint of field.ai_extraction_hints) {
            if (content.includes(hint.toLowerCase())) {
              // 尝试提取值（这里是简化实现）
              const regex = new RegExp(`${hint}[:\\s]+(\\S+)`, 'i');
              const match = source.content.match(regex);
              if (match) {
                fields_result[field.name] = match[1];
                confidences[field.name] = 0.6; // 规则引擎的置信度较低
                break;
              }
            }
          }
        }
      }
    }

    return { fields: fields_result, confidences };
  }

  private basicFieldValidation(fieldName: string, value: any, schema: FormField): ValidationResult {
    let is_valid = true;
    let error_message = '';

    // 基本验证逻辑
    if (schema.required && (value === null || value === undefined || value === '')) {
      is_valid = false;
      error_message = `字段"${fieldName}"是必填的`;
    }

    if (value && schema.validation_pattern && !schema.validation_pattern.test(String(value))) {
      is_valid = false;
      error_message = `字段"${fieldName}"格式不正确`;
    }

    return {
      field_name: fieldName,
      is_valid,
      validation_type: 'basic_validation',
      error_message: is_valid ? undefined : error_message,
      severity: 'error'
    };
  }

  private extractRelevantFields(data: Record<string, any>, fieldNames: string[]): Record<string, any> {
    const result: Record<string, any> = {};
    fieldNames.forEach(fieldName => {
      if (data[fieldName] !== undefined) {
        result[fieldName] = data[fieldName];
      }
    });
    return result;
  }

  private calculateExtractionQuality(confidences: Record<string, number>, configuration: MappingConfiguration): number {
    if (Object.keys(confidences).length === 0) return 0;
    
    const weightedSum = Object.entries(confidences).reduce((sum, [field, confidence]) => {
      const fieldSchema = configuration.target_schema.fields.find(f => f.name === field);
      const weight = fieldSchema?.required ? 2 : 1;
      return sum + (confidence * weight);
    }, 0);
    
    const totalWeight = Object.keys(confidences).reduce((sum, field) => {
      const fieldSchema = configuration.target_schema.fields.find(f => f.name === field);
      return sum + (fieldSchema?.required ? 2 : 1);
    }, 0);
    
    return totalWeight > 0 ? weightedSum / totalWeight : 0;
  }

  private calculateConfidenceDistribution(confidences: Record<string, number>): Record<string, number> {
    const distribution = {
      'high (>0.8)': 0,
      'medium (0.6-0.8)': 0,
      'low (<0.6)': 0
    };

    Object.values(confidences).forEach(confidence => {
      if (confidence > 0.8) {
        distribution['high (>0.8)']++;
      } else if (confidence >= 0.6) {
        distribution['medium (0.6-0.8)']++;
      } else {
        distribution['low (<0.6)']++;
      }
    });

    return distribution;
  }
}

// 导出单例实例
export const smartDataMapper = new SmartDataMapper();
export default SmartDataMapper;