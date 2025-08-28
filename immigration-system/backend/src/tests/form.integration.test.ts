import request from 'supertest';
import { DataSource } from 'typeorm';
import app from '../app';
import { Form } from '../models/Form';
import { Case } from '../models/Case';
import { User } from '../models/User';
import { mockDataFactory } from '../services/mockDataFactory';
import { logger } from '../config/logging';

describe('Form Management API Integration Tests', () => {
  let dataSource: DataSource;
  let testUser: User;
  let testCase: Case;
  let authToken: string;
  let testUserData: any;
  let testCaseData: any;
  let testFormData: any;

  beforeAll(async () => {
    // 初始化数据源
    dataSource = (global as any).testDataSource;
    
    // 生成测试数据
    testUserData = mockDataFactory.generateTestUser({ 
      locale: 'en-US', 
      seed: 'form-api-test-seed', 
      role: 'consultant' 
    });
    
    testCaseData = mockDataFactory.generateTestCase({ 
      seed: 'form-api-test-seed',
      customerId: testUserData.customer?.id 
    });
    
    testFormData = mockDataFactory.generateIRCCForm('IMM0008', {
      locale: 'en-CA',
      seed: 'form-api-test-seed',
      validData: true
    });

    logger.info('Generated test data for form API tests', { 
      userId: testUserData.user.id,
      caseId: testCaseData.case.id
    });
  });

  beforeEach(async () => {
    // 清理测试数据
    await dataSource.getRepository(Form).delete({});
    await dataSource.getRepository(Case).delete({});
    await dataSource.getRepository(User).delete({});

    // 创建测试用户
    const userRepo = dataSource.getRepository(User);
    testUser = userRepo.create({
      email: testUserData.user.email,
      password_hash: 'test_hash',
      role: testUserData.user.role as any,
      status: 'active'
    });
    await userRepo.save(testUser);

    // 创建测试案例
    const caseRepo = dataSource.getRepository(Case);
    testCase = caseRepo.create({
      case_number: testCaseData.case.case_number,
      case_type: testCaseData.case.case_type as any,
      status: testCaseData.case.status as any,
      priority: testCaseData.case.priority as any,
      customer_id: testUser.id,
      notes: testCaseData.case.description
    });
    await caseRepo.save(testCase);

    // 生成认证token
    authToken = 'Bearer test-jwt-token';
    
    // Mock JWT验证中间件
    jest.spyOn(require('../middlewares/auth'), 'authenticateToken')
      .mockImplementation((req: any, res: any, next: any) => {
        req.user = { id: testUser.id, email: testUser.email, role: testUser.role };
        next();
      });

    // Mock权限检查中间件
    jest.spyOn(require('../middlewares/permission'), 'requirePermission')
      .mockImplementation(() => (req: any, res: any, next: any) => {
        next();
      });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
  });

  describe('POST /api/v1/forms/generate - 生成新表格', () => {
    it('应能成功生成IMM0008表格', async () => {
      const formData = {
        case_id: testCase.id,
        form_name: 'Generic Application Form for Canada - Test',
        form_type: 'IMM0008',
        form_version: '12-2023',
        priority: 'normal',
        assigned_to: testUser.id
      };

      const response = await request(app)
        .post('/api/v1/forms/generate')
        .set('Authorization', authToken)
        .send(formData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Form generated successfully');
      expect(response.body.data).toHaveProperty('form_id');
      expect(response.body.data.form_name).toBe(formData.form_name);
      expect(response.body.data.form_type).toBe(formData.form_type);
      expect(response.body.data.status).toBe('draft');
      expect(response.body.data.completion_percentage).toBe(0);

      // 验证数据库中的记录
      const formRepo = dataSource.getRepository(Form);
      const savedForm = await formRepo.findOne({
        where: { id: response.body.data.form_id }
      });

      expect(savedForm).toBeTruthy();
      expect(savedForm!.case_id).toBe(testCase.id);
      expect(savedForm!.created_by).toBe(testUser.id);
      expect(savedForm!.assigned_to).toBe(testUser.id);
    });

    it('应能成功生成工作许可申请表格', async () => {
      const formData = {
        case_id: testCase.id,
        form_name: 'Work Permit Application - Test',
        form_type: 'work_permit',
        priority: 'high',
        due_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() // 30天后
      };

      const response = await request(app)
        .post('/api/v1/forms/generate')
        .set('Authorization', authToken)
        .send(formData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.form_type).toBe('work_permit');
      expect(response.body.data.due_date).toBeTruthy();
    });

    it('应拒绝无效的表格类型', async () => {
      const formData = {
        case_id: testCase.id,
        form_name: 'Invalid Form Type Test',
        form_type: 'invalid_form_type',
        priority: 'normal'
      };

      const response = await request(app)
        .post('/api/v1/forms/generate')
        .set('Authorization', authToken)
        .send(formData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.errors).toContain('form_type must be a valid form type');
    });

    it('应拒绝不存在的案例ID', async () => {
      const formData = {
        case_id: 'non-existent-case-id',
        form_name: 'Test Form',
        form_type: 'IMM0008'
      };

      const response = await request(app)
        .post('/api/v1/forms/generate')
        .set('Authorization', authToken)
        .send(formData)
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not found');
    });
  });

  describe('GET /api/v1/forms/:formId - 获取表格数据', () => {
    let testForm: Form;

    beforeEach(async () => {
      // 创建测试表格
      const formRepo = dataSource.getRepository(Form);
      testForm = formRepo.create({
        id: '12345678-1234-1234-1234-123456789012',
        case_id: testCase.id,
        created_by: testUser.id,
        assigned_to: testUser.id,
        form_name: 'Test Form for GET API',
        form_type: 'IMM0008',
        form_version: '12-2023',
        status: 'in_progress',
        priority: 'normal',
        form_data: {
          applicant_name_en: testFormData.applicant_name_en,
          date_of_birth: testFormData.date_of_birth,
          passport_number: testFormData.passport_number
        },
        template_config: { form_type: 'IMM0008', fields: [], sections: [] },
        field_metadata: {},
        validation_status: 'pending',
        validation_errors: [],
        completion_percentage: 60,
        required_fields_filled: 3,
        total_required_fields: 5,
        collaborators: [],
        is_locked: false,
        version: 1,
        is_current_version: true,
        revision_history: [],
        ai_processed: false,
        ai_suggestions: {},
        ai_confidence_score: null
      });
      await formRepo.save(testForm);
    });

    it('应能成功获取表格数据', async () => {
      const response = await request(app)
        .get(`/api/v1/forms/${testForm.id}`)
        .set('Authorization', authToken)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Form retrieved successfully');
      expect(response.body.data.id).toBe(testForm.id);
      expect(response.body.data.form_name).toBe(testForm.form_name);
      expect(response.body.data.form_type).toBe(testForm.form_type);
      expect(response.body.data.status).toBe('in_progress');
      expect(response.body.data.completion_percentage).toBe(60);
      expect(response.body.data.form_data).toHaveProperty('applicant_name_en');
      expect(response.body.data.form_data.applicant_name_en).toBe(testFormData.applicant_name_en);

      // 默认不包含修订历史
      expect(response.body.data).not.toHaveProperty('revision_history');
    });

    it('应能获取包含历史记录的表格数据', async () => {
      const response = await request(app)
        .get(`/api/v1/forms/${testForm.id}?include_history=true`)
        .set('Authorization', authToken)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('revision_history');
      expect(Array.isArray(response.body.data.revision_history)).toBe(true);
    });

    it('应返回404对于不存在的表格', async () => {
      const nonExistentId = '87654321-4321-4321-4321-210987654321';
      
      const response = await request(app)
        .get(`/api/v1/forms/${nonExistentId}`)
        .set('Authorization', authToken)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Form not found');
    });
  });

  describe('PUT /api/v1/forms/:formId - 更新表格数据', () => {
    let testForm: Form;

    beforeEach(async () => {
      const formRepo = dataSource.getRepository(Form);
      testForm = formRepo.create({
        id: '12345678-1234-1234-1234-123456789013',
        case_id: testCase.id,
        created_by: testUser.id,
        assigned_to: testUser.id,
        form_name: 'Test Form for UPDATE API',
        form_type: 'work_permit',
        status: 'in_progress',
        priority: 'normal',
        form_data: {
          applicant_name_en: testFormData.applicant_name_en,
          employer_name: 'Initial Employer Name'
        },
        template_config: { form_type: 'work_permit', fields: [], sections: [] },
        field_metadata: {},
        validation_status: 'pending',
        validation_errors: [],
        completion_percentage: 40,
        required_fields_filled: 2,
        total_required_fields: 5,
        collaborators: [],
        is_locked: false,
        version: 1,
        is_current_version: true,
        revision_history: []
      });
      await formRepo.save(testForm);
    });

    it('应能成功更新表格数据', async () => {
      const updateData = {
        form_data: {
          employer_name: 'Updated Employer Name',
          job_title: 'Software Developer',
          work_location: 'Toronto, ON'
        },
        notes: 'Updated form with new employment details',
        priority: 'high'
      };

      const response = await request(app)
        .put(`/api/v1/forms/${testForm.id}`)
        .set('Authorization', authToken)
        .send(updateData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Form updated successfully');
      expect(response.body.data.form_id).toBe(testForm.id);
      expect(response.body.data.version).toBeGreaterThan(1);

      // 验证数据库中的更新
      const formRepo = dataSource.getRepository(Form);
      const updatedForm = await formRepo.findOne({
        where: { id: testForm.id }
      });

      expect(updatedForm!.form_data.employer_name).toBe('Updated Employer Name');
      expect(updatedForm!.form_data.job_title).toBe('Software Developer');
      expect(updatedForm!.form_data.work_location).toBe('Toronto, ON');
      expect(updatedForm!.notes).toBe('Updated form with new employment details');
      expect(updatedForm!.priority).toBe('high');
      expect(updatedForm!.validation_status).toBe('pending'); // 应重置验证状态
    });

    it('应能更新到期日期', async () => {
      const newDueDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000); // 14天后
      const updateData = {
        due_date: newDueDate.toISOString()
      };

      const response = await request(app)
        .put(`/api/v1/forms/${testForm.id}`)
        .set('Authorization', authToken)
        .send(updateData)
        .expect(200);

      expect(response.body.success).toBe(true);

      const formRepo = dataSource.getRepository(Form);
      const updatedForm = await formRepo.findOne({
        where: { id: testForm.id }
      });

      expect(new Date(updatedForm!.due_date!).toISOString().split('T')[0])
        .toBe(newDueDate.toISOString().split('T')[0]);
    });

    it('应拒绝更新已锁定的表格', async () => {
      // 先锁定表格
      const formRepo = dataSource.getRepository(Form);
      await formRepo.update(testForm.id, {
        is_locked: true,
        locked_by: 'another-user-id',
        locked_at: new Date()
      });

      const updateData = {
        form_data: {
          employer_name: 'Should not be updated'
        }
      };

      const response = await request(app)
        .put(`/api/v1/forms/${testForm.id}`)
        .set('Authorization', authToken)
        .send(updateData)
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('locked');
    });
  });

  describe('POST /api/v1/forms/:formId/validate - 验证表格数据', () => {
    let testForm: Form;

    beforeEach(async () => {
      const formRepo = dataSource.getRepository(Form);
      testForm = formRepo.create({
        id: '12345678-1234-1234-1234-123456789014',
        case_id: testCase.id,
        created_by: testUser.id,
        form_name: 'Test Form for VALIDATE API',
        form_type: 'IMM0008',
        status: 'in_progress',
        form_data: {
          applicant_name_en: testFormData.applicant_name_en,
          date_of_birth: '1990-05-15',
          passport_number: testFormData.passport_number,
          country_of_birth: 'China',
          current_country: 'Canada'
        },
        template_config: { form_type: 'IMM0008', fields: [{ name: 'applicant_name_en', required: true, type: 'text', label: 'Name' }], sections: [] },
        field_metadata: {},
        validation_status: 'pending',
        validation_errors: [],
        completion_percentage: 80,
        required_fields_filled: 4,
        total_required_fields: 5
      });
      await formRepo.save(testForm);
    });

    it('应能成功验证完整的表格', async () => {
      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/validate`)
        .set('Authorization', authToken)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('validation');
      expect(response.body.data.form_id).toBe(testForm.id);
      expect(response.body.data).toHaveProperty('is_valid');
      expect(response.body.data).toHaveProperty('validation_errors');
      expect(response.body.data).toHaveProperty('completion_percentage');
      expect(response.body.data).toHaveProperty('validated_at');

      // 验证数据库中的验证状态更新
      const formRepo = dataSource.getRepository(Form);
      const validatedForm = await formRepo.findOne({
        where: { id: testForm.id }
      });

      expect(validatedForm!.last_validated_at).toBeTruthy();
      expect(validatedForm!.validated_by).toBe(testUser.id);
      expect(['valid', 'invalid', 'warning']).toContain(validatedForm!.validation_status);
    });

    it('应能识别验证错误', async () => {
      // 更新表格数据使其包含无效数据
      const formRepo = dataSource.getRepository(Form);
      await formRepo.update(testForm.id, {
        form_data: {
          applicant_name_en: '', // 必填字段为空
          date_of_birth: 'invalid-date-format',
          passport_number: testFormData.passport_number
        } as any
      });

      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/validate`)
        .set('Authorization', authToken)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.is_valid).toBe(false);
      expect(response.body.data.validation_errors).toHaveLength(2); // 两个错误
      expect(response.body.message).toContain('validation failed');

      // 检查具体的错误信息
      const errors = response.body.data.validation_errors;
      expect(errors.some((e: any) => e.field === 'applicant_name_en' && e.code === 'REQUIRED_FIELD_MISSING')).toBe(true);
      expect(errors.some((e: any) => e.field === 'date_of_birth' && e.code === 'INVALID_FIELD_TYPE')).toBe(true);
    });
  });

  describe('POST /api/v1/forms/:formId/finalize - 最终确定表格', () => {
    let testForm: Form;

    beforeEach(async () => {
      const formRepo = dataSource.getRepository(Form);
      testForm = formRepo.create({
        id: '12345678-1234-1234-1234-123456789015',
        case_id: testCase.id,
        created_by: testUser.id,
        form_name: 'Test Form for FINALIZE API',
        form_type: 'IMM0008',
        status: 'validated',
        form_data: {
          applicant_name_en: testFormData.applicant_name_en,
          date_of_birth: '1990-05-15',
          passport_number: testFormData.passport_number,
          country_of_birth: 'China',
          current_country: 'Canada'
        },
        template_config: { form_type: 'IMM0008', fields: [], sections: [] },
        validation_status: 'valid',
        validation_errors: [],
        completion_percentage: 100,
        required_fields_filled: 5,
        total_required_fields: 5,
        is_locked: false
      });
      await formRepo.save(testForm);
    });

    it('应能成功最终确定已验证的完整表格', async () => {
      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/finalize`)
        .set('Authorization', authToken)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Form finalized successfully');
      expect(response.body.data.form_id).toBe(testForm.id);
      expect(response.body.data.status).toBe('finalized');
      expect(response.body.data.finalized_at).toBeTruthy();
      expect(response.body.data.finalized_by).toBe(testUser.id);
      expect(response.body.data.is_locked).toBe(true);
      expect(response.body.data.locked_at).toBeTruthy();
      expect(response.body.data.locked_by).toBe(testUser.id);

      // 验证数据库中的状态
      const formRepo = dataSource.getRepository(Form);
      const finalizedForm = await formRepo.findOne({
        where: { id: testForm.id }
      });

      expect(finalizedForm!.status).toBe('finalized');
      expect(finalizedForm!.is_locked).toBe(true);
      expect(finalizedForm!.finalized_at).toBeTruthy();
      expect(finalizedForm!.finalized_by).toBe(testUser.id);
    });

    it('应拒绝最终确定未验证的表格', async () => {
      // 更新表格状态为未验证
      const formRepo = dataSource.getRepository(Form);
      await formRepo.update(testForm.id, {
        status: 'in_progress',
        validation_status: 'invalid'
      });

      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/finalize`)
        .set('Authorization', authToken)
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('cannot be finalized');
    });

    it('应拒绝最终确定已经finalized的表格', async () => {
      // 先finalize表格
      const formRepo = dataSource.getRepository(Form);
      await formRepo.update(testForm.id, {
        status: 'finalized',
        finalized_at: new Date(),
        finalized_by: testUser.id
      });

      const response = await request(app)
        .post(`/api/v1/forms/${testForm.id}/finalize`)
        .set('Authorization', authToken)
        .expect(500);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('already finalized');
    });
  });

  describe('GET /api/v1/forms/templates - 获取表格模板列表', () => {
    it('应能成功获取所有表格模板', async () => {
      const response = await request(app)
        .get('/api/v1/forms/templates')
        .set('Authorization', authToken)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Form templates retrieved successfully');
      expect(response.body.data).toHaveProperty('templates');
      expect(response.body.data).toHaveProperty('total_count');
      expect(Array.isArray(response.body.data.templates)).toBe(true);
      expect(response.body.data.templates.length).toBeGreaterThan(0);

      // 验证模板数据结构
      const template = response.body.data.templates[0];
      expect(template).toHaveProperty('form_type');
      expect(template).toHaveProperty('name');
      expect(template).toHaveProperty('description');
      expect(template).toHaveProperty('version');
      expect(template).toHaveProperty('field_count');
      expect(template).toHaveProperty('required_field_count');
      expect(template).toHaveProperty('section_count');
      expect(template).toHaveProperty('estimated_completion_time');
      expect(template).toHaveProperty('difficulty_level');
    });

    it('应能按表格类型过滤模板', async () => {
      const response = await request(app)
        .get('/api/v1/forms/templates?form_type=IMM0008')
        .set('Authorization', authToken)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.templates).toHaveLength(1);
      expect(response.body.data.templates[0].form_type).toBe('IMM0008');
    });

    it('应能处理不存在的表格类型过滤', async () => {
      const response = await request(app)
        .get('/api/v1/forms/templates?form_type=non_existent_type')
        .set('Authorization', authToken)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.templates).toHaveLength(0);
      expect(response.body.data.total_count).toBe(0);
    });
  });

  describe('验证无硬编码数据', () => {
    it('所有测试数据应为动态生成', () => {
      const hardcodedPatterns = [
        '张文案', '李复核', 'John Smith', '约翰·史密斯',
        'A1234567', 'zhang@company.com', 'li@company.com',
        'test@example.com', 'user-1', 'case-001'
      ];

      const testDataString = JSON.stringify({ testUserData, testCaseData, testFormData });
      
      hardcodedPatterns.forEach(pattern => {
        expect(testDataString).not.toContain(pattern);
      });
    });

    it('相同种子应生成相同数据', () => {
      const userData1 = mockDataFactory.generateTestUser({ seed: 'consistency-test', locale: 'en-US' });
      const userData2 = mockDataFactory.generateTestUser({ seed: 'consistency-test', locale: 'en-US' });
      const formData1 = mockDataFactory.generateIRCCForm('IMM0008', { seed: 'consistency-test' });
      const formData2 = mockDataFactory.generateIRCCForm('IMM0008', { seed: 'consistency-test' });

      expect(userData1.user.email).toBe(userData2.user.email);
      expect(formData1.applicant_name_en).toBe(formData2.applicant_name_en);
      expect(formData1.passport_number).toBe(formData2.passport_number);
    });

    it('不同种子应生成不同数据', () => {
      const userData1 = mockDataFactory.generateTestUser({ seed: 'seed-1', locale: 'en-US' });
      const userData2 = mockDataFactory.generateTestUser({ seed: 'seed-2', locale: 'en-US' });
      const formData1 = mockDataFactory.generateIRCCForm('IMM0008', { seed: 'seed-1' });
      const formData2 = mockDataFactory.generateIRCCForm('IMM0008', { seed: 'seed-2' });

      expect(userData1.user.email).not.toBe(userData2.user.email);
      expect(formData1.applicant_name_en).not.toBe(formData2.applicant_name_en);
      expect(formData1.passport_number).not.toBe(formData2.passport_number);
    });
  });

  describe('API端点集成测试覆盖', () => {
    it('所有API端点都应有对应测试', () => {
      const requiredEndpoints = [
        'POST /api/v1/forms/generate',
        'GET /api/v1/forms/:formId',
        'PUT /api/v1/forms/:formId',
        'POST /api/v1/forms/:formId/validate',
        'POST /api/v1/forms/:formId/finalize',
        'GET /api/v1/forms/templates'
      ];

      const testDescription = expect.getState().currentTestName || '';
      const testSuiteContent = (this as any).constructor?.toString() || '';

      requiredEndpoints.forEach(endpoint => {
        const endpointMethod = endpoint.split(' ')[0];
        const endpointPath = endpoint.split(' ')[1];
        
        expect(testSuiteContent).toContain(endpointMethod.toLowerCase());
        expect(testSuiteContent).toContain(endpointPath.replace(/:[^/]+/g, ''));
      });
    });
  });
});