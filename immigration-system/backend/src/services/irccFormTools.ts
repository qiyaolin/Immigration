// IRCC表格工具集 - 专门处理IRCC表格数据更新的AI工具
import { logger } from '../config/logging';

// IRCC表格字段类型定义
export interface PersonalInfo {
  family_name?: string;
  given_name?: string;
  date_of_birth?: string;
  country_of_birth?: string;
  citizenship?: string;
  gender?: string;
  marital_status?: string;
  passport_number?: string;
  passport_expiry?: string;
}

export interface ContactInfo {
  address_line1?: string;
  address_line2?: string;
  city?: string;
  province?: string;
  postal_code?: string;
  country?: string;
  phone_number?: string;
  email?: string;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
}

export interface EducationInfo {
  institution_name?: string;
  degree_level?: string;
  field_of_study?: string;
  graduation_date?: string;
  institution_country?: string;
  credential_assessment?: boolean;
  assessment_agency?: string;
}

export interface WorkExperience {
  employer_name?: string;
  job_title?: string;
  start_date?: string;
  end_date?: string;
  job_duties?: string;
  country?: string;
  employment_type?: string;
  salary?: string;
  hours_per_week?: number;
}

export interface ClarificationRequest {
  field_name: string;
  question: string;
  suggested_format?: string;
  required: boolean;
}

// 工具执行结果类型
export interface ToolResult {
  success: boolean;
  message: string;
  updated_fields: Record<string, any>;
  confidence: number;
  requires_clarification: boolean;
  clarification_requests?: ClarificationRequest[];
}

/**
 * IRCC表格工具集类
 * 提供5个核心工具函数，用于AI驱动的表格字段更新
 */
export class IRCCFormTools {
  
  /**
   * 工具1: 个人信息更新工具
   * 更新申请人的基本个人信息字段
   */
  static async update_personal_info(args: PersonalInfo): Promise<ToolResult> {
    try {
      logger.info('Executing update_personal_info tool', { args });
      
      const updated_fields: Record<string, any> = {};
      const clarification_requests: ClarificationRequest[] = [];
      let confidence = 0.98; // Start with high confidence
      
      // 处理姓名字段
      if (args.family_name) {
        updated_fields.family_name = args.family_name.trim();
      }
      if (args.given_name) {
        updated_fields.given_name = args.given_name.trim();
      }
      
      // 处理出生日期
      if (args.date_of_birth) {
        const datePattern = /^\d{4}-\d{2}-\d{2}$/;
        if (datePattern.test(args.date_of_birth)) {
          updated_fields.date_of_birth = args.date_of_birth;
        } else {
          confidence = 0.7;
          clarification_requests.push({
            field_name: 'date_of_birth',
            question: '请以YYYY-MM-DD格式提供出生日期，例如：1990-05-15',
            suggested_format: 'YYYY-MM-DD',
            required: true
          });
        }
      }
      
      // 处理出生国家
      if (args.country_of_birth) {
        updated_fields.country_of_birth = args.country_of_birth;
      }
      
      // 处理公民身份
      if (args.citizenship) {
        updated_fields.citizenship = args.citizenship;
      }
      
      // 处理性别
      if (args.gender) {
        const validGenders = ['Male', 'Female', 'Other'];
        if (validGenders.includes(args.gender)) {
          updated_fields.gender = args.gender;
        } else {
          confidence = 0.6;
          clarification_requests.push({
            field_name: 'gender',
            question: '请选择性别：Male（男性）、Female（女性）或 Other（其他）',
            required: true
          });
        }
      }
      
      // 处理婚姻状况
      if (args.marital_status) {
        const validStatus = ['Single', 'Married', 'Common-law', 'Divorced', 'Widowed', 'Separated'];
        if (validStatus.includes(args.marital_status)) {
          updated_fields.marital_status = args.marital_status;
        } else {
          confidence = 0.6;
          clarification_requests.push({
            field_name: 'marital_status',
            question: '请选择婚姻状况：Single（单身）、Married（已婚）、Common-law（同居）、Divorced（离异）、Widowed（丧偶）或 Separated（分居）',
            required: true
          });
        }
      }
      
      // 处理护照信息
      if (args.passport_number) {
        updated_fields.passport_number = args.passport_number.replace(/\s+/g, '').toUpperCase();
      }
      
      if (args.passport_expiry) {
        const datePattern = /^\d{4}-\d{2}-\d{2}$/;
        if (datePattern.test(args.passport_expiry)) {
          updated_fields.passport_expiry = args.passport_expiry;
        } else {
          confidence = 0.7;
          clarification_requests.push({
            field_name: 'passport_expiry',
            question: '请以YYYY-MM-DD格式提供护照过期日期',
            suggested_format: 'YYYY-MM-DD',
            required: true
          });
        }
      }
      
      logger.info('Personal info updated successfully', { 
        updated_fields_count: Object.keys(updated_fields).length,
        confidence,
        clarification_count: clarification_requests.length
      });
      
      return {
        success: true,
        message: `已更新 ${Object.keys(updated_fields).length} 个个人信息字段`,
        updated_fields,
        confidence,
        requires_clarification: clarification_requests.length > 0,
        clarification_requests: clarification_requests.length > 0 ? clarification_requests : undefined
      };
      
    } catch (error) {
      logger.error('Error in update_personal_info tool', { error });
      return {
        success: false,
        message: '更新个人信息时发生错误',
        updated_fields: {},
        confidence: 0,
        requires_clarification: false
      };
    }
  }

