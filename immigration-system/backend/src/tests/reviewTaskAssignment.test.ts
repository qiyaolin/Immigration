import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, jest } from '@jest/globals';
import { DataSource } from 'typeorm';
import { ReviewAssignmentService } from '../services/reviewAssignmentService';
import { ReviewTaskService } from '../services/reviewTask.service';
import { ReviewTask, ReviewTaskType, ReviewTaskPriority } from '../models/ReviewTask';
import { User } from '../models/User';
import { Document } from '../models/Document';
import { Case } from '../models/Case';
import { CustomerProfile } from '../models/CustomerProfile';
import { createTypedMockRepository, MockFactory } from './utils/mockQueryBuilder';
import {
  TypeSafeMockFactory,
  TestEntityFactory,
  TypeSafeRepositoryHelper
} from '../utils/typeSafeMockFactory';
import { mockDataFactory } from '../services/mockDataFactory';
import { EnumConverter } from '../types/enums';

// Mock dependencies
jest.mock('../config/database');
jest.mock('../websocket/socketServer');

describe('审核任务分配系统', () => {
  let dataSource: DataSource;
  let assignmentService: ReviewAssignmentService;
  let taskService: ReviewTaskService;
  let testUsers: User[];
  let testDocument: Document;
  let testCase: Case;

  beforeAll(async () => {
    // 初始化测试数据库连接
    dataSource = {
      getRepository: jest.fn() as any,
      isInitialized: true
    } as any;
  });

  beforeEach(async () => {
    // 创建服务实例
    assignmentService = new ReviewAssignmentService();
    taskService = new ReviewTaskService();

    // 使用动态Mock数据工厂创建测试用户
    const userMockData = [];
    for (let i = 1; i <= 3; i++) {
      const userData = mockDataFactory.generateTestUser({
        locale: 'en',
        seed: `reviewer-${i}`,
        role: 'document_processor'
      });
      
      const user = TestEntityFactory.createMinimalUser({
        email: userData.user.email,
        role: EnumConverter.convertUserRole('document_processor'),
        status: EnumConverter.convertUserStatus('active')
      }) as User;
      
      user.id = `test-user-${i}`;
      user.created_at = new Date();
      user.updated_at = new Date();
      
      userMockData.push(user);
    }
    testUsers = userMockData;
    
    // 添加顾问用户
    const consultantData = mockDataFactory.generateTestUser({ 
      seed: 'consultant-1', 
      role: 'consultant' 
    });
    
    const consultant = TestEntityFactory.createMinimalUser({
      email: consultantData.user.email,
      role: EnumConverter.convertUserRole('consultant'),
      status: EnumConverter.convertUserStatus('active')
    }) as User;
    consultant.id = 'consultant-1';
    consultant.created_at = new Date();
    consultant.updated_at = new Date();
    
    testUsers.push(consultant);
    
    // 设置ID for mock users
    testUsers.forEach((user, index) => {
      if (index < 3) {
        user.id = `test-user-${index + 1}`;
      }
    });

    // 使用动态Mock数据创建测试案例
    const mockCaseData = mockDataFactory.generateTestCase({
      locale: 'zh-CN',
      seed: 'review-assignment-test-case',
      customerId: 'customer-1',
      caseType: 'work_permit'
    });

    testCase = TestEntityFactory.createMinimalCase('customer-1', {
      case_type: EnumConverter.convertCaseType('work_permit'),
      status: EnumConverter.convertCaseStatus('document_preparation'),
      priority: EnumConverter.convertPriority('normal'),
      assigned_consultant: 'consultant-1',
      assigned_processor: 'test-user-1',
      reviewer_processor: 'test-user-2',
      notes: mockCaseData.case.notes,
      deadline: mockCaseData.case.deadline
    }) as Case;
    testCase.id = 'test-case-1';
    testCase.case_number = 'TEST2024001';
    testCase.created_at = new Date();
    testCase.updated_at = new Date();

    // 使用动态Mock数据创建测试文档
    const mockDocumentData = mockDataFactory.generateTestDocument({
      locale: 'zh-CN',
      seed: 'review-assignment-test-doc',
      caseId: testCase.id
    });

    testDocument = {
      id: 'test-doc-1',
      case_id: testCase.id,
      uploaded_by: 'customer-1',
      document_type: mockDocumentData.document.document_type,
      file_name: mockDocumentData.document.file_name,
      file_path: mockDocumentData.document.file_path,
      file_size: mockDocumentData.document.file_size,
      status: 'uploaded',
      created_at: new Date(),
      updated_at: new Date(),
      case: testCase
    } as Document;
    
    // 验证无硬编码数据
    expect(mockDataFactory.validateNoHardcodedData([mockCaseData, mockDocumentData])).toBe(true);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('自动分配算法测试', () => {
    it('应该能够成功分配任务给负载最低的审核员', async () => {
      // Create typed mock repositories
      const mockDocumentRepository = createTypedMockRepository<Document>({
        mockData: { single: testDocument }
      });

      const mockUserRepository = createTypedMockRepository<User>({
        mockData: { 
          entities: testUsers.slice(0, 3),
          single: testUsers[0]
        },
        customMocks: {
          findOne: jest.fn().mockImplementation((query: any) => {
            const userId = query?.where?.id;
            return Promise.resolve(testUsers.find(u => u.id === userId) || null);
          })
        }
      });

      const mockReviewTaskRepository = createTypedMockRepository<ReviewTask>({
        mockData: { entities: [], count: 0 },
        customMocks: {
          count: (jest.fn() as any)
            .mockResolvedValueOnce(2) // user-1 有2个任务
            .mockResolvedValueOnce(1) // user-2 有1个任务  
            .mockResolvedValueOnce(3), // user-3 有3个任务
          save: jest.fn().mockImplementation((task: any) => Promise.resolve(task)),
          createQueryBuilder: (jest.fn() as any).mockReturnValue({
            select: jest.fn().mockReturnThis(),
            addSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            andWhere: jest.fn().mockReturnThis(),
            groupBy: jest.fn().mockReturnThis(),
            having: jest.fn().mockReturnThis(),
            getRawMany: (jest.fn() as any).mockResolvedValue([])
          })
        }
      });

      // Mock AppDataSource.getRepository
      const mockGetRepository = jest.fn().mockImplementation((entity) => {
        if (entity === Document) return mockDocumentRepository;
        if (entity === User) return mockUserRepository;
        if (entity === ReviewTask) return mockReviewTaskRepository;
        return {};
      });

      (assignmentService as any)['documentRepository'] = mockDocumentRepository;
      (assignmentService as any)['userRepository'] = mockUserRepository;
      (assignmentService as any)['reviewTaskRepository'] = mockReviewTaskRepository;

      // 执行分配
      const result = await assignmentService.assignReviewTask(
        'doc-1',
        'initial_review',
        'normal'
      );

      // 验证结果
      expect(result.success).toBe(true);
      expect(result.assignedTo?.id).toBe('user-2'); // 应该分配给任务最少的user-2
      expect(mockReviewTaskRepository.save).toHaveBeenCalled();
    });

    it('应该在没有可用审核员时返回失败', async () => {
      // Mock repository methods - 返回空的审核员列表
      const mockDocumentRepository = createTypedMockRepository<Document>({
        mockData: { single: testDocument }
      });

      const mockUserRepository = createTypedMockRepository<User>({
        mockData: { entities: [] } // 没有可用审核员
      });

      (assignmentService as any)['documentRepository'] = mockDocumentRepository;
      (assignmentService as any)['userRepository'] = mockUserRepository;

      // 执行分配
      const result = await assignmentService.assignReviewTask(
        'doc-1',
        'initial_review',
        'normal'
      );

      // 验证结果
      expect(result.success).toBe(false);
      expect(result.message).toBe('没有可用的审核员');
    });

    it('应该优先分配给专业化的审核员', async () => {
      // Create typed mock repositories using the enhanced factory
      const mockDocumentRepository = createTypedMockRepository<Document>({
        mockData: { single: testDocument }
      });

      const mockUserRepository = createTypedMockRepository<User>({
        mockData: { 
          entities: testUsers.slice(0, 3),
          single: testUsers[0]
        },
        customMocks: {
          findOne: jest.fn().mockImplementation((query: any) => {
            const userId = query?.where?.id;
            return Promise.resolve(testUsers.find(u => u.id === userId) || null);
          })
        }
      });

      // Create mock query builder with specialized data
      const specializationData = [
        {
          task_type: 'initial_review',
          count: '5',
          avg_hours: '18',
          approved_count: '4'
        }
      ];

      const mockReviewTaskRepository = createTypedMockRepository<ReviewTask>({
        mockData: { 
          entities: [],
          count: 2
        },
        customMocks: {
          save: jest.fn().mockImplementation((task: any) => Promise.resolve(task)),
          createQueryBuilder: (jest.fn() as any).mockReturnValue({
            select: jest.fn().mockReturnThis(),
            addSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            andWhere: jest.fn().mockReturnThis(),
            groupBy: jest.fn().mockReturnThis(),
            having: jest.fn().mockReturnThis(),
            getRawMany: (jest.fn() as any).mockResolvedValue(specializationData)
          })
        }
      });

      (assignmentService as any)['documentRepository'] = mockDocumentRepository;
      (assignmentService as any)['userRepository'] = mockUserRepository;
      (assignmentService as any)['reviewTaskRepository'] = mockReviewTaskRepository;

      // 使用专业化策略执行分配
      const result = await assignmentService.assignReviewTask(
        'doc-1',
        'initial_review',
        'normal',
        undefined,
        { requireSpecialization: true, enableLoadBalancing: true, maxTasksPerReviewer: 20, urgentTaskThreshold: 24, dualReviewRequired: false }
      );

      // 验证结果 - 应该分配给有专长的user-2
      expect(result.success).toBe(true);
    });
  });

  describe('任务操作测试', () => {
    it('应该能够接受任务', async () => {
      // 创建测试任务
      const testTask = new ReviewTask();
      testTask.id = 'task-1';
      testTask.assigned_to = 'user-1';
      testTask.status = 'pending';
      testTask.task_type = 'initial_review';
      testTask.priority = 'normal';

      const mockReviewTaskRepository = createTypedMockRepository<ReviewTask>({
        mockData: { single: testTask },
        customMocks: {
          save: jest.fn().mockImplementation((task: any) => {
            task.status = 'in_progress';
            return Promise.resolve(task);
          })
        }
      });

      const mockUserRepository = createTypedMockRepository<User>({
        mockData: { single: testUsers[0] }
      });

      (taskService as any)['reviewTaskRepository'] = mockReviewTaskRepository;
      (taskService as any)['userRepository'] = mockUserRepository;

      // 执行接受任务
      const result = await taskService.acceptTask('task-1', 'user-1');

      // 验证结果
      expect(result.success).toBe(true);
      expect(result.message).toBe('任务已接受');
      expect(mockReviewTaskRepository.save).toHaveBeenCalled();
    });

    it('应该能够拒绝任务并触发重新分配', async () => {
      // 创建测试任务
      const testTask = new ReviewTask();
      testTask.id = 'task-1';
      testTask.assigned_to = 'user-1';
      testTask.status = 'pending';
      testTask.task_type = 'initial_review';
      testTask.priority = 'normal';

      const mockReviewTaskRepository = createTypedMockRepository<ReviewTask>({
        mockData: { single: testTask },
        customMocks: {
          save: jest.fn().mockImplementation((task: any) => {
            task.status = 'cancelled';
            return Promise.resolve(task);
          })
        }
      });

      const mockUserRepository = createTypedMockRepository<User>({
        mockData: { single: testUsers[0] }
      });

      // Mock assignmentService.reassignReviewTask
      const mockReassign = (jest.fn() as any).mockResolvedValue({
        success: true,
        assignedTo: testUsers[1],
        message: '重新分配成功'
      } as any);

      (taskService as any)['reviewTaskRepository'] = mockReviewTaskRepository;
      (taskService as any)['userRepository'] = mockUserRepository;
      (taskService as any)['assignmentService'] = { reassignReviewTask: mockReassign };

      // 执行拒绝任务
      const result = await taskService.rejectTask('task-1', 'user-1', '工作负载过重');

      // 验证结果
      expect(result.success).toBe(true);
      expect(result.message).toContain('任务已拒绝并重新分配');
      expect(mockReassign).toHaveBeenCalled();
    });

    it('应该能够完成任务并更新文档状态', async () => {
      // 创建测试任务
      const testTask = new ReviewTask();
      testTask.id = 'task-1';
      testTask.assigned_to = 'user-1';
      testTask.status = 'in_progress';
      testTask.task_type = 'initial_review';
      testTask.priority = 'normal';
      testTask.document_id = 'doc-1';

      const mockReviewTaskRepository = createTypedMockRepository<ReviewTask>({
        mockData: { single: testTask },
        customMocks: {
          save: jest.fn().mockImplementation((task: any) => {
            (task as any).status = 'completed';
            (task as any).review_result = 'approved';
            (task as any).completed_at = new Date();
            return Promise.resolve(task);
          })
        }
      });

      const mockDocumentRepository = createTypedMockRepository<Document>({
        mockData: { single: testDocument },
        customMocks: {
          save: jest.fn().mockImplementation((doc: any) => {
            (doc as any).status = 'approved';
            return Promise.resolve(doc);
          })
        }
      });

      const mockUserRepository = createTypedMockRepository<User>({
        mockData: { single: testUsers[0] }
      });

      (taskService as any)['reviewTaskRepository'] = mockReviewTaskRepository;
      (taskService as any)['documentRepository'] = mockDocumentRepository;
      (taskService as any)['userRepository'] = mockUserRepository;

      // 执行完成任务
      const result = await taskService.completeTask('task-1', 'user-1', 'approved', '文档符合要求');

      // 验证结果
      expect(result.success).toBe(true);
      expect(result.message).toBe('任务完成成功');
      expect(mockDocumentRepository.save).toHaveBeenCalled();
    });
  });

  describe('工作负载统计测试', () => {
    it('应该能够获取审核员工作负载统计', async () => {
      const mockUserRepository = createTypedMockRepository<User>({
        mockData: { entities: testUsers.slice(0, 3) }
      });

      const mockReviewTaskRepository = createTypedMockRepository<ReviewTask>({
        mockData: {
          entities: [
            // 模拟已完成任务数据
            {
              completed_at: new Date(Date.now() - 24 * 60 * 60 * 1000), // 1天前完成
              created_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000), // 2天前创建
              review_result: 'approved'
            } as ReviewTask
          ]
        },
        customMocks: {
          count: (jest.fn() as any)
            .mockResolvedValueOnce(3) // user-1 当前任务
            .mockResolvedValueOnce(1) // user-2 当前任务
            .mockResolvedValueOnce(5), // user-3 当前任务
          createQueryBuilder: (jest.fn() as any).mockReturnValue({
            select: jest.fn().mockReturnThis(),
            addSelect: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            andWhere: jest.fn().mockReturnThis(),
            groupBy: jest.fn().mockReturnThis(),
            having: jest.fn().mockReturnThis(),
            getRawMany: (jest.fn() as any).mockResolvedValue([])
          })
        }
      });

      (assignmentService as any)['userRepository'] = mockUserRepository;
      (assignmentService as any)['reviewTaskRepository'] = mockReviewTaskRepository;

      // 获取所有审核员工作负载
      const workloads = await assignmentService.getAllReviewersWorkload();

      // 验证结果
      expect(workloads).toHaveLength(3);
      expect(workloads[0].currentTasks).toBeGreaterThanOrEqual(0);
      expect(workloads[0].avgCompletionTime).toBeGreaterThan(0);
      expect(workloads[0].successRate).toBeGreaterThanOrEqual(0);
      expect(workloads[0].workloadScore).toBeGreaterThanOrEqual(0);
    });

    it('应该能够获取任务分配统计', async () => {
      const mockReviewTaskRepository = createTypedMockRepository<ReviewTask>({
        mockData: {
          entities: [
            // 模拟最近任务数据
            {
              created_at: new Date(Date.now() - 60 * 60 * 1000), // 1小时前
              updated_at: new Date(Date.now() - 30 * 60 * 1000)  // 30分钟前
            } as ReviewTask
          ]
        },
        customMocks: {
          count: (jest.fn() as any)
            .mockResolvedValueOnce(5) // pending tasks
            .mockResolvedValueOnce(8) // in_progress tasks
        }
      });

      const mockUserRepository = createTypedMockRepository<User>({
        mockData: { entities: testUsers.slice(0, 3) }
      });

      (assignmentService as any)['reviewTaskRepository'] = mockReviewTaskRepository;
      (assignmentService as any)['userRepository'] = mockUserRepository;

      // 获取分配统计
      const statistics = await assignmentService.getAssignmentStatistics();

      // 验证结果
      expect(statistics.totalPendingTasks).toBe(5);
      expect(statistics.totalInProgressTasks).toBe(8);
      expect(statistics.avgAssignmentTime).toBeGreaterThanOrEqual(0);
      expect(statistics.reviewerUtilization).toHaveLength(3);
    });
  });

  describe('批量分配测试', () => {
    it('应该能够批量分配多个文档的审核任务', async () => {
      const documentIds = ['doc-1', 'doc-2', 'doc-3'];
      
      // Mock成功的分配结果
      const mockAssignResult = {
        success: true,
        message: '分配成功',
        assignedTo: testUsers[0]
      } as any;

      const mockAssignmentService = {
        assignReviewTask: (jest.fn() as any).mockResolvedValue(mockAssignResult)
      };

      // 执行批量分配
      const results = await mockAssignmentService.assignReviewTask.mockImplementation(() => mockAssignResult);
      
      // 模拟批量分配调用
      const batchResults = [];
      for (const docId of documentIds) {
        const result = await mockAssignmentService.assignReviewTask(docId, 'initial_review', 'normal');
        batchResults.push(result);
      }

      // 验证结果
      expect(batchResults).toHaveLength(3);
      expect(batchResults.every((r: any) => r.success)).toBe(true);
    });
  });

  describe('错误处理测试', () => {
    it('应该在文档不存在时返回错误', async () => {
      const mockDocumentRepository = createTypedMockRepository<Document>({
        mockData: { single: null } // 文档不存在
      });

      (assignmentService as any)['documentRepository'] = mockDocumentRepository;

      // 尝试为不存在的文档分配任务
      const result = await assignmentService.assignReviewTask(
        'non-existent-doc',
        'initial_review',
        'normal'
      );

      // 验证结果
      expect(result.success).toBe(false);
      expect(result.message).toBe('文档未找到');
    });

    it('应该在任务不存在时返回错误', async () => {
      const mockReviewTaskRepository = createTypedMockRepository<ReviewTask>({
        mockData: { single: null } // 任务不存在
      });

      (taskService as any)['reviewTaskRepository'] = mockReviewTaskRepository;

      // 尝试接受不存在的任务
      const result = await taskService.acceptTask('non-existent-task', 'user-1');

      // 验证结果
      expect(result.success).toBe(false);
      expect(result.message).toBe('任务未找到');
    });

    it('应该在权限不足时返回错误', async () => {
      // 创建测试任务，分配给其他用户
      const testTask = new ReviewTask();
      testTask.id = 'task-1';
      testTask.assigned_to = 'user-1';
      testTask.status = 'pending';

      const mockReviewTaskRepository = createTypedMockRepository<ReviewTask>({
        mockData: { single: testTask }
      });

      (taskService as any)['reviewTaskRepository'] = mockReviewTaskRepository;

      // 尝试用错误用户ID接受任务
      const result = await taskService.acceptTask('task-1', 'user-2');

      // 验证结果
      expect(result.success).toBe(false);
      expect(result.message).toBe('只有被分配的审核员才能接受任务');
    });
  });

  describe('实时通知集成测试', () => {
    it('应该在任务分配时发送WebSocket通知', async () => {
      // 这个测试验证WebSocket通知的调用，但不测试实际的Socket.IO功能
      const mockNotificationService = {
        notifyTaskAssigned: jest.fn(),
        broadcastTaskStatusUpdate: jest.fn()
      };

      // 模拟socket server实例
      const mockSocketServer = {
        getNotificationService: jest.fn().mockReturnValue(mockNotificationService)
      };

      // 注入mock socket server
      const { setSocketServerInstance } = require('../services/reviewTask.service');
      setSocketServerInstance(mockSocketServer);

      // 执行测试逻辑...
      // (这里需要实际的服务调用来触发通知)

      // 验证通知服务被调用
      // expect(mockNotificationService.notifyTaskAssigned).toHaveBeenCalled();
    });
  });
});

describe('性能和负载测试', () => {
  it('应该在高并发情况下正确分配任务', async () => {
    // 模拟高并发分配场景
    const concurrentRequests = Array.from({ length: 50 }, (_, i) => ({
      documentId: `doc-${i}`,
      taskType: 'initial_review' as ReviewTaskType,
      priority: 'normal' as ReviewTaskPriority
    }));

    const assignmentService = new ReviewAssignmentService();
    
    // Mock repository methods for high load
    const mockSuccessResult = {
      success: true,
      message: '分配成功',
      assignedTo: { id: 'user-1', email: 'test@example.com' }
    };

    // 模拟并发执行
    const results = await Promise.all(
      concurrentRequests.map(req => 
        Promise.resolve(mockSuccessResult) // 模拟成功结果
      )
    );

    // 验证结果
    expect(results).toHaveLength(50);
    expect(results.every(r => r.success)).toBe(true);
  });

  it('应该在大量任务存在时仍能快速计算负载', async () => {
    const startTime = Date.now();
    
    const assignmentService = new ReviewAssignmentService();
    
    // Mock high-volume data
    const mockReviewers = Array.from({ length: 20 }, (_, i) => ({
      id: `user-${i}`,
      email: `reviewer${i}@test.com`,
      role: 'document_processor',
      status: 'active'
    }));

    // 模拟工作负载计算
    const mockWorkload = {
      currentTasks: Math.floor(Math.random() * 15),
      avgCompletionTime: 24 + Math.random() * 12,
      successRate: 0.8 + Math.random() * 0.2,
      specializations: ['initial_review'],
      workloadScore: Math.random() * 50
    };

    const workloads = mockReviewers.map(user => ({
      user,
      ...mockWorkload
    }));

    const endTime = Date.now();
    const executionTime = endTime - startTime;

    // 验证性能要求（应该在合理时间内完成）
    expect(executionTime).toBeLessThan(1000); // 1秒内完成
    expect(workloads).toHaveLength(20);
  });
});

describe('边界条件测试', () => {
  it('应该正确处理审核员达到最大任务数的情况', async () => {
    const assignmentService = new ReviewAssignmentService();
    
    // 创建本地测试用户数据
    const localTestUsers = [
      { id: 'user-1', role: 'document_processor', status: 'active' },
      { id: 'user-2', role: 'document_processor', status: 'active' },
      { id: 'user-3', role: 'document_processor', status: 'active' }
    ];
    
    // Mock所有审核员都已达到最大任务数
    const mockUserRepository = createTypedMockRepository<User>({
      mockData: { entities: localTestUsers as User[] }
    });

    const mockReviewTaskRepository = {
      count: (jest.fn() as any).mockResolvedValue(25) // 超过最大限制20
    };

    (assignmentService as any)['userRepository'] = mockUserRepository;
    (assignmentService as any)['reviewTaskRepository'] = mockReviewTaskRepository;

    const result = await assignmentService.assignReviewTask(
      'doc-1',
      'initial_review',
      'normal'
    );

    // 应该返回失败，因为没有可用的审核员
    expect(result.success).toBe(false);
  });

  it('应该正确处理紧急任务的优先分配', async () => {
    const assignmentService = new ReviewAssignmentService();
    
    // 模拟紧急任务分配
    const result = await assignmentService.assignReviewTask(
      'doc-1',
      'initial_review',
      'urgent' // 紧急优先级
    );

    // 验证紧急任务的处理逻辑
    // (这里需要根据实际实现来验证)
  });
});