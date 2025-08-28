import { Request, Response, NextFunction } from 'express';
import { DataSource } from 'typeorm';
import { FormService, CreateFormRequest, UpdateFormRequest } from '../services/form.service';
import { pdfGenerationService, PDFGenerationOptions, DigitalSignature } from '../services/pdfGeneration.service';
import { logger } from '../config/logging';
// import { validateRequest } from '../utils/validation';
import { body, param, query } from 'express-validator';

export class FormController {
  private formService: FormService;

  constructor(dataSource: DataSource) {
    this.formService = new FormService(dataSource);
  }

  /**
   * POST /api/v1/forms/generate
   * 生成新表格
   */
  generateForm = [
    // 验证中间件
    body('case_id')
      .isUUID()
      .withMessage('case_id must be a valid UUID'),
    body('form_name')
      .isLength({ min: 1, max: 100 })
      .withMessage('form_name must be between 1 and 100 characters'),
    body('form_type')
      .isIn([
        'IMM0008', 'IMM1344', 'IMM5669', 'IMM5406', 'IMM5562',
        'work_permit', 'study_permit', 'visitor_visa', 'express_entry',
        'family_sponsorship', 'business_immigration', 'refugee_claim',
        'citizenship', 'custom_form'
      ])
      .withMessage('form_type must be a valid form type'),
    body('form_version')
      .optional()
      .isString()
      .withMessage('form_version must be a string'),
    body('template_config')
      .optional()
      .isObject()
      .withMessage('template_config must be an object'),
    body('due_date')
      .optional()
      .isISO8601()
      .withMessage('due_date must be a valid ISO 8601 date'),
    body('priority')
      .optional()
      .isIn(['low', 'normal', 'high', 'urgent'])
      .withMessage('priority must be one of: low, normal, high, urgent'),
    body('assigned_to')
      .optional()
      .isUUID()
      .withMessage('assigned_to must be a valid UUID'),

    // 控制器方法
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        // 验证请求
        validateRequest(req);

        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const createData: CreateFormRequest = {
          case_id: req.body.case_id,
          form_name: req.body.form_name,
          form_type: req.body.form_type,
          form_version: req.body.form_version,
          template_config: req.body.template_config,
          due_date: req.body.due_date ? new Date(req.body.due_date) : undefined,
          priority: req.body.priority,
          assigned_to: req.body.assigned_to
        };

        logger.info('Form generation request', { userId, createData });

        const form = await this.formService.generateForm(createData, userId);

        res.status(201).json({
          success: true,
          message: 'Form generated successfully',
          data: {
            form_id: form.id,
            form_name: form.form_name,
            form_type: form.form_type,
            status: form.status,
            completion_percentage: form.completion_percentage,
            created_at: form.created_at,
            due_date: form.due_date
          }
        });

        logger.info('Form generated successfully', { formId: form.id, userId });

      } catch (error: any) {
        logger.error('Error generating form', { error: error.message, userId: req.user?.id });
        next(error);
      }
    }
  ];

  /**
   * GET /api/v1/forms/:formId
   * 获取表格数据
   */
  getFormById = [
    // 验证中间件
    param('formId')
      .isUUID()
      .withMessage('formId must be a valid UUID'),
    query('include_history')
      .optional()
      .isBoolean()
      .withMessage('include_history must be a boolean'),

    // 控制器方法
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        validateRequest(req);

        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const formId = req.params.formId;
        const includeHistory = req.query.include_history === 'true';

        logger.info('Form fetch request', { formId, userId, includeHistory });

        const form = await this.formService.getFormById(formId, userId);

        if (!form) {
          return res.status(404).json({
            success: false,
            message: 'Form not found'
          });
        }

        // 构建响应数据
        const responseData: any = {
          id: form.id,
          case_id: form.case_id,
          form_name: form.form_name,
          form_type: form.form_type,
          form_version: form.form_version,
          status: form.status,
          priority: form.priority,
          form_data: form.form_data,
          template_config: form.template_config,
          field_metadata: form.field_metadata,
          validation_status: form.validation_status,
          validation_errors: form.validation_errors,
          last_validated_at: form.last_validated_at,
          completion_percentage: form.completion_percentage,
          required_fields_filled: form.required_fields_filled,
          total_required_fields: form.total_required_fields,
          due_date: form.due_date,
          collaborators: form.collaborators,
          is_locked: form.is_locked,
          locked_by: form.locked_by,
          locked_at: form.locked_at,
          version: form.version,
          is_current_version: form.is_current_version,
          notes: form.notes,
          ai_processed: form.ai_processed,
          ai_suggestions: form.ai_suggestions,
          ai_confidence_score: form.ai_confidence_score,
          created_at: form.created_at,
          updated_at: form.updated_at,
          submitted_at: form.submitted_at,
          finalized_at: form.finalized_at,
          creator: form.creator ? {
            id: form.creator.id,
            email: form.creator.email,
            first_name: form.creator.first_name,
            last_name: form.creator.last_name
          } : null,
          assignee: form.assignee ? {
            id: form.assignee.id,
            email: form.assignee.email,
            first_name: form.assignee.first_name,
            last_name: form.assignee.last_name
          } : null
        };

        // 包含修订历史（如果请求）
        if (includeHistory) {
          responseData.revision_history = form.revision_history;
        }

        res.json({
          success: true,
          message: 'Form retrieved successfully',
          data: responseData
        });

        logger.info('Form fetched successfully', { formId, userId });

      } catch (error: any) {
        logger.error('Error fetching form', { error: error.message, formId: req.params.formId, userId: req.user?.id });
        next(error);
      }
    }
  ];

  /**
   * PUT /api/v1/forms/:formId
   * 更新表格数据
   */
  updateForm = [
    // 验证中间件
    param('formId')
      .isUUID()
      .withMessage('formId must be a valid UUID'),
    body('form_data')
      .optional()
      .isObject()
      .withMessage('form_data must be an object'),
    body('notes')
      .optional()
      .isString()
      .isLength({ max: 5000 })
      .withMessage('notes must be a string with maximum 5000 characters'),
    body('priority')
      .optional()
      .isIn(['low', 'normal', 'high', 'urgent'])
      .withMessage('priority must be one of: low, normal, high, urgent'),
    body('due_date')
      .optional()
      .isISO8601()
      .withMessage('due_date must be a valid ISO 8601 date'),
    body('assigned_to')
      .optional()
      .isUUID()
      .withMessage('assigned_to must be a valid UUID'),

    // 控制器方法
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        validateRequest(req);

        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const formId = req.params.formId;
        const updateData: UpdateFormRequest = {
          form_data: req.body.form_data,
          notes: req.body.notes,
          priority: req.body.priority,
          due_date: req.body.due_date ? new Date(req.body.due_date) : undefined,
          assigned_to: req.body.assigned_to
        };

        logger.info('Form update request', { formId, userId, updateData });

        const updatedForm = await this.formService.updateForm(formId, updateData, userId);

        res.json({
          success: true,
          message: 'Form updated successfully',
          data: {
            form_id: updatedForm.id,
            status: updatedForm.status,
            validation_status: updatedForm.validation_status,
            completion_percentage: updatedForm.completion_percentage,
            required_fields_filled: updatedForm.required_fields_filled,
            total_required_fields: updatedForm.total_required_fields,
            version: updatedForm.version,
            updated_at: updatedForm.updated_at
          }
        });

        logger.info('Form updated successfully', { formId, userId });

      } catch (error: any) {
        logger.error('Error updating form', { error: error.message, formId: req.params.formId, userId: req.user?.id });
        next(error);
      }
    }
  ];

  /**
   * POST /api/v1/forms/:formId/validate
   * 验证表格数据
   */
  validateForm = [
    // 验证中间件
    param('formId')
      .isUUID()
      .withMessage('formId must be a valid UUID'),

    // 控制器方法
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        validateRequest(req);

        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const formId = req.params.formId;

        logger.info('Form validation request', { formId, userId });

        const validationResult = await this.formService.validateForm(formId, userId);

        res.json({
          success: true,
          message: validationResult.is_valid ? 'Form validation passed' : 'Form validation failed',
          data: {
            form_id: formId,
            is_valid: validationResult.is_valid,
            validation_errors: validationResult.errors,
            validation_warnings: validationResult.warnings,
            completion_percentage: validationResult.completion_percentage,
            required_fields_filled: validationResult.required_fields_filled,
            total_required_fields: validationResult.total_required_fields,
            validated_at: new Date()
          }
        });

        logger.info('Form validation completed', { 
          formId, 
          userId, 
          isValid: validationResult.is_valid,
          errorCount: validationResult.errors.length 
        });

      } catch (error: any) {
        logger.error('Error validating form', { error: error.message, formId: req.params.formId, userId: req.user?.id });
        next(error);
      }
    }
  ];

  /**
   * POST /api/v1/forms/:formId/finalize
   * 最终确定表格
   */
  finalizeForm = [
    // 验证中间件
    param('formId')
      .isUUID()
      .withMessage('formId must be a valid UUID'),

    // 控制器方法
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        validateRequest(req);

        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const formId = req.params.formId;

        logger.info('Form finalization request', { formId, userId });

        const finalizedForm = await this.formService.finalizeForm(formId, userId);

        res.json({
          success: true,
          message: 'Form finalized successfully',
          data: {
            form_id: finalizedForm.id,
            status: finalizedForm.status,
            finalized_at: finalizedForm.finalized_at,
            finalized_by: finalizedForm.finalized_by,
            is_locked: finalizedForm.is_locked,
            locked_at: finalizedForm.locked_at,
            locked_by: finalizedForm.locked_by,
            version: finalizedForm.version
          }
        });

        logger.info('Form finalized successfully', { formId, userId });

      } catch (error: any) {
        logger.error('Error finalizing form', { error: error.message, formId: req.params.formId, userId: req.user?.id });
        next(error);
      }
    }
  ];

  /**
   * GET /api/v1/forms/templates
   * 获取表格模板列表
   */
  getFormTemplates = [
    // 查询参数验证
    query('form_type')
      .optional()
      .isString()
      .withMessage('form_type must be a string'),
    query('category')
      .optional()
      .isString()
      .withMessage('category must be a string'),

    // 控制器方法
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        validateRequest(req);

        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const formType = req.query.form_type as string;
        const category = req.query.category as string;

        logger.info('Form templates request', { userId, formType, category });

        let templates = await this.formService.getFormTemplates();

        // 过滤模板（如果指定了参数）
        if (formType) {
          templates = templates.filter(t => t.form_type === formType);
        }

        // 按类别分组（如果需要）
        const responseData = {
          templates: templates.map(template => ({
            form_type: template.form_type,
            name: template.name,
            description: template.description,
            version: template.version,
            field_count: template.fields.length,
            required_field_count: template.fields.filter(f => f.required).length,
            section_count: template.sections.length,
            estimated_completion_time: this.estimateCompletionTime(template),
            difficulty_level: this.assessDifficultyLevel(template)
          })),
          total_count: templates.length
        };

        res.json({
          success: true,
          message: 'Form templates retrieved successfully',
          data: responseData
        });

        logger.info('Form templates fetched successfully', { userId, count: templates.length });

      } catch (error: any) {
        logger.error('Error fetching form templates', { error: error.message, userId: req.user?.id });
        next(error);
      }
    }
  ];

  /**
   * GET /api/v1/forms/templates/:formType
   * 获取特定类型的表格模板详情
   */
  getFormTemplate = [
    // 验证中间件
    param('formType')
      .isIn([
        'IMM0008', 'IMM1344', 'IMM5669', 'IMM5406', 'IMM5562',
        'work_permit', 'study_permit', 'visitor_visa', 'express_entry',
        'family_sponsorship', 'business_immigration', 'refugee_claim',
        'citizenship', 'custom_form'
      ])
      .withMessage('formType must be a valid form type'),

    // 控制器方法
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        validateRequest(req);

        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const formType = req.params.formType;

        logger.info('Form template detail request', { userId, formType });

        const templates = await this.formService.getFormTemplates();
        const template = templates.find(t => t.form_type === formType);

        if (!template) {
          return res.status(404).json({
            success: false,
            message: 'Form template not found'
          });
        }

        res.json({
          success: true,
          message: 'Form template retrieved successfully',
          data: template
        });

        logger.info('Form template detail fetched successfully', { userId, formType });

      } catch (error: any) {
        logger.error('Error fetching form template detail', { error: error.message, formType: req.params.formType, userId: req.user?.id });
        next(error);
      }
    }
  ];

  /**
   * 估算表格完成时间（分钟）
   */
  private estimateCompletionTime(template: any): number {
    const fieldCount = template.fields.length;
    const requiredFields = template.fields.filter((f: any) => f.required).length;
    
    // 基础计算：每个字段平均2分钟，必填字段额外加1分钟
    const baseTime = fieldCount * 2 + requiredFields * 1;
    
    // 根据表格复杂度调整
    let complexityMultiplier = 1;
    if (template.form_type.startsWith('IMM')) {
      complexityMultiplier = 1.5; // 政府表格更复杂
    }
    
    return Math.round(baseTime * complexityMultiplier);
  }

  /**
   * 评估表格难度级别
   */
  private assessDifficultyLevel(template: any): 'easy' | 'medium' | 'hard' {
    const fieldCount = template.fields.length;
    const requiredFields = template.fields.filter((f: any) => f.required).length;
    const sectionCount = template.sections.length;
    
    const complexityScore = fieldCount * 0.4 + requiredFields * 0.4 + sectionCount * 0.2;
    
    if (complexityScore < 10) return 'easy';
    if (complexityScore < 20) return 'medium';
    return 'hard';
  }

  // ========= 草稿和缓存API =========

  /**
   * POST /api/v1/forms/:formId/draft/save
   * 保存表格草稿
   */
  saveFormDraft = [
    param('formId')
      .isUUID()
      .withMessage('formId must be a valid UUID'),
    body('form_data')
      .isObject()
      .withMessage('form_data must be an object'),

    async (req: Request, res: Response, next: NextFunction) => {
      try {
        validateRequest(req);

        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const formId = req.params.formId;
        const formData = req.body.form_data;

        logger.debug('Save form draft request', { formId, userId });

        const result = await this.formService.saveFormDraft(formId, userId, formData);

        res.json({
          success: true,
          message: 'Form draft saved successfully',
          data: {
            form_id: formId,
            saved_at: new Date(),
            cached: result
          }
        });

      } catch (error: any) {
        logger.error('Error saving form draft', { error: error.message, formId: req.params.formId, userId: req.user?.id });
        next(error);
      }
    }
  ];

  /**
   * GET /api/v1/forms/:formId/draft
   * 获取表格草稿
   */
  getFormDraft = [
    param('formId')
      .isUUID()
      .withMessage('formId must be a valid UUID'),

    async (req: Request, res: Response, next: NextFunction) => {
      try {
        validateRequest(req);

        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const formId = req.params.formId;

        logger.debug('Get form draft request', { formId, userId });

        const draft = await this.formService.getFormDraft(formId, userId);

        if (!draft) {
          return res.status(404).json({
            success: false,
            message: 'No draft found for this form'
          });
        }

        res.json({
          success: true,
          message: 'Form draft retrieved successfully',
          data: draft
        });

      } catch (error: any) {
        logger.error('Error getting form draft', { error: error.message, formId: req.params.formId, userId: req.user?.id });
        next(error);
      }
    }
  ];

  /**
   * GET /api/v1/forms/drafts
   * 获取用户的所有草稿
   */
  getUserDrafts = [
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        logger.debug('Get user drafts request', { userId });

        const drafts = await this.formService.getUserDrafts(userId);

        res.json({
          success: true,
          message: 'User drafts retrieved successfully',
          data: {
            drafts,
            total_count: drafts.length
          }
        });

      } catch (error: any) {
        logger.error('Error getting user drafts', { error: error.message, userId: req.user?.id });
        next(error);
      }
    }
  ];

  /**
   * DELETE /api/v1/forms/:formId/draft
   * 删除表格草稿
   */
  deleteFormDraft = [
    param('formId')
      .isUUID()
      .withMessage('formId must be a valid UUID'),

    async (req: Request, res: Response, next: NextFunction) => {
      try {
        validateRequest(req);

        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const formId = req.params.formId;

        logger.debug('Delete form draft request', { formId, userId });

        const result = await this.formService.deleteFormDraft(formId, userId);

        res.json({
          success: true,
          message: result ? 'Form draft deleted successfully' : 'No draft found to delete',
          data: {
            form_id: formId,
            deleted: result
          }
        });

      } catch (error: any) {
        logger.error('Error deleting form draft', { error: error.message, formId: req.params.formId, userId: req.user?.id });
        next(error);
      }
    }
  ];

  /**
   * GET /api/v1/forms/session
   * 获取用户当前会话信息
   */
  getUserSession = [
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const session = await this.formService.getUserSession(userId);

        res.json({
          success: true,
          message: 'User session retrieved successfully',
          data: session
        });

      } catch (error: any) {
        logger.error('Error getting user session', { error: error.message, userId: req.user?.id });
        next(error);
      }
    }
  ];

  /**
   * POST /api/v1/forms/:formId/generate-pdf
   * 生成表格PDF
   */
  generateFormPDF = [
    param('formId')
      .isUUID()
      .withMessage('formId must be a valid UUID'),
    body('options')
      .optional()
      .isObject()
      .withMessage('options must be an object'),
    body('options.format')
      .optional()
      .isIn(['A4', 'Letter'])
      .withMessage('format must be A4 or Letter'),
    body('options.includeWatermark')
      .optional()
      .isBoolean()
      .withMessage('includeWatermark must be a boolean'),
    body('options.watermarkText')
      .optional()
      .isString()
      .isLength({ max: 50 })
      .withMessage('watermarkText must be a string with max 50 characters'),

    async (req: Request, res: Response, next: NextFunction) => {
      try {
        validateRequest(req);

        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const formId = req.params.formId;
        const options = req.body.options || {};

        logger.info('Generate PDF request', { formId, userId, options });

        // Build PDF generation options
        const pdfOptions: Partial<PDFGenerationOptions> = {
          format: options.format || 'A4',
          watermark: options.includeWatermark ? (options.watermarkText || 'DRAFT') : undefined
        };

        const result = await pdfGenerationService.generateOfficialFormPDF(
          formId,
          userId,
          pdfOptions
        );

        if (!result.success) {
          return res.status(400).json({
            success: false,
            message: 'PDF generation failed',
            errors: result.errors,
            warnings: result.warnings
          });
        }

        // Set PDF response headers
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`);
        res.setHeader('Content-Length', result.fileSize?.toString() || '0');
        res.setHeader('X-PDF-Checksum', result.checksum || '');

        // Send PDF buffer
        res.send(result.pdfBuffer);

        logger.info('PDF generated successfully', {
          formId,
          userId,
          fileName: result.fileName,
          fileSize: result.fileSize,
          templateVersion: result.metadata.templateVersion
        });

      } catch (error: any) {
        logger.error('Error generating PDF', {
          error: error.message,
          formId: req.params.formId,
          userId: req.user?.id
        });
        next(error);
      }
    }
  ];

  /**
   * POST /api/v1/forms/:formId/generate-signed-pdf
   * 生成带数字签名的表格PDF
   */
  generateSignedFormPDF = [
    param('formId')
      .isUUID()
      .withMessage('formId must be a valid UUID'),
    body('signatures')
      .isArray({ min: 1 })
      .withMessage('signatures array is required'),
    body('signatures.*.signerId')
      .isUUID()
      .withMessage('signature signerId must be a valid UUID'),
    body('signatures.*.signerRole')
      .isIn(['applicant', 'representative', 'official'])
      .withMessage('signerRole must be applicant, representative, or official'),
    body('signatures.*.signatureData')
      .isString()
      .withMessage('signatureData must be a string'),
    body('options')
      .optional()
      .isObject()
      .withMessage('options must be an object'),

    async (req: Request, res: Response, next: NextFunction) => {
      try {
        validateRequest(req);

        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const formId = req.params.formId;
        const signatures: DigitalSignature[] = req.body.signatures.map((sig: any) => ({
          ...sig,
          timestamp: new Date(),
          verified: false // Will be verified during signature process
        }));
        const options = req.body.options || {};

        logger.info('Generate signed PDF request', {
          formId,
          userId,
          signatureCount: signatures.length
        });

        const pdfOptions: Partial<PDFGenerationOptions> = {
          format: options.format || 'A4',
          watermark: options.includeWatermark ? (options.watermarkText || 'SIGNED') : undefined
        };

        const result = await pdfGenerationService.generateSignedPDF(
          formId,
          userId,
          signatures,
          pdfOptions
        );

        if (!result.success) {
          return res.status(400).json({
            success: false,
            message: 'Signed PDF generation failed',
            errors: result.errors,
            warnings: result.warnings
          });
        }

        // Set PDF response headers
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`);
        res.setHeader('Content-Length', result.fileSize?.toString() || '0');
        res.setHeader('X-PDF-Checksum', result.checksum || '');
        res.setHeader('X-PDF-Signatures', result.metadata.signatures?.toString() || '0');

        // Send PDF buffer
        res.send(result.pdfBuffer);

        logger.info('Signed PDF generated successfully', {
          formId,
          userId,
          fileName: result.fileName,
          fileSize: result.fileSize,
          signatures: signatures.length
        });

      } catch (error: any) {
        logger.error('Error generating signed PDF', {
          error: error.message,
          formId: req.params.formId,
          userId: req.user?.id
        });
        next(error);
      }
    }
  ];

  /**
   * POST /api/v1/forms/:formId/validate-pdf
   * 验证PDF格式和内容
   */
  validateFormPDF = [
    param('formId')
      .isUUID()
      .withMessage('formId must be a valid UUID'),

    async (req: Request, res: Response, next: NextFunction) => {
      try {
        validateRequest(req);

        const userId = req.user?.id;
        if (!userId) {
          return res.status(401).json({
            success: false,
            message: 'User not authenticated'
          });
        }

        const formId = req.params.formId;

        logger.info('PDF validation request', { formId, userId });

        // First generate the PDF
        const pdfResult = await pdfGenerationService.generateOfficialFormPDF(
          formId,
          userId
        );

        if (!pdfResult.success || !pdfResult.pdfBuffer) {
          return res.status(400).json({
            success: false,
            message: 'Cannot validate PDF - generation failed',
            errors: pdfResult.errors
          });
        }

        // Validate the PDF format
        const validation = await pdfGenerationService.validatePDFFormat(pdfResult.pdfBuffer);

        res.json({
          success: validation.isValid,
          message: validation.isValid ? 'PDF validation passed' : 'PDF validation failed',
          data: {
            formId,
            validation: {
              isValid: validation.isValid,
              errors: validation.errors,
              warnings: validation.warnings,
              metadata: validation.metadata
            },
            pdfInfo: {
              fileName: pdfResult.fileName,
              fileSize: pdfResult.fileSize,
              checksum: pdfResult.checksum,
              templateVersion: pdfResult.metadata.templateVersion,
              pageCount: pdfResult.metadata.pageCount
            }
          }
        });

        logger.info('PDF validation completed', {
          formId,
          userId,
          isValid: validation.isValid,
          errorCount: validation.errors.length,
          warningCount: validation.warnings.length
        });

      } catch (error: any) {
        logger.error('Error validating PDF', {
          error: error.message,
          formId: req.params.formId,
          userId: req.user?.id
        });
        next(error);
      }
    }
  ];
}