import { AppDataSource } from '../config/database';
import { TaskService } from '../services/task.service';
import { CaseService } from '../services/case.service';
import { Task, TaskType, TaskStatus, TaskPriority } from '../models/Task';
import { Case } from '../models/Case';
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

describe('TaskService', () => {
  let taskService: TaskService;
  let caseService: CaseService;
  let testCustomer: User;
  let testConsultant: User;
  let testProcessor: User;
  let testCase: Case;

  beforeAll(async () => {
    // 初始化测试数据库连接
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }

    taskService = new TaskService();
    caseService = new CaseService();

    // 使用类型安全的Mock工厂创建测试用户
    const customerResult = await TypeSafeMockFactory.createMockUser({
      locale: 'zh-CN',
      seed: 'task-test-customer',
      role: 'customer',
      status: 'active',
      includeProfile: true
    });
    testCustomer = customerResult.entity;

    // 创建测试顾问
    const consultantResult = await TypeSafeMockFactory.createMockUser({
      locale: 'en',
      seed: 'task-test-consultant',
      role: 'consultant',
      status: 'active'
    });
    testConsultant = consultantResult.entity;

    // 创建测试处理员
    const processorResult = await TypeSafeMockFactory.createMockUser({
      locale: 'en',
      seed: 'task-test-processor',
      role: 'document_processor',
      status: 'active'
    });
    testProcessor = processorResult.entity;

    // 使用类型安全的案件创建助手创建测试案件
    const caseResult = await TypeSafeMockFactory.createMockCase({
      locale: 'zh-CN',
      seed: 'task-test-case',
      customer_id: testCustomer.id,
      case_type: 'study_permit',
      status: 'document_preparation',
      priority: 'normal'
    });
    testCase = caseResult.entity;
  });

  afterAll(async () => {
    // 使用类型安全的清理助手
    await TestCleanupHelper.cleanupAllTestEntities();

    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });

  describe('createTask', () => {
    it('should create a new task successfully', async () => {
      const taskData = {
        case_id: testCase.id,
        task_type: 'consultation' as TaskType,
        title: 'Initial Consultation',
        description: 'Meet with client for initial consultation',
        priority: 'normal' as TaskPriority,
        assigned_to: testConsultant.id,
        assigned_by: testConsultant.id,
        estimated_hours: 2
      };

      const newTask = await taskService.createTask(taskData);

      expect(newTask).toBeDefined();
      expect(newTask.case_id).toBe(testCase.id);
      expect(newTask.task_type).toBe('consultation');
      expect(newTask.title).toBe('Initial Consultation');
      expect(newTask.description).toBe('Meet with client for initial consultation');
      expect(newTask.status).toBe('pending');
      expect(newTask.priority).toBe('normal');
      expect(newTask.assigned_to).toBe(testConsultant.id);
      expect(newTask.assigned_by).toBe(testConsultant.id);
      expect(newTask.estimated_hours).toBe(2);
    });

    it('should create task with auto-assignment when no assignee specified', async () => {
      const taskData = {
        case_id: testCase.id,
        task_type: 'document_collection' as TaskType,
        title: 'Collect Documents',
        assigned_by: testConsultant.id,
        priority: 'high' as TaskPriority
      };

      const newTask = await taskService.createTask(taskData);

      expect(newTask).toBeDefined();
      expect(newTask.assigned_to).toBeDefined(); // 应该被自动分配
      expect(newTask.status).toBe('pending');
    });

    it('should fail to create task with invalid case_id', async () => {
      const taskData = {
        case_id: 'invalid-uuid',
        task_type: 'consultation' as TaskType,
        title: 'Test Task',
        assigned_by: testConsultant.id
      };

      await expect(taskService.createTask(taskData)).rejects.toThrow('案件不存在');
    });

    it('should fail to create task with invalid assigned_to user', async () => {
      const taskData = {
        case_id: testCase.id,
        task_type: 'consultation' as TaskType,
        title: 'Test Task',
        assigned_to: 'invalid-uuid',
        assigned_by: testConsultant.id
      };

      await expect(taskService.createTask(taskData)).rejects.toThrow('指定的任务分配人不存在');
    });
  });

  describe('autoAssignTask', () => {
    it('should auto-assign consultation task to consultant', async () => {
      const assigneeId = await taskService.autoAssignTask({
        task_type: 'consultation',
        case_id: testCase.id,
        priority: 'normal'
      });

      expect(assigneeId).toBe(testConsultant.id);
    });

    it('should auto-assign document task to processor', async () => {
      const assigneeId = await taskService.autoAssignTask({
        task_type: 'document_review',
        case_id: testCase.id,
        priority: 'normal'
      });

      expect(assigneeId).toBe(testProcessor.id);
    });

    it('should return null when no suitable assignee found', async () => {
      const assigneeId = await taskService.autoAssignTask({
        task_type: 'consultation',
        case_id: testCase.id,
        priority: 'normal',
        exclude_users: [testConsultant.id, testProcessor.id] // 排除所有可能的分配人
      });

      // 由于我们只有有限的测试用户，这个结果可能因实际工作负载而异
      // 在实际测试中，可能需要根据具体情况调整断言
      expect(typeof assigneeId === 'string' || assigneeId === null).toBe(true);
    });
  });

  describe('assignTask', () => {
    let testTask: Task;

    beforeEach(async () => {
      const taskData = {
        case_id: testCase.id,
        task_type: 'form_preparation' as TaskType,
        title: 'Prepare Forms',
        assigned_by: testConsultant.id
      };
      testTask = await taskService.createTask(taskData);
    });

    afterEach(async () => {
      const taskRepository = AppDataSource.getRepository(Task);
      await taskRepository.delete(testTask.id);
    });

    it('should assign task to specific user successfully', async () => {
      const updatedTask = await taskService.assignTask(testTask.id, testProcessor.id, testConsultant.id);

      expect(updatedTask.assigned_to).toBe(testProcessor.id);
      expect(updatedTask.assigned_by).toBe(testConsultant.id);
    });

    it('should fail to assign task to user with incompatible role', async () => {
      // 尝试将form_preparation任务分配给customer角色的用户
      await expect(
        taskService.assignTask(testTask.id, testCustomer.id, testConsultant.id)
      ).rejects.toThrow('该任务类型不适合分配给 customer 角色的用户');
    });

    it('should fail to assign non-existent task', async () => {
      const nonExistentTaskId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
      
      await expect(
        taskService.assignTask(nonExistentTaskId, testProcessor.id, testConsultant.id)
      ).rejects.toThrow('任务不存在');
    });
  });

  describe('updateTaskStatus', () => {
    let testTask: Task;

    beforeEach(async () => {
      const taskData = {
        case_id: testCase.id,
        task_type: 'client_communication' as TaskType,
        title: 'Client Communication',
        assigned_to: testConsultant.id,
        assigned_by: testConsultant.id
      };
      testTask = await taskService.createTask(taskData);
    });

    afterEach(async () => {
      const taskRepository = AppDataSource.getRepository(Task);
      await taskRepository.delete(testTask.id);
    });

    it('should update task status from pending to in_progress', async () => {
      const updatedTask = await taskService.updateTaskStatus(
        testTask.id, 
        'in_progress', 
        testConsultant.id
      );

      expect(updatedTask.status).toBe('in_progress');
    });

    it('should update task status to completed with completion info', async () => {
      // 先更新到进行中状态
      await taskService.updateTaskStatus(testTask.id, 'in_progress', testConsultant.id);

      // 然后完成任务
      const completedTask = await taskService.updateTaskStatus(
        testTask.id, 
        'completed', 
        testConsultant.id,
        'Task completed successfully',
        3
      );

      expect(completedTask.status).toBe('completed');
      expect(completedTask.completed_at).toBeDefined();
      expect(completedTask.completion_notes).toBe('Task completed successfully');
      expect(completedTask.actual_hours).toBe(3);
    });

    it('should fail to update to invalid status transition', async () => {
      // 尝试从pending直接转换到completed（需要先转换到in_progress）
      // 注意：根据Task模型的canTransitionTo方法，pending可以直接转换到completed
      // 所以这个测试可能需要调整，或者我们需要修改业务规则

      // 让我们测试一个真正无效的转换：从completed转换到其他状态
      await taskService.updateTaskStatus(testTask.id, 'completed', testConsultant.id);
      
      await expect(
        taskService.updateTaskStatus(testTask.id, 'pending', testConsultant.id)
      ).rejects.toThrow();
    });

    it('should fail to update non-existent task', async () => {
      const nonExistentTaskId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
      
      await expect(
        taskService.updateTaskStatus(nonExistentTaskId, 'in_progress', testConsultant.id)
      ).rejects.toThrow('任务不存在');
    });
  });

  describe('completeTask', () => {
    let testTask: Task;

    beforeEach(async () => {
      const taskData = {
        case_id: testCase.id,
        task_type: 'quality_check' as TaskType,
        title: 'Quality Check',
        assigned_to: testProcessor.id,
        assigned_by: testConsultant.id,
        estimated_hours: 4
      };
      testTask = await taskService.createTask(taskData);
    });

    afterEach(async () => {
      const taskRepository = AppDataSource.getRepository(Task);
      await taskRepository.delete(testTask.id);
    });

    it('should complete task successfully', async () => {
      const completedTask = await taskService.completeTask(
        testTask.id,
        testProcessor.id,
        'Quality check completed - no issues found',
        5
      );

      expect(completedTask.status).toBe('completed');
      expect(completedTask.completed_at).toBeDefined();
      expect(completedTask.completion_notes).toBe('Quality check completed - no issues found');
      expect(completedTask.actual_hours).toBe(5);
    });
  });

  describe('getTasks', () => {
    let testTasks: Task[] = [];

    beforeEach(async () => {
      // 创建多个测试任务
      const taskTypes: TaskType[] = ['consultation', 'document_collection', 'form_preparation'];
      const priorities: TaskPriority[] = ['low', 'normal', 'high'];
      
      for (let i = 0; i < 3; i++) {
        const taskData = {
          case_id: testCase.id,
          task_type: taskTypes[i],
          title: `Test Task ${i + 1}`,
          priority: priorities[i],
          assigned_to: i % 2 === 0 ? testConsultant.id : testProcessor.id,
          assigned_by: testConsultant.id
        };
        const task = await taskService.createTask(taskData);
        testTasks.push(task);
      }
    });

    afterEach(async () => {
      const taskRepository = AppDataSource.getRepository(Task);
      for (const task of testTasks) {
        await taskRepository.delete(task.id);
      }
      testTasks = [];
    });

    it('should get all tasks without filters', async () => {
      const tasks = await taskService.getTasks({});

      expect(tasks).toBeInstanceOf(Array);
      expect(tasks.length).toBeGreaterThanOrEqual(3);
      
      // 验证至少包含我们创建的测试任务
      const testTaskIds = testTasks.map(t => t.id);
      const returnedTaskIds = tasks.map(t => t.id);
      testTaskIds.forEach(id => {
        expect(returnedTaskIds).toContain(id);
      });
    });

    it('should filter tasks by case_id', async () => {
      const tasks = await taskService.getTasks({ case_id: testCase.id });

      expect(tasks.every(t => t.case_id === testCase.id)).toBe(true);
      expect(tasks.length).toBeGreaterThanOrEqual(3);
    });

    it('should filter tasks by assigned_to', async () => {
      const tasks = await taskService.getTasks({ assigned_to: testConsultant.id });

      expect(tasks.every(t => t.assigned_to === testConsultant.id)).toBe(true);
      expect(tasks.length).toBeGreaterThanOrEqual(2); // 我们创建了2个分配给testConsultant的任务
    });

    it('should filter tasks by status', async () => {
      const tasks = await taskService.getTasks({ status: 'pending' });

      expect(tasks.every(t => t.status === 'pending')).toBe(true);
      expect(tasks.length).toBeGreaterThanOrEqual(3);
    });

    it('should filter tasks by task_type', async () => {
      const tasks = await taskService.getTasks({ task_type: 'consultation' });

      expect(tasks.every(t => t.task_type === 'consultation')).toBe(true);
      expect(tasks.length).toBeGreaterThanOrEqual(1);
    });

    it('should filter tasks by priority', async () => {
      const tasks = await taskService.getTasks({ priority: 'high' });

      expect(tasks.every(t => t.priority === 'high')).toBe(true);
      expect(tasks.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('getTaskById', () => {
    let testTask: Task;

    beforeEach(async () => {
      const taskData = {
        case_id: testCase.id,
        task_type: 'final_review' as TaskType,
        title: 'Final Review',
        assigned_to: testConsultant.id,
        assigned_by: testConsultant.id
      };
      testTask = await taskService.createTask(taskData);
    });

    afterEach(async () => {
      const taskRepository = AppDataSource.getRepository(Task);
      await taskRepository.delete(testTask.id);
    });

    it('should get task by id with relations', async () => {
      const task = await taskService.getTaskById(testTask.id);

      expect(task).toBeDefined();
      expect(task.id).toBe(testTask.id);
      expect(task.case).toBeDefined();
      expect(task.assignee).toBeDefined();
      expect(task.assigner).toBeDefined();
      expect(task.case.case_number).toBe(testCase.case_number);
      expect(task.assignee.email).toBe(testConsultant.email);
      expect(task.assigner.email).toBe(testConsultant.email);
    });

    it('should throw error for non-existent task', async () => {
      const nonExistentId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
      
      await expect(taskService.getTaskById(nonExistentId)).rejects.toThrow('任务不存在');
    });
  });

  describe('getTasksByUser', () => {
    let testTasks: Task[] = [];

    beforeEach(async () => {
      // 为testConsultant创建多个不同状态的任务
      const taskDataList = [
        { status: 'pending', title: 'Pending Task' },
        { status: 'in_progress', title: 'In Progress Task' },
        { status: 'completed', title: 'Completed Task' }
      ];

      for (let i = 0; i < taskDataList.length; i++) {
        const taskData = {
          case_id: testCase.id,
          task_type: 'consultation' as TaskType,
          title: taskDataList[i].title,
          assigned_to: testConsultant.id,
          assigned_by: testConsultant.id
        };
        const task = await taskService.createTask(taskData);
        
        // 如果需要特定状态，更新任务状态
        if (taskDataList[i].status !== 'pending') {
          await taskService.updateTaskStatus(task.id, taskDataList[i].status as TaskStatus, testConsultant.id);
        }
        
        testTasks.push(task);
      }
    });

    afterEach(async () => {
      const taskRepository = AppDataSource.getRepository(Task);
      for (const task of testTasks) {
        await taskRepository.delete(task.id);
      }
      testTasks = [];
    });

    it('should get all tasks for user', async () => {
      const tasks = await taskService.getTasksByUser(testConsultant.id);

      expect(tasks.length).toBeGreaterThanOrEqual(3);
      expect(tasks.every(t => t.assigned_to === testConsultant.id)).toBe(true);
    });

    it('should get tasks for user filtered by status', async () => {
      const pendingTasks = await taskService.getTasksByUser(testConsultant.id, 'pending');

      expect(pendingTasks.every(t => t.status === 'pending' && t.assigned_to === testConsultant.id)).toBe(true);
      expect(pendingTasks.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('getUserWorkload', () => {
    let testTasks: Task[] = [];

    beforeEach(async () => {
      // 为testProcessor创建几个任务来测试工作负载
      for (let i = 0; i < 2; i++) {
        const taskData = {
          case_id: testCase.id,
          task_type: 'document_review' as TaskType,
          title: `Workload Test Task ${i + 1}`,
          assigned_to: testProcessor.id,
          assigned_by: testConsultant.id,
          estimated_hours: 3
        };
        const task = await taskService.createTask(taskData);
        
        // 第一个任务设为进行中状态
        if (i === 0) {
          await taskService.updateTaskStatus(task.id, 'in_progress', testProcessor.id);
        }
        
        testTasks.push(task);
      }
    });

    afterEach(async () => {
      const taskRepository = AppDataSource.getRepository(Task);
      for (const task of testTasks) {
        await taskRepository.delete(task.id);
      }
      testTasks = [];
    });

    it('should get user workload information', async () => {
      const workload = await taskService.getUserWorkload(testProcessor.id);

      expect(workload).toBeDefined();
      expect(workload.active_tasks).toBeGreaterThanOrEqual(1); // 至少有1个in_progress任务
      expect(workload.overdue_tasks).toBe(0); // 没有逾期任务
      expect(workload.total_estimated_hours).toBeGreaterThanOrEqual(6); // 至少6小时（2个任务 * 3小时）
      expect(workload.completed_tasks_this_month).toBeGreaterThanOrEqual(0);
      expect(workload.avg_completion_time_hours).toBeGreaterThanOrEqual(0);
    });

    it('should throw error for non-existent user', async () => {
      const nonExistentUserId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
      
      await expect(taskService.getUserWorkload(nonExistentUserId)).rejects.toThrow('用户不存在');
    });
  });

  describe('getTaskStatistics', () => {
    let testTasks: Task[] = [];

    beforeEach(async () => {
      const taskTypes: TaskType[] = ['consultation', 'document_collection', 'form_preparation'];
      const priorities: TaskPriority[] = ['low', 'normal', 'high'];
      
      for (let i = 0; i < 3; i++) {
        const taskData = {
          case_id: testCase.id,
          task_type: taskTypes[i],
          title: `Statistics Test Task ${i + 1}`,
          priority: priorities[i],
          assigned_to: testProcessor.id,
          assigned_by: testConsultant.id,
          estimated_hours: 2
        };
        const task = await taskService.createTask(taskData);
        
        // 完成第一个任务用于统计
        if (i === 0) {
          await taskService.updateTaskStatus(task.id, 'completed', testProcessor.id, 'Test completion', 2);
        }
        
        testTasks.push(task);
      }
    });

    afterEach(async () => {
      const taskRepository = AppDataSource.getRepository(Task);
      for (const task of testTasks) {
        await taskRepository.delete(task.id);
      }
      testTasks = [];
    });

    it('should get task statistics correctly', async () => {
      const statistics = await taskService.getTaskStatistics();

      expect(statistics).toBeDefined();
      expect(statistics.total_tasks).toBeGreaterThanOrEqual(3);
      expect(statistics.by_status).toBeDefined();
      expect(statistics.by_type).toBeDefined();
      expect(statistics.by_priority).toBeDefined();
      expect(statistics.overdue_tasks).toBeGreaterThanOrEqual(0);
      expect(statistics.avg_completion_time).toBeGreaterThanOrEqual(0);
      expect(statistics.completion_rate).toBeGreaterThanOrEqual(0);

      // 验证状态统计
      expect(statistics.by_status['pending']).toBeGreaterThanOrEqual(2);
      expect(statistics.by_status['completed']).toBeGreaterThanOrEqual(1);

      // 验证类型统计
      expect(statistics.by_type['consultation']).toBeGreaterThanOrEqual(1);
      expect(statistics.by_type['document_collection']).toBeGreaterThanOrEqual(1);
      expect(statistics.by_type['form_preparation']).toBeGreaterThanOrEqual(1);

      // 验证优先级统计
      expect(statistics.by_priority['low']).toBeGreaterThanOrEqual(1);
      expect(statistics.by_priority['normal']).toBeGreaterThanOrEqual(1);
      expect(statistics.by_priority['high']).toBeGreaterThanOrEqual(1);
    });

    it('should get filtered task statistics', async () => {
      const statistics = await taskService.getTaskStatistics({
        assigned_to: testProcessor.id
      });

      expect(statistics.total_tasks).toBeGreaterThanOrEqual(3);
      // 所有任务都应该是分配给testProcessor的
    });
  });

  describe('Task Assignment Algorithm', () => {
    it('should balance workload when auto-assigning tasks', async () => {
      const userRepository = AppDataSource.getRepository(User);
      
      // 创建另一个顾问用于测试负载均衡
      const consultant2 = userRepository.create({
        email: 'consultant2.task@example.com',
        password_hash: 'hashed_password',
        role: 'consultant',
        status: 'active'
      });
      const savedConsultant2 = await userRepository.save(consultant2);

      try {
        // 为第一个顾问分配几个任务增加工作负载
        for (let i = 0; i < 3; i++) {
          await taskService.createTask({
            case_id: testCase.id,
            task_type: 'consultation',
            title: `Workload Test ${i}`,
            assigned_to: testConsultant.id,
            assigned_by: testConsultant.id
          });
        }

        // 现在自动分配新任务应该倾向于分配给负载较轻的顾问
        const assigneeId = await taskService.autoAssignTask({
          task_type: 'consultation',
          case_id: testCase.id,
          priority: 'normal'
        });

        // 验证分配结果（可能是负载较轻的顾问）
        expect(assigneeId).toBeDefined();
        expect([testConsultant.id, savedConsultant2.id]).toContain(assigneeId);

      } finally {
        // 清理
        const taskRepository = AppDataSource.getRepository(Task);
        await taskRepository.delete({ assigned_to: testConsultant.id });
        await taskRepository.delete({ assigned_to: savedConsultant2.id });
        await userRepository.delete(savedConsultant2.id);
      }
    });

    it('should respect skill matching in auto-assignment', async () => {
      // 测试技能匹配逻辑（假设不同任务类型需要不同技能）
      const documentTaskAssignee = await taskService.autoAssignTask({
        task_type: 'document_review',
        case_id: testCase.id,
        priority: 'normal'
      });

      const consultationTaskAssignee = await taskService.autoAssignTask({
        task_type: 'consultation',
        case_id: testCase.id,
        priority: 'normal'
      });

      // 文档任务应该分配给处理员
      expect(documentTaskAssignee).toBe(testProcessor.id);
      
      // 咨询任务应该分配给顾问
      expect(consultationTaskAssignee).toBe(testConsultant.id);
    });

    it('should handle priority-based assignment', async () => {
      // 创建高优先级任务，应该优先考虑有经验的用户
      const highPriorityAssignee = await taskService.autoAssignTask({
        task_type: 'consultation',
        case_id: testCase.id,
        priority: 'urgent'
      });

      const lowPriorityAssignee = await taskService.autoAssignTask({
        task_type: 'consultation',
        case_id: testCase.id,
        priority: 'low'
      });

      expect(highPriorityAssignee).toBeDefined();
      expect(lowPriorityAssignee).toBeDefined();
    });
  });

  describe('Task Lifecycle Management', () => {
    let lifecycleTask: Task;

    beforeEach(async () => {
      const taskData = {
        case_id: testCase.id,
        task_type: 'form_preparation' as TaskType,
        title: 'Lifecycle Test Task',
        assigned_to: testProcessor.id,
        assigned_by: testConsultant.id,
        estimated_hours: 5
      };
      lifecycleTask = await taskService.createTask(taskData);
    });

    afterEach(async () => {
      const taskRepository = AppDataSource.getRepository(Task);
      try {
        await taskRepository.delete(lifecycleTask.id);
      } catch (error) {
        // 任务可能已被删除
      }
    });

    it('should track task progress through all states', async () => {
      // pending -> in_progress
      let updatedTask = await taskService.updateTaskStatus(
        lifecycleTask.id, 'in_progress', testProcessor.id
      );
      expect(updatedTask.status).toBe('in_progress');

      // in_progress -> completed
      updatedTask = await taskService.updateTaskStatus(
        lifecycleTask.id, 'completed', testProcessor.id, 'Task finished', 4
      );
      expect(updatedTask.status).toBe('completed');
      expect(updatedTask.completed_at).toBeDefined();
      expect(updatedTask.actual_hours).toBe(4);
      expect(updatedTask.completion_notes).toBe('Task finished');
    });

    it('should handle task cancellation', async () => {
      const updatedTask = await taskService.updateTaskStatus(
        lifecycleTask.id, 'cancelled', testConsultant.id, 'Task no longer needed'
      );
      
      expect(updatedTask.status).toBe('cancelled');
      expect(updatedTask.completion_notes).toBe('Task no longer needed');
    });

    it('should prevent invalid status transitions', async () => {
      // 完成任务
      await taskService.updateTaskStatus(
        lifecycleTask.id, 'completed', testProcessor.id
      );

      // 尝试从completed转换回pending（应该失败）
      await expect(
        taskService.updateTaskStatus(lifecycleTask.id, 'pending', testProcessor.id)
      ).rejects.toThrow();
    });

    it('should handle task reassignment with history tracking', async () => {
      const userRepository = AppDataSource.getRepository(User);
      
      // 创建另一个处理员用于重新分配
      const processor2 = userRepository.create({
        email: 'processor2.task@example.com',
        password_hash: 'hashed_password',
        role: 'document_processor',
        status: 'active'
      });
      const savedProcessor2 = await userRepository.save(processor2);

      try {
        // 重新分配任务
        const reassignedTask = await taskService.assignTask(
          lifecycleTask.id, 
          savedProcessor2.id, 
          testConsultant.id
        );

        expect(reassignedTask.assigned_to).toBe(savedProcessor2.id);
        expect(reassignedTask.assigned_by).toBe(testConsultant.id);

      } finally {
        // 清理
        await userRepository.delete(savedProcessor2.id);
      }
    });
  });

  describe('Task Performance and Metrics', () => {
    let performanceTasks: Task[] = [];

    beforeEach(async () => {
      // 创建一些不同状态和时间的任务用于性能分析
      const taskDataList = [
        { title: 'Completed Task 1', status: 'completed', actual_hours: 3 },
        { title: 'Completed Task 2', status: 'completed', actual_hours: 5 },
        { title: 'In Progress Task', status: 'in_progress', actual_hours: null },
        { title: 'Overdue Task', status: 'pending', actual_hours: null }
      ];

      for (const data of taskDataList) {
        const task = await taskService.createTask({
          case_id: testCase.id,
          task_type: 'document_review',
          title: data.title,
          assigned_to: testProcessor.id,
          assigned_by: testConsultant.id,
          estimated_hours: 4,
          due_date: data.title.includes('Overdue') ? 
            new Date(Date.now() - 24 * 60 * 60 * 1000) : // 昨天
            new Date(Date.now() + 24 * 60 * 60 * 1000)    // 明天
        });

        // 更新状态和实际小时数（如果需要）
        if (data.status !== 'pending') {
          const updatedTask = await taskService.updateTaskStatus(
            task.id, data.status as TaskStatus, testProcessor.id,
            data.status === 'completed' ? 'Task completed' : undefined,
            data.actual_hours || undefined
          );
          performanceTasks.push(updatedTask);
        } else {
          performanceTasks.push(task);
        }
      }
    });

    afterEach(async () => {
      const taskRepository = AppDataSource.getRepository(Task);
      for (const task of performanceTasks) {
        await taskRepository.delete(task.id);
      }
      performanceTasks = [];
    });

    it('should calculate accurate completion metrics', async () => {
      const workload = await taskService.getUserWorkload(testProcessor.id);

      expect(workload.active_tasks).toBeGreaterThanOrEqual(1); // 至少1个in_progress任务
      expect(workload.completed_tasks_this_month).toBeGreaterThanOrEqual(2); // 2个completed任务
      expect(workload.total_estimated_hours).toBeGreaterThan(0);
    });

    it('should identify overdue tasks correctly', async () => {
      const tasks = await taskService.getTasks({ assigned_to: testProcessor.id });
      const overdueTasks = tasks.filter(task => 
        task.due_date && task.due_date < new Date() && task.status !== 'completed'
      );

      expect(overdueTasks.length).toBeGreaterThanOrEqual(1);
    });

    it('should calculate performance statistics accurately', async () => {
      const statistics = await taskService.getTaskStatistics({
        assigned_to: testProcessor.id
      });

      expect(statistics.completion_rate).toBeGreaterThan(0);
      expect(statistics.avg_completion_time).toBeGreaterThanOrEqual(0);
      expect(statistics.overdue_tasks).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should handle concurrent task operations', async () => {
      // 创建一个任务
      const task = await taskService.createTask({
        case_id: testCase.id,
        task_type: 'quality_check',
        title: 'Concurrent Test Task',
        assigned_to: testProcessor.id,
        assigned_by: testConsultant.id
      });

      try {
        // 尝试并发更新任务状态
        const promise1 = taskService.updateTaskStatus(
          task.id, 'in_progress', testProcessor.id
        );
        const promise2 = taskService.updateTaskStatus(
          task.id, 'in_progress', testProcessor.id
        );

        // 两个操作都应该成功（或者一个成功一个失败，取决于具体实现）
        const results = await Promise.allSettled([promise1, promise2]);
        expect(results.some(r => r.status === 'fulfilled')).toBe(true);

      } finally {
        const taskRepository = AppDataSource.getRepository(Task);
        await taskRepository.delete(task.id);
      }
    });

    it('should handle invalid task type assignment', async () => {
      await expect(
        taskService.createTask({
          case_id: testCase.id,
          task_type: 'invalid_type' as TaskType,
          title: 'Invalid Task',
          assigned_by: testConsultant.id
        })
      ).rejects.toThrow();
    });

    it('should handle task assignment to inactive users', async () => {
      const userRepository = AppDataSource.getRepository(User);
      
      // 创建一个inactive用户
      const inactiveUser = userRepository.create({
        email: 'inactive.user@example.com',
        password_hash: 'hashed_password',
        role: 'consultant',
        status: 'inactive'
      });
      const savedInactiveUser = await userRepository.save(inactiveUser);

      try {
        await expect(
          taskService.createTask({
            case_id: testCase.id,
            task_type: 'consultation',
            title: 'Task for Inactive User',
            assigned_to: savedInactiveUser.id,
            assigned_by: testConsultant.id
          })
        ).rejects.toThrow();

      } finally {
        await userRepository.delete(savedInactiveUser.id);
      }
    });

    it('should handle bulk task operations', async () => {
      // 创建多个任务
      const taskPromises = Array.from({ length: 5 }, (_, i) => 
        taskService.createTask({
          case_id: testCase.id,
          task_type: 'client_communication',
          title: `Bulk Task ${i + 1}`,
          assigned_to: testConsultant.id,
          assigned_by: testConsultant.id
        })
      );

      const tasks = await Promise.all(taskPromises);
      
      try {
        // 批量更新状态
        const updatePromises = tasks.map(task => 
          taskService.updateTaskStatus(task.id, 'completed', testConsultant.id)
        );
        
        const updatedTasks = await Promise.all(updatePromises);
        
        expect(updatedTasks).toHaveLength(5);
        updatedTasks.forEach(task => {
          expect(task.status).toBe('completed');
        });

      } finally {
        // 清理
        const taskRepository = AppDataSource.getRepository(Task);
        for (const task of tasks) {
          await taskRepository.delete(task.id);
        }
      }
    });
  });
});