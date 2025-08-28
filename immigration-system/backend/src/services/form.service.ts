import { Repository, DataSource } from 'typeorm';
import { Form, FormType, FormStatus, ValidationStatus } from '../models/Form';
import { Case } from '../models/Case';
import { User } from '../models/User';
import { IRCCFormTools } from './irccFormTools';
import { logger } from '../config/logging';
import { cacheService } from './cache.service';

export interface CreateFormRequest {
  case_id: string;
  form_name: string;
  form_type: FormType;
  form_version?: string;
  template_config?: Record<string, any>;
  due_date?: Date;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  assigned_to?: string;
}

export interface UpdateFormRequest {
  form_data?: Record<string, any>;
  notes?: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  due_date?: Date;
  assigned_to?: string;
}

export interface ValidationResult {
  is_valid: boolean;
  errors: Array<{
    field: string;
    message: string;
    severity: 'error' | 'warning';
    code: string;
  }>;
  warnings: Array<{
    field: string;
    message: string;
    code: string;
  }>;
  completion_percentage: number;
  required_fields_filled: number;
  total_required_fields: number;
}

export interface FormTemplate {
  form_type: FormType;
  name: string;
  description: string;
  version: string;
  fields: Array<{
    name: string;
    type: string;
    required: boolean;
    label: string;
    description?: string;
    validation_rules?: Record<string, any>;
    default_value?: any;
  }>;
  sections: Array<{
    name: string;
    title: string;
    fields: string[];
    order: number;
  }>;
}

export class FormService {
  private formRepository: Repository<Form>;
  private caseRepository: Repository<Case>;
  private userRepository: Repository<User>;
  private dataSource: DataSource;

  constructor(dataSource: DataSource) {
    this.dataSource = dataSource;
    this.formRepository = dataSource.getRepository(Form);
    this.caseRepository = dataSource.getRepository(Case);
    this.userRepository = dataSource.getRepository(User);
  }

  /**
   * 生成新表格
   */
  async generateForm(createData: CreateFormRequest, createdBy: string): Promise<Form> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      logger.info('Generating new form', { createData, createdBy });

      // 验证案例是否存在
      const existingCase = await queryRunner.manager.findOne(Case, {
        where: { id: createData.case_id }
      });

      if (!existingCase) {
        throw new Error(`Case with ID ${createData.case_id} not found`);
      }

      // 验证创建者是否存在
      const creator = await queryRunner.manager.findOne(User, {
        where: { id: createdBy }
      });

      if (!creator) {
        throw new Error(`User with ID ${createdBy} not found`);
      }

      // 验证分配用户（如果指定）
      if (createData.assigned_to) {
        const assignee = await queryRunner.manager.findOne(User, {
          where: { id: createData.assigned_to }
        });

        if (!assignee) {
          throw new Error(`Assignee with ID ${createData.assigned_to} not found`);
        }
      }

      // 获取表格模板配置
      const template = await this.getFormTemplate(createData.form_type);

      // 创建表格实例
      const form = queryRunner.manager.create(Form, {
        case_id: createData.case_id,
        created_by: createdBy,
        assigned_to: createData.assigned_to || null,
        form_name: createData.form_name,
        form_type: createData.form_type,
        form_version: createData.form_version || template.version,
        status: 'draft',
        priority: createData.priority || 'normal',
        form_data: {},
        template_config: createData.template_config || template,
        field_metadata: this.buildFieldMetadata(template),
        validation_status: 'pending',
        validation_errors: [],
        completion_percentage: 0,
        required_fields_filled: 0,
        total_required_fields: template.fields.filter(f => f.required).length,
        due_date: createData.due_date || null,
        collaborators: [],
        is_locked: false,
        version: 1,
        is_current_version: true,
        revision_history: [],
        ai_processed: false,
        ai_suggestions: {},
        ai_confidence_score: null
      });

      const savedForm = await queryRunner.manager.save(Form, form);

      await queryRunner.commitTransaction();

      logger.info('Form generated successfully', { formId: savedForm.id, formType: savedForm.form_type });