  /**
   * 工具2: 联系信息更新工具
   * 更新申请人的联系方式和地址信息
   */
  static async update_contact_info(args: ContactInfo): Promise<ToolResult> {
    try {
      logger.info('Executing update_contact_info tool', { args });
      
      const updated_fields: Record<string, any> = {};
      const clarification_requests: ClarificationRequest[] = [];
      let confidence = 0.98; // Start with high confidence
      
      // 处理地址字段
      if (args.address_line1) {
        updated_fields.address_line1 = args.address_line1.trim();
      }
      if (args.address_line2) {
        updated_fields.address_line2 = args.address_line2.trim();
      }
      if (args.city) {
        updated_fields.city = args.city.trim();
      }
      if (args.province) {
        updated_fields.province = args.province.trim();
      }
      
      // 处理邮政编码
      if (args.postal_code) {
        const canadianPostalPattern = /^[A-Za-z]\d[A-Za-z]\s?\d[A-Za-z]\d$/;
        const cleanPostalCode = args.postal_code.replace(/\s+/g, ' ').toUpperCase();
        
        if (canadianPostalPattern.test(cleanPostalCode)) {
          updated_fields.postal_code = cleanPostalCode;
        } else {
          confidence = 0.7;
          clarification_requests.push({
            field_name: 'postal_code',
            question: '请提供有效的加拿大邮政编码格式，例如：K1A 0A9',
            suggested_format: 'A1A 1A1',
            required: false
          });
        }
      }
      
      if (args.country) {
        updated_fields.country = args.country;
      }
      
      // 处理电话号码
      if (args.phone_number) {
        const cleanPhone = args.phone_number.replace(/\D/g, '');
        if (cleanPhone.length >= 10) {
          updated_fields.phone_number = this.formatPhoneNumber(cleanPhone);
        } else {
          confidence = 0.6;
          clarification_requests.push({
            field_name: 'phone_number',
            question: '请提供完整的电话号码，包含区号',
            suggested_format: '(123) 456-7890',
            required: false
          });
        }
      }
      
      // 处理邮箱
      if (args.email) {
        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (emailPattern.test(args.email)) {
          updated_fields.email = args.email.toLowerCase();
        } else {
          confidence = 0.6;
          clarification_requests.push({
            field_name: 'email',
            question: '请提供有效的电子邮箱地址',
            suggested_format: 'example@domain.com',
            required: false
          });
        }
      }
      
      // 处理紧急联系人信息
      if (args.emergency_contact_name) {
        updated_fields.emergency_contact_name = args.emergency_contact_name.trim();
      }
      
      if (args.emergency_contact_phone) {
        const cleanPhone = args.emergency_contact_phone.replace(/\D/g, '');
        if (cleanPhone.length >= 10) {
          updated_fields.emergency_contact_phone = this.formatPhoneNumber(cleanPhone);
        } else {
          confidence = 0.6;
          clarification_requests.push({
            field_name: 'emergency_contact_phone',
            question: '请提供完整的紧急联系人电话号码',
            suggested_format: '(123) 456-7890',
            required: false
          });
        }
      }
      
      logger.info('Contact info updated successfully', {
        updated_fields_count: Object.keys(updated_fields).length,
        confidence,
        clarification_count: clarification_requests.length
      });
      
      return {
        success: true,
        message: `已更新 ${Object.keys(updated_fields).length} 个联系信息字段`,
        updated_fields,
        confidence,
        requires_clarification: clarification_requests.length > 0,
        clarification_requests: clarification_requests.length > 0 ? clarification_requests : undefined
      };
      
    } catch (error) {
      logger.error('Error in update_contact_info tool', { error });
      return {
        success: false,
        message: '更新联系信息时发生错误',
        updated_fields: {},
        confidence: 0,
        requires_clarification: false
      };
    }
  }

