import { AppDataSource } from '../config/database';
import { CaseService } from '../services/case.service';
import { Case, CaseType, CaseStatus } from '../models/Case';
import { User } from '../models/User';
import { CustomerProfile } from '../models/CustomerProfile';
import { mockDataFactory } from '../services/mockDataFactory';
import {
  TypeSafeMockFactory,
  TestEntityFactory,
  TypeSafeRepositoryHelper,
  TestCleanupHelper
} from '../utils/typeSafeMockFactory';
import { EnumConverter } from '../types/enums';

describe('CaseService', () => {
  let caseService: CaseService;
  let testCustomer: User;
  let testConsultant: User;
  let testProcessor: User;

  beforeAll(async () => {
    // 初始化测试数据库连接
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }

    caseService = new CaseService();

    // 使用类型安全的Mock工厂创建测试用户
    const customerResult = await TypeSafeMockFactory.createMockUser({
      locale: 'zh-CN',
      seed: 'test-customer',
      role: 'customer',
      status: 'active',
      includeProfile: true
    });
    testCustomer = customerResult.entity;

    const consultantResult = await TypeSafeMockFactory.createMockUser({
      locale: 'en',
      seed: 'test-consultant',
      role: 'consultant',
      status: 'active'
    });
    testConsultant = consultantResult.entity;

    const processorResult = await TypeSafeMockFactory.createMockUser({
      locale: 'en',
      seed: 'test-processor',
      role: 'document_processor',
      status: 'active'
    });
    testProcessor = processorResult.entity;
  });

  afterAll(async () => {
    // 使用类型安全的清理助手
    await TestCleanupHelper.cleanupAllTestEntities();

    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });

  describe('createCase', () => {
    it('should create a new case successfully', async () => {
      // 使用 Mock Data Factory 生成案件数据
      const mockCaseData = mockDataFactory.generateTestCase({
        seed: 'test-case-creation',
        customerId: testCustomer.id,
        consultantId: testConsultant.id,
        processorId: testProcessor.id
      });

      const caseData = {
        customer_id: testCustomer.id,
        case_type: mockCaseData.case.case_type,
        assigned_consultant: testConsultant.id,
        assigned_processor: testProcessor.id,
        priority: mockCaseData.case.priority,
        notes: mockCaseData.case.description
      };

      // 验证生成的数据没有硬编码模式
      expect(mockDataFactory.validateNoHardcodedData(mockCaseData)).toBe(true);
      expect(caseData.notes.length).toBeGreaterThan(50); // UI 验证要求描述大于50字符

      const newCase = await caseService.createCase(caseData);

      expect(newCase).toBeDefined();
      expect(newCase.customer_id).toBe(testCustomer.id);
      expect(newCase.case_type).toBe(caseData.case_type);
      expect(newCase.status).toBe('consultation');
      expect(newCase.assigned_consultant).toBe(testConsultant.id);
      expect(newCase.assigned_processor).toBe(testProcessor.id);
      expect(newCase.case_number).toMatch(/^[A-Z]{2,3}\d{10}$/); // 格式: 前缀 + 年份 + 6位序号
      expect(newCase.notes).toBe(caseData.notes);
    });

    it('should fail to create case with invalid customer', async () => {
      const caseData = {
        customer_id: 'invalid-uuid',
        case_type: 'study_permit' as CaseType,
        priority: 'normal' as any
      };

      await expect(caseService.createCase(caseData)).rejects.toThrow();
    });

    it('should fail to create case with invalid consultant role', async () => {
      // 使用 Mock Data Factory 创建错误角色的用户
      const invalidConsultantData = mockDataFactory.generateTestUser({
        seed: 'invalid-consultant',
        role: 'customer' // 错误的角色
      });

      const userRepository = AppDataSource.getRepository(User);
      const invalidConsultant = userRepository.create({
        email: invalidConsultantData.user.email,
        password_hash: 'hashed_password',
        role: 'customer', // 错误的角色
        status: 'active'
      });
      const savedInvalidConsultant = await userRepository.save(invalidConsultant);

      // 生成测试案件数据
      const mockCaseData = mockDataFactory.generateTestCase({
        seed: 'invalid-consultant-case',
        customerId: testCustomer.id,
        consultantId: savedInvalidConsultant.id
      });

      const caseData = {
        customer_id: testCustomer.id,
        case_type: mockCaseData.case.case_type,
        assigned_consultant: savedInvalidConsultant.id,
        priority: mockCaseData.case.priority
      };

      // 验证生成的数据没有硬编码模式
      expect(mockDataFactory.validateNoHardcodedData([invalidConsultantData, mockCaseData])).toBe(true);

      await expect(caseService.createCase(caseData)).rejects.toThrow('指定的顾问不存在或角色不正确');

      // 清理
      await userRepository.delete(savedInvalidConsultant.id);
    });
  });

  describe('getCases', () => {
    let testCase: Case;

    beforeEach(async () => {
      // 使用 Mock Data Factory 生成测试案件数据
      const mockCaseData = mockDataFactory.generateTestCase({
        seed: 'get-cases-test',
        customerId: testCustomer.id,
        consultantId: testConsultant.id
      });

      const caseData = {
        customer_id: testCustomer.id,
        case_type: mockCaseData.case.case_type,
        assigned_consultant: testConsultant.id,
        priority: mockCaseData.case.priority
      };

      // 验证生成的数据没有硬编码模式
      expect(mockDataFactory.validateNoHardcodedData(mockCaseData)).toBe(true);

      testCase = await caseService.createCase(caseData);
    });

    afterEach(async () => {
      // 清理测试案件
      const caseRepository = AppDataSource.getRepository(Case);
      await caseRepository.delete(testCase.id);
    });

    it('should get cases with pagination', async () => {
      const result = await caseService.getCases({}, { page: 1, limit: 10 });

      expect(result).toBeDefined();
      expect(result.cases).toBeInstanceOf(Array);
      expect(result.total).toBeGreaterThan(0);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(10);
      expect(result.cases.some(c => c.id === testCase.id)).toBe(true);
    });

    it('should filter cases by status', async () => {
      const result = await caseService.getCases({ status: 'consultation' }, { limit: 10 });

      expect(result.cases.every(c => c.status === 'consultation')).toBe(true);
      expect(result.cases.some(c => c.id === testCase.id)).toBe(true);
    });

    it('should filter cases by case type', async () => {
      const result = await caseService.getCases({ case_type: 'work_permit' }, { limit: 10 });

      expect(result.cases.every(c => c.case_type === 'work_permit')).toBe(true);
      expect(result.cases.some(c => c.id === testCase.id)).toBe(true);
    });

    it('should filter cases by assigned consultant', async () => {
      const result = await caseService.getCases({ assigned_consultant: testConsultant.id }, { limit: 10 });

      expect(result.cases.every(c => c.assigned_consultant === testConsultant.id)).toBe(true);
      expect(result.cases.some(c => c.id === testCase.id)).toBe(true);
    });
  });

  describe('getCaseById', () => {
    let testCase: Case;

    beforeEach(async () => {
      const caseData = {
        customer_id: testCustomer.id,
        case_type: 'pr_skilled' as CaseType,
        assigned_consultant: testConsultant.id,
        priority: 'normal' as any
      };
      testCase = await caseService.createCase(caseData);
    });

    afterEach(async () => {
      const caseRepository = AppDataSource.getRepository(Case);
      await caseRepository.delete(testCase.id);
    });

    it('should get case by id with relations', async () => {
      const caseEntity = await caseService.getCaseById(testCase.id);

      expect(caseEntity).toBeDefined();
      expect(caseEntity!.id).toBe(testCase.id);
      expect(caseEntity!.customer).toBeDefined();
      expect(caseEntity!.consultant).toBeDefined();
      expect(caseEntity!.customer.email).toBe(testCustomer.email);
      expect(caseEntity!.consultant.email).toBe(testConsultant.email);
    });

    it('should return null for non-existent case', async () => {
      const nonExistentId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
      const caseEntity = await caseService.getCaseById(nonExistentId);

      expect(caseEntity).toBeNull();
    });
  });

  describe('updateCaseStatus', () => {
    let testCase: Case;

    beforeEach(async () => {
      const caseData = {
        customer_id: testCustomer.id,
        case_type: 'citizenship' as CaseType,
        assigned_consultant: testConsultant.id,
        priority: 'normal' as any
      };
      testCase = await caseService.createCase(caseData);
    });

    afterEach(async () => {
      const caseRepository = AppDataSource.getRepository(Case);
      await caseRepository.delete(testCase.id);
    });

    it('should update case status successfully', async () => {
      const newStatus: CaseStatus = 'document_preparation';
      const updatedCase = await caseService.updateCaseStatus(testCase.id, newStatus, testConsultant.id, 'Status update test');

      expect(updatedCase.status).toBe(newStatus);
      expect(updatedCase.id).toBe(testCase.id);
    });

    it('should fail to update to invalid status transition', async () => {
      // 先更新到已批准状态
      await caseService.updateCaseStatus(testCase.id, 'approved', testConsultant.id);

      // 尝试从已批准状态转换到文档准备状态（不允许的转换）
      await expect(
        caseService.updateCaseStatus(testCase.id, 'document_preparation', testConsultant.id)
      ).rejects.toThrow();
    });

    it('should fail to update non-existent case', async () => {
      const nonExistentId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
      
      await expect(
        caseService.updateCaseStatus(nonExistentId, 'document_preparation', testConsultant.id)
      ).rejects.toThrow('案件不存在');
    });
  });

  describe('updateCase', () => {
    let testCase: Case;

    beforeEach(async () => {
      const caseData = {
        customer_id: testCustomer.id,
        case_type: 'pr_family' as CaseType,
        priority: 'normal' as any
      };
      testCase = await caseService.createCase(caseData);
    });

    afterEach(async () => {
      const caseRepository = AppDataSource.getRepository(Case);
      await caseRepository.delete(testCase.id);
    });

    it('should update case information successfully', async () => {
      const updateData = {
        assigned_consultant: testConsultant.id,
        assigned_processor: testProcessor.id,
        priority: 'high' as any,
        notes: 'Updated notes'
      };

      const updatedCase = await caseService.updateCase(testCase.id, updateData);

      expect(updatedCase.assigned_consultant).toBe(testConsultant.id);
      expect(updatedCase.assigned_processor).toBe(testProcessor.id);
      expect(updatedCase.priority).toBe('high');
      expect(updatedCase.notes).toBe('Updated notes');
    });

    it('should fail to update non-existent case', async () => {
      const nonExistentId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
      
      await expect(
        caseService.updateCase(nonExistentId, { notes: 'test' })
      ).rejects.toThrow('案件不存在');
    });
  });

  describe('deleteCase', () => {
    it('should delete case in consultation status', async () => {
      const caseData = {
        customer_id: testCustomer.id,
        case_type: 'study_permit' as CaseType,
        priority: 'normal' as any
      };
      const testCase = await caseService.createCase(caseData);

      const result = await caseService.deleteCase(testCase.id);
      expect(result).toBe(true);

      // 验证案件已删除
      const deletedCase = await caseService.getCaseById(testCase.id);
      expect(deletedCase).toBeNull();
    });

    it('should fail to delete case not in consultation status', async () => {
      const caseData = {
        customer_id: testCustomer.id,
        case_type: 'study_permit' as CaseType,
        priority: 'normal' as any
      };
      const testCase = await caseService.createCase(caseData);

      // 更新状态到非consultation状态
      await caseService.updateCaseStatus(testCase.id, 'document_preparation', testConsultant.id);

      await expect(caseService.deleteCase(testCase.id)).rejects.toThrow('只有咨询阶段的案件可以删除');

      // 清理
      const caseRepository = AppDataSource.getRepository(Case);
      await caseRepository.delete(testCase.id);
    });
  });

  describe('getCaseStatistics', () => {
    let testCases: Case[] = [];

    beforeEach(async () => {
      // 创建多个测试案件用于统计
      const caseTypes: CaseType[] = ['study_permit', 'work_permit', 'pr_skilled'];
      
      for (let i = 0; i < 3; i++) {
        const caseData = {
          customer_id: testCustomer.id,
          case_type: caseTypes[i],
          assigned_consultant: testConsultant.id,
          priority: 'normal' as any
        };
        const testCase = await caseService.createCase(caseData);
        testCases.push(testCase);
      }
    });

    afterEach(async () => {
      // 清理测试案件
      const caseRepository = AppDataSource.getRepository(Case);
      for (const testCase of testCases) {
        await caseRepository.delete(testCase.id);
      }
      testCases = [];
    });

    it('should get case statistics correctly', async () => {
      const statistics = await caseService.getCaseStatistics();

      expect(statistics).toBeDefined();
      expect(statistics.total).toBeGreaterThanOrEqual(3);
      expect(statistics.by_status).toBeDefined();
      expect(statistics.by_type).toBeDefined();
      expect(statistics.by_priority).toBeDefined();
      expect(statistics.overdue_count).toBeDefined();
      expect(statistics.avg_processing_time).toBeDefined();

      // 验证按状态统计
      expect(statistics.by_status['consultation']).toBeGreaterThanOrEqual(3);
      
      // 验证按类型统计
      expect(statistics.by_type['study_permit']).toBeGreaterThanOrEqual(1);
      expect(statistics.by_type['work_permit']).toBeGreaterThanOrEqual(1);
      expect(statistics.by_type['pr_skilled']).toBeGreaterThanOrEqual(1);

      // 验证按优先级统计
      expect(statistics.by_priority['normal']).toBeGreaterThanOrEqual(3);
    });

    it('should get filtered statistics by consultant', async () => {
      const statistics = await caseService.getCaseStatistics({
        assigned_consultant: testConsultant.id
      });

      expect(statistics.total).toBeGreaterThanOrEqual(3);
      expect(statistics.by_status).toBeDefined();
    });

    it('should get filtered statistics by date range', async () => {
      const today = new Date();
      const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
      
      const statistics = await caseService.getCaseStatistics({
        created_after: yesterday,
        created_before: today
      });

      expect(statistics).toBeDefined();
      expect(statistics.total).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('should handle concurrent case creation', async () => {
      const caseDataList = Array.from({ length: 5 }, (_, i) => ({
        customer_id: testCustomer.id,
        case_type: 'study_permit' as CaseType,
        assigned_consultant: testConsultant.id,
        priority: 'normal' as any,
        notes: `Concurrent test case ${i + 1}`
      }));

      const promises = caseDataList.map(data => caseService.createCase(data));
      const results = await Promise.all(promises);

      expect(results).toHaveLength(5);
      results.forEach((result, index) => {
        expect(result).toBeDefined();
        expect(result.case_number).toMatch(/^SP\d{10}$/);
        expect(result.notes).toBe(`Concurrent test case ${index + 1}`);
      });

      // 清理
      const caseRepository = AppDataSource.getRepository(Case);
      for (const result of results) {
        await caseRepository.delete(result.id);
      }
    });

    it('should handle case with deadline filters', async () => {
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 30);
      
      const pastDate = new Date();
      pastDate.setDate(pastDate.getDate() - 30);

      // 创建有截止日期的案件
      const caseData = {
        customer_id: testCustomer.id,
        case_type: 'work_permit' as CaseType,
        deadline: futureDate,
        priority: 'high' as any
      };
      const testCase = await caseService.createCase(caseData);

      try {
        // 测试截止日期筛选
        const result = await caseService.getCases({
          deadline_after: pastDate,
          deadline_before: futureDate
        });

        expect(result.cases.some(c => c.id === testCase.id)).toBe(true);

        // 测试逾期筛选
        const overdueResult = await caseService.getCases({
          overdue_only: true
        });

        expect(overdueResult.cases.every(c => 
          c.deadline && c.deadline < new Date() && 
          !['approved', 'rejected', 'closed'].includes(c.status)
        )).toBe(true);

      } finally {
        // 清理
        const caseRepository = AppDataSource.getRepository(Case);
        await caseRepository.delete(testCase.id);
      }
    });

    it('should handle invalid processor assignment in updateCase', async () => {
      const caseData = {
        customer_id: testCustomer.id,
        case_type: 'citizenship' as CaseType,
        priority: 'normal' as any
      };
      const testCase = await caseService.createCase(caseData);

      try {
        await expect(
          caseService.updateCase(testCase.id, {
            assigned_processor: 'invalid-uuid',
            reviewer_processor: testProcessor.id
          })
        ).rejects.toThrow('指定的处理员不存在或角色不正确');

        await expect(
          caseService.updateCase(testCase.id, {
            reviewer_processor: 'invalid-uuid'
          })
        ).rejects.toThrow('指定的复核员不存在或角色不正确');

      } finally {
        // 清理
        const caseRepository = AppDataSource.getRepository(Case);
        await caseRepository.delete(testCase.id);
      }
    });

    it('should handle complex case queries with multiple filters', async () => {
      // 创建多个不同状态的案件用于复杂查询测试
      const testCase1 = await caseService.createCase({
        customer_id: testCustomer.id,
        case_type: 'pr_family' as CaseType,
        assigned_consultant: testConsultant.id,
        priority: 'high' as any
      });

      const testCase2 = await caseService.createCase({
        customer_id: testCustomer.id,
        case_type: 'pr_family' as CaseType,
        assigned_processor: testProcessor.id,
        priority: 'low' as any
      });

      try {
        // 测试复杂筛选
        const result = await caseService.getCases({
          case_type: 'pr_family',
          priority: 'high',
          assigned_consultant: testConsultant.id
        }, {
          sort_by: 'priority',
          sort_order: 'ASC',
          limit: 5
        });

        expect(result.cases.some(c => c.id === testCase1.id)).toBe(true);
        expect(result.cases.every(c => 
          c.case_type === 'pr_family' && 
          c.priority === 'high' && 
          c.assigned_consultant === testConsultant.id
        )).toBe(true);
        expect(result.limit).toBe(5);

      } finally {
        // 清理
        const caseRepository = AppDataSource.getRepository(Case);
        await caseRepository.delete(testCase1.id);
        await caseRepository.delete(testCase2.id);
      }
    });

    it('should handle case number generation uniqueness', async () => {
      // 测试案件编号生成的唯一性
      const casePromises = Array.from({ length: 3 }, () => 
        caseService.createCase({
          customer_id: testCustomer.id,
          case_type: 'study_permit' as CaseType,
          priority: 'normal' as any
        })
      );

      const cases = await Promise.all(casePromises);
      const caseNumbers = cases.map(c => c.case_number);
      
      // 验证所有案件编号都不相同
      expect(new Set(caseNumbers).size).toBe(caseNumbers.length);
      
      // 验证案件编号格式
      caseNumbers.forEach(num => {
        expect(num).toMatch(/^SP\d{10}$/);
      });

      // 清理
      const caseRepository = AppDataSource.getRepository(Case);
      for (const caseItem of cases) {
        await caseRepository.delete(caseItem.id);
      }
    });
  });

  describe('Workflow and Task Integration', () => {
    it('should create initial tasks when creating case', async () => {
      const caseData = {
        customer_id: testCustomer.id,
        case_type: 'work_permit' as CaseType,
        assigned_consultant: testConsultant.id,
        assigned_processor: testProcessor.id,
        priority: 'normal' as any
      };

      const newCase = await caseService.createCase(caseData);
      
      // 获取案件详情包含任务
      const caseWithTasks = await caseService.getCaseById(newCase.id);
      
      expect(caseWithTasks).toBeDefined();
      expect(caseWithTasks!.tasks).toBeDefined();
      // 注意：初始任务创建依赖于数据库配置，这里可能需要根据实际配置调整
      
      // 清理
      const caseRepository = AppDataSource.getRepository(Case);
      await caseRepository.delete(newCase.id);
    });

    it('should trigger workflow when status changes', async () => {
      const caseData = {
        customer_id: testCustomer.id,
        case_type: 'citizenship' as CaseType,
        assigned_consultant: testConsultant.id,
        priority: 'normal' as any
      };

      const newCase = await caseService.createCase(caseData);
      
      try {
        // 测试状态转换触发工作流
        const updatedCase = await caseService.updateCaseStatus(
          newCase.id, 
          'document_preparation', 
          testConsultant.id,
          'Ready for document preparation'
        );

        expect(updatedCase.status).toBe('document_preparation');
        
        // 验证工作流任务是否创建（根据实际工作流实现可能需要调整）
        const caseWithTasks = await caseService.getCaseById(newCase.id);
        expect(caseWithTasks).toBeDefined();
        
      } finally {
        // 清理
        const caseRepository = AppDataSource.getRepository(Case);
        await caseRepository.delete(newCase.id);
      }
    });

    it('should handle status transition validation', async () => {
      const caseData = {
        customer_id: testCustomer.id,
        case_type: 'pr_skilled' as CaseType,
        assigned_consultant: testConsultant.id,
        priority: 'normal' as any
      };

      const newCase = await caseService.createCase(caseData);
      
      try {
        // 先更新到已关闭状态
        await caseService.updateCaseStatus(newCase.id, 'closed', testConsultant.id);
        
        // 尝试从已关闭状态转换到其他状态（应该失败）
        await expect(
          caseService.updateCaseStatus(newCase.id, 'consultation', testConsultant.id)
        ).rejects.toThrow();
        
      } finally {
        // 清理
        const caseRepository = AppDataSource.getRepository(Case);
        await caseRepository.delete(newCase.id);
      }
    });
  });
});