      return savedForm;

    } catch (error) {
      await queryRunner.rollbackTransaction();
      logger.error('Error generating form', { error, createData });
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 获取表格数据
   */
  async getFormById(formId: string, userId: string): Promise<Form | null> {
    try {
      logger.info('Fetching form by ID', { formId, userId });

      const form = await this.formRepository.findOne({
        where: { id: formId },
        relations: [
          'case', 'creator', 'assignee', 'validator',
          'submitter', 'finalizer', 'locker'
        ]
      });

      if (!form) {
        logger.warn('Form not found', { formId });
        return null;
      }

      // 检查用户权限（简单实现，实际可能需要更复杂的权限逻辑）
      const hasAccess = 
        form.created_by === userId ||
        form.assigned_to === userId ||
        form.collaborators.some(c => c.user_id === userId) ||
        form.case.customer_id === userId;

      if (!hasAccess) {
        logger.warn('User does not have access to form', { formId, userId });
        throw new Error('Access denied to this form');
      }

      return form;

    } catch (error) {
      logger.error('Error fetching form', { error, formId, userId });
      throw error;
    }
  }

  /**
   * 更新表格数据
   */
  async updateForm(formId: string, updateData: UpdateFormRequest, updatedBy: string): Promise<Form> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      logger.info('Updating form', { formId, updateData, updatedBy });

      const form = await queryRunner.manager.findOne(Form, {
        where: { id: formId }
      });

      if (!form) {
        throw new Error(`Form with ID ${formId} not found`);
      }

      // 检查表格是否被锁定
      if (form.isLocked() && form.locked_by !== updatedBy) {
        throw new Error('Form is locked by another user');
      }

      // 检查表格状态
      if (['finalized', 'submitted', 'approved'].includes(form.status)) {
        throw new Error('Cannot update a finalized or submitted form');
      }

      // 保存变更历史
      const changes: string[] = [];

      // 更新表格数据
      if (updateData.form_data) {
        const oldData = { ...form.form_data };
        form.form_data = { ...form.form_data, ...updateData.form_data };
        
        // 记录变更的字段
        Object.keys(updateData.form_data).forEach(key => {
          if (JSON.stringify(oldData[key]) !== JSON.stringify(updateData.form_data![key])) {
            changes.push(`Updated field: ${key}`);
          }
        });

        // 重新计算完成度
        const completionData = this.calculateCompletion(form.form_data, form.template_config);
        form.completion_percentage = completionData.percentage;
        form.required_fields_filled = completionData.required_filled;
        form.total_required_fields = completionData.total_required;

        // 更新状态
        if (form.status === 'draft' && form.completion_percentage > 0) {
          form.status = 'in_progress';
          changes.push('Status changed to: in_progress');
        }
      }

      // 更新其他字段
      if (updateData.notes !== undefined) {
        form.notes = updateData.notes;
        changes.push('Updated notes');
      }

      if (updateData.priority !== undefined) {
        form.priority = updateData.priority;
        changes.push(`Priority changed to: ${updateData.priority}`);
      }

      if (updateData.due_date !== undefined) {
        form.due_date = updateData.due_date;
        changes.push('Updated due date');
      }

      if (updateData.assigned_to !== undefined) {
        form.assigned_to = updateData.assigned_to;
        changes.push('Updated assignee');
      }

      // 记录修订历史
      if (changes.length > 0) {
        form.revision_history.push({
          version: form.version,
          changed_by: updatedBy,
          changed_at: new Date(),
          changes
        });

        form.version += 1;
      }

      // 重置验证状态（如果数据发生变化）
      if (updateData.form_data && Object.keys(updateData.form_data).length > 0) {
        form.validation_status = 'pending';
        form.validation_errors = [];
        form.last_validated_at = null;
        form.validated_by = null;
      }

      const savedForm = await queryRunner.manager.save(Form, form);

      await queryRunner.commitTransaction();

      // 自动保存草稿到Redis缓存
      if (updateData.form_data) {
        await cacheService.saveFormDraft(formId, updatedBy, savedForm.form_data);
        logger.debug('Form draft cached successfully', { formId, userId: updatedBy });
      }

      // 更新用户会话
      await cacheService.updateSessionFormId(updatedBy, formId);

      logger.info('Form updated successfully', { formId, changes });

      return savedForm;

    } catch (error) {
      await queryRunner.rollbackTransaction();
      logger.error('Error updating form', { error, formId });
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 验证表格数据
   */
  async validateForm(formId: string, validatedBy: string): Promise<ValidationResult> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      logger.info('Validating form', { formId, validatedBy });

      const form = await queryRunner.manager.findOne(Form, {
        where: { id: formId }
      });

      if (!form) {
        throw new Error(`Form with ID ${formId} not found`);
      }

      // 执行验证逻辑
      const validationResult = await this.performFormValidation(form);

      // 更新表格验证状态
      form.validation_status = validationResult.is_valid ? 'valid' : 'invalid';
      form.validation_errors = validationResult.errors;
      form.last_validated_at = new Date();
      form.validated_by = validatedBy;
      form.completion_percentage = validationResult.completion_percentage;
      form.required_fields_filled = validationResult.required_fields_filled;
      form.total_required_fields = validationResult.total_required_fields;

      // 更新状态
      if (validationResult.is_valid && form.completion_percentage >= 100) {
        form.status = 'validated';
      } else if (!validationResult.is_valid) {
        form.status = 'validation_failed';
      } else {
        form.status = 'pending_validation';
      }

      await queryRunner.manager.save(Form, form);

      await queryRunner.commitTransaction();

      logger.info('Form validation completed', { 
        formId, 
        isValid: validationResult.is_valid,
        errorCount: validationResult.errors.length 
      });

      return validationResult;

    } catch (error) {
      await queryRunner.rollbackTransaction();
      logger.error('Error validating form', { error, formId });
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 最终确定表格
   */
  async finalizeForm(formId: string, finalizedBy: string): Promise<Form> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      logger.info('Finalizing form', { formId, finalizedBy });

      const form = await queryRunner.manager.findOne(Form, {
        where: { id: formId }
      });

      if (!form) {
        throw new Error(`Form with ID ${formId} not found`);
      }

      // 检查表格是否可以finalize
      if (!form.canSubmit()) {
        throw new Error('Form cannot be finalized. It must be validated and complete.');
      }

      if (form.status === 'finalized') {
        throw new Error('Form is already finalized');
      }

      // 锁定表格并设置为finalized
      form.status = 'finalized';
      form.finalized_at = new Date();
      form.finalized_by = finalizedBy;
      form.is_locked = true;
      form.locked_by = finalizedBy;
      form.locked_at = new Date();

      // 记录修订历史
      form.revision_history.push({
        version: form.version,
        changed_by: finalizedBy,
        changed_at: new Date(),
        changes: ['Form finalized and locked'],
        comment: 'Form has been finalized and locked for submission'
      });

      const savedForm = await queryRunner.manager.save(Form, form);

      await queryRunner.commitTransaction();

      logger.info('Form finalized successfully', { formId });

      return savedForm;

    } catch (error) {
      await queryRunner.rollbackTransaction();
      logger.error('Error finalizing form', { error, formId });
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 获取表格模板列表
   */
  async getFormTemplates(): Promise<FormTemplate[]> {
    try {
      logger.info('Fetching form templates');

      // 尝试从缓存获取模板列表
      const cachedList = await cacheService.getCachedTemplateList();
      if (cachedList && cachedList.length > 0) {
        logger.debug('Retrieved template list from cache');
        // 从缓存获取完整模板
        const templates: FormTemplate[] = [];
        for (const item of cachedList) {
          const template = await cacheService.getCachedFormTemplate(item.form_type);
          if (template) {
            templates.push(template);
          }
        }
        if (templates.length === cachedList.length) {
          return templates;
        }
      }

      // 缓存未命中，从数据源获取模板
      const templates: FormTemplate[] = [
        {
          form_type: 'IMM0008',
          name: 'Generic Application Form for Canada',
          description: 'Generic application form for various Canadian immigration programs',
          version: '12-2023',
          fields: [
            {
              name: 'applicant_name_en',
              type: 'text',
              required: true,
              label: 'Full Name (English)',
              description: 'Your complete name in English as it appears on your passport'
            },
            {
              name: 'date_of_birth',
              type: 'date',
              required: true,
              label: 'Date of Birth',
              validation_rules: { format: 'YYYY-MM-DD' }
            },
            {
              name: 'passport_number',
              type: 'text',
              required: true,
              label: 'Passport Number'
            },
            {
              name: 'country_of_birth',
              type: 'select',
              required: true,
              label: 'Country of Birth'
            },
            {
              name: 'current_country',
              type: 'select',
              required: true,
              label: 'Current Country of Residence'
            }
          ],
          sections: [
            {
              name: 'personal_info',
              title: 'Personal Information',
              fields: ['applicant_name_en', 'date_of_birth', 'passport_number'],
              order: 1
            },
            {
              name: 'address_info',
              title: 'Address Information',
              fields: ['country_of_birth', 'current_country'],
              order: 2
            }
          ]
        },
        {
          form_type: 'work_permit',
          name: 'Work Permit Application',
          description: 'Application for work permit in Canada',
          version: '10-2023',
          fields: [
            {
              name: 'applicant_name_en',
              type: 'text',
              required: true,
              label: 'Full Name (English)'
            },
            {
              name: 'employer_name',
              type: 'text',
              required: true,
              label: 'Employer Name'
            },
            {
              name: 'job_title',
              type: 'text',
              required: true,
              label: 'Job Title'
            },
            {
              name: 'work_location',
              type: 'text',
              required: true,
              label: 'Work Location'
            }
          ],
          sections: [
            {
              name: 'applicant_info',
              title: 'Applicant Information',
              fields: ['applicant_name_en'],
              order: 1
            },
            {
              name: 'employment_info',
              title: 'Employment Information',
              fields: ['employer_name', 'job_title', 'work_location'],
              order: 2
            }
          ]
        }
      ];

      // 缓存模板数据
      await cacheService.cacheFormTemplates(templates);
      logger.debug('Templates cached successfully');

      return templates;

    } catch (error) {
      logger.error('Error fetching form templates', { error });
      throw error;
    }
  }

  /**
   * 获取指定类型的表格模板
   */
  private async getFormTemplate(formType: FormType): Promise<FormTemplate> {
    // 首先尝试从缓存获取
    const cachedTemplate = await cacheService.getCachedFormTemplate(formType);
    if (cachedTemplate) {
      logger.debug('Retrieved template from cache', { formType });
      return cachedTemplate;
    }

    // 缓存未命中，获取所有模板
    const templates = await this.getFormTemplates();
    const template = templates.find(t => t.form_type === formType);
    
    if (!template) {
      throw new Error(`Template for form type ${formType} not found`);
    }

    return template;
  }

  /**
   * 构建字段元数据
   */
  private buildFieldMetadata(template: FormTemplate): Record<string, any> {
    const metadata: Record<string, any> = {};

    template.fields.forEach(field => {
      metadata[field.name] = {
        type: field.type,
        required: field.required,
        label: field.label,
        description: field.description || '',
        validation_rules: field.validation_rules || {},
        default_value: field.default_value || null
      };
    });

    return metadata;
  }

  /**
   * 计算表格完成度
   */
  private calculateCompletion(formData: Record<string, any>, templateConfig: Record<string, any>): {
    percentage: number;
    required_filled: number;
    total_required: number;
  } {
    const requiredFields = templateConfig.fields?.filter((f: any) => f.required) || [];
    const totalRequired = requiredFields.length;
    
    if (totalRequired === 0) {
      return { percentage: 100, required_filled: 0, total_required: 0 };
    }

    const requiredFilled = requiredFields.filter((field: any) => {
      const value = formData[field.name];
      return value !== undefined && value !== null && value !== '';
    }).length;

    const percentage = Math.round((requiredFilled / totalRequired) * 100);

    return { percentage, required_filled: requiredFilled, total_required: totalRequired };
  }

  /**
   * 执行表格验证
   */
  private async performFormValidation(form: Form): Promise<ValidationResult> {
    const errors: ValidationResult['errors'] = [];
    const warnings: ValidationResult['warnings'] = [];

    try {
      const template = form.template_config as FormTemplate;
      const formData = form.form_data;

      // 基础字段验证
      for (const field of template.fields || []) {
        const value = formData[field.name];

        // 必填字段检查
        if (field.required && (value === undefined || value === null || value === '')) {
          errors.push({
            field: field.name,
            message: `${field.label} is required`,
            severity: 'error',
            code: 'REQUIRED_FIELD_MISSING'
          });
        }

        // 类型验证
        if (value !== undefined && value !== null && value !== '') {
          const typeValidation = this.validateFieldType(field, value);
          if (!typeValidation.valid) {
            errors.push({
              field: field.name,
              message: typeValidation.message,
              severity: 'error',
              code: 'INVALID_FIELD_TYPE'
            });
          }
        }

        // 自定义验证规则
        if (field.validation_rules && value !== undefined && value !== null && value !== '') {
          const ruleValidation = this.validateFieldRules(field, value);
          if (!ruleValidation.valid) {
            errors.push({
              field: field.name,
              message: ruleValidation.message,
              severity: 'error',
              code: 'VALIDATION_RULE_FAILED'
            });
          }
        }
      }

      // 计算完成度
      const completionData = this.calculateCompletion(formData, template);

      const result: ValidationResult = {
        is_valid: errors.length === 0,
        errors,
        warnings,
        completion_percentage: completionData.percentage,
        required_fields_filled: completionData.required_filled,
        total_required_fields: completionData.total_required
      };

      return result;

    } catch (error) {
      logger.error('Error performing form validation', { error, formId: form.id });
      return {
        is_valid: false,
        errors: [{
          field: 'system',
          message: 'Validation system error',
          severity: 'error',
          code: 'SYSTEM_ERROR'
        }],
        warnings: [],
        completion_percentage: 0,
        required_fields_filled: 0,
        total_required_fields: 0
      };
    }
  }

  /**
   * 验证字段类型
   */
  private validateFieldType(field: any, value: any): { valid: boolean; message: string } {
    switch (field.type) {
      case 'date':
        const datePattern = /^\d{4}-\d{2}-\d{2}$/;
        if (!datePattern.test(value)) {
          return { valid: false, message: `${field.label} must be in YYYY-MM-DD format` };
        }
        break;
      case 'email':
        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailPattern.test(value)) {
          return { valid: false, message: `${field.label} must be a valid email address` };
        }
        break;
      case 'number':
        if (isNaN(value)) {
          return { valid: false, message: `${field.label} must be a valid number` };
        }
        break;
    }
    
    return { valid: true, message: '' };
  }

  /**
   * 验证字段规则
   */
  private validateFieldRules(field: any, value: any): { valid: boolean; message: string } {
    const rules = field.validation_rules;

    if (rules.minLength && value.length < rules.minLength) {
      return { 
        valid: false, 
        message: `${field.label} must be at least ${rules.minLength} characters long` 
      };
    }

    if (rules.maxLength && value.length > rules.maxLength) {
      return { 
        valid: false, 
        message: `${field.label} must not exceed ${rules.maxLength} characters` 
      };
    }

    if (rules.pattern && !new RegExp(rules.pattern).test(value)) {
      return { 
        valid: false, 
        message: `${field.label} format is invalid` 
      };
    }

    return { valid: true, message: '' };
  }

  // ========= 缓存相关方法 =========

  /**
   * 保存表格草稿（外部调用）
   */
  async saveFormDraft(formId: string, userId: string, formData: Record<string, any>): Promise<any> {
    try {
      logger.debug('Saving form draft via service', { formId, userId });
      
      const result = await cacheService.saveFormDraft(formId, userId, formData);
      if (result) {
        logger.debug('Form draft saved to cache via service', { formId, userId });
        
        // 同时更新用户会话
        await cacheService.updateSessionFormId(userId, formId);
        
        return {
          saved: true,
          timestamp: new Date(),
          formId,
          userId
        };
      }
      
      return { saved: false };
    } catch (error: any) {
      logger.error('Error saving form draft via service', { error, formId, userId });
      return { saved: false, error: error.message };
    }
  }

  /**
   * 获取表格草稿
   */
  async getFormDraft(formId: string, userId: string): Promise<any> {
    try {
      logger.info('Fetching form draft', { formId, userId });
      
      const draft = await cacheService.getFormDraft(formId, userId);
      if (draft) {
        logger.debug('Retrieved form draft from cache', { formId, userId, version: draft.version });
      }
      
      return draft;
    } catch (error) {
      logger.error('Error fetching form draft', { error, formId, userId });
      return null;
    }
  }

  /**
   * 获取用户的所有草稿
   */
  async getUserDrafts(userId: string): Promise<any[]> {
    try {
      logger.info('Fetching user drafts', { userId });
      
      const drafts = await cacheService.getUserDrafts(userId);
      logger.debug('Retrieved user drafts', { userId, count: drafts.length });
      
      return drafts;
    } catch (error) {
      logger.error('Error fetching user drafts', { error, userId });
      return [];
    }
  }

  /**
   * 删除表格草稿
   */
  async deleteFormDraft(formId: string, userId: string): Promise<boolean> {
    try {
      logger.info('Deleting form draft', { formId, userId });
      
      const result = await cacheService.deleteFormDraft(formId, userId);
      if (result) {
        logger.debug('Form draft deleted successfully', { formId, userId });
      }
      
      return result;
    } catch (error) {
      logger.error('Error deleting form draft', { error, formId, userId });
      return false;
    }
  }

  /**
   * 获取用户会话信息
   */
  async getUserSession(userId: string): Promise<any> {
    try {
      logger.debug('Fetching user session', { userId });
      
      const session = await cacheService.getUserSession(userId);
      return session;
    } catch (error) {
      logger.error('Error fetching user session', { error, userId });
      return null;
    }
  }

  /**
   * 清除表格模板缓存
   */
  async clearTemplateCache(): Promise<boolean> {
    try {
      logger.info('Clearing form template cache');
      
      const result = await cacheService.clearFormTemplateCache();
      logger.info('Template cache cleared', { deletedKeys: result });
      
      return result > 0;
    } catch (error) {
      logger.error('Error clearing template cache', { error });
      return false;
    }
  }
}