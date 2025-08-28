/**
 * UI Configuration Service
 * Provides dynamic configuration for UI components to align with expected data structures
 * Ensures consistent UI behavior across different data scenarios
 */

import type { FormFieldDefinition, FormFieldType } from '../types/review';

interface UIFieldConfig {
  fieldName: string;
  displayName: string;
  type: FormFieldType;
  required: boolean;
  placeholder: string;
  helpText?: string;
  validation?: {
    pattern?: string;
    minLength?: number;
    maxLength?: number;
  };
}

interface UILayoutConfig {
  columns: number;
  spacing: 'compact' | 'comfortable' | 'spacious';
  showLabels: boolean;
  showHelpText: boolean;
}

interface LocaleConfig {
  dateFormat: string;
  timeFormat: string;
  currency: string;
  numberFormat: 'decimal' | 'comma';
}

class UIConfigurationService {
  private readonly fieldConfigurations: Record<string, UIFieldConfig> = {
    // 申请人基本信息
    applicant_name_en: {
      fieldName: 'applicant_name_en',
      displayName: 'English Name / 英文姓名',
      type: 'text',
      required: true,
      placeholder: 'First Middle Last',
      helpText: 'Please enter name exactly as shown on passport',
      validation: {
        pattern: '^[A-Za-z\\s-\']+$',
        minLength: 2,
        maxLength: 100
      }
    },
    applicant_name_zh: {
      fieldName: 'applicant_name_zh',
      displayName: 'Chinese Name / 中文姓名',
      type: 'text',
      required: false,
      placeholder: '姓名',
      helpText: 'Optional: Chinese name if applicable'
    },
    date_of_birth: {
      fieldName: 'date_of_birth',
      displayName: 'Date of Birth / 出生日期',
      type: 'date',
      required: true,
      placeholder: 'YYYY-MM-DD',
      helpText: 'Date must match passport information'
    },
    passport_number: {
      fieldName: 'passport_number',
      displayName: 'Passport Number / 护照号码',
      type: 'text',
      required: true,
      placeholder: 'A1234567',
      helpText: 'Enter current valid passport number',
      validation: {
        pattern: '^[A-Z0-9]{6,15}$',
        minLength: 6,
        maxLength: 15
      }
    },
    
    // 申请类型和优先级
    application_type: {
      fieldName: 'application_type',
      displayName: 'Application Type / 申请类型',
      type: 'select',
      required: true,
      placeholder: 'Select application type',
      helpText: 'Choose the type of immigration application'
    },
    priority: {
      fieldName: 'priority',
      displayName: 'Priority Level / 优先级',
      type: 'select',
      required: true,
      placeholder: 'Select priority',
      helpText: 'Processing priority based on urgency'
    },
    
    // 详细描述字段
    description: {
      fieldName: 'description',
      displayName: 'Application Description / 申请描述',
      type: 'textarea',
      required: true,
      placeholder: 'Provide detailed description of your application purpose...',
      helpText: 'Include work position, company details, or study program information',
      validation: {
        minLength: 50,
        maxLength: 2000
      }
    },
    special_requirements: {
      fieldName: 'special_requirements',
      displayName: 'Special Requirements / 特殊要求',
      type: 'textarea',
      required: false,
      placeholder: 'Any special processing requirements or circumstances...',
      helpText: 'Rush processing, medical requirements, family applications, etc.'
    },
    internal_notes: {
      fieldName: 'internal_notes',
      displayName: 'Internal Notes / 内部备注',
      type: 'textarea',
      required: false,
      placeholder: 'Internal processing notes and observations...',
      helpText: 'For staff use only - client background, case complexity, etc.'
    }
  };

  private readonly localeConfigurations: Record<string, LocaleConfig> = {
    'zh-CN': {
      dateFormat: 'YYYY年MM月DD日',
      timeFormat: 'HH:mm:ss',
      currency: 'CNY',
      numberFormat: 'comma'
    },
    'en-US': {
      dateFormat: 'MM/DD/YYYY',
      timeFormat: 'hh:mm:ss A',
      currency: 'USD',
      numberFormat: 'decimal'
    },
    'en-CA': {
      dateFormat: 'DD/MM/YYYY',
      timeFormat: 'HH:mm:ss',
      currency: 'CAD',
      numberFormat: 'decimal'
    }
  };

  private readonly layoutConfigurations: Record<string, UILayoutConfig> = {
    compact: {
      columns: 2,
      spacing: 'compact',
      showLabels: true,
      showHelpText: false
    },
    standard: {
      columns: 2,
      spacing: 'comfortable',
      showLabels: true,
      showHelpText: true
    },
    detailed: {
      columns: 1,
      spacing: 'spacious',
      showLabels: true,
      showHelpText: true
    }
  };

  /**
   * Get field configuration by field name
   */
  getFieldConfig(fieldName: string): UIFieldConfig | undefined {
    return this.fieldConfigurations[fieldName];
  }

  /**
   * Get all field configurations
   */
  getAllFieldConfigs(): Record<string, UIFieldConfig> {
    return { ...this.fieldConfigurations };
  }

  /**
   * Get field configurations for a specific form type
   */
  getFormFieldConfigs(applicationType: string): UIFieldConfig[] {
    const baseFields = ['applicant_name_en', 'date_of_birth', 'passport_number', 'application_type', 'priority'];
    const detailFields = ['description'];
    const optionalFields = ['applicant_name_zh', 'special_requirements', 'internal_notes'];

    const fieldOrder = [...baseFields, ...detailFields, ...optionalFields];
    
    return fieldOrder
      .map(fieldName => this.fieldConfigurations[fieldName])
      .filter(Boolean);
  }

  /**
   * Get locale-specific configuration
   */
  getLocaleConfig(locale: string): LocaleConfig {
    return this.localeConfigurations[locale] || this.localeConfigurations['en-US'];
  }

  /**
   * Get layout configuration
   */
  getLayoutConfig(layoutType: string): UILayoutConfig {
    return this.layoutConfigurations[layoutType] || this.layoutConfigurations['standard'];
  }

  /**
   * Generate select options for application types
   */
  getApplicationTypeOptions(locale: string = 'en-US') {
    const options = {
      'en-US': [
        { value: 'work_permit', label: 'Work Permit' },
        { value: 'study_permit', label: 'Study Permit' },
        { value: 'visitor_visa', label: 'Visitor Visa' },
        { value: 'permanent_residence', label: 'Permanent Residence' },
        { value: 'citizenship', label: 'Citizenship' },
        { value: 'family_sponsorship', label: 'Family Sponsorship' },
        { value: 'business_visa', label: 'Business Visa' },
        { value: 'refugee_claim', label: 'Refugee Claim' }
      ],
      'zh-CN': [
        { value: 'work_permit', label: '工作许可' },
        { value: 'study_permit', label: '学习许可' },
        { value: 'visitor_visa', label: '访问签证' },
        { value: 'permanent_residence', label: '永久居民' },
        { value: 'citizenship', label: '公民身份' },
        { value: 'family_sponsorship', label: '家庭担保' },
        { value: 'business_visa', label: '商务签证' },
        { value: 'refugee_claim', label: '难民申请' }
      ]
    };

    return options[locale as keyof typeof options] || options['en-US'];
  }

  /**
   * Generate select options for priority levels
   */
  getPriorityOptions(locale: string = 'en-US') {
    const options = {
      'en-US': [
        { value: 'low', label: 'Low Priority' },
        { value: 'normal', label: 'Normal Priority' },
        { value: 'high', label: 'High Priority' },
        { value: 'urgent', label: 'Urgent Priority' }
      ],
      'zh-CN': [
        { value: 'low', label: '低优先级' },
        { value: 'normal', label: '普通优先级' },
        { value: 'high', label: '高优先级' },
        { value: 'urgent', label: '紧急优先级' }
      ]
    };

    return options[locale as keyof typeof options] || options['en-US'];
  }

  /**
   * Validate field value according to configuration
   */
  validateField(fieldName: string, value: any): { isValid: boolean; errorMessage?: string } {
    const config = this.getFieldConfig(fieldName);
    if (!config) {
      return { isValid: true };
    }

    // Check required fields
    if (config.required && (!value || (typeof value === 'string' && value.trim() === ''))) {
      return { isValid: false, errorMessage: `${config.displayName} is required` };
    }

    // Skip validation for empty optional fields
    if (!config.required && (!value || value === '')) {
      return { isValid: true };
    }

    // Type-specific validation
    const stringValue = String(value).trim();
    
    if (config.validation) {
      // Pattern validation
      if (config.validation.pattern && !new RegExp(config.validation.pattern).test(stringValue)) {
        return { isValid: false, errorMessage: `${config.displayName} format is invalid` };
      }

      // Length validation
      if (config.validation.minLength && stringValue.length < config.validation.minLength) {
        return { isValid: false, errorMessage: `${config.displayName} must be at least ${config.validation.minLength} characters` };
      }

      if (config.validation.maxLength && stringValue.length > config.validation.maxLength) {
        return { isValid: false, errorMessage: `${config.displayName} must not exceed ${config.validation.maxLength} characters` };
      }
    }

    return { isValid: true };
  }

  /**
   * Format date according to locale
   */
  formatDate(date: Date | string, locale: string = 'en-US'): string {
    const dateObj = typeof date === 'string' ? new Date(date) : date;
    const localeConfig = this.getLocaleConfig(locale);
    
    if (locale === 'zh-CN') {
      return `${dateObj.getFullYear()}年${(dateObj.getMonth() + 1).toString().padStart(2, '0')}月${dateObj.getDate().toString().padStart(2, '0')}日`;
    } else if (locale === 'en-US') {
      return `${(dateObj.getMonth() + 1).toString().padStart(2, '0')}/${dateObj.getDate().toString().padStart(2, '0')}/${dateObj.getFullYear()}`;
    } else {
      return `${dateObj.getDate().toString().padStart(2, '0')}/${(dateObj.getMonth() + 1).toString().padStart(2, '0')}/${dateObj.getFullYear()}`;
    }
  }

  /**
   * Format time according to locale
   */
  formatTime(date: Date | string, locale: string = 'en-US'): string {
    const dateObj = typeof date === 'string' ? new Date(date) : date;
    const localeConfig = this.getLocaleConfig(locale);
    
    if (locale === 'en-US') {
      return dateObj.toLocaleTimeString('en-US', { hour12: true });
    } else {
      return dateObj.toLocaleTimeString('zh-CN', { hour12: false });
    }
  }

  /**
   * Get responsive column configuration based on screen size
   */
  getResponsiveColumns(screenSize: 'xs' | 'sm' | 'md' | 'lg' | 'xl'): number {
    const columnMap = {
      'xs': 1,
      'sm': 1,
      'md': 2,
      'lg': 2,
      'xl': 3
    };

    return columnMap[screenSize];
  }

  /**
   * Generate form validation schema
   */
  generateValidationSchema(fields: string[]): Record<string, any> {
    const schema: Record<string, any> = {};
    
    fields.forEach(fieldName => {
      const config = this.getFieldConfig(fieldName);
      if (config) {
        schema[fieldName] = {
          required: config.required,
          type: config.type,
          validation: config.validation || {}
        };
      }
    });

    return schema;
  }
}

export const uiConfigurationService = new UIConfigurationService();
export default UIConfigurationService;