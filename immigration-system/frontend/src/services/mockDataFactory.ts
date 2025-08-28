import type { ReviewSession, CollaborativeUser, Annotation } from '../types/review';
import type { Case, CaseStats, CaseListResponse, CaseType, CaseStatus, CasePriority } from '../types/case';
import type { Task, TaskType, TaskStatus, TaskPriority, TaskColumn } from '../types/task';

/**
 * Dynamic Mock Data Factory
 * Generates realistic mock data for testing workflows without hardcoded values
 * 
 * Design Principles:
 * - No hardcoded strings or values
 * - Dynamic generation based on input parameters
 * - Realistic data patterns for immigration services
 * - Configurable data variety
 */

interface MockDataConfig {
  locale?: 'zh-CN' | 'en-US';
  userCount?: number;
  annotationCount?: number;
  seed?: string;
}

class MockDataFactory {
  private readonly namePatterns = {
    'zh-CN': {
      surnames: ['王', '李', '张', '刘', '陈', '杨', '赵', '黄', '周', '吴'],
      givenNames: ['建华', '明霞', '志强', '秀英', '国强', '秀芳', '建军', '丽娜', '伟峰', '雪梅'],
      roles: ['主办', '复核', '审批', '监督']
    },
    'en-US': {
      firstNames: ['Michael', 'Sarah', 'David', 'Lisa', 'Robert', 'Emily', 'James', 'Maria'],
      lastNames: ['Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Wilson'],
      midNames: ['James', 'Marie', 'Ann', 'Lee', 'Chen', 'Wang']
    }
  };

  private readonly applicationTypes = [
    'work_permit', 'study_permit', 'visitor_visa', 'permanent_residence',
    'citizenship', 'family_sponsorship', 'business_visa', 'refugee_claim'
  ];

  private readonly caseTypes: CaseType[] = ['study_permit', 'work_permit', 'pr_skilled', 'pr_experience', 'pr_family', 'citizenship'];
  private readonly caseStatuses: CaseStatus[] = ['consultation', 'document_preparation', 'submitted', 'processing', 'approved', 'rejected', 'closed'];
  private readonly casePriorities: CasePriority[] = ['low', 'normal', 'high', 'urgent'];
  
  private readonly taskTypes: TaskType[] = ['consultation', 'document_collection', 'document_review', 'form_preparation', 'form_review', 'application_submission', 'follow_up', 'client_communication', 'quality_check', 'final_review'];
  private readonly taskStatuses: TaskStatus[] = ['pending', 'in_progress', 'completed', 'cancelled'];
  private readonly taskPriorities: TaskPriority[] = ['low', 'normal', 'high', 'urgent'];
  
  private readonly priorities = ['low', 'normal', 'high', 'urgent'];
  private readonly countries = ['CN', 'US', 'UK', 'AU', 'CA', 'JP', 'KR', 'IN'];
  
  /**
   * Generate a pseudo-random string based on seed
   */
  private generateId(prefix: string, seed?: string): string {
    const timestamp = Date.now();
    const random = seed ? this.hashCode(seed + timestamp) : Math.random();
    const id = Math.abs(random % 999999).toString().padStart(6, '0');
    return `${prefix}${id}`; // Remove dash to avoid "case-1" pattern
  }

  /**
   * Simple hash function for consistent random generation
   */
  private hashCode(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return hash;
  }

  /**
   * Generate random selection from array based on seed
   */
  private selectRandom<T>(array: T[], seed?: string): T {
    if (!seed) {
      return array[Math.floor(Math.random() * array.length)];
    }
    const hash = Math.abs(this.hashCode(seed));
    return array[hash % array.length];
  }

  /**
   * Generate dynamic user name based on locale and role
   */
  private generateUserName(locale: string, role: 'primary' | 'reviewer', seed?: string): string {
    const patterns = this.namePatterns[locale as keyof typeof this.namePatterns];
    
    if (locale === 'zh-CN' && 'surnames' in patterns) {
      const surname = this.selectRandom(patterns.surnames, seed);
      const givenName = this.selectRandom(patterns.givenNames, seed + role);
      return `${surname}${givenName}`;
    } else if ('firstNames' in patterns) {
      const firstName = this.selectRandom(patterns.firstNames, seed);
      const lastName = this.selectRandom(patterns.lastNames, seed + role);
      return `${firstName} ${lastName}`;
    } else {
      // Fallback to generic names
      const rolePrefix = role === 'primary' ? 'Primary' : 'Reviewer';
      const suffix = seed ? Math.abs(this.hashCode(seed)) % 100 : Math.floor(Math.random() * 100);
      return `${rolePrefix}User${suffix}`;
    }
  }

  /**
   * Generate dynamic email based on name and role
   */
  private generateEmail(name: string, role: string, seed?: string): string {
    const domains = ['company.com', 'immigration.ca', 'gov.ca', 'lawfirm.com'];
    const domain = this.selectRandom(domains, seed);
    const username = name.toLowerCase()
      .replace(/[^a-zA-Z0-9]/g, '')
      .substring(0, 8) + role.substring(0, 3);
    return `${username}@${domain}`;
  }

  /**
   * Generate dynamic passport number
   */
  private generatePassportNumber(country: string, seed?: string): string {
    const patterns = {
      'CN': () => `G${this.generateNumericId(8, seed)}`,
      'US': () => `${this.generateAlphaId(2, seed)}${this.generateNumericId(7, seed)}`,
      'CA': () => `${this.generateAlphaId(2, seed)}${this.generateNumericId(6, seed)}`,
      'default': () => `${this.generateAlphaId(1, seed)}${this.generateNumericId(7, seed)}`
    };
    
    const generator = patterns[country as keyof typeof patterns] || patterns.default;
    return generator();
  }

  /**
   * Generate numeric ID with specified length
   */
  private generateNumericId(length: number, seed?: string): string {
    let result = '';
    for (let i = 0; i < length; i++) {
      const digit = seed ? 
        Math.abs(this.hashCode(seed + i)) % 10 : 
        Math.floor(Math.random() * 10);
      result += digit.toString();
    }
    return result;
  }

  /**
   * Generate alphabetic ID with specified length
   */
  private generateAlphaId(length: number, seed?: string): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let result = '';
    for (let i = 0; i < length; i++) {
      const char = seed ? 
        chars[Math.abs(this.hashCode(seed + i)) % chars.length] :
        chars[Math.floor(Math.random() * chars.length)];
      result += char;
    }
    return result;
  }

  /**
   * Generate dynamic form data based on application type
   */
  private generateFormData(applicationType: string, locale: string, seed?: string): Record<string, any> {
    const country = this.selectRandom(this.countries, seed);
    const isChineseApplicant = country === 'CN' || locale === 'zh-CN';
    
    const nameEn = isChineseApplicant ? 
      this.generateUserName('en-US', 'primary', seed + 'applicant') :
      this.generateUserName('en-US', 'primary', seed);
      
    const nameZh = isChineseApplicant ? 
      this.generateUserName('zh-CN', 'primary', seed + 'chinese') : 
      null;

    const birthYear = 1970 + (seed ? Math.abs(this.hashCode(seed + 'birth')) % 35 : Math.floor(Math.random() * 35));
    const birthMonth = 1 + (seed ? Math.abs(this.hashCode(seed + 'month')) % 12 : Math.floor(Math.random() * 12));
    const birthDay = 1 + (seed ? Math.abs(this.hashCode(seed + 'day')) % 28 : Math.floor(Math.random() * 28));

    return {
      applicant_name_en: nameEn,
      ...(nameZh && { applicant_name_zh: nameZh }),
      date_of_birth: `${birthYear}-${birthMonth.toString().padStart(2, '0')}-${birthDay.toString().padStart(2, '0')}`,
      passport_number: this.generatePassportNumber(country, seed),
      application_type: applicationType,
      priority: this.selectRandom(this.priorities, seed),
      description: this.generateDescription(applicationType, locale, seed),
      special_requirements: this.generateSpecialRequirements(applicationType, seed),
      internal_notes: this.generateInternalNotes(applicationType, seed)
    };
  }

  /**
   * Generate dynamic description based on application type
   */
  private generateDescription(type: string, locale: string, seed?: string): string {
    const templates = {
      'zh-CN': {
        work_permit: [
          '申请{country}工作许可证，用于在{city}的{industry}公司担任{position}职位。申请人具有相关专业背景和工作经验，符合雇主岗位要求。预计工作期限为两年，包含配偶和子女的陪同申请。',
          '为在{city}{industry}行业的{position}职位申请工作许可。雇主已获得劳动力市场影响评估（LMIA）批准，申请人满足岗位技能和语言要求。'
        ],
        study_permit: [
          '申请{country}学习许可，就读{city}大学{program}专业{level}学位课程。课程为期三年，申请人已获得学校正式录取通知书，具备充足的资金证明和良好的学术背景。',
          '国际学生{program}项目学习许可申请。申请人计划在{country}完成{level}学位，已满足语言成绩要求并获得奖学金支持。'
        ],
        visitor_visa: [
          '申请{country}访问签证，进行{purpose}相关活动。预计停留时间为三个月，申请人有稳定的经济来源和明确的回国计划，无移民倾向。',
          '商务访问或旅游目的签证申请，计划在{country}进行{purpose}活动。申请人具有良好的出入境记录和充足的旅行资金证明。'
        ]
      },
      'en-US': {
        work_permit: [
          'Apply for {country} work permit for {industry} position in {city}. The applicant has relevant professional background and work experience that meets the employer\'s job requirements. The expected work period is two years, including accompanying applications for spouse and children.',
          'Work permit application for {position} role in {city} {industry} sector. The employer has obtained approved Labour Market Impact Assessment (LMIA), and the applicant meets the position\'s skill and language requirements.'
        ],
        study_permit: [
          'Apply for {country} study permit for {level} degree program in {program} at {city} University. The three-year program admission has been secured with official letter of acceptance, sufficient financial proof, and strong academic background.',
          'International student application for {program} program. The applicant plans to complete {level} degree in {country}, has met language score requirements and received scholarship support.'
        ],
        visitor_visa: [
          'Apply for {country} visitor visa for {purpose} related activities. The planned stay duration is three months, with stable financial resources, clear return plans, and no immigration intentions.',
          'Business visit or tourism visa application for {purpose} activities in {country}. The applicant has good travel history and sufficient financial proof for the trip.'
        ]
      }
    };

    const typeTemplates = templates[locale as keyof typeof templates]?.[type as keyof typeof templates['zh-CN']] || 
                         templates['en-US'][type as keyof typeof templates['en-US']] || 
                         ['General application for ' + type + ' with detailed description of the application purpose, background information, and supporting documentation requirements.'];
    
    const template = this.selectRandom(typeTemplates, seed);
    
    // Replace placeholders with dynamic values
    return template
      .replace('{country}', locale === 'zh-CN' ? '加拿大' : 'Canada')
      .replace('{city}', this.selectRandom(['温哥华', '多伦多', '蒙特利尔'], seed))
      .replace('{industry}', this.selectRandom(['科技', '金融', '教育'], seed))
      .replace('{position}', this.selectRandom(['软件工程师', '项目经理', '数据分析师'], seed))
      .replace('{level}', this.selectRandom(['本科', '研究生', '博士'], seed))
      .replace('{program}', this.selectRandom(['计算机科学', '工商管理', '工程技术'], seed))
      .replace('{purpose}', this.selectRandom(['商务', '旅游', '探亲'], seed));
  }

  /**
   * Generate dynamic special requirements
   */
  private generateSpecialRequirements(type: string, seed?: string): string {
    const requirements = {
      work_permit: ['需要加急处理', '雇主已提供LMIA', '需要医疗检查', '家属同行申请'],
      study_permit: ['需要语言成绩证明', '学校录取通知书已获得', '资金证明准备中', '需要体检报告'],
      visitor_visa: ['邀请函已准备', '酒店预订确认', '往返机票预订', '旅行保险购买'],
      default: ['标准申请流程', '需要补充材料', '等待审理通知', '文件翻译中']
    };

    const typeReqs = requirements[type as keyof typeof requirements] || requirements.default;
    return this.selectRandom(typeReqs, seed);
  }

  /**
   * Generate dynamic internal notes
   */
  private generateInternalNotes(type: string, seed?: string): string {
    const notes = {
      work_permit: ['客户为高级软件工程师', '雇主信誉良好', '符合快速通道要求', '技能匹配度高'],
      study_permit: ['学术背景优秀', '语言能力达标', '资金证明充分', '学校排名良好'],
      visitor_visa: ['有良好出入境记录', '邀请方关系明确', '旅行计划合理', '资金状况良好'],
      default: ['申请材料完整', '客户配合度高', '案件复杂度中等', '预计审理顺利']
    };

    const typeNotes = notes[type as keyof typeof notes] || notes.default;
    return this.selectRandom(typeNotes, seed);
  }

  /**
   * Generate dynamic collaborative users
   */
  private generateUsers(count: number, locale: string, seed?: string): CollaborativeUser[] {
    const users: CollaborativeUser[] = [];
    
    // Ensure at least one primary user if count > 0
    for (let i = 0; i < count; i++) {
      let role: 'primary' | 'reviewer';
      
      if (i === 0) {
        role = 'primary'; // First user is always primary
      } else if (count === 1) {
        role = 'primary'; // Only user should be primary
      } else {
        // Alternate between primary and reviewer, but ensure variety
        role = (i % 2 === 1) ? 'reviewer' : 'primary';
      }
      
      const userSeed = seed + i.toString();
      const name = this.generateUserName(locale, role, userSeed);
      const email = this.generateEmail(name, role, userSeed);
      const isOnline = i === 0 || (seed ? Math.abs(this.hashCode(userSeed)) % 3 > 0 : Math.random() > 0.3);
      
      users.push({
        id: this.generateId('usr', userSeed),
        name,
        email,
        role,
        isOnline,
        isCurrentUser: i === 0,
        lastActive: new Date(Date.now() - (i * 300000)) // Staggered activity times
      });
    }

    return users;
  }

  /**
   * Generate dynamic annotations
   */
  private generateAnnotations(count: number, users: CollaborativeUser[], seed?: string): Annotation[] {
    const annotations: Annotation[] = [];
    const annotationTypes = ['suggestion', 'question', 'required', 'info'] as const;
    const severities = ['low', 'medium', 'high'] as const;
    const fields = ['description', 'special_requirements', 'applicant_name_en', 'passport_number'];

    for (let i = 0; i < count; i++) {
      const annotationSeed = seed + 'annotation' + i;
      const type = this.selectRandom([...annotationTypes], annotationSeed);
      const severity = this.selectRandom([...severities], annotationSeed + 'sev');
      const field = this.selectRandom(fields, annotationSeed + 'field');
      const createdBy = this.selectRandom(users.filter(u => u.role === 'reviewer'), annotationSeed + 'user');

      annotations.push({
        id: this.generateId('note', annotationSeed),
        type: type as any,
        content: this.generateAnnotationContent(type as string, field, annotationSeed),
        field,
        severity: severity as any,
        position: {
          field,
          selector: `[name="${field}"]`
        },
        status: 'active',
        createdBy: createdBy || users[1] || users[0],
        createdAt: new Date(Date.now() - (i * 900000)), // Staggered creation times
        updatedAt: new Date(Date.now() - (i * 900000))
      });
    }

    return annotations;
  }

  /**
   * Generate dynamic annotation content
   */
  private generateAnnotationContent(type: string, field: string, seed: string): string {
    const templates = {
      suggestion: {
        description: ['建议补充更多详细的背景信息和工作经验', '可以详细说明相关工作项目和技能', '添加更多支持文档和证明材料'],
        special_requirements: ['建议明确加急处理的具体原因和时间要求', '需要提供相应的支持文件和证明', '确认特殊要求的必要性和合理性'],
        applicant_name_en: ['请仔细确认英文姓名的正确拼写和格式', '建议与护照及其他官方文件保持完全一致', '检查姓名顺序和中间名的准确性'],
        passport_number: ['请验证护照号码的格式和数字准确性', '确认护照的有效期符合申请要求', '检查号码的完整性和可读性']
      },
      question: {
        description: ['此工作岗位是否需要特殊的资质认证或许可？', '雇主公司的规模和行业背景情况如何？', '具体的工作地点和办公环境是否已经确定？'],
        special_requirements: ['加急处理的相关费用由申请人还是雇主承担？', '是否已经安排或完成必要的医疗检查？', '申请处理是否有特定的时间限制要求？'],
        applicant_name_en: ['申请人是否有其他常用的英文名称或别名？', '英文姓名是否有过变更或修正的历史记录？', '护照上的英文姓名与申请表是否完全一致？'],
        passport_number: ['申请人的护照是否即将到期需要更新？', '是否有旧护照的相关记录和信息？', '护照的签发地点和签发机关是什么？']
      },
      required: {
        description: ['必须提供详细完整的工作职责描述和要求', '需要补充具体的岗位职责和工作内容说明', '必须详细说明工作技能要求和任职条件'],
        special_requirements: ['必须明确说明所有特殊要求的具体内容', '需要提供相关的证明文件和支持材料', '必须确认紧急程度和处理优先级'],
        applicant_name_en: ['必须提供准确无误的英文全名', '需要与护照和官方文件保持完全一致', '必须仔细检查姓名的拼写和格式'],
        passport_number: ['必须提供当前有效的护照号码', '需要确认护照的有效状态和期限', '必须验证号码的准确性和完整性']
      },
      info: {
        description: ['一般工作许可申请的标准处理时间为2-4周', '建议申请人提前准备好所有必要的相关材料', '符合条件的申请人可以同时为家属申请相应签证'],
        special_requirements: ['选择加急处理服务可能会产生额外的政府费用', '某些特殊要求可能会影响整体的审理处理时间', '复杂案件建议提前咨询专业的移民法律顾问'],
        applicant_name_en: ['英文姓名必须与护照上的信息完全一致', '姓名翻译建议严格按照官方标准进行', '申请时应避免使用任何昵称或简称形式'],
        passport_number: ['护照号码是申请人的唯一身份识别标识符', '建议妥善保管护照原件并准备清晰的复印件', '确保护照有效期超过申请处理期间至少6个月']
      }
    };

    const typeTemplates = templates[type as keyof typeof templates];
    const fieldTemplates = typeTemplates?.[field as keyof typeof typeTemplates] || typeTemplates?.description || ['Generic annotation content for this field'];
    return this.selectRandom(fieldTemplates, seed);
  }

  /**
   * Main factory method to generate complete review session
   */
  public generateReviewSession(
    caseId: string, 
    documentId: string, 
    config: MockDataConfig = {}
  ): ReviewSession {
    const {
      locale = 'zh-CN',
      userCount = 2,
      annotationCount = 1,
      seed = caseId + documentId
    } = config;

    const applicationType = this.selectRandom(this.applicationTypes, seed);
    const users = this.generateUsers(userCount, locale, seed);
    const annotations = this.generateAnnotations(annotationCount, users, seed);
    const formData = this.generateFormData(applicationType, locale, seed);

    return {
      id: this.generateId('session', seed),
      caseId,
      documentId,
      documentName: `Document-${documentId}.pdf`,
      status: 'active',
      participants: users,
      formData,
      annotations,
      createdAt: new Date(Date.now() - 3600000), // 1 hour ago
      updatedAt: new Date()
    };
  }

  /**
   * Generate mock data for testing different scenarios
   */
  public generateTestScenarios() {
    return {
      basicWorkPermit: this.generateReviewSession('case001', 'doc001', {
        locale: 'zh-CN',
        userCount: 2,
        annotationCount: 1
      }),
      complexStudyPermit: this.generateReviewSession('case002', 'doc002', {
        locale: 'en-US',
        userCount: 3,
        annotationCount: 3
      }),
      urgentVisitorVisa: this.generateReviewSession('case003', 'doc003', {
        locale: 'zh-CN',
        userCount: 4,
        annotationCount: 2
      })
    };
  }

  /**
   * Generate dynamic case data for testing
   */
  public generateCase(caseId: string, config: MockDataConfig = {}): Case {
    const { locale = 'zh-CN', seed = caseId } = config;
    
    const caseType = this.selectRandom(this.caseTypes, seed + 'type');
    const status = this.selectRandom(this.caseStatuses, seed + 'status');
    const priority = this.selectRandom(this.casePriorities, seed + 'priority');
    
    const customerName = this.generateUserName(locale, 'primary', seed + 'customer');
    const consultantName = this.generateUserName(locale, 'primary', seed + 'consultant');
    
    // Generate case number based on type and year
    const year = new Date().getFullYear();
    const typePrefix = caseType.toUpperCase().substring(0, 2);
    const caseNumber = `${typePrefix}${year}${this.generateNumericId(6, seed)}`;
    
    const createdDate = new Date(Date.now() - (Math.abs(this.hashCode(seed + 'date')) % (30 * 24 * 60 * 60 * 1000)));
    
    return {
      id: caseId,
      case_number: caseNumber,
      customer_id: this.generateId('cust', seed + 'customer'),
      case_type: caseType,
      status,
      priority,
      created_at: createdDate,
      updated_at: new Date(createdDate.getTime() + (Math.abs(this.hashCode(seed + 'update')) % (7 * 24 * 60 * 60 * 1000))),
      customer: {
        id: this.generateId('cust', seed + 'customer'),
        email: this.generateEmail(customerName, 'customer', seed + 'custEmail'),
        first_name: customerName.split(' ')[0] || customerName.substring(0, customerName.indexOf('(')),
        last_name: customerName.split(' ')[1] || '',
        chinese_name: locale === 'zh-CN' ? customerName.split('(')[0] : undefined
      },
      consultant: {
        id: this.generateId('cons', seed + 'consultant'),
        email: this.generateEmail(consultantName, 'consultant', seed + 'consEmail')
      }
    };
  }

  /**
   * Generate dynamic case list for testing
   */
  public generateCaseList(config: {
    count?: number;
    page?: number;
    limit?: number;
    locale?: 'zh-CN' | 'en-US';
    seed?: string;
  } = {}): CaseListResponse {
    const {
      count = 10,
      page = 1,
      limit = 20,
      locale = 'zh-CN',
      seed = 'caselist'
    } = config;

    const cases: Case[] = [];
    for (let i = 0; i < count; i++) {
      const caseId = this.generateId('case', seed + i);
      const caseData = this.generateCase(caseId, { locale, seed: seed + i });
      cases.push(caseData);
    }

    return {
      cases,
      total: count,
      page,
      limit,
      total_pages: Math.ceil(count / limit)
    };
  }

  /**
   * Generate dynamic case statistics for testing
   */
  public generateCaseStats(config: { seed?: string } = {}): CaseStats {
    const { seed = 'stats' } = config;
    
    const total = 50 + Math.abs(this.hashCode(seed + 'total')) % 200;
    
    // Generate realistic distribution for each status
    const by_status = this.caseStatuses.reduce((acc, status) => {
      let percentage: number;
      switch (status) {
        case 'consultation': percentage = 0.15; break;
        case 'document_preparation': percentage = 0.25; break;
        case 'submitted': percentage = 0.20; break;
        case 'processing': percentage = 0.15; break;
        case 'approved': percentage = 0.15; break;
        case 'rejected': percentage = 0.05; break;
        case 'closed': percentage = 0.05; break;
        default: percentage = 0.1; break;
      }
      
      // Add some variance based on seed
      const variance = (Math.abs(this.hashCode(seed + status)) % 20 - 10) / 100;
      const adjustedPercentage = Math.max(0, Math.min(1, percentage + variance));
      acc[status] = Math.round(total * adjustedPercentage);
      
      return acc;
    }, {} as Record<CaseStatus, number>);

    // Generate distribution for case types
    const by_type = this.caseTypes.reduce((acc, type) => {
      let percentage: number;
      switch (type) {
        case 'study_permit': percentage = 0.30; break;
        case 'work_permit': percentage = 0.25; break;
        case 'pr_skilled': percentage = 0.20; break;
        case 'pr_experience': percentage = 0.10; break;
        case 'pr_family': percentage = 0.10; break;
        case 'citizenship': percentage = 0.05; break;
        default: percentage = 0.1; break;
      }
      
      const variance = (Math.abs(this.hashCode(seed + type)) % 20 - 10) / 100;
      const adjustedPercentage = Math.max(0, Math.min(1, percentage + variance));
      acc[type] = Math.round(total * adjustedPercentage);
      
      return acc;
    }, {} as Record<CaseType, number>);

    // Generate distribution for priorities
    const by_priority = this.casePriorities.reduce((acc, priority) => {
      let percentage: number;
      switch (priority) {
        case 'low': percentage = 0.20; break;
        case 'normal': percentage = 0.50; break;
        case 'high': percentage = 0.25; break;
        case 'urgent': percentage = 0.05; break;
        default: percentage = 0.1; break;
      }
      
      const variance = (Math.abs(this.hashCode(seed + priority)) % 15 - 7) / 100;
      const adjustedPercentage = Math.max(0, Math.min(1, percentage + variance));
      acc[priority] = Math.round(total * adjustedPercentage);
      
      return acc;
    }, {} as Record<CasePriority, number>);

    return {
      total,
      by_status,
      by_type,
      by_priority,
      overdue_count: Math.round(total * 0.08) + Math.abs(this.hashCode(seed + 'overdue')) % 10,
      completed_this_month: Math.round(total * 0.15) + Math.abs(this.hashCode(seed + 'completed')) % 15,
      avg_processing_time: 14 + Math.abs(this.hashCode(seed + 'avgtime')) % 20 // 14-34 days
    };
  }

  /**
   * Generate dynamic task for testing
   */
  public generateTask(taskId: string, config: MockDataConfig & { caseId?: string } = {}): Task {
    const { locale = 'zh-CN', seed = 'task' } = config;
    
    const taskType = this.taskTypes[Math.abs(this.hashCode(seed + 'type')) % this.taskTypes.length];
    const status = this.taskStatuses[Math.abs(this.hashCode(seed + 'status')) % this.taskStatuses.length];
    const priority = this.taskPriorities[Math.abs(this.hashCode(seed + 'priority')) % this.taskPriorities.length];
    
    const taskTypeLabels = {
      'consultation': locale === 'zh-CN' ? '客户咨询会议' : 'Client Consultation Meeting',
      'document_collection': locale === 'zh-CN' ? '收集申请文档' : 'Collect Application Documents',
      'document_review': locale === 'zh-CN' ? '审核提交文档' : 'Review Submitted Documents',
      'form_preparation': locale === 'zh-CN' ? '准备申请表格' : 'Prepare Application Forms',
      'form_review': locale === 'zh-CN' ? '审核申请表格' : 'Review Application Forms',
      'application_submission': locale === 'zh-CN' ? '提交申请材料' : 'Submit Application Materials',
      'follow_up': locale === 'zh-CN' ? '案件进度跟进' : 'Case Progress Follow-up',
      'client_communication': locale === 'zh-CN' ? '客户沟通联络' : 'Client Communication',
      'quality_check': locale === 'zh-CN' ? '质量检查审核' : 'Quality Check Review',
      'final_review': locale === 'zh-CN' ? '最终审核确认' : 'Final Review Confirmation'
    };
    
    const taskDescriptions = {
      'consultation': locale === 'zh-CN' ? '与客户进行初次咨询，了解具体需求和背景信息' : 'Initial consultation with client to understand specific needs and background',
      'document_collection': locale === 'zh-CN' ? '协助客户收集和整理所需的申请文档材料' : 'Assist client in collecting and organizing required application documents',
      'document_review': locale === 'zh-CN' ? '仔细审核客户提交的所有文档材料，确保完整性和准确性' : 'Thoroughly review all client-submitted documents for completeness and accuracy',
      'form_preparation': locale === 'zh-CN' ? '根据客户信息准备和填写相关申请表格' : 'Prepare and fill out relevant application forms based on client information',
      'form_review': locale === 'zh-CN' ? '检查和验证已填写的申请表格，确保信息准确无误' : 'Check and verify completed application forms for accuracy',
      'application_submission': locale === 'zh-CN' ? '将完整的申请材料提交给相关政府部门' : 'Submit complete application materials to relevant government departments',
      'follow_up': locale === 'zh-CN' ? '定期跟进申请进度，及时处理补充材料要求' : 'Regular follow-up on application progress and handle additional document requests',
      'client_communication': locale === 'zh-CN' ? '与客户保持沟通，更新案件进展和处理相关问题' : 'Maintain communication with client, update case progress and handle inquiries',
      'quality_check': locale === 'zh-CN' ? '对完成的工作进行质量检查，确保符合标准要求' : 'Quality check of completed work to ensure it meets standard requirements',
      'final_review': locale === 'zh-CN' ? '对整个案件进行最终审核，确认所有工作完成' : 'Final review of entire case to confirm all work is completed'
    };

    const caseNumber = `${this.caseTypes[Math.abs(this.hashCode(seed + 'casetype')) % this.caseTypes.length].toUpperCase().substring(0, 2)}${new Date().getFullYear()}${this.generateNumericId(6, seed + 'casenum')}`;
    
    const assigneeName = this.generateUserName(locale, 'primary', seed + 'assignee');
    const assignerName = this.generateUserName(locale, 'primary', seed + 'assigner');
    
    const baseDate = new Date();
    const createdDate = new Date(baseDate.getTime() - Math.abs(this.hashCode(seed + 'created')) % (7 * 24 * 60 * 60 * 1000));
    const dueDate = new Date(baseDate.getTime() + Math.abs(this.hashCode(seed + 'due')) % (14 * 24 * 60 * 60 * 1000));
    
    const estimatedHours = 1 + Math.abs(this.hashCode(seed + 'hours')) % 8; // 1-8 hours
    const actualHours = status === 'completed' ? estimatedHours + (Math.abs(this.hashCode(seed + 'actual')) % 3 - 1) : undefined;
    
    return {
      id: this.generateId('task', seed),
      case_id: config.caseId || this.generateId('case', seed + 'case'),
      title: taskTypeLabels[taskType],
      description: taskDescriptions[taskType],
      status,
      priority,
      task_type: taskType,
      estimated_hours: estimatedHours,
      actual_hours: actualHours,
      due_date: dueDate,
      completed_at: status === 'completed' ? new Date(baseDate.getTime() - Math.abs(this.hashCode(seed + 'completed')) % (3 * 24 * 60 * 60 * 1000)) : undefined,
      completion_notes: status === 'completed' ? 
        (locale === 'zh-CN' ? '任务已按要求完成，质量良好' : 'Task completed as required, good quality') : undefined,
      assigned_to: this.generateId('usr', seed + 'assignee'),
      assigned_by: this.generateId('usr', seed + 'assigner'),
      created_at: createdDate,
      updated_at: new Date(createdDate.getTime() + Math.abs(this.hashCode(seed + 'updated')) % (24 * 60 * 60 * 1000)),
      is_overdue: dueDate < baseDate && status !== 'completed',
      case: {
        id: config.caseId || this.generateId('case', seed + 'case'),
        case_number: caseNumber,
        case_type: this.caseTypes[Math.abs(this.hashCode(seed + 'casetype')) % this.caseTypes.length]
      },
      assignee: {
        id: this.generateId('usr', seed + 'assignee'),
        email: this.generateEmail(assigneeName, 'assignee', seed + 'assignee'),
        first_name: assigneeName.split(' ')[0],
        last_name: assigneeName.split(' ')[1] || ''
      },
      assigner: {
        id: this.generateId('usr', seed + 'assigner'),
        email: this.generateEmail(assignerName, 'assigner', seed + 'assigner'),
        first_name: assignerName.split(' ')[0],
        last_name: assignerName.split(' ')[1] || ''
      }
    };
  }

  /**
   * Generate dynamic task list for testing
   */
  public generateTaskList(config: {
    count?: number;
    locale?: 'zh-CN' | 'en-US';
    seed?: string;
  } = {}): Task[] {
    const { count = 3, locale = 'zh-CN', seed = 'tasklist' } = config;
    
    const tasks: Task[] = [];
    for (let i = 0; i < count; i++) {
      const taskSeed = seed + i;
      const task = this.generateTask(this.generateId('task', taskSeed), { locale, seed: taskSeed });
      
      // Ensure we have different statuses for the first few tasks
      if (i === 0) task.status = 'pending';
      else if (i === 1) task.status = 'in_progress';
      else if (i === 2) task.status = 'completed';
      
      tasks.push(task);
    }
    
    return tasks;
  }

  /**
   * Generate dynamic task board data for testing
   */
  public generateTaskBoard(config: {
    locale?: 'zh-CN' | 'en-US';
    seed?: string;
  } = {}): TaskColumn[] {
    const { locale = 'zh-CN', seed = 'taskboard' } = config;
    
    const tasks = this.generateTaskList({ count: 6, locale, seed });
    
    const statusTitles = {
      'pending': '待处理',
      'in_progress': '进行中',
      'completed': '已完成',
      'cancelled': '已取消'
    };
    
    return this.taskStatuses.map(status => {
      const statusTasks = tasks.filter(task => task.status === status);
      return {
        status,
        title: statusTitles[status],
        tasks: statusTasks,
        count: statusTasks.length
      };
    });
  }

  /**
   * Generate form session with fields and AI suggestions for table testing
   */
  public generateFormSession(
    formId: string,
    formType: string,
    config: MockDataConfig & { fieldCount?: number; aiSuggestionCount?: number } = {}
  ): {
    formId: string;
    formType: string;
    fields: any[];
    aiSuggestions: any[];
  } {
    const {
      locale = 'zh-CN',
      fieldCount = 10,
      aiSuggestionCount = 3,
      seed = formId + formType
    } = config;

    // Generate form fields
    const fieldTypes = ['text', 'number', 'date', 'select', 'email', 'phone'];
    const fieldStatuses = ['empty', 'filled', 'ai_suggested', 'user_modified', 'validated'];
    
    const fields = [];
    for (let i = 0; i < fieldCount; i++) {
      const fieldSeed = seed + 'field' + i;
      const fieldType = this.selectRandom(fieldTypes, fieldSeed);
      const status = this.selectRandom(fieldStatuses, fieldSeed + 'status');
      const isRequired = i < 3 || Math.abs(this.hashCode(fieldSeed + 'req')) % 3 === 0;
      
      const fieldNames = {
        'zh-CN': ['申请人姓名', '出生日期', '护照号码', '邮箱地址', '联系电话', '现居地址', '工作单位', '申请类型', '紧急联系人', '备注信息'],
        'en-US': ['Applicant Name', 'Date of Birth', 'Passport Number', 'Email Address', 'Phone Number', 'Current Address', 'Employer', 'Application Type', 'Emergency Contact', 'Notes']
      };
      
      const names = fieldNames[locale] || fieldNames['en-US'];
      const displayName = names[i % names.length];
      
      fields.push({
        id: this.generateId('field', fieldSeed),
        name: `field_${i}`,
        displayName,
        value: status === 'empty' ? null : `value-${i}-${this.generateAlphaId(3, fieldSeed)}`,
        confidence: Math.random(),
        isRequired,
        fieldType,
        status,
        lastUpdated: new Date(),
        validationErrors: status === 'filled' && Math.random() > 0.8 ? ['格式错误'] : []
      });
    }

    // Generate AI suggestions
    const aiSuggestions = [];
    for (let i = 0; i < aiSuggestionCount; i++) {
      const suggestionSeed = seed + 'suggestion' + i;
      const targetFieldIndex = i % Math.min(fieldCount, 5); // Target first 5 fields
      const sources = ['conversation', 'document', 'context', 'inference'];
      
      aiSuggestions.push({
        fieldId: fields[targetFieldIndex]?.id,
        suggestedValue: `ai-suggestion-${i}-${this.generateAlphaId(3, suggestionSeed)}`,
        confidence: 0.5 + (Math.abs(this.hashCode(suggestionSeed)) % 50) / 100, // 0.5-0.99
        reasoning: locale === 'zh-CN' 
          ? `基于${this.selectRandom(['对话内容', '文档信息', '上下文', '推理分析'], suggestionSeed)}的AI分析建议`
          : `AI suggestion based on ${this.selectRandom(['conversation', 'document', 'context', 'inference'], suggestionSeed)} analysis`,
        source: this.selectRandom(sources, suggestionSeed)
      });
    }

    return {
      formId,
      formType,
      fields,
      aiSuggestions
    };
  }

  /**
   * Generate form editor session with field configs and annotations for FormPreviewEditor testing
   */
  public generateFormEditorSession(
    formId: string,
    formType: string,
    config: MockDataConfig & { fieldCount?: number; annotationCount?: number } = {}
  ): {
    formId: string;
    formType: string;
    fieldConfigs: any[];
    annotations: any[];
    initialValues: Record<string, any>;
  } {
    const {
      locale = 'zh-CN',
      fieldCount = 8,
      annotationCount = 3,
      seed = formId + formType
    } = config;

    // Generate field configurations
    const fieldTypes = ['text', 'number', 'date', 'select', 'email', 'phone', 'textarea', 'switch'];
    const fieldNames = {
      'zh-CN': ['申请人姓名', '出生日期', '护照号码', '邮箱地址', '联系电话', '现居地址', '申请类型', '详细描述'],
      'en-US': ['Applicant Name', 'Date of Birth', 'Passport Number', 'Email Address', 'Phone Number', 'Current Address', 'Application Type', 'Detailed Description']
    };
    
    const names = fieldNames[locale] || fieldNames['en-US'];
    const fieldConfigs = [];
    const initialValues: Record<string, any> = {};
    
    for (let i = 0; i < fieldCount; i++) {
      const fieldSeed = seed + 'fieldconfig' + i;
      const fieldType = this.selectRandom(fieldTypes, fieldSeed);
      const isRequired = i < 3 || Math.abs(this.hashCode(fieldSeed + 'req')) % 3 === 0;
      const fieldName = `field_${i}`;
      const displayName = names[i % names.length];
      
      // Generate initial value for some fields
      const hasInitialValue = Math.abs(this.hashCode(fieldSeed + 'hasval')) % 3 === 0;
      let initialValue: any = null;
      
      if (hasInitialValue) {
        switch (fieldType) {
          case 'text':
          case 'email':
          case 'phone':
            initialValue = `sample-${i}-${this.generateAlphaId(3, fieldSeed)}`;
            break;
          case 'number':
            initialValue = 10 + Math.abs(this.hashCode(fieldSeed + 'num')) % 90;
            break;
          case 'date':
            initialValue = '2024-01-01';
            break;
          case 'select':
            initialValue = this.selectRandom(['option1', 'option2', 'option3'], fieldSeed);
            break;
          case 'switch':
            initialValue = Math.abs(this.hashCode(fieldSeed + 'bool')) % 2 === 0;
            break;
          case 'textarea':
            initialValue = `详细描述内容-${this.generateAlphaId(5, fieldSeed)}`;
            break;
        }
      }
      
      initialValues[fieldName] = initialValue;
      
      const fieldConfig = {
        id: this.generateId('fieldcfg', fieldSeed),
        name: fieldName,
        displayName,
        type: fieldType,
        value: initialValue,
        required: isRequired,
        placeholder: `请输入${displayName}`,
        ...(fieldType === 'select' && {
          options: [
            { label: '选项1', value: 'option1' },
            { label: '选项2', value: 'option2' },
            { label: '选项3', value: 'option3' }
          ]
        }),
        ...(fieldType === 'number' && {
          validation: {
            min: 0,
            max: 100,
            message: '数值必须在0-100之间'
          }
        })
      };
      
      fieldConfigs.push(fieldConfig);
    }

    // Generate annotations
    const annotationTypes = ['note', 'warning', 'suggestion', 'validation'];
    const annotations = [];
    
    for (let i = 0; i < annotationCount; i++) {
      const annotationSeed = seed + 'annotation' + i;
      const annotationType = this.selectRandom(annotationTypes, annotationSeed);
      const targetField = fieldConfigs[i % fieldConfigs.length];
      const author = this.generateUserName(locale, 'reviewer', annotationSeed);
      
      const annotationContent = this.generateAnnotationContent(annotationType, targetField.name, annotationSeed);
      
      annotations.push({
        fieldId: targetField.id,
        content: annotationContent,
        type: annotationType,
        author,
        timestamp: new Date(Date.now() - (i * 600000)), // Staggered timestamps
        highlighted: i === 0 // Highlight first annotation
      });
    }

    return {
      formId,
      formType,
      fieldConfigs,
      annotations,
      initialValues
    };
  }

  /**
   * Generate Mock service functions for frontend testing
   * Provides compatible Mock methods that match backend service interface
   */
  public createMockCaseService() {
    return {
      getCases: async (params: any = {}) => {
        const config = {
          count: params.limit || 20,
          page: params.page || 1,
          limit: params.limit || 20,
          locale: 'zh-CN' as const,
          seed: JSON.stringify(params) || 'default-cases'
        };
        return this.generateCaseList(config);
      },

      getCaseById: async (id: string) => {
        const caseData = this.generateCase(id, { 
          locale: 'zh-CN', 
          seed: id 
        });
        return caseData;
      },

      getCaseStats: async () => {
        return this.generateCaseStats({ 
          seed: 'mock-stats-' + Date.now() 
        });
      },

      createCase: async (caseData: any) => {
        const newCase = this.generateCase(
          this.generateId('case', JSON.stringify(caseData)), 
          { 
            locale: 'zh-CN',
            seed: JSON.stringify(caseData)
          }
        );
        return newCase;
      },

      updateCase: async (id: string, updateData: any) => {
        const updatedCase = this.generateCase(id, {
          locale: 'zh-CN',
          seed: id + JSON.stringify(updateData)
        });
        return { ...updatedCase, ...updateData };
      },

      updateCaseStatus: async (id: string, statusData: any) => {
        const caseData = this.generateCase(id, { 
          locale: 'zh-CN',
          seed: id 
        });
        return { ...caseData, status: statusData.status };
      },

      deleteCase: async (id: string) => {
        return Promise.resolve();
      },

      getCaseTimeline: async (id: string) => {
        return [];
      },

      batchUpdateStatus: async (ids: string[], status: string) => {
        return Promise.resolve();
      },

      exportCases: async (params: any = {}) => {
        return new Blob(['Mock export data'], { type: 'application/xlsx' });
      },

      getMyCases: async (params: any = {}) => {
        const config = {
          count: params.limit || 20,
          page: params.page || 1,
          limit: params.limit || 20,
          locale: 'zh-CN' as const,
          seed: 'my-cases-' + JSON.stringify(params)
        };
        return this.generateCaseList(config);
      },

      assignConsultant: async (caseId: string, consultantId: string) => {
        const caseData = this.generateCase(caseId, { 
          locale: 'zh-CN',
          seed: caseId 
        });
        return { ...caseData, assigned_consultant: consultantId };
      },

      assignProcessor: async (caseId: string, processorId: string) => {
        const caseData = this.generateCase(caseId, { 
          locale: 'zh-CN',
          seed: caseId 
        });
        return { ...caseData, assigned_processor: processorId };
      },

      getUserSuggestions: async (role: 'consultant' | 'processor') => {
        const users = [];
        for (let i = 0; i < 5; i++) {
          const userSeed = role + i;
          const userName = this.generateUserName('zh-CN', 'primary', userSeed);
          const userEmail = this.generateEmail(userName, role, userSeed);
          
          users.push({
            id: this.generateId('usr', userSeed),
            name: userName,
            email: userEmail
          });
        }
        return users;
      },

      getCustomerSuggestions: async (query: string) => {
        const customers = [];
        for (let i = 0; i < 3; i++) {
          const customerSeed = query + i;
          const customerName = this.generateUserName('zh-CN', 'primary', customerSeed);
          const customerEmail = this.generateEmail(customerName, 'customer', customerSeed);
          
          customers.push({
            id: this.generateId('cust', customerSeed),
            name: customerName,
            email: customerEmail
          });
        }
        return customers;
      }
    };
  }

}

export const mockDataFactory = new MockDataFactory();
export default MockDataFactory;