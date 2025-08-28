import puppeteer, { Browser, Page, PDFOptions } from 'puppeteer';
import { Form, FormType } from '../models/Form';
import { Case } from '../models/Case';
import { User } from '../models/User';
import { Repository } from 'typeorm';
import { minioService } from './minioService';
import { AuditService } from './audit.service';
import { digitalSignatureService, SignatureRequest } from './digitalSignature.service';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';

const logger = console;

export interface PDFGenerationOptions {
  format: 'A4' | 'Letter';
  margin: {
    top: string;
    bottom: string;
    left: string;
    right: string;
  };
  includeBackground: boolean;
  printBackground: boolean;
  displayHeaderFooter: boolean;
  headerTemplate?: string;
  footerTemplate?: string;
  watermark?: string;
}

export interface IRCCTemplate {
  formType: FormType;
  templateName: string;
  templatePath: string;
  officialVersion: string;
  fields: IRCCFormField[];
  validationRules: IRCCValidationRule[];
  signatures: IRCCSignatureField[];
}

export interface IRCCFormField {
  name: string;
  type: 'text' | 'number' | 'date' | 'checkbox' | 'select' | 'textarea';
  required: boolean;
  position: { x: number; y: number; width?: number; height?: number };
  maxLength?: number;
  pattern?: string;
  options?: string[];
  format?: string;
}

export interface IRCCValidationRule {
  field: string;
  rule: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface IRCCSignatureField {
  name: string;
  type: 'applicant' | 'representative' | 'official';
  position: { x: number; y: number; width: number; height: number };
  required: boolean;
}

export interface PDFGenerationResult {
  success: boolean;
  pdfBuffer?: Buffer;
  filePath?: string;
  fileName: string;
  fileSize?: number;
  checksum?: string;
  metadata: {
    formId: string;
    formType: FormType;
    generatedAt: Date;
    generatedBy: string;
    templateVersion: string;
    pageCount?: number;
  };
  errors?: string[];
  warnings?: string[];
}

export interface DigitalSignature {
  signerId: string;
  signerName: string;
  signerRole: 'applicant' | 'representative' | 'official';
  signatureData: string; // Base64 encoded signature
  certificateInfo?: {
    issuer: string;
    subject: string;
    validFrom: Date;
    validTo: Date;
    serialNumber: string;
  };
  timestamp: Date;
  verified: boolean;
}

export class PDFGenerationService {
  private static instance: PDFGenerationService;
  private browser: Browser | null = null;
  private auditService: AuditService;
  private templateCache = new Map<FormType, IRCCTemplate>();

  constructor() {
    this.auditService = new AuditService();
  }

  public static getInstance(): PDFGenerationService {
    if (!PDFGenerationService.instance) {
      PDFGenerationService.instance = new PDFGenerationService();
    }
    return PDFGenerationService.instance;
  }

  /**
   * Initialize browser instance for PDF generation
   */
  private async initializeBrowser(): Promise<Browser> {
    if (!this.browser) {
      this.browser = await puppeteer.launch({
        headless: true,
        executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--single-process',
          '--disable-gpu'
        ]
      });
    }
    return this.browser;
  }

