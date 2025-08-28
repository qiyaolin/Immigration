import { Repository, DataSource } from 'typeorm';
import { Form, FormType } from '../models/Form';
import { FormService, CreateFormRequest, ValidationResult } from './form.service';
import { IRCCFormTools, ToolResult, PersonalInfo, ContactInfo, EducationInfo, WorkExperience } from './irccFormTools';
import { IRCCDataValidator } from './irccDataValidator';
import { SmartDataMapper } from './smartDataMapper';
import { logger } from '../config/logging';

export interface IRCCFormGenerationRequest extends CreateFormRequest {
  customer_data?: {
    personal_info?: PersonalInfo;
    contact_info?: ContactInfo;
    education_info?: EducationInfo;
    work_experience?: WorkExperience;
  };
}

export interface IRCCValidationResult extends ValidationResult {
  ircc_compliance: boolean;
  ircc_warnings: string[];
  data_mapping_confidence: number;
  suggested_improvements: string[];
}

/**
 * IRCC Form Service - Specialized service for IRCC immigration forms
 * Integrates AI tools, data mapping, and validation for IRCC-specific forms
 */
export class IRCCFormService {
  private formService: FormService;
  private dataValidator: IRCCDataValidator;
  private dataMapper: SmartDataMapper;
  private formRepository: Repository<Form>;
  private dataSource: DataSource;

  constructor(dataSource: DataSource) {
    this.dataSource = dataSource;
    this.formService = new FormService(dataSource);
    this.dataValidator = new IRCCDataValidator();
    this.dataMapper = new SmartDataMapper();
    this.formRepository = dataSource.getRepository(Form);
  }

  /**
   * Generate IRCC form with customer data integration
   */
  async generateForm(
    formData: IRCCFormGenerationRequest,
    createdBy: string
  ): Promise<Form> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      logger.info('Generating IRCC form with customer data', {
        formType: formData.form_type,
        hasCustomerData: !!formData.customer_data,
        createdBy
      });

      // First create the basic form using FormService
      const basicForm = await this.formService.generateForm(
        {
          case_id: formData.case_id,
          form_name: formData.form_name,
          form_type: formData.form_type,
          form_version: formData.form_version,
          template_config: formData.template_config,
          due_date: formData.due_date,
          priority: formData.priority,
          assigned_to: formData.assigned_to
        },
        createdBy
      );

      // If customer data is provided, apply IRCC-specific processing
      if (formData.customer_data) {
        const processedForm = await this.applyCustomerDataToForm(
          basicForm,
          formData.customer_data,
          createdBy
        );
        
        await queryRunner.commitTransaction();
        return processedForm;
      }