  /**
   * 工具3: 教育背景更新工具
   * 更新申请人的教育经历信息
   */
  static async update_education_info(args: EducationInfo): Promise<ToolResult> {
    try {
      logger.info('Executing update_education_info tool', { args });
      
      const updated_fields: Record<string, any> = {};
      const clarification_requests: ClarificationRequest[] = [];
      let confidence = 0.98; // Start with high confidence
      
      // 处理院校名称
      if (args.institution_name) {
        updated_fields.institution_name = args.institution_name.trim();
      }
      
      // 处理学位级别
      if (args.degree_level) {
        const validDegrees = [
          'High School', 'College Diploma', 'Bachelor\'s Degree', 
          'Master\'s Degree', 'Doctoral Degree', 'Certificate', 'Professional Degree'
        ];
        
        // 模糊匹配学位级别
        const matchedDegree = validDegrees.find(degree => 
          degree.toLowerCase().includes(args.degree_level!.toLowerCase()) ||
          args.degree_level!.toLowerCase().includes(degree.toLowerCase())
        );
        
        if (matchedDegree) {
          updated_fields.degree_level = matchedDegree;
        } else {
          confidence = 0.7;
          clarification_requests.push({
            field_name: 'degree_level',
            question: '请选择学位级别：High School（高中）、College Diploma（大专）、Bachelor\'s Degree（学士）、Master\'s Degree（硕士）、Doctoral Degree（博士）等',
            required: true
          });
        }
      }
      
      // 处理专业领域
      if (args.field_of_study) {
        updated_fields.field_of_study = args.field_of_study.trim();
      }
      
      // 处理毕业日期
      if (args.graduation_date) {
        const datePattern = /^\d{4}-\d{2}-\d{2}$/;
        if (datePattern.test(args.graduation_date)) {
          updated_fields.graduation_date = args.graduation_date;
        } else {
          confidence = 0.7;
          clarification_requests.push({
            field_name: 'graduation_date',
            question: '请以YYYY-MM-DD格式提供毕业日期',
            suggested_format: 'YYYY-MM-DD',
            required: true
          });
        }
      }
      
      // 处理院校所在国家
      if (args.institution_country) {
        updated_fields.institution_country = args.institution_country;
      }
      
      // 处理学历认证信息
      if (args.credential_assessment !== undefined) {
        updated_fields.credential_assessment = args.credential_assessment;
      }
      
      if (args.assessment_agency) {
        const validAgencies = ['WES', 'ICES', 'CES', 'PEBC', 'MCC', 'Other'];
        if (validAgencies.includes(args.assessment_agency)) {
          updated_fields.assessment_agency = args.assessment_agency;
        } else {
          confidence = 0.7;
          clarification_requests.push({
            field_name: 'assessment_agency',
            question: '请选择学历认证机构：WES、ICES、CES、PEBC、MCC 或 Other',
            required: false
          });
        }
      }
      
      logger.info('Education info updated successfully', {
        updated_fields_count: Object.keys(updated_fields).length,
        confidence,
        clarification_count: clarification_requests.length
      });
      
      return {
        success: true,
        message: `已更新 ${Object.keys(updated_fields).length} 个教育背景字段`,
        updated_fields,
        confidence,
        requires_clarification: clarification_requests.length > 0,
        clarification_requests: clarification_requests.length > 0 ? clarification_requests : undefined
      };
      
    } catch (error) {
      logger.error('Error in update_education_info tool', { error });
      return {
        success: false,
        message: '更新教育背景时发生错误',
        updated_fields: {},
        confidence: 0,
        requires_clarification: false
      };
    }
  }

