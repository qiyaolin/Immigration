/**
 * 集成测试开发 - API端到端测试
 * 完整的API端点覆盖测试，包括数据库事务和外部服务集成
 */

import request from 'supertest';
import { Express } from 'express';
import { AppDataSource } from '../config/database';
import { User } from '../models/User';
import { Case } from '../models/Case';
import { Task } from '../models/Task';
import { CustomerProfile } from '../models/CustomerProfile';
import { Document } from '../models/Document';
import { ReviewTask } from '../models/ReviewTask';
import { AuditLog } from '../models/AuditLog';
import { mockDataFactory } from '../services/mockDataFactory';
import app from '../app';

describe('API Integration Tests - Comprehensive End-to-End Coverage', () => {
  let testData: {
    customer: User;
    consultant: User;
    processor: User;
    manager: User;
    admin: User;
    customerProfile: CustomerProfile;
    authTokens: {
      customer: string;
      consultant: string;
      processor: string;
      manager: string;
      admin: string;
    };
    testCase: Case;
    testTask: Task;
  };

  beforeAll(async () => {
    // 确保数据库连接
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }

    // 生成动态测试数据
    const userRepository = AppDataSource.getRepository(User);
    const customerProfileRepository = AppDataSource.getRepository(CustomerProfile);
    
    // 使用动态Mock数据工厂生成测试用户
    const customerData = mockDataFactory.generateTestUser({
      locale: 'zh-CN',
      seed: 'integration-test-customer',
      role: 'customer'
    });
    
    const consultantData = mockDataFactory.generateTestUser({
      locale: 'en-US', 
      seed: 'integration-test-consultant',
      role: 'consultant'
    });
    
    const processorData = mockDataFactory.generateTestUser({
      locale: 'zh-CN',
      seed: 'integration-test-processor', 
      role: 'document_processor'
    });
    
    const managerData = mockDataFactory.generateTestUser({
      locale: 'en-US',
      seed: 'integration-test-manager',
      role: 'manager'
    });
    
    const adminData = mockDataFactory.generateTestUser({
      locale: 'zh-CN',
      seed: 'integration-test-admin',
      role: 'admin'
    });

    // 验证Mock数据无硬编码
    expect(mockDataFactory.validateNoHardcodedData(customerData)).toBe(true);
    expect(mockDataFactory.validateNoHardcodedData(consultantData)).toBe(true);
    expect(mockDataFactory.validateNoHardcodedData(processorData)).toBe(true);

    // 创建测试用户
    testData = {
      customer: await userRepository.save(userRepository.create({
        email: customerData.user.email,
        role: customerData.user.role as 'customer',
        status: (customerData.user.status || 'active') as 'active',
        password_hash: await require('bcryptjs').hash(customerData.user.password, 10)
      })),
      consultant: await userRepository.save(userRepository.create({
        email: consultantData.user.email,
        role: consultantData.user.role as 'consultant',
        status: (consultantData.user.status || 'active') as 'active',
        password_hash: await require('bcryptjs').hash(consultantData.user.password, 10)
      })),
      processor: await userRepository.save(userRepository.create({
        email: processorData.user.email,
        role: processorData.user.role as 'document_processor',
        status: (processorData.user.status || 'active') as 'active',
        password_hash: await require('bcryptjs').hash(processorData.user.password, 10)
      })),
      manager: await userRepository.save(userRepository.create({
        email: managerData.user.email,
        role: managerData.user.role as 'manager',
        status: (managerData.user.status || 'active') as 'active',
        password_hash: await require('bcryptjs').hash(managerData.user.password, 10)
      })),
      admin: await userRepository.save(userRepository.create({
        email: adminData.user.email,
        role: adminData.user.role as 'admin',
        status: (adminData.user.status || 'active') as 'active',
        password_hash: await require('bcryptjs').hash(adminData.user.password, 10)
      })),
      customerProfile: null as any,
      authTokens: {
        customer: '',
        consultant: '',
        processor: '',
        manager: '',
        admin: ''
      },
      testCase: null as any,
      testTask: null as any
    };

    // 创建客户档案
    if (customerData.profile) {
      testData.customerProfile = await customerProfileRepository.save(
        customerProfileRepository.create({
          user_id: testData.customer.id,
          ...customerData.profile
        })
      );
    }

    // 获取认证令牌
    const authPromises = [
      { role: 'customer', user: testData.customer },
      { role: 'consultant', user: testData.consultant },
      { role: 'processor', user: testData.processor },
      { role: 'manager', user: testData.manager },
      { role: 'admin', user: testData.admin }
    ].map(async ({ role, user }) => {
      const userData = role === 'customer' ? customerData : 
                     role === 'consultant' ? consultantData :
                     role === 'processor' ? processorData :
                     role === 'manager' ? managerData : adminData;
      
      const loginResponse = await request(app)
        .post('/api/auth/login')
        .send({
          email: user.email,
          password: userData.user.password
        });
      
      return { role, token: loginResponse.body.token };
    });

    const authResults = await Promise.all(authPromises);
    authResults.forEach(({ role, token }) => {
      testData.authTokens[role as keyof typeof testData.authTokens] = token;
    });
  });

  afterAll(async () => {
    // 清理测试数据
    const repositories = {
      task: AppDataSource.getRepository(Task),
      reviewTask: AppDataSource.getRepository(ReviewTask),
      auditLog: AppDataSource.getRepository(AuditLog),
      document: AppDataSource.getRepository(Document),
      case: AppDataSource.getRepository(Case),
      customerProfile: AppDataSource.getRepository(CustomerProfile),
      user: AppDataSource.getRepository(User)
    };

    // 按依赖关系顺序清理
    for (const [name, repository] of Object.entries(repositories)) {
      try {
        await repository.clear();
      } catch (error) {
        console.warn(`Failed to clear ${name} repository:`, error);
      }
    }

    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });

  /**
   * 认证系统API集成测试
   */
  describe('Authentication API Integration', () => {
    it('should authenticate all user roles successfully', async () => {
      const roles = ['customer', 'consultant', 'processor', 'manager', 'admin'];
      
      for (const role of roles) {
        const token = testData.authTokens[role as keyof typeof testData.authTokens];
        expect(token).toBeDefined();
        
        // 验证令牌有效性
        const validationResponse = await request(app)
          .get('/api/auth/validate')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
          
        expect(validationResponse.body.user.role).toBe(role);
      }
    });

    it('should handle token refresh workflow', async () => {
      const refreshResponse = await request(app)
        .post('/api/auth/refresh')
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .expect(200);

      expect(refreshResponse.body).toHaveProperty('token');
      expect(refreshResponse.body.token).not.toBe(testData.authTokens.consultant);
    });

    it('should enforce role-based access control', async () => {
      // 客户尝试访问管理功能应被拒绝
      await request(app)
        .get('/api/users')
        .set('Authorization', `Bearer ${testData.authTokens.customer}`)
        .expect(403);

      // 管理员应能访问用户管理
      await request(app)
        .get('/api/users')
        .set('Authorization', `Bearer ${testData.authTokens.admin}`)
        .expect(200);
    });
  });

  /**
   * 案件管理API集成测试
   */
  describe('Case Management API Integration', () => {
    beforeEach(async () => {
      const caseRepository = AppDataSource.getRepository(Case);
      const caseData = mockDataFactory.generateTestCase({
        seed: 'integration-test-case',
        customerId: testData.customer.id,
        consultantId: testData.consultant.id
      });

      testData.testCase = await caseRepository.save(caseRepository.create({
        ...caseData.case,
        customer_id: testData.customer.id,
        assigned_consultant: testData.consultant.id
      }));
    });

    afterEach(async () => {
      if (testData.testCase) {
        const taskRepository = AppDataSource.getRepository(Task);
        const caseRepository = AppDataSource.getRepository(Case);
        await taskRepository.delete({ case_id: testData.testCase.id });
        await caseRepository.delete(testData.testCase.id);
      }
    });

    it('should complete full case lifecycle workflow', async () => {
      // 1. 创建案件
      const newCaseData = mockDataFactory.generateTestCase({
        seed: 'lifecycle-test',
        customerId: testData.customer.id,
        consultantId: testData.consultant.id
      });

      const createResponse = await request(app)
        .post('/api/v1/cases')
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .send({
          ...newCaseData.case,
          customer_id: testData.customer.id,
          assigned_consultant: testData.consultant.id
        })
        .expect(201);

      const caseId = createResponse.body.id;

      // 2. 分配处理员
      await request(app)
        .put(`/api/v1/cases/${caseId}`)
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .send({ assigned_processor: testData.processor.id })
        .expect(200);

      // 3. 状态流转
      const statusFlow = ['document_preparation', 'submitted', 'processing'];
      for (const status of statusFlow) {
        await request(app)
          .put(`/api/v1/cases/${caseId}/status`)
          .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
          .send({ status, reason: `Moving to ${status} phase` })
          .expect(200);
      }

      // 4. 获取案件时间线
      const timelineResponse = await request(app)
        .get(`/api/v1/cases/${caseId}/timeline`)
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .expect(200);

      expect(Array.isArray(timelineResponse.body)).toBe(true);
      expect(timelineResponse.body.length).toBeGreaterThan(0);

      // 清理测试案件
      await AppDataSource.getRepository(Case).delete(caseId);
    });

    it('should enforce case ownership and access control', async () => {
      // 其他客户不能访问此案件
      await request(app)
        .get(`/api/v1/cases/${testData.testCase.id}`)
        .set('Authorization', `Bearer ${testData.authTokens.customer}`)
        .expect(403);

      // 分配的顾问可以访问
      await request(app)
        .get(`/api/v1/cases/${testData.testCase.id}`)
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .expect(200);
    });
  });

  /**
   * 任务管理API集成测试
   */
  describe('Task Management API Integration', () => {
    beforeEach(async () => {
      // 创建测试案件和任务
      const caseRepository = AppDataSource.getRepository(Case);
      const taskRepository = AppDataSource.getRepository(Task);

      const caseData = mockDataFactory.generateTestCase({
        seed: 'task-test-case',
        customerId: testData.customer.id,
        consultantId: testData.consultant.id
      });

      testData.testCase = await caseRepository.save(caseRepository.create({
        ...caseData.case,
        customer_id: testData.customer.id,
        assigned_consultant: testData.consultant.id
      }));

      const taskData = mockDataFactory.generateTestTask({
        seed: 'task-test',
        caseId: testData.testCase.id,
        assigneeId: testData.consultant.id,
        assignerId: testData.manager.id
      });

      testData.testTask = await taskRepository.save(taskRepository.create({
        ...taskData.task,
        case_id: testData.testCase.id,
        assigned_to: testData.consultant.id,
        assigned_by: testData.manager.id,
        status: 'pending'
      }));
    });

    it('should complete task workflow with status transitions', async () => {
      const taskId = testData.testTask.id;

      // 1. 开始任务
      await request(app)
        .put(`/api/v1/tasks/${taskId}/start`)
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .expect(200);

      // 2. 更新进度
      await request(app)
        .put(`/api/v1/tasks/${taskId}`)
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .send({ 
          progress_percentage: 50,
          notes: 'Task is halfway complete with good progress'
        })
        .expect(200);

      // 3. 完成任务
      const completionData = {
        completion_notes: 'Task completed successfully with all requirements met and documentation verified',
        actual_hours: 3.5
      };

      const completeResponse = await request(app)
        .put(`/api/v1/tasks/${taskId}/complete`)
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .send(completionData)
        .expect(200);

      expect(completeResponse.body.status).toBe('completed');
      expect(completeResponse.body.actual_hours).toBe(3.5);
      expect(completeResponse.body.completed_at).toBeDefined();
    });

    it('should handle task assignment and reassignment', async () => {
      const taskId = testData.testTask.id;

      // 重新分配任务给处理员
      const reassignResponse = await request(app)
        .put(`/api/v1/tasks/${taskId}/assign`)
        .set('Authorization', `Bearer ${testData.authTokens.manager}`)
        .send({ assigned_to: testData.processor.id })
        .expect(200);

      expect(reassignResponse.body.assigned_to).toBe(testData.processor.id);

      // 验证工作量统计更新
      const workloadResponse = await request(app)
        .get(`/api/v1/tasks/workload/${testData.processor.id}`)
        .set('Authorization', `Bearer ${testData.authTokens.manager}`)
        .expect(200);

      expect(workloadResponse.body.active_tasks).toBeGreaterThan(0);
    });
  });

  /**
   * 文档管理API集成测试
   */
  describe('Document Management API Integration', () => {
    let testDocument: Document;

    beforeEach(async () => {
      const documentRepository = AppDataSource.getRepository(Document);
      
      // 创建测试案件
      const caseRepository = AppDataSource.getRepository(Case);
      const caseData = mockDataFactory.generateTestCase({
        seed: 'document-test-case',
        customerId: testData.customer.id,
        consultantId: testData.consultant.id
      });

      testData.testCase = await caseRepository.save(caseRepository.create({
        ...caseData.case,
        customer_id: testData.customer.id,
        assigned_consultant: testData.consultant.id
      }));

      // 创建测试文档
      testDocument = await documentRepository.save(documentRepository.create({
        case_id: testData.testCase.id,
        uploaded_by: testData.customer.id,
        original_filename: 'test-passport-scan.pdf',
        file_path: '/uploads/test-documents/passport.pdf',
        file_size: 2048576,
        mime_type: 'application/pdf',
        document_type: 'passport',
        status: 'uploaded'
      }));
    });

    afterEach(async () => {
      const documentRepository = AppDataSource.getRepository(Document);
      const caseRepository = AppDataSource.getRepository(Case);
      
      if (testDocument) await documentRepository.delete(testDocument.id);
      if (testData.testCase) await caseRepository.delete(testData.testCase.id);
    });

    it('should handle document upload and processing workflow', async () => {
      // 模拟文档上传
      const uploadResponse = await request(app)
        .post('/api/v1/documents/upload')
        .set('Authorization', `Bearer ${testData.authTokens.customer}`)
        .field('case_id', testData.testCase.id)
        .field('document_type', 'identity_verification')
        .field('description', 'Identity verification document for application processing and review')
        .expect(201);

      const documentId = uploadResponse.body.id;

      // 文档审核
      await request(app)
        .put(`/api/v1/documents/${documentId}/review`)
        .set('Authorization', `Bearer ${testData.authTokens.processor}`)
        .send({
          status: 'approved',
          review_notes: 'Document meets all requirements and verification standards'
        })
        .expect(200);

      // 获取文档历史
      const historyResponse = await request(app)
        .get(`/api/v1/documents/${documentId}/history`)
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .expect(200);

      expect(Array.isArray(historyResponse.body)).toBe(true);

      // 清理上传的文档
      await AppDataSource.getRepository(Document).delete(documentId);
    });

    it('should enforce document access permissions', async () => {
      // 其他客户不能访问此文档
      const otherCustomerData = mockDataFactory.generateTestUser({
        seed: 'other-customer',
        role: 'customer'
      });
      
      const userRepository = AppDataSource.getRepository(User);
      const otherCustomer = await userRepository.save(userRepository.create({
        ...otherCustomerData.user,
        password_hash: await require('bcryptjs').hash(otherCustomerData.user.password, 10)
      }));

      const loginResponse = await request(app)
        .post('/api/auth/login')
        .send({
          email: otherCustomer.email,
          password: otherCustomerData.user.password
        });

      await request(app)
        .get(`/api/v1/documents/${testDocument.id}`)
        .set('Authorization', `Bearer ${loginResponse.body.token}`)
        .expect(403);

      // 清理测试用户
      await userRepository.delete(otherCustomer.id);
    });
  });

  /**
   * 审核系统API集成测试
   */
  describe('Review System API Integration', () => {
    let testReviewTask: ReviewTask;

    beforeEach(async () => {
      const reviewTaskRepository = AppDataSource.getRepository(ReviewTask);
      
      // 创建审核任务
      testReviewTask = await reviewTaskRepository.save(reviewTaskRepository.create({
        case_id: testData.testCase?.id || '',
        document_id: null,
        assigned_to: testData.consultant.id,
        review_type: 'document_review',
        priority: 'normal',
        status: 'pending',
        created_by: testData.manager.id
      }));
    });

    afterEach(async () => {
      if (testReviewTask) {
        await AppDataSource.getRepository(ReviewTask).delete(testReviewTask.id);
      }
    });

    it('should complete collaborative review workflow', async () => {
      // 开始审核
      await request(app)
        .put(`/api/v1/review/${testReviewTask.id}/start`)
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .expect(200);

      // 添加审核意见
      await request(app)
        .post(`/api/v1/review/${testReviewTask.id}/comments`)
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .send({
          comment: 'Document review completed with detailed analysis of all requirements and compliance verification',
          status: 'approved'
        })
        .expect(201);

      // 完成审核
      const completeResponse = await request(app)
        .put(`/api/v1/review/${testReviewTask.id}/complete`)
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .send({
          final_decision: 'approved',
          summary: 'Comprehensive review completed with all criteria met and documentation verified'
        })
        .expect(200);

      expect(completeResponse.body.status).toBe('completed');
    });

    it('should track review statistics and metrics', async () => {
      const statsResponse = await request(app)
        .get('/api/v1/review-status/statistics')
        .set('Authorization', `Bearer ${testData.authTokens.manager}`)
        .expect(200);

      expect(statsResponse.body).toHaveProperty('total_reviews');
      expect(statsResponse.body).toHaveProperty('pending_reviews');
      expect(statsResponse.body).toHaveProperty('completed_reviews');
      expect(statsResponse.body).toHaveProperty('average_review_time');
    });
  });

  /**
   * 审计系统API集成测试
   */
  describe('Audit System API Integration', () => {
    it('should log all critical operations', async () => {
      // 执行需要审计的操作
      await request(app)
        .put(`/api/v1/cases/${testData.testCase.id}/status`)
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .send({ 
          status: 'submitted', 
          reason: 'Case ready for government submission with all documentation verified' 
        })
        .expect(200);

      // 验证审计日志
      const auditResponse = await request(app)
        .get('/api/v1/audit/logs')
        .set('Authorization', `Bearer ${testData.authTokens.admin}`)
        .query({
          entity_type: 'case',
          entity_id: testData.testCase.id
        })
        .expect(200);

      expect(Array.isArray(auditResponse.body)).toBe(true);
      expect(auditResponse.body.length).toBeGreaterThan(0);
      
      const statusChangeLog = auditResponse.body.find((log: any) => 
        log.action === 'UPDATE' && log.changes?.status
      );
      expect(statusChangeLog).toBeDefined();
    });

    it('should provide audit trail for user actions', async () => {
      const auditResponse = await request(app)
        .get('/api/v1/audit/user-actions')
        .set('Authorization', `Bearer ${testData.authTokens.admin}`)
        .query({ user_id: testData.consultant.id })
        .expect(200);

      expect(auditResponse.body).toHaveProperty('actions');
      expect(Array.isArray(auditResponse.body.actions)).toBe(true);
    });
  });

  /**
   * AI服务API集成测试
   */
  describe('AI Services API Integration', () => {
    it('should analyze document content with AI services', async () => {
      const analysisRequest = {
        case_id: testData.testCase.id,
        analysis_type: 'document_completeness',
        options: {
          include_recommendations: true,
          detail_level: 'comprehensive'
        }
      };

      const analysisResponse = await request(app)
        .post('/api/v1/ai/analyze')
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .send(analysisRequest)
        .expect(200);

      expect(analysisResponse.body).toHaveProperty('analysis_id');
      expect(analysisResponse.body).toHaveProperty('status');
    });

    it('should generate form assistance with AI', async () => {
      const assistanceRequest = {
        form_type: 'IMM1294',
        user_input: 'Help me complete the study permit application with all required documentation',
        context: {
          case_id: testData.testCase.id,
          user_profile: 'international_student'
        }
      };

      const assistanceResponse = await request(app)
        .post('/api/v1/ai/form-assistance')
        .set('Authorization', `Bearer ${testData.authTokens.customer}`)
        .send(assistanceRequest)
        .expect(200);

      expect(assistanceResponse.body).toHaveProperty('suggestions');
      expect(Array.isArray(assistanceResponse.body.suggestions)).toBe(true);
    });
  });

  /**
   * 协作功能API集成测试
   */
  describe('Collaboration API Integration', () => {
    it('should handle real-time collaboration features', async () => {
      // 获取协作统计
      const statsResponse = await request(app)
        .get('/api/v1/collaboration/statistics')
        .set('Authorization', `Bearer ${testData.authTokens.manager}`)
        .expect(200);

      expect(statsResponse.body).toHaveProperty('active_sessions');
      expect(statsResponse.body).toHaveProperty('total_annotations');
    });

    it('should manage annotation workflow', async () => {
      const annotationData = {
        case_id: testData.testCase.id,
        content: 'Important review note requiring immediate attention and follow-up action',
        annotation_type: 'review_note',
        x_position: 100,
        y_position: 200,
        page_number: 1
      };

      const createResponse = await request(app)
        .post('/api/v1/annotations')
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .send(annotationData)
        .expect(201);

      const annotationId = createResponse.body.id;

      // 回复注释
      await request(app)
        .post(`/api/v1/annotations/${annotationId}/reply`)
        .set('Authorization', `Bearer ${testData.authTokens.processor}`)
        .send({
          content: 'Reviewed the note and implemented necessary changes according to requirements'
        })
        .expect(201);

      // 解决注释
      await request(app)
        .put(`/api/v1/annotations/${annotationId}/resolve`)
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .expect(200);

      // 清理注释
      await AppDataSource.getRepository('Annotation').delete(annotationId);
    });
  });

  /**
   * 表单工作流API集成测试
   */
  describe('Form Workflow API Integration', () => {
    it('should validate complete form submission workflow', async () => {
      const formData = mockDataFactory.generateIRCCForm('IMM1294', {
        locale: 'zh-CN',
        validData: true,
        seed: 'form-workflow-test'
      });

      // 验证表单数据
      const validationResponse = await request(app)
        .post('/api/v1/forms/validate')
        .set('Authorization', `Bearer ${testData.authTokens.customer}`)
        .send({
          form_type: 'IMM1294',
          form_data: formData
        })
        .expect(200);

      expect(validationResponse.body.isValid).toBe(true);

      // 保存表单草稿
      const draftResponse = await request(app)
        .post('/api/v1/forms/draft')
        .set('Authorization', `Bearer ${testData.authTokens.customer}`)
        .send({
          case_id: testData.testCase.id,
          form_type: 'IMM1294',
          form_data: formData
        })
        .expect(201);

      const draftId = draftResponse.body.id;

      // 提交最终表单
      await request(app)
        .post('/api/v1/forms/submit')
        .set('Authorization', `Bearer ${testData.authTokens.customer}`)
        .send({ draft_id: draftId })
        .expect(200);
    });
  });

  /**
   * 用户管理API集成测试
   */
  describe('User Management API Integration', () => {
    it('should manage user profiles and permissions', async () => {
      // 获取用户列表（仅管理员）
      const usersResponse = await request(app)
        .get('/api/users')
        .set('Authorization', `Bearer ${testData.authTokens.admin}`)
        .expect(200);

      expect(Array.isArray(usersResponse.body)).toBe(true);
      expect(usersResponse.body.length).toBeGreaterThan(0);

      // 更新用户状态
      await request(app)
        .put(`/api/users/${testData.customer.id}/status`)
        .set('Authorization', `Bearer ${testData.authTokens.admin}`)
        .send({ status: 'suspended' })
        .expect(200);

      // 验证状态更新
      const userResponse = await request(app)
        .get(`/api/users/${testData.customer.id}`)
        .set('Authorization', `Bearer ${testData.authTokens.admin}`)
        .expect(200);

      expect(userResponse.body.status).toBe('suspended');
    });

    it('should handle customer profile management', async () => {
      const profileUpdateData = {
        phone: '+1 (647) 555-0199',
        preferred_language: 'en',
        emergency_contact_name: 'Emergency Contact Person with Valid Information',
        emergency_contact_phone: '+1 (647) 555-0198'
      };

      await request(app)
        .put(`/api/customers/${testData.customer.id}/profile`)
        .set('Authorization', `Bearer ${testData.authTokens.customer}`)
        .send(profileUpdateData)
        .expect(200);
    });
  });

  /**
   * 错误处理和边界条件测试
   */
  describe('Error Handling and Edge Cases', () => {
    it('should handle database transaction failures gracefully', async () => {
      // 模拟会导致数据库约束违反的操作
      const invalidCaseData = {
        customer_id: 'invalid-uuid-format',
        case_type: 'invalid_type',
        priority: 'invalid_priority'
      };

      const response = await request(app)
        .post('/api/v1/cases')
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .send(invalidCaseData)
        .expect(400);

      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('validation');
    });

    it('should handle concurrent operations safely', async () => {
      // 并发更新同一案件状态
      const concurrentUpdates = Array.from({ length: 5 }, (_, index) => 
        request(app)
          .put(`/api/v1/cases/${testData.testCase.id}`)
          .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
          .send({ 
            notes: `Concurrent update ${index + 1} with detailed information and context`
          })
      );

      const results = await Promise.allSettled(concurrentUpdates);
      
      // 至少应有一些更新成功
      const successful = results.filter(result => 
        result.status === 'fulfilled' && 
        (result.value as any).status === 200
      );
      
      expect(successful.length).toBeGreaterThan(0);
    });

    it('should validate request rate limiting', async () => {
      // 快速发送多个请求测试限流
      const rapidRequests = Array.from({ length: 50 }, () =>
        request(app)
          .get('/api/v1/cases')
          .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
      );

      const responses = await Promise.allSettled(rapidRequests);
      const rateLimited = responses.filter(result =>
        result.status === 'fulfilled' &&
        (result.value as any).status === 429
      );

      // 应该有一些请求被限流
      expect(rateLimited.length).toBeGreaterThan(0);
    });

    it('should handle malformed JSON requests', async () => {
      const response = await request(app)
        .post('/api/v1/cases')
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .set('Content-Type', 'application/json')
        .send('{"invalid": json}')
        .expect(400);

      expect(response.body).toHaveProperty('error');
    });

    it('should enforce request size limits', async () => {
      const largePayload = {
        description: 'A'.repeat(15 * 1024 * 1024) // 15MB payload
      };

      await request(app)
        .post('/api/v1/cases')
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .send(largePayload)
        .expect(413); // Payload too large
    });
  });

  /**
   * 安全性集成测试
   */
  describe('Security Integration Tests', () => {
    it('should enforce HTTPS security headers', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      // 验证安全头
      expect(response.headers).toHaveProperty('x-content-type-options', 'nosniff');
      expect(response.headers).toHaveProperty('x-frame-options', 'DENY');
      expect(response.headers).toHaveProperty('x-xss-protection', '1; mode=block');
    });

    it('should handle SQL injection attempts', async () => {
      const sqlInjectionAttempt = {
        email: "admin'; DROP TABLE users; --",
        password: 'test123'
      };

      await request(app)
        .post('/api/auth/login')
        .send(sqlInjectionAttempt)
        .expect(401); // Should fail authentication, not cause DB error
    });

    it('should validate CORS configuration', async () => {
      const corsResponse = await request(app)
        .options('/api/v1/cases')
        .set('Origin', 'http://localhost:3000')
        .set('Access-Control-Request-Method', 'POST')
        .expect(200);

      expect(corsResponse.headers).toHaveProperty('access-control-allow-origin');
    });
  });

  /**
   * 性能集成测试
   */
  describe('Performance Integration Tests', () => {
    it('should meet API response time requirements', async () => {
      const startTime = Date.now();
      
      await request(app)
        .get('/api/v1/cases')
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .expect(200);

      const responseTime = Date.now() - startTime;
      expect(responseTime).toBeLessThan(200); // 200ms requirement
    });

    it('should handle pagination efficiently', async () => {
      const paginatedResponse = await request(app)
        .get('/api/v1/cases?page=1&limit=100')
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .expect(200);

      expect(paginatedResponse.body).toHaveProperty('cases');
      expect(paginatedResponse.body).toHaveProperty('pagination');
      expect(paginatedResponse.body.pagination.page).toBe(1);
      expect(paginatedResponse.body.pagination.limit).toBe(100);
    });
  });

  /**
   * 数据完整性集成测试
   */
  describe('Data Integrity Integration Tests', () => {
    it('should maintain referential integrity across operations', async () => {
      // 尝试删除有依赖关系的用户（应该失败）
      await request(app)
        .delete(`/api/users/${testData.customer.id}`)
        .set('Authorization', `Bearer ${testData.authTokens.admin}`)
        .expect(400); // 应该因为外键约束而失败
    });

    it('should validate business rule constraints', async () => {
      // 尝试创建无效的案件分配
      const invalidAssignment = {
        customer_id: testData.customer.id,
        case_type: 'study_permit',
        assigned_consultant: testData.customer.id, // 客户不能作为顾问
        priority: 'normal'
      };

      await request(app)
        .post('/api/v1/cases')
        .set('Authorization', `Bearer ${testData.authTokens.consultant}`)
        .send(invalidAssignment)
        .expect(400);
    });
  });
});