  /**
   * Generate official IRCC form PDF
   */
  async generateOfficialFormPDF(
    formId: string,
    userId: string,
    options: Partial<PDFGenerationOptions> = {}
  ): Promise<PDFGenerationResult> {
    try {
      // Get form data with related entities
      const form = await this.getFormWithRelations(formId);
      if (!form) {
        throw new Error(`Form with ID ${formId} not found`);
      }

      // Get IRCC template for form type
      const template = await this.getIRCCTemplate(form.form_type);

      // Validate form data against IRCC requirements
      const validation = await this.validateFormForPDF(form, template);
      if (!validation.isValid) {
        return {
          success: false,
          fileName: `${form.form_type}_${formId}_error.pdf`,
          metadata: {
            formId,
            formType: form.form_type,
            generatedAt: new Date(),
            generatedBy: userId,
            templateVersion: template.officialVersion
          },
          errors: validation.errors,
          warnings: validation.warnings
        };
      }

      // Initialize browser
      const browser = await this.initializeBrowser();
      const page = await browser.newPage();

      // Set page size and options
      const pdfOptions = this.buildPDFOptions(options);
      const mergedOptions = this.mergeOptionsWithDefaults(options);

      // Generate HTML content from template
      const htmlContent = await this.generateHTMLFromTemplate(form, template, mergedOptions);

      // Set page content
      await page.setContent(htmlContent, {
        waitUntil: 'networkidle0',
        timeout: 30000
      });

      // Apply IRCC styling
      await this.applyIRCCFormStyling(page, template);

      // Generate PDF
      const pdfBuffer = await page.pdf(pdfOptions);

      // Close page
      await page.close();

      // Calculate file metadata
      const fileName = this.generateFileName(form);
      const fileSize = pdfBuffer.length;
      const checksum = crypto.createHash('sha256').update(pdfBuffer).digest('hex');

      // Save to MinIO storage
      const uploadResult = await minioService.uploadFile(
        Buffer.from(pdfBuffer),
        fileName,
        {
          originalName: fileName,
          mimeType: 'application/pdf',
          size: pdfBuffer.length,
          uploadedBy: userId,
          uploadedAt: new Date(),
          tags: {
            formId: form.id,
            formType: form.form_type,
            templateVersion: template.officialVersion
          }
        }
      );

      // Create audit log
      await AuditService.logAction(
        userId,
        'system',
        'pdf_generation',
        'form',
        null as any,
        {
          resourceId: formId,
          details: {
            operation: 'generate_pdf',
            formType: form.form_type,
            fileName,
            fileSize,
            templateVersion: template.officialVersion,
            success: true,
            checksum,
            templateUsed: template.templateName
          }
        }
      );

      return {
        success: true,
        pdfBuffer: Buffer.from(pdfBuffer),
        filePath: uploadResult.filePath,
        fileName,
        fileSize,
        checksum,
        metadata: {
          formId,
          formType: form.form_type,
          generatedAt: new Date(),
          generatedBy: userId,
          templateVersion: template.officialVersion,
          pageCount: await this.getPageCount(Buffer.from(pdfBuffer))
        }
      };

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown PDF generation error';
      
      // Create error audit log
      await AuditService.logAction(
        userId,
        'system',
        'pdf_generation_failed',
        'form',
        null as any,
        {
          resourceId: formId,
          success: false,
          errorMessage,
          details: {
            operation: 'generate_pdf_failed',
            error: errorMessage
          }
        }
      );

      return {
        success: false,
        fileName: `error_${formId}.pdf`,
        metadata: {
          formId,
          formType: 'custom_form',
          generatedAt: new Date(),
          generatedBy: userId,
          templateVersion: 'unknown'
        },
        errors: [errorMessage]
      };
    }
  }

  /**
   * Generate PDF with digital signatures
   */
  async generateSignedPDF(
    formId: string,
    userId: string,
    signatures: DigitalSignature[],
    options: Partial<PDFGenerationOptions> = {}
  ): Promise<PDFGenerationResult> {
    const baseResult = await this.generateOfficialFormPDF(formId, userId, options);
    
    if (!baseResult.success || !baseResult.pdfBuffer) {
      return baseResult;
    }

    try {
      // Apply digital signatures to PDF
      const signedPdfBuffer = await this.applyDigitalSignatures(
        baseResult.pdfBuffer,
        signatures
      );

      // Update metadata
      const signedFileName = baseResult.fileName.replace('.pdf', '_signed.pdf');
      const signedChecksum = crypto.createHash('sha256').update(signedPdfBuffer).digest('hex');

      // Upload signed PDF
      const uploadResult = await minioService.uploadFile(
        Buffer.from(signedPdfBuffer),
        signedFileName,
        {
          originalName: signedFileName,
          mimeType: 'application/pdf',
          size: signedPdfBuffer.length,
          uploadedBy: userId,
          uploadedAt: new Date(),
          tags: {
            formId: baseResult.metadata.formId,
            formType: baseResult.metadata.formType,
            templateVersion: baseResult.metadata.templateVersion,
            signatures: JSON.stringify(signatures.map(s => ({
              signerId: s.signerId,
              signerRole: s.signerRole,
              timestamp: s.timestamp
            })))
          }
        }
      );

      return {
        ...baseResult,
        pdfBuffer: Buffer.from(signedPdfBuffer),
        filePath: uploadResult.filePath,
        fileName: signedFileName,
        fileSize: signedPdfBuffer.length,
        checksum: signedChecksum,
        metadata: {
          formId: baseResult.metadata.formId,
          formType: baseResult.metadata.formType,
          generatedAt: baseResult.metadata.generatedAt,
          generatedBy: baseResult.metadata.generatedBy,
          templateVersion: baseResult.metadata.templateVersion,
          pageCount: baseResult.metadata.pageCount
        }
      };

    } catch (error) {
      return {
        ...baseResult,
        errors: [...(baseResult.errors || []), `Signature error: ${error instanceof Error ? error.message : 'Unknown error'}`]
      };
    }
  }