      await queryRunner.commitTransaction();
      return basicForm;

    } catch (error) {
      await queryRunner.rollbackTransaction();
      logger.error('Error generating IRCC form', { error, formData });
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Apply customer data to form using AI tools
   */
  private async applyCustomerDataToForm(
    form: Form,
    customerData: IRCCFormGenerationRequest['customer_data'],
    updatedBy: string
  ): Promise<Form> {
    if (!customerData) return form;

    let updatedFormData = { ...form.form_data };
    const processingResults: ToolResult[] = [];

    try {
      // Process personal information
      if (customerData.personal_info) {
        const personalResult = await IRCCFormTools.update_personal_info(customerData.personal_info);
        processingResults.push(personalResult);
        
        if (personalResult.success && personalResult.updated_fields) {
          updatedFormData = { ...updatedFormData, ...personalResult.updated_fields };
        }
      }

      // Process contact information
      if (customerData.contact_info) {
        const contactResult = await IRCCFormTools.update_contact_info(customerData.contact_info);
        processingResults.push(contactResult);
        
        if (contactResult.success && contactResult.updated_fields) {
          updatedFormData = { ...updatedFormData, ...contactResult.updated_fields };
        }
      }

      // Process education information
      if (customerData.education_info) {
        const educationResult = await IRCCFormTools.update_education_info(customerData.education_info);
        processingResults.push(educationResult);
        
        if (educationResult.success && educationResult.updated_fields) {
          updatedFormData = { ...updatedFormData, ...educationResult.updated_fields };
        }
      }

      // Process work experience
      if (customerData.work_experience) {
        const workResult = await IRCCFormTools.update_work_experience(customerData.work_experience);
        processingResults.push(workResult);
        
        if (workResult.success && workResult.updated_fields) {
          updatedFormData = { ...updatedFormData, ...workResult.updated_fields };
        }
      }

      // Update form with processed data
      const updateResult = await this.formService.updateForm(
        form.id,
        { form_data: updatedFormData },
        updatedBy
      );

      // Store AI processing metadata
      const avgConfidence = processingResults.reduce((sum, r) => sum + r.confidence, 0) / processingResults.length;
      updateResult.ai_processed = true;
      updateResult.ai_confidence_score = avgConfidence;
      updateResult.ai_suggestions = {
        processing_results: processingResults,
        requires_clarification: processingResults.some(r => r.requires_clarification),
        clarification_requests: processingResults
          .filter(r => r.clarification_requests)
          .flatMap(r => r.clarification_requests || [])
      };

      await this.formRepository.save(updateResult);

      logger.info('Customer data applied to IRCC form successfully', {
        formId: form.id,
        processedTools: processingResults.length,
        avgConfidence,
        fieldsUpdated: Object.keys(updatedFormData).length
      });

      return updateResult;

    } catch (error) {
      logger.error('Error applying customer data to form', { 
        error, 
        formId: form.id,
        customerData 
      });
      throw error;
    }
  }

  /**
   * Validate IRCC form with comprehensive checks
   */
  async validateForm(formId: string, validatedBy: string): Promise<IRCCValidationResult> {
    try {
      logger.info('Validating IRCC form', { formId, validatedBy });

      const form = await this.formRepository.findOne({
        where: { id: formId }
      });

      if (!form) {
        throw new Error(`Form with ID ${formId} not found`);
      }

      // Run basic validation using FormService
      const basicValidation = await this.formService.validateForm(formId, validatedBy);

      // Run IRCC-specific validation
      const irccValidation = await this.dataValidator.validateIRCCForm(
        form.form_data,
        {
          formType: form.form_type as any,
          enableAIValidation: true,
          strictMode: false,
          validateAllFields: true,
          crossFieldValidation: true,
          qualityThreshold: 0.8,
          confidenceThreshold: 0.7
        }
      );

      // Combine validation results
      const combined: IRCCValidationResult = {
        ...basicValidation,
        ircc_compliance: irccValidation.success,
        ircc_warnings: irccValidation.warnings.map(w => typeof w === 'string' ? w : w.description),
        data_mapping_confidence: form.ai_confidence_score || 0,
        suggested_improvements: irccValidation.suggestions?.map(s => typeof s === 'string' ? s : s.message) || []
      };

      logger.info('IRCC form validation completed', {
        formId,
        isValid: combined.is_valid,
        irccCompliant: combined.ircc_compliance,
        confidence: combined.data_mapping_confidence
      });

      return combined;

    } catch (error) {
      logger.error('Error validating IRCC form', { error, formId });
      throw error;
    }
  }

  /**
   * Process form data using smart data mapping
   */
  async processFormWithMapping(
    formId: string,
    rawData: Record<string, any>,
    processorId: string
  ): Promise<Form> {
    try {
      logger.info('Processing form with smart data mapping', { formId, processorId });

      const form = await this.formRepository.findOne({
        where: { id: formId }
      });

      if (!form) {
        throw new Error(`Form with ID ${formId} not found`);
      }

      // Use smart data mapper to process raw data
      const mappingResult = await this.dataMapper.mapData(
        [{
          type: 'form_input' as const,
          content: JSON.stringify(rawData),
          timestamp: new Date()
        }],
        {
          form_type: form.form_type as string,
          target_schema: {
            fields: [],
            required_fields: [],
            field_groups: [],
            cross_field_validations: []
          },
          mapping_rules: [],
          validation_rules: [],
          quality_thresholds: {
            minimum_confidence: 0.7,
            data_completeness_threshold: 0.8,
            consistency_threshold: 0.9,
            accuracy_target: 0.9
          }
        }
      );

      if (!mappingResult.success) {
        throw new Error(`Data mapping failed: ${mappingResult.error || 'Unknown mapping error'}`);
      }

      // Update form with mapped data
      const updatedForm = await this.formService.updateForm(
        formId,
        { form_data: mappingResult.mapped_data },
        processorId
      );

      // Update AI metadata
      updatedForm.ai_processed = true;
      updatedForm.ai_confidence_score = mappingResult.confidence_scores?.overall || 0;
      updatedForm.ai_suggestions = {
        mapping_result: mappingResult,
        suggestions: mappingResult.clarifications_needed?.map(c => c.question) || []
      };

      await this.formRepository.save(updatedForm);

      logger.info('Form processed with data mapping successfully', {
        formId,
        confidence: mappingResult.confidence_scores?.overall || 0,
        fieldsProcessed: Object.keys(mappingResult.mapped_data || {}).length
      });

      return updatedForm;

    } catch (error) {
      logger.error('Error processing form with mapping', { error, formId });
      throw error;
    }
  }

  /**
   * Get form template for specific IRCC form type
   */
  async getIRCCFormTemplate(formType: FormType): Promise<any> {
    try {
      logger.info('Fetching IRCC form template', { formType });

      const templates = await this.formService.getFormTemplates();
      const template = templates.find(t => t.form_type === formType);

      if (!template) {
        throw new Error(`IRCC template for form type ${formType} not found`);
      }

      return template;

    } catch (error) {
      logger.error('Error fetching IRCC form template', { error, formType });
      throw error;
    }
  }

  /**
   * Apply data transformations for IRCC compliance
   */
  async applyDataTransformations(
    formData: Record<string, any>,
    formType: string
  ): Promise<Record<string, any>> {
    try {
      logger.info('Applying IRCC data transformations', { formType });

      // Apply form-specific transformations
      const transformations = this.getIRCCTransformations(formType);
      let transformedData = { ...formData };

      for (const [field, transformer] of Object.entries(transformations)) {
        if (transformedData[field] !== undefined) {
          transformedData[field] = transformer(transformedData[field]);
        }
      }

      // Apply common IRCC formatting
      transformedData = this.applyCommonIRCCFormatting(transformedData);

      logger.debug('Data transformations applied successfully', {
        originalFields: Object.keys(formData).length,
        transformedFields: Object.keys(transformedData).length
      });

      return transformedData;

    } catch (error) {
      logger.error('Error applying data transformations', { error, formType });
      throw error;
    }
  }

  /**
   * Get form-specific transformations
   */
  private getIRCCTransformations(formType: string): Record<string, (value: any) => any> {
    const commonTransformations = {
      passport_number: (value: string) => value?.replace(/\s+/g, '').toUpperCase(),
      email_address: (value: string) => value?.toLowerCase().trim(),
      phone_number: (value: string) => this.formatPhoneNumber(value),
      postal_code: (value: string) => this.formatPostalCode(value)
    };

    switch (formType) {
      case 'IMM5709':
        return {
          ...commonTransformations,
          purpose_of_visit: (value: string) => value?.trim(),
          funds_available: (value: any) => parseFloat(value) || 0
        };
      case 'IMM1294':
        return {
          ...commonTransformations,
          tuition_fees: (value: any) => parseFloat(value) || 0,
          living_expenses: (value: any) => parseFloat(value) || 0
        };
      default:
        return commonTransformations;
    }
  }

  /**
   * Apply common IRCC formatting rules
   */
  private applyCommonIRCCFormatting(data: Record<string, any>): Record<string, any> {
    const formatted = { ...data };

    // Format date fields to YYYY-MM-DD
    const dateFields = ['date_of_birth', 'passport_expiry_date', 'passport_issue_date'];
    dateFields.forEach(field => {
      if (formatted[field] && typeof formatted[field] === 'string') {
        formatted[field] = this.formatDate(formatted[field]);
      }
    });

    // Format name fields
    if (formatted.family_name) {
      formatted.family_name = formatted.family_name.trim().toUpperCase();
    }
    if (formatted.given_name) {
      formatted.given_name = formatted.given_name.trim().toUpperCase();
    }

    return formatted;
  }

  /**
   * Format phone number for IRCC forms
   */
  private formatPhoneNumber(phone: string): string {
    if (!phone) return phone;
    
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length === 10) {
      return `(${cleaned.slice(0, 3)}) ${cleaned.slice(3, 6)}-${cleaned.slice(6)}`;
    } else if (cleaned.length === 11 && cleaned.startsWith('1')) {
      return `+1 (${cleaned.slice(1, 4)}) ${cleaned.slice(4, 7)}-${cleaned.slice(7)}`;
    }
    return phone;
  }

  /**
   * Format postal code for Canadian addresses
   */
  private formatPostalCode(postalCode: string): string {
    if (!postalCode) return postalCode;
    
    const cleaned = postalCode.replace(/\s+/g, '').toUpperCase();
    if (cleaned.length === 6) {
      return `${cleaned.slice(0, 3)} ${cleaned.slice(3)}`;
    }
    return postalCode;
  }

  /**
   * Format date to YYYY-MM-DD
   */
  private formatDate(date: string): string {
    if (!date) return date;
    
    // If already in correct format, return as is
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return date;
    }

    // Try to parse various date formats
    const parsed = new Date(date);
    if (!isNaN(parsed.getTime())) {
      return parsed.toISOString().split('T')[0];
    }

    return date; // Return original if cannot parse
  }
}