  /**
   * 工具4: 工作经历更新工具
   * 更新申请人的工作经验信息
   */
  static async update_work_experience(args: WorkExperience): Promise<ToolResult> {
    try {
      logger.info('Executing update_work_experience tool', { args });
      
      const updated_fields: Record<string, any> = {};
      const clarification_requests: ClarificationRequest[] = [];
      let confidence = 0.98; // Start with high confidence
      
      // 处理雇主名称
      if (args.employer_name) {
        updated_fields.employer_name = args.employer_name.trim();
      }
      
      // 处理职位名称
      if (args.job_title) {
        updated_fields.job_title = args.job_title.trim();
      }
      
      // 处理开始日期
      if (args.start_date) {
        const datePattern = /^\d{4}-\d{2}-\d{2}$/;
        if (datePattern.test(args.start_date)) {
          updated_fields.start_date = args.start_date;
        } else {
          confidence = 0.7;
          clarification_requests.push({
            field_name: 'start_date',
            question: '请以YYYY-MM-DD格式提供工作开始日期',
            suggested_format: 'YYYY-MM-DD',
            required: true
          });
        }
      }
      
      // 处理结束日期
      if (args.end_date) {
        if (args.end_date.toLowerCase() === 'present' || args.end_date.toLowerCase() === '至今') {
          updated_fields.end_date = 'Present';
        } else {
          const datePattern = /^\d{4}-\d{2}-\d{2}$/;
          if (datePattern.test(args.end_date)) {
            updated_fields.end_date = args.end_date;
          } else {
            confidence = 0.7;
            clarification_requests.push({
              field_name: 'end_date',
              question: '请以YYYY-MM-DD格式提供工作结束日期，或填写"Present"表示至今',
              suggested_format: 'YYYY-MM-DD or Present',
              required: true
            });
          }
        }
      }
      
      // 处理工作职责
      if (args.job_duties) {
        updated_fields.job_duties = args.job_duties.trim();
      }
      
      // 处理工作国家
      if (args.country) {
        updated_fields.country = args.country;
      }
      
      // 处理就业类型
      if (args.employment_type) {
        const validTypes = ['Full-time', 'Part-time', 'Contract', 'Self-employed', 'Volunteer'];
        const matchedType = validTypes.find(type => 
          type.toLowerCase().includes(args.employment_type!.toLowerCase()) ||
          args.employment_type!.toLowerCase().includes(type.toLowerCase())
        );
        
        if (matchedType) {
          updated_fields.employment_type = matchedType;
        } else {
          confidence = 0.7;
          clarification_requests.push({
            field_name: 'employment_type',
            question: '请选择就业类型：Full-time（全职）、Part-time（兼职）、Contract（合同工）、Self-employed（自雇）、Volunteer（志愿者）',
            required: true
          });
        }
      }
      
      // 处理薪资信息
      if (args.salary) {
        // 移除非数字字符，保留小数点
        const cleanSalary = args.salary.replace(/[^\d.]/g, '');
        if (cleanSalary && !isNaN(parseFloat(cleanSalary))) {
          updated_fields.salary = cleanSalary;
        } else {
          confidence = 0.6;
          clarification_requests.push({
            field_name: 'salary',
            question: '请提供数字格式的薪资信息，例如：50000',
            suggested_format: '50000',
            required: false
          });
        }
      }
      
      // 处理每周工作小时数
      if (args.hours_per_week) {
        if (args.hours_per_week >= 1 && args.hours_per_week <= 80) {
          updated_fields.hours_per_week = args.hours_per_week;
        } else {
          confidence = 0.6;
          clarification_requests.push({
            field_name: 'hours_per_week',
            question: '请提供有效的每周工作小时数（1-80小时）',
            suggested_format: '40',
            required: false
          });
        }
      }
      
      logger.info('Work experience updated successfully', {
        updated_fields_count: Object.keys(updated_fields).length,
        confidence,
        clarification_count: clarification_requests.length
      });
      
      return {
        success: true,
        message: `已更新 ${Object.keys(updated_fields).length} 个工作经历字段`,
        updated_fields,
        confidence,
        requires_clarification: clarification_requests.length > 0,
        clarification_requests: clarification_requests.length > 0 ? clarification_requests : undefined
      };
      
    } catch (error) {
      logger.error('Error in update_work_experience tool', { error });
      return {
        success: false,
        message: '更新工作经历时发生错误',
        updated_fields: {},
        confidence: 0,
        requires_clarification: false
      };
    }
  }

  /**
   * 工具5: 信息澄清请求工具
   * 当AI需要用户澄清或补充信息时使用
   */
  static async request_clarification(args: {
    field_name: string;
    current_value?: string;
    question: string;
    suggestions?: string[];
    priority: 'high' | 'medium' | 'low';
  }): Promise<ToolResult> {
    try {
      logger.info('Executing request_clarification tool', { args });
      
      const clarification_request: ClarificationRequest = {
        field_name: args.field_name,
        question: args.question,
        required: args.priority === 'high'
      };
      
      if (args.suggestions && args.suggestions.length > 0) {
        clarification_request.suggested_format = args.suggestions.join(' | ');
      }
      
      logger.info('Clarification request created', { 
        field: args.field_name,
        priority: args.priority
      });
      
      return {
        success: true,
        message: `需要澄清字段"${args.field_name}"的信息`,
        updated_fields: {},
        confidence: 0,
        requires_clarification: true,
        clarification_requests: [clarification_request]
      };
      
    } catch (error) {
      logger.error('Error in request_clarification tool', { error });
      return {
        success: false,
        message: '创建澄清请求时发生错误',
        updated_fields: {},
        confidence: 0,
        requires_clarification: false
      };
    }
  }
  
  /**
   * 辅助方法：格式化电话号码
   */
  private static formatPhoneNumber(phoneNumber: string): string {
    // 假设是北美电话号码格式
    if (phoneNumber.length === 10) {
      return `(${phoneNumber.slice(0, 3)}) ${phoneNumber.slice(3, 6)}-${phoneNumber.slice(6)}`;
    } else if (phoneNumber.length === 11 && phoneNumber.startsWith('1')) {
      return `+1 (${phoneNumber.slice(1, 4)}) ${phoneNumber.slice(4, 7)}-${phoneNumber.slice(7)}`;
    }
    return phoneNumber;
  }
  
  /**
   * 获取所有可用工具的描述
   * 用于AI工具调用时的工具列表
   */
  static getToolDescriptions() {
    return {
      update_personal_info: {
        name: 'update_personal_info',
        description: '更新申请人的个人基本信息，包括姓名、出生日期、国籍、护照等字段',
        parameters: {
          type: 'object',
          properties: {
            family_name: { type: 'string', description: '姓氏/家族名' },
            given_name: { type: 'string', description: '名字/给定名' },
            date_of_birth: { type: 'string', description: '出生日期 (YYYY-MM-DD格式)' },
            country_of_birth: { type: 'string', description: '出生国家' },
            citizenship: { type: 'string', description: '公民身份/国籍' },
            gender: { type: 'string', enum: ['Male', 'Female', 'Other'], description: '性别' },
            marital_status: { type: 'string', enum: ['Single', 'Married', 'Common-law', 'Divorced', 'Widowed', 'Separated'], description: '婚姻状况' },
            passport_number: { type: 'string', description: '护照号码' },
            passport_expiry: { type: 'string', description: '护照到期日期 (YYYY-MM-DD格式)' }
          }
        }
      },
      update_contact_info: {
        name: 'update_contact_info',
        description: '更新申请人的联系信息，包括地址、电话、邮箱等字段',
        parameters: {
          type: 'object',
          properties: {
            address_line1: { type: 'string', description: '地址第一行' },
            address_line2: { type: 'string', description: '地址第二行（可选）' },
            city: { type: 'string', description: '城市' },
            province: { type: 'string', description: '省份/州' },
            postal_code: { type: 'string', description: '邮政编码' },
            country: { type: 'string', description: '国家' },
            phone_number: { type: 'string', description: '电话号码' },
            email: { type: 'string', description: '电子邮箱' },
            emergency_contact_name: { type: 'string', description: '紧急联系人姓名' },
            emergency_contact_phone: { type: 'string', description: '紧急联系人电话' }
          }
        }
      },
      update_education_info: {
        name: 'update_education_info',
        description: '更新申请人的教育背景信息，包括学校、学位、专业等字段',
        parameters: {
          type: 'object',
          properties: {
            institution_name: { type: 'string', description: '教育机构名称' },
            degree_level: { type: 'string', description: '学位级别' },
            field_of_study: { type: 'string', description: '专业领域' },
            graduation_date: { type: 'string', description: '毕业日期 (YYYY-MM-DD格式)' },
            institution_country: { type: 'string', description: '教育机构所在国家' },
            credential_assessment: { type: 'boolean', description: '是否进行了学历认证' },
            assessment_agency: { type: 'string', description: '学历认证机构' }
          }
        }
      },
      update_work_experience: {
        name: 'update_work_experience',
        description: '更新申请人的工作经历信息，包括雇主、职位、工作时间等字段',
        parameters: {
          type: 'object',
          properties: {
            employer_name: { type: 'string', description: '雇主名称' },
            job_title: { type: 'string', description: '职位名称' },
            start_date: { type: 'string', description: '工作开始日期 (YYYY-MM-DD格式)' },
            end_date: { type: 'string', description: '工作结束日期 (YYYY-MM-DD格式，如果至今请填写"Present")' },
            job_duties: { type: 'string', description: '工作职责描述' },
            country: { type: 'string', description: '工作所在国家' },
            employment_type: { type: 'string', description: '就业类型' },
            salary: { type: 'string', description: '薪资' },
            hours_per_week: { type: 'number', description: '每周工作小时数' }
          }
        }
      },
      request_clarification: {
        name: 'request_clarification',
        description: '当需要用户澄清或补充信息时使用此工具',
        parameters: {
          type: 'object',
          properties: {
            field_name: { type: 'string', description: '需要澄清的字段名' },
            current_value: { type: 'string', description: '当前字段值（如有）' },
            question: { type: 'string', description: '向用户提出的澄清问题' },
            suggestions: { type: 'array', items: { type: 'string' }, description: '建议的答案选项' },
            priority: { type: 'string', enum: ['high', 'medium', 'low'], description: '澄清的优先级' }
          },
          required: ['field_name', 'question', 'priority']
        }
      }
    };
  }
}

export default IRCCFormTools;