  /**
   * Get form with all related entities
   */
  private async getFormWithRelations(formId: string): Promise<Form | null> {
    const { AppDataSource } = await import('../config/database');
    const formRepository = AppDataSource.getRepository(Form) as Repository<Form>;

    return await formRepository.findOne({
      where: { id: formId },
      relations: ['case', 'creator', 'assignee']
    });
  }

  /**
   * Get IRCC template for form type
   */
  private async getIRCCTemplate(formType: FormType): Promise<IRCCTemplate> {
    // Check cache first
    if (this.templateCache.has(formType)) {
      return this.templateCache.get(formType)!;
    }

    // Load template from file system
    const templatePath = path.join(__dirname, '../../templates', 'ircc', `${formType}.json`);
    
    try {
      const templateContent = await fs.readFile(templatePath, 'utf-8');
      const template: IRCCTemplate = JSON.parse(templateContent);
      
      // Cache template
      this.templateCache.set(formType, template);
      
      return template;
    } catch (error) {
      // Fallback to default template
      return this.getDefaultTemplate(formType);
    }
  }

  /**
   * Get default IRCC template for form type
   */
  private getDefaultTemplate(formType: FormType): IRCCTemplate {
    return {
      formType,
      templateName: `IRCC ${formType} Form`,
      templatePath: '',
      officialVersion: '2024-07',
      fields: [
        {
          name: 'family_name',
          type: 'text',
          required: true,
          position: { x: 100, y: 150 },
          maxLength: 50
        },
        {
          name: 'given_name',
          type: 'text',
          required: true,
          position: { x: 100, y: 200 },
          maxLength: 50
        }
      ],
      validationRules: [],
      signatures: [
        {
          name: 'applicant_signature',
          type: 'applicant',
          position: { x: 100, y: 700, width: 200, height: 50 },
          required: true
        }
      ]
    };
  }

  /**
   * Validate form data for PDF generation
   */
  private async validateFormForPDF(
    form: Form,
    template: IRCCTemplate
  ): Promise<{ isValid: boolean; errors: string[]; warnings: string[] }> {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check required fields
    for (const field of template.fields.filter(f => f.required)) {
      const value = form.form_data[field.name];
      if (!value || (typeof value === 'string' && value.trim() === '')) {
        errors.push(`Required field '${field.name}' is missing or empty`);
      }
    }

    // Validate field formats
    for (const field of template.fields) {
      const value = form.form_data[field.name];
      if (value && field.pattern) {
        const regex = new RegExp(field.pattern);
        if (!regex.test(value.toString())) {
          warnings.push(`Field '${field.name}' does not match expected format`);
        }
      }
    }

    // Check form completion status
    if (form.completion_percentage < 100) {
      warnings.push('Form is not 100% complete');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Generate HTML content from IRCC template
   */
  private async generateHTMLFromTemplate(form: Form, template: IRCCTemplate, options: PDFGenerationOptions): Promise<string> {
    const htmlTemplate = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>IRCC ${template.formType} Form</title>
    <style>
        @page {
            size: A4;
            margin: 20mm 15mm 20mm 15mm;
        }
        
        body {
            font-family: 'Arial', sans-serif;
            font-size: 12px;
            line-height: 1.4;
            color: #000;
            margin: 0;
            padding: 0;
        }
        
        .ircc-header {
            text-align: center;
            border-bottom: 2px solid #d32f2f;
            padding-bottom: 10px;
            margin-bottom: 20px;
        }
        
        .ircc-logo {
            font-size: 18px;
            font-weight: bold;
            color: #d32f2f;
        }
        
        .form-title {
            font-size: 16px;
            font-weight: bold;
            margin: 10px 0;
        }
        
        .form-version {
            font-size: 10px;
            color: #666;
        }
        
        .field-group {
            margin-bottom: 15px;
            break-inside: avoid;
        }
        
        .field-label {
            font-weight: bold;
            margin-bottom: 5px;
            color: #333;
        }
        
        .field-value {
            border-bottom: 1px solid #ccc;
            min-height: 20px;
            padding: 2px 5px;
            background-color: #f9f9f9;
        }
        
        .checkbox-field {
            display: inline-flex;
            align-items: center;
            margin-right: 20px;
        }
        
        .checkbox {
            width: 15px;
            height: 15px;
            border: 1px solid #000;
            margin-right: 5px;
            text-align: center;
            line-height: 15px;
        }
        
        .signature-section {
            margin-top: 30px;
            page-break-inside: avoid;
        }
        
        .signature-field {
            margin-bottom: 20px;
            border: 1px solid #ccc;
            padding: 10px;
            height: 60px;
            position: relative;
        }
        
        .signature-label {
            font-size: 10px;
            position: absolute;
            bottom: 2px;
            left: 5px;
            color: #666;
        }
        
        .ircc-footer {
            margin-top: 30px;
            text-align: center;
            font-size: 10px;
            color: #666;
            border-top: 1px solid #ccc;
            padding-top: 10px;
        }
        
        .page-break {
            page-break-before: always;
        }
        
        .watermark {
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%) rotate(-45deg);
            font-size: 48px;
            color: rgba(0, 0, 0, 0.1);
            z-index: -1;
            pointer-events: none;
        }
    </style>
</head>
<body>
    ${options.watermark ? `<div class="watermark">${options.watermark}</div>` : ''}
    
    <div class="ircc-header">
        <div class="ircc-logo">GOVERNMENT OF CANADA - IRCC</div>
        <div class="form-title">${template.templateName}</div>
        <div class="form-version">Form Version: ${template.officialVersion}</div>
    </div>
    
    <div class="form-content">
        ${this.generateFieldsHTML(form.form_data, template.fields)}
    </div>
    
    <div class="signature-section">
        <h3>Signatures / Signatures</h3>
        ${this.generateSignaturesHTML(template.signatures)}
    </div>
    
    <div class="ircc-footer">
        <div>Immigration, Refugees and Citizenship Canada</div>
        <div>Generated on: ${new Date().toLocaleDateString()} | Form ID: ${form.id}</div>
    </div>
</body>
</html>`;

    return htmlTemplate;
  }

  /**
   * Generate HTML for form fields
   */
  private generateFieldsHTML(formData: Record<string, any>, fields: IRCCFormField[]): string {
    let html = '';

    for (const field of fields) {
      const value = formData[field.name] || '';

      switch (field.type) {
        case 'checkbox':
          html += `
            <div class="field-group">
              <div class="checkbox-field">
                <div class="checkbox">${value ? '✓' : ''}</div>
                <label>${this.formatFieldLabel(field.name)}</label>
              </div>
            </div>`;
          break;

        case 'textarea':
          html += `
            <div class="field-group">
              <div class="field-label">${this.formatFieldLabel(field.name)}</div>
              <div class="field-value" style="min-height: 80px; white-space: pre-wrap;">${value}</div>
            </div>`;
          break;

        default:
          html += `
            <div class="field-group">
              <div class="field-label">${this.formatFieldLabel(field.name)}</div>
              <div class="field-value">${this.formatFieldValue(value, field)}</div>
            </div>`;
      }
    }

    return html;
  }

  /**
   * Generate HTML for signature fields
   */
  private generateSignaturesHTML(signatures: IRCCSignatureField[]): string {
    let html = '';

    for (const signature of signatures) {
      html += `
        <div class="signature-field">
          <div class="signature-label">
            ${this.formatSignatureLabel(signature.name, signature.type)} 
            ${signature.required ? '*' : ''}
          </div>
        </div>`;
    }

    return html;
  }

  /**
   * Apply IRCC form styling to page
   */
  private async applyIRCCFormStyling(page: Page, template: IRCCTemplate): Promise<void> {
    // Add any dynamic styling based on template
    await page.addStyleTag({
      content: `
        .form-specific-${template.formType.toLowerCase()} {
          /* Form-specific styling */
        }
      `
    });
  }

  /**
   * Apply digital signatures to PDF buffer
   */
  private async applyDigitalSignatures(
    pdfBuffer: Buffer,
    signatures: DigitalSignature[]
  ): Promise<Buffer> {
    try {
      const documentHash = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
      
      // Process each signature
      const signatureResults = await Promise.all(
        signatures.map(async (sig) => {
          const signatureRequest: SignatureRequest = {
            documentHash,
            signerId: sig.signerId,
            signerRole: sig.signerRole,
            signerName: sig.signerName,
            signerEmail: `${sig.signerId}@system.local`, // Mock email
            timestamp: sig.timestamp
          };

          return await digitalSignatureService.createSignature(signatureRequest);
        })
      );

      // Generate signature metadata
      const signatureMetadata = digitalSignatureService.generateSignatureMetadata(signatureResults);

      // For development, we embed signature information in PDF metadata
      // In production, this would use proper PDF signature embedding
      const browser = await this.initializeBrowser();
      const page = await browser.newPage();

      // Create enhanced HTML with signature information
      const signatureHTML = this.generateSignatureHTML(signatures, signatureResults);
      
      await page.setContent(`
        <!DOCTYPE html>
        <html>
          <head>
            <style>
              .signature-metadata {
                margin-top: 20px;
                border: 1px solid #ccc;
                padding: 10px;
                font-size: 10px;
                background-color: #f9f9f9;
              }
              .signature-item {
                margin-bottom: 10px;
                padding: 5px;
                border-left: 3px solid #007cba;
              }
            </style>
          </head>
          <body>
            <div class="signature-metadata">
              <h4>Digital Signature Information</h4>
              ${signatureHTML}
              <div>Document Hash: ${documentHash}</div>
              <div>Signature Count: ${signatures.length}</div>
              <div>Signed At: ${new Date().toISOString()}</div>
            </div>
          </body>
        </html>
      `, { waitUntil: 'networkidle0' });

      // Generate signature page PDF
      const signaturePageBuffer = await page.pdf({
        format: 'A4',
        margin: { top: '20mm', bottom: '20mm', left: '15mm', right: '15mm' }
      });

      await page.close();

      // Combine original PDF with signature page
      // In a real implementation, this would properly embed signatures in the PDF
      const combinedBuffer = Buffer.concat([pdfBuffer, signaturePageBuffer]);

      logger.info('Digital signatures applied to PDF', {
        originalSize: pdfBuffer.length,
        signaturePageSize: signaturePageBuffer.length,
        finalSize: combinedBuffer.length,
        signatureCount: signatures.length,
        successfulSignatures: signatureResults.filter(r => r.success).length
      });

      return combinedBuffer;

    } catch (error) {
      logger.error('Failed to apply digital signatures', {
        error: error instanceof Error ? error.message : 'Unknown error',
        signatureCount: signatures.length
      });
      
      // Return original PDF if signature application fails
      return pdfBuffer;
    }
  }

  /**
   * Generate HTML for signature information
   */
  private generateSignatureHTML(
    signatures: DigitalSignature[],
    signatureResults: any[]
  ): string {
    return signatures.map((sig, index) => {
      const result = signatureResults[index];
      const status = result?.success ? '✓ Valid' : '✗ Invalid';
      
      return `
        <div class="signature-item">
          <div><strong>Signer:</strong> ${sig.signerName} (${sig.signerRole})</div>
          <div><strong>Status:</strong> ${status}</div>
          <div><strong>Timestamp:</strong> ${sig.timestamp.toISOString()}</div>
          ${result?.signatureId ? `<div><strong>Signature ID:</strong> ${result.signatureId}</div>` : ''}
          ${result?.certificateInfo ? `<div><strong>Certificate:</strong> ${result.certificateInfo.serialNumber}</div>` : ''}
        </div>
      `;
    }).join('');
  }

  /**
   * Build PDF options from configuration
   */
  private buildPDFOptions(options: Partial<PDFGenerationOptions> = {}): PDFOptions {
    const defaultOptions: PDFGenerationOptions = {
      format: 'A4',
      margin: {
        top: '20mm',
        bottom: '20mm',
        left: '15mm',
        right: '15mm'
      },
      includeBackground: true,
      printBackground: true,
      displayHeaderFooter: false
    };

    const mergedOptions = { ...defaultOptions, ...options };

    return {
      format: mergedOptions.format,
      margin: mergedOptions.margin,
      printBackground: mergedOptions.printBackground,
      displayHeaderFooter: mergedOptions.displayHeaderFooter,
      headerTemplate: mergedOptions.headerTemplate,
      footerTemplate: mergedOptions.footerTemplate
    };
  }

  /**
   * Generate file name for PDF
   */
  private generateFileName(form: Form): string {
    const timestamp = new Date().toISOString().split('T')[0];
    return `IRCC_${form.form_type}_${form.id.slice(0, 8)}_${timestamp}.pdf`;
  }

  /**
   * Format field label for display
   */
  private formatFieldLabel(fieldName: string): string {
    return fieldName
      .split('_')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  /**
   * Format field value based on field type
   */
  private formatFieldValue(value: any, field: IRCCFormField): string {
    if (!value) return '';

    switch (field.type) {
      case 'date':
        if (value instanceof Date) {
          return value.toLocaleDateString('en-CA'); // YYYY-MM-DD format
        }
        return value.toString();
      
      case 'number':
        return Number(value).toLocaleString();
      
      default:
        return value.toString();
    }
  }

  /**
   * Format signature label
   */
  private formatSignatureLabel(name: string, type: string): string {
    const labels = {
      applicant: 'Applicant Signature',
      representative: 'Representative Signature',
      official: 'Official Signature'
    };
    return labels[type as keyof typeof labels] || this.formatFieldLabel(name);
  }

  /**
   * Get page count from PDF buffer
   */
  private async getPageCount(pdfBuffer: Buffer): Promise<number> {
    // Simple page count estimation
    const pdfText = pdfBuffer.toString('latin1');
    const pageMatches = pdfText.match(/\/Type\s*\/Page[^s]/g);
    return pageMatches ? pageMatches.length : 1;
  }

  /**
   * Validate PDF format and structure
   */
  async validatePDFFormat(pdfBuffer: Buffer): Promise<{
    isValid: boolean;
    errors: string[];
    warnings: string[];
    metadata: {
      fileSize: number;
      pageCount: number;
      format: string;
      version: string;
    };
  }> {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Basic PDF validation
    if (!pdfBuffer || pdfBuffer.length === 0) {
      errors.push('PDF buffer is empty');
    }

    // Check PDF header
    const header = pdfBuffer.slice(0, 8).toString('latin1');
    if (!header.startsWith('%PDF-')) {
      errors.push('Invalid PDF header');
    }

    // Estimate metadata
    const fileSize = pdfBuffer.length;
    const pageCount = await this.getPageCount(pdfBuffer);

    // Size validation
    if (fileSize > 10 * 1024 * 1024) { // 10MB limit
      warnings.push('PDF file size exceeds recommended limit (10MB)');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      metadata: {
        fileSize,
        pageCount,
        format: 'PDF',
        version: header.slice(5, 8) || 'unknown'
      }
    };
  }

  /**
   * Close browser instance
   */
  async closeBrowser(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  /**
   * Merge options with defaults
   */
  private mergeOptionsWithDefaults(options: Partial<PDFGenerationOptions> = {}): PDFGenerationOptions {
    const defaultOptions: PDFGenerationOptions = {
      format: 'A4',
      margin: {
        top: '20mm',
        bottom: '20mm',
        left: '15mm',
        right: '15mm'
      },
      includeBackground: true,
      printBackground: true,
      displayHeaderFooter: false
    };

    return { ...defaultOptions, ...options };
  }

  /**
   * Cleanup resources
   */
  async cleanup(): Promise<void> {
    await this.closeBrowser();
    this.templateCache.clear();
  }
}

export const pdfGenerationService = PDFGenerationService.getInstance();