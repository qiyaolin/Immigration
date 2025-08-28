import request from 'supertest';
import { Express } from 'express';
import { AppDataSource } from '../config/database';
import { User } from '../models/User';
import { Case } from '../models/Case';
import { Task } from '../models/Task';
import { CustomerProfile } from '../models/CustomerProfile';

// Mock Express app for testing (this would be imported from your app.ts)
let app: Express;

describe('API Integration Tests', () => {
  let testCustomer: User;
  let testConsultant: User;
  let testProcessor: User;
  let testCase: Case;
  let authToken: string;

  beforeAll(async () => {
    // 初始化测试数据库连接
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }

    // 这里需要导入你的Express应用
    // app = require('../app').app; // 根据实际情况调整

    // 创建测试用户
    const userRepository = AppDataSource.getRepository(User);
    const customerProfileRepository = AppDataSource.getRepository(CustomerProfile);

    // 创建测试客户
    testCustomer = userRepository.create({
      email: 'api.customer@example.com',
      password_hash: 'hashed_password',
      role: 'customer',
      status: 'active'
    });
    testCustomer = await userRepository.save(testCustomer);

    // 创建客户档案
    const customerProfile = customerProfileRepository.create({
      user_id: testCustomer.id,
      first_name: 'API',
      last_name: 'Customer',
      chinese_name: 'API测试客户',
      phone: '+1234567890',
      preferred_language: 'zh-CN'
    });
    await customerProfileRepository.save(customerProfile);

    // 创建测试顾问
    testConsultant = userRepository.create({
      email: 'api.consultant@example.com',
      password_hash: 'hashed_password',
      role: 'consultant',
      status: 'active'
    });
    testConsultant = await userRepository.save(testConsultant);

    // 创建测试处理员
    testProcessor = userRepository.create({
      email: 'api.processor@example.com',
      password_hash: 'hashed_password',
      role: 'document_processor',
      status: 'active'
    });
    testProcessor = await userRepository.save(testProcessor);

    // 模拟获取认证token（这里需要根据实际认证机制实现）
    authToken = 'mock-jwt-token';
  });

  afterAll(async () => {
    // 清理测试数据
    const taskRepository = AppDataSource.getRepository(Task);
    const caseRepository = AppDataSource.getRepository(Case);
    const userRepository = AppDataSource.getRepository(User);
    const customerProfileRepository = AppDataSource.getRepository(CustomerProfile);

    await taskRepository.delete({});
    await caseRepository.delete({});
    await customerProfileRepository.delete({});
    await userRepository.delete({});

    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });

  describe('Authentication API', () => {
    it('should login with valid credentials', async () => {
      // 注意：这里需要根据实际的登录API实现
      const response = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'api.consultant@example.com',
          password: 'test_password'
        })
        .expect(200);

      expect(response.body).toHaveProperty('token');
      expect(response.body).toHaveProperty('user');
      expect(response.body.user.role).toBe('consultant');
    });

    it('should reject login with invalid credentials', async () => {
      await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: 'invalid@example.com',
          password: 'wrong_password'
        })
        .expect(401);
    });

    it('should refresh token successfully', async () => {
      const response = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('token');
    });

    it('should logout successfully', async () => {
      await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);
    });
  });

  describe('Cases API', () => {
    beforeEach(async () => {
      // 创建测试案件
      const caseRepository = AppDataSource.getRepository(Case);
      testCase = caseRepository.create({
        customer_id: testCustomer.id,
        case_type: 'study_permit',
        case_number: 'SP2024000001',
        status: 'consultation',
        assigned_consultant: testConsultant.id,
        priority: 'normal'
      });
      testCase = await caseRepository.save(testCase);
    });

    afterEach(async () => {
      // 清理测试案件
      const taskRepository = AppDataSource.getRepository(Task);
      const caseRepository = AppDataSource.getRepository(Case);
      await taskRepository.delete({ case_id: testCase.id });
      await caseRepository.delete(testCase.id);
    });

    it('should create a new case successfully', async () => {
      const caseData = {
        customer_id: testCustomer.id,
        case_type: 'work_permit',
        assigned_consultant: testConsultant.id,
        priority: 'normal',
        notes: 'API test case'
      };

      const response = await request(app)
        .post('/api/v1/cases')
        .set('Authorization', `Bearer ${authToken}`)
        .send(caseData)
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.case_type).toBe('work_permit');
      expect(response.body.status).toBe('consultation');
      expect(response.body.case_number).toMatch(/^WP\d{10}$/);
      expect(response.body.notes).toBe('API test case');

      // 清理创建的案件
      const caseRepository = AppDataSource.getRepository(Case);
      await caseRepository.delete(response.body.id);
    });

    it('should get cases list with pagination', async () => {
      const response = await request(app)
        .get('/api/v1/cases?page=1&limit=10')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('cases');
      expect(response.body).toHaveProperty('total');
      expect(response.body).toHaveProperty('page');
      expect(response.body).toHaveProperty('limit');
      expect(Array.isArray(response.body.cases)).toBe(true);
    });

    it('should get cases with filters', async () => {
      const response = await request(app)
        .get('/api/v1/cases?status=consultation&case_type=study_permit')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.cases.every((c: any) => 
        c.status === 'consultation' && c.case_type === 'study_permit'
      )).toBe(true);
    });

    it('should get case by ID with relations', async () => {
      const response = await request(app)
        .get(`/api/v1/cases/${testCase.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.id).toBe(testCase.id);
      expect(response.body).toHaveProperty('customer');
      expect(response.body).toHaveProperty('consultant');
      expect(response.body.customer.email).toBe(testCustomer.email);
    });

    it('should update case information', async () => {
      const updateData = {
        assigned_processor: testProcessor.id,
        priority: 'high',
        notes: 'Updated via API'
      };

      const response = await request(app)
        .put(`/api/v1/cases/${testCase.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body.assigned_processor).toBe(testProcessor.id);
      expect(response.body.priority).toBe('high');
      expect(response.body.notes).toBe('Updated via API');
    });

    it('should update case status', async () => {
      const statusUpdate = {
        status: 'document_preparation',
        reason: 'Ready for document collection'
      };

      const response = await request(app)
        .put(`/api/v1/cases/${testCase.id}/status`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(statusUpdate)
        .expect(200);

      expect(response.body.status).toBe('document_preparation');
    });

    it('should get case timeline', async () => {
      // 先更新一下状态创建历史记录
      await request(app)
        .put(`/api/v1/cases/${testCase.id}/status`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ status: 'document_preparation', reason: 'Test timeline' });

      const response = await request(app)
        .get(`/api/v1/cases/${testCase.id}/timeline`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
    });

    it('should delete case in consultation status', async () => {
      const caseRepository = AppDataSource.getRepository(Case);
      const deletableCase = caseRepository.create({
        customer_id: testCustomer.id,
        case_type: 'citizenship',
        case_number: 'CT2024000001',
        status: 'consultation',
        priority: 'normal'
      });
      const savedCase = await caseRepository.save(deletableCase);

      await request(app)
        .delete(`/api/v1/cases/${savedCase.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      // 验证案件已被删除
      const deletedCase = await caseRepository.findOne({ where: { id: savedCase.id } });
      expect(deletedCase).toBeNull();
    });

    it('should prevent deleting case not in consultation status', async () => {
      // 先更新状态
      await request(app)
        .put(`/api/v1/cases/${testCase.id}/status`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ status: 'document_preparation' });

      // 尝试删除（应该失败）
      await request(app)
        .delete(`/api/v1/cases/${testCase.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);
    });

    it('should return 404 for non-existent case', async () => {
      await request(app)
        .get('/api/v1/cases/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);
    });

    it('should validate case data on creation', async () => {
      const invalidCaseData = {
        customer_id: 'invalid-uuid',
        case_type: 'invalid_type',
        priority: 'invalid_priority'
      };

      await request(app)
        .post('/api/v1/cases')
        .set('Authorization', `Bearer ${authToken}`)
        .send(invalidCaseData)
        .expect(400);
    });
  });

  describe('Tasks API', () => {
    let testTask: Task;

    beforeEach(async () => {
      // 创建测试案件
      const caseRepository = AppDataSource.getRepository(Case);
      testCase = caseRepository.create({
        customer_id: testCustomer.id,
        case_type: 'work_permit',
        case_number: 'WP2024000001',
        status: 'consultation',
        assigned_consultant: testConsultant.id,
        priority: 'normal'
      });
      testCase = await caseRepository.save(testCase);

      // 创建测试任务
      const taskRepository = AppDataSource.getRepository(Task);
      testTask = taskRepository.create({
        case_id: testCase.id,
        task_type: 'consultation',
        title: 'API Test Task',
        status: 'pending',
        priority: 'normal',
        assigned_to: testConsultant.id,
        assigned_by: testConsultant.id,
        estimated_hours: 3
      });
      testTask = await taskRepository.save(testTask);
    });

    afterEach(async () => {
      // 清理测试数据
      const taskRepository = AppDataSource.getRepository(Task);
      const caseRepository = AppDataSource.getRepository(Case);
      await taskRepository.delete({ case_id: testCase.id });
      await caseRepository.delete(testCase.id);
    });

    it('should create a new task successfully', async () => {
      const taskData = {
        case_id: testCase.id,
        task_type: 'document_review',
        title: 'Document Review Task',
        description: 'Review client documents',
        assigned_to: testProcessor.id,
        priority: 'high',
        estimated_hours: 2
      };

      const response = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${authToken}`)
        .send(taskData)
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.case_id).toBe(testCase.id);
      expect(response.body.task_type).toBe('document_review');
      expect(response.body.title).toBe('Document Review Task');
      expect(response.body.status).toBe('pending');
      expect(response.body.assigned_to).toBe(testProcessor.id);

      // 清理创建的任务
      const taskRepository = AppDataSource.getRepository(Task);
      await taskRepository.delete(response.body.id);
    });

    it('should get tasks list with filters', async () => {
      const response = await request(app)
        .get('/api/v1/tasks?status=pending&task_type=consultation')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      response.body.forEach((task: any) => {
        expect(task.status).toBe('pending');
        expect(task.task_type).toBe('consultation');
      });
    });

    it('should update task information', async () => {
      const updateData = {
        title: 'Updated Task Title',
        priority: 'urgent',
        estimated_hours: 4
      };

      const response = await request(app)
        .put(`/api/v1/tasks/${testTask.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body.title).toBe('Updated Task Title');
      expect(response.body.priority).toBe('urgent');
      expect(response.body.estimated_hours).toBe(4);
    });

    it('should assign task to user', async () => {
      const assignmentData = {
        assigned_to: testProcessor.id
      };

      const response = await request(app)
        .put(`/api/v1/tasks/${testTask.id}/assign`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(assignmentData)
        .expect(200);

      expect(response.body.assigned_to).toBe(testProcessor.id);
    });

    it('should complete task with details', async () => {
      const completionData = {
        completion_notes: 'Task completed successfully',
        actual_hours: 2.5
      };

      const response = await request(app)
        .put(`/api/v1/tasks/${testTask.id}/complete`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(completionData)
        .expect(200);

      expect(response.body.status).toBe('completed');
      expect(response.body.completion_notes).toBe('Task completed successfully');
      expect(response.body.actual_hours).toBe(2.5);
      expect(response.body.completed_at).toBeDefined();
    });

    it('should get my tasks for authenticated user', async () => {
      const response = await request(app)
        .get('/api/v1/tasks/my')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      // 这里需要根据认证用户的身份来验证返回的任务
    });

    it('should get user workload', async () => {
      const response = await request(app)
        .get(`/api/v1/tasks/workload/${testConsultant.id}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('active_tasks');
      expect(response.body).toHaveProperty('overdue_tasks');
      expect(response.body).toHaveProperty('total_estimated_hours');
      expect(response.body).toHaveProperty('completed_tasks_this_month');
    });

    it('should prevent invalid task assignment', async () => {
      const invalidAssignment = {
        assigned_to: testCustomer.id // 客户不能被分配任务
      };

      await request(app)
        .put(`/api/v1/tasks/${testTask.id}/assign`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(invalidAssignment)
        .expect(400);
    });

    it('should return 404 for non-existent task', async () => {
      await request(app)
        .get('/api/v1/tasks/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);
    });
  });

  describe('Error Handling and Validation', () => {
    it('should handle unauthorized access', async () => {
      await request(app)
        .get('/api/v1/cases')
        .expect(401);
    });

    it('should handle invalid authorization token', async () => {
      await request(app)
        .get('/api/v1/cases')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);
    });

    it('should validate required fields', async () => {
      const incompleteCaseData = {
        case_type: 'study_permit'
        // missing customer_id
      };

      await request(app)
        .post('/api/v1/cases')
        .set('Authorization', `Bearer ${authToken}`)
        .send(incompleteCaseData)
        .expect(400);
    });

    it('should handle database connection errors gracefully', async () => {
      // 这里可能需要模拟数据库连接错误
      // 具体实现取决于你的错误处理机制
    });

    it('should return proper error format', async () => {
      const response = await request(app)
        .get('/api/v1/cases/invalid-uuid')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);

      expect(response.body).toHaveProperty('error');
      expect(response.body).toHaveProperty('message');
    });
  });

  describe('Rate Limiting', () => {
    it('should enforce rate limits', async () => {
      // 发送多个快速请求测试限流
      const requests = Array.from({ length: 100 }, () =>
        request(app)
          .get('/api/v1/cases')
          .set('Authorization', `Bearer ${authToken}`)
      );

      const responses = await Promise.allSettled(requests);
      const rateLimitedResponses = responses.filter(
        result => result.status === 'fulfilled' && 
        (result.value as any).status === 429
      );

      // 应该有一些请求被限流
      expect(rateLimitedResponses.length).toBeGreaterThan(0);
    });
  });

  describe('Security Headers', () => {
    it('should include security headers in responses', async () => {
      const response = await request(app)
        .get('/api/v1/cases')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.headers).toHaveProperty('x-content-type-options');
      expect(response.headers).toHaveProperty('x-frame-options');
      expect(response.headers).toHaveProperty('x-xss-protection');
    });
  });

  describe('CORS', () => {
    it('should handle CORS preflight requests', async () => {
      const response = await request(app)
        .options('/api/v1/cases')
        .set('Origin', 'http://localhost:3000')
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'Content-Type,Authorization');

      expect(response.headers).toHaveProperty('access-control-allow-origin');
      expect(response.headers).toHaveProperty('access-control-allow-methods');
    });
  });
});