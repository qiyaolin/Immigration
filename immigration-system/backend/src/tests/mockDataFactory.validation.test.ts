import { AppDataSource } from '../config/database';
import { mockDataFactory } from '../services/mockDataFactory';
import { TaskService } from '../services/task.service';
import { CaseService } from '../services/case.service';
import { User } from '../models/User';
import { CustomerProfile } from '../models/CustomerProfile';
import { Case } from '../models/Case';
import { Task } from '../models/Task';

describe('Mock Data Factory Validation', () => {
  let taskService: TaskService;
  let caseService: CaseService;

  beforeAll(async () => {
    // 初始化测试数据库连接
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }

    taskService = new TaskService();
    caseService = new CaseService();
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

  describe('Dynamic Mock Data Generation', () => {
    it('should generate consistent data with the same seed', () => {
      const seed = 'consistent-test-seed';
      
      const user1 = mockDataFactory.generateUserData({ seed, locale: 'zh-CN' });
      const user2 = mockDataFactory.generateUserData({ seed, locale: 'zh-CN' });
      
      expect(user1.first_name).toBe(user2.first_name);
      expect(user1.last_name).toBe(user2.last_name);
      expect(user1.email).toBe(user2.email);
      expect(user1.phone).toBe(user2.phone);
    });

    it('should generate different data with different seeds', () => {
      const user1 = mockDataFactory.generateUserData({ seed: 'seed1', locale: 'en-US' });
      const user2 = mockDataFactory.generateUserData({ seed: 'seed2', locale: 'en-US' });
      
      expect(user1.first_name).not.toBe(user2.first_name);
      expect(user1.email).not.toBe(user2.email);
    });

    it('should generate locale-appropriate data', () => {
      const chineseUser = mockDataFactory.generateTestUser({ 
        seed: 'locale-test-zh', 
        locale: 'zh-CN',
        role: 'customer' 
      });
      
      const englishUser = mockDataFactory.generateTestUser({ 
        seed: 'locale-test-en', 
        locale: 'en-US',
        role: 'customer' 
      });

      expect(chineseUser.profile?.chinese_name).toBeDefined();
      expect(englishUser.profile?.chinese_name).toBeUndefined();
      
      // 验证生成的数据没有硬编码模式
      expect(mockDataFactory.validateNoHardcodedData([chineseUser, englishUser])).toBe(true);
    });
  });

  describe('Hardcoded Data Validation', () => {
    it('should reject hardcoded patterns', () => {
      const hardcodedData = {
        name: '张文案',
        email: 'zhang@company.com',
        passport: 'A1234567'
      };

      expect(mockDataFactory.validateNoHardcodedData(hardcodedData)).toBe(false);
    });

    it('should accept valid dynamic data', () => {
      const validData = mockDataFactory.generateCustomerData({ 
        seed: 'validation-test',
        locale: 'zh-CN' 
      });

      expect(mockDataFactory.validateNoHardcodedData(validData)).toBe(true);
    });

    it('should validate complex nested data structures', () => {
      const complexData = {
        customer: mockDataFactory.generateTestUser({ 
          seed: 'complex-customer', 
          role: 'customer' 
        }),
        case: mockDataFactory.generateTestCase({ 
          seed: 'complex-case' 
        }),
        task: mockDataFactory.generateTestTask({ 
          seed: 'complex-task' 
        })
      };

      expect(mockDataFactory.validateNoHardcodedData(complexData)).toBe(true);
    });
  });

  describe('UI Configuration Compliance', () => {
    it('should generate case descriptions longer than 50 characters', () => {
      const caseData = mockDataFactory.generateCaseData({ seed: 'ui-validation-test' });
      
      expect(caseData.description.length).toBeGreaterThan(50);
      expect(mockDataFactory.validateNoHardcodedData(caseData)).toBe(true);
    });

    it('should generate task descriptions longer than 50 characters', () => {
      const taskData = mockDataFactory.generateTestTask({ seed: 'task-ui-validation' });
      
      expect(taskData.task.description.length).toBeGreaterThan(50);
      expect(taskData.task.title.length).toBeGreaterThan(10);
      expect(mockDataFactory.validateNoHardcodedData(taskData)).toBe(true);
    });

    it('should generate valid passport number format', () => {
      const customerData = mockDataFactory.generateCustomerData({ seed: 'passport-test' });
      
      // Passport number should be 6-15 alphanumeric characters
      expect(customerData.passport_number).toMatch(/^[A-Z0-9]{6,15}$/);
      expect(mockDataFactory.validateNoHardcodedData(customerData)).toBe(true);
    });
  });

  describe('Complete Workflow Integration', () => {
    it('should create complete workflow with dynamic data', async () => {
      const userRepository = AppDataSource.getRepository(User);
      const customerProfileRepository = AppDataSource.getRepository(CustomerProfile);

      // 生成完整的测试用户生态系统
      const customerData = mockDataFactory.generateTestUser({
        locale: 'zh-CN',
        seed: 'workflow-customer',
        role: 'customer'
      });

      const consultantData = mockDataFactory.generateTestUser({
        locale: 'en-US',
        seed: 'workflow-consultant',
        role: 'consultant'
      });

      const processorData = mockDataFactory.generateTestUser({
        locale: 'en-US',
        seed: 'workflow-processor',
        role: 'document_processor'
      });

      // 验证所有生成的数据都没有硬编码模式
      expect(mockDataFactory.validateNoHardcodedData([customerData, consultantData, processorData])).toBe(true);

      // 创建用户
      const customer = await userRepository.save(userRepository.create({
        email: customerData.user.email,
        password_hash: 'hashed_password',
        role: 'customer',
        status: 'active'
      }));

      const consultant = await userRepository.save(userRepository.create({
        email: consultantData.user.email,
        password_hash: 'hashed_password',
        role: 'consultant',
        status: 'active'
      }));

      const processor = await userRepository.save(userRepository.create({
        email: processorData.user.email,
        password_hash: 'hashed_password',
        role: 'document_processor',
        status: 'active'
      }));

      // 创建客户档案
      await customerProfileRepository.save(customerProfileRepository.create({
        user_id: customer.id,
        first_name: customerData.profile!.first_name,
        last_name: customerData.profile!.last_name,
        chinese_name: customerData.profile!.chinese_name,
        phone: customerData.profile!.phone,
        preferred_language: customerData.profile!.preferred_language as 'zh-CN' | 'zh-TW' | 'en' | 'fr'
      }));

      // 生成并创建案件
      const caseData = mockDataFactory.generateTestCase({
        seed: 'workflow-case',
        customerId: customer.id,
        consultantId: consultant.id,
        processorId: processor.id
      });

      expect(mockDataFactory.validateNoHardcodedData(caseData)).toBe(true);

      const createdCase = await caseService.createCase({
        customer_id: customer.id,
        case_type: caseData.case.case_type,
        assigned_consultant: consultant.id,
        assigned_processor: processor.id,
        priority: caseData.case.priority,
        notes: caseData.case.description
      });

      // 生成并创建任务
      const taskData = mockDataFactory.generateTestTask({
        seed: 'workflow-task',
        caseId: createdCase.id,
        assigneeId: processor.id,
        assignerId: consultant.id,
        taskType: 'document_review'
      });

      expect(mockDataFactory.validateNoHardcodedData(taskData)).toBe(true);
      expect(taskData.task.description.length).toBeGreaterThan(50);

      const createdTask = await taskService.createTask({
        case_id: createdCase.id,
        task_type: taskData.task.task_type as any,
        title: taskData.task.title,
        description: taskData.task.description,
        priority: taskData.task.priority as any,
        assigned_to: processor.id,
        assigned_by: consultant.id
      });

      // 验证创建的实体
      expect(createdCase).toBeDefined();
      expect(createdCase.customer_id).toBe(customer.id);
      expect(createdCase.case_number).toMatch(/^[A-Z]{2,3}\d{10}$/);

      expect(createdTask).toBeDefined();
      expect(createdTask.case_id).toBe(createdCase.id);
      expect(createdTask.assigned_to).toBe(processor.id);
      expect(createdTask.assigned_by).toBe(consultant.id);

      // 测试任务分配功能（使用增强的事务支持）
      const reassignedTask = await taskService.assignTask(
        createdTask.id,
        consultant.id,
        consultant.id
      );

      expect(reassignedTask.assigned_to).toBe(consultant.id);

      // 测试任务状态更新（使用增强的事务支持）
      const updatedTask = await taskService.updateTaskStatus(
        createdTask.id,
        'in_progress',
        consultant.id,
        'Started working on the task'
      );

      expect(updatedTask.status).toBe('in_progress');

      // 清理创建的数据
      await userRepository.remove([customer, consultant, processor]);
    });
  });

  describe('Enhanced TaskService Transaction Support', () => {
    it('should handle task assignment with proper validation', async () => {
      const userRepository = AppDataSource.getRepository(User);
      
      // 创建测试数据
      const consultantData = mockDataFactory.generateTestUser({
        seed: 'transaction-consultant',
        role: 'consultant'
      });

      const processorData = mockDataFactory.generateTestUser({
        seed: 'transaction-processor', 
        role: 'document_processor'
      });

      const customerData = mockDataFactory.generateTestUser({
        seed: 'transaction-customer',
        role: 'customer'
      });

      // 验证没有硬编码数据
      expect(mockDataFactory.validateNoHardcodedData([consultantData, processorData, customerData])).toBe(true);

      const consultant = await userRepository.save(userRepository.create({
        email: consultantData.user.email,
        password_hash: 'hashed_password',
        role: 'consultant',
        status: 'active'
      }));

      const processor = await userRepository.save(userRepository.create({
        email: processorData.user.email,
        password_hash: 'hashed_password',
        role: 'document_processor',
        status: 'active'
      }));

      const customer = await userRepository.save(userRepository.create({
        email: customerData.user.email,
        password_hash: 'hashed_password',
        role: 'customer',
        status: 'active'
      }));

      // 创建案件和任务以测试事务功能
      const caseData = mockDataFactory.generateTestCase({
        seed: 'transaction-case',
        customerId: customer.id,
        consultantId: consultant.id
      });

      const createdCase = await caseService.createCase({
        customer_id: customer.id,
        case_type: caseData.case.case_type,
        assigned_consultant: consultant.id,
        priority: caseData.case.priority,
        notes: caseData.case.description
      });

      const taskData = mockDataFactory.generateTestTask({
        seed: 'transaction-task',
        caseId: createdCase.id,
        assigneeId: consultant.id,
        assignerId: consultant.id
      });

      const createdTask = await taskService.createTask({
        case_id: createdCase.id,
        task_type: taskData.task.task_type as any,
        title: taskData.task.title,
        description: taskData.task.description,
        priority: taskData.task.priority as any,
        assigned_to: consultant.id,
        assigned_by: consultant.id
      });

      // 测试增强的任务分配功能
      const reassignedTask = await taskService.assignTask(
        createdTask.id,
        processor.id,
        consultant.id
      );

      expect(reassignedTask.assigned_to).toBe(processor.id);

      // 测试无效分配应该失败
      await expect(taskService.assignTask(
        createdTask.id,
        'invalid-user-id',
        consultant.id
      )).rejects.toThrow();

      // 清理
      await userRepository.remove([consultant, processor, customer]);
    });
  });

  describe('Enhanced Mock Data Type Validation', () => {
    it('should validate entity structure and types', () => {
      const validCustomerData = mockDataFactory.generateCustomerData({ 
        seed: 'entity-validation-test',
        locale: 'zh-CN' 
      });

      const validationResult = mockDataFactory.validateEntity(validCustomerData);
      expect(validationResult.isValid).toBe(true);
      expect(validationResult.errors.length).toBe(0);
    });

    it('should detect invalid entity data', () => {
      const invalidData = {
        email: 'invalid-email',
        passport_number: '123', // Too short
        preferred_language: 'invalid-lang',
        description: 'short' // Less than 50 characters
      };

      const validationResult = mockDataFactory.validateEntity(invalidData);
      expect(validationResult.isValid).toBe(false);
      expect(validationResult.errors.length).toBeGreaterThan(0);
      expect(validationResult.warnings.length).toBeGreaterThan(0);
    });

    it('should validate hardcoded data patterns with detailed reporting', () => {
      const hardcodedData = {
        name: '张文案',
        email: 'zhang@company.com',
        passport: 'A1234567'
      };

      const report = mockDataFactory.validateHardcodedDataDetailed(hardcodedData);
      expect(report.isValid).toBe(false);
      expect(report.detectedPatterns.length).toBeGreaterThan(0);
      expect(report.recommendations.length).toBeGreaterThan(0);
    });

    it('should validate UI configuration compatibility', () => {
      const formData = mockDataFactory.generateTestCase({ seed: 'ui-validation-test' });
      
      const uiReport = mockDataFactory.validateUICompatibility(formData.case);
      expect(uiReport.isValid).toBe(true);
      expect(uiReport.fieldValidations.length).toBeGreaterThan(0);
      
      // Validate that description meets UI requirements
      const descriptionValidation = uiReport.fieldValidations.find(v => v.fieldName === 'description');
      expect(descriptionValidation?.isValid).toBe(true);
    });

    it('should detect UI compatibility issues', () => {
      const invalidFormData = {
        description: 'short', // Less than 50 characters required by UI
        title: 'x', // Less than 10 characters
        passport_number: '123', // Invalid format
        email: 'invalid-email',
        preferred_language: 'invalid'
      };

      const uiReport = mockDataFactory.validateUICompatibility(invalidFormData);
      expect(uiReport.isValid).toBe(false);
      
      // Check specific field validations
      const fieldErrors = uiReport.fieldValidations.filter(f => !f.isValid);
      expect(fieldErrors.length).toBeGreaterThan(0);
    });
  });

  describe('UI Configuration Alignment Validation System', () => {
    it('should validate all Mock data fields against UI configuration requirements', () => {
      const testSession = mockDataFactory.generateTestUser({
        seed: 'ui-alignment-test',
        locale: 'zh-CN',
        role: 'customer'
      });

      // Validate user data aligns with UI requirements
      const userValidation = mockDataFactory.validateUICompatibility(testSession.user);
      expect(userValidation.isValid).toBe(true);

      // Validate profile data aligns with UI requirements
      if (testSession.profile) {
        const profileValidation = mockDataFactory.validateUICompatibility(testSession.profile);
        expect(profileValidation.isValid).toBe(true);
        
        // Verify specific UI configuration requirements
        expect(testSession.profile.preferred_language).toBeDefined();
        expect(['zh-CN', 'zh-TW', 'en', 'fr']).toContain(testSession.profile.preferred_language);
        
        if (testSession.profile.passport_number) {
          expect(testSession.profile.passport_number).toMatch(/^[A-Z0-9]{6,15}$/);
        }
      }
    });

    it('should generate case data that passes UI validation requirements', () => {
      const caseData = mockDataFactory.generateTestCase({
        seed: 'case-ui-validation',
        customerId: 'test-customer-id',
        consultantId: 'test-consultant-id'
      });

      // Validate case description meets UI minimum length requirement
      expect(caseData.case.description.length).toBeGreaterThan(50);
      
      // Validate UI compatibility
      const uiValidation = mockDataFactory.validateUICompatibility(caseData.case);
      expect(uiValidation.isValid).toBe(true);

      // Ensure no hardcoded data
      expect(mockDataFactory.validateNoHardcodedData(caseData)).toBe(true);
    });

    it('should generate task data that meets UI field requirements', () => {
      const taskData = mockDataFactory.generateTestTask({
        seed: 'task-ui-validation',
        caseId: 'test-case-id',
        assigneeId: 'test-assignee-id',
        taskType: 'document_review'
      });

      // Validate task title and description meet UI requirements
      expect(taskData.task.title.length).toBeGreaterThan(10);
      expect(taskData.task.description.length).toBeGreaterThan(50);
      
      // Validate UI compatibility
      const uiValidation = mockDataFactory.validateUICompatibility(taskData.task);
      expect(uiValidation.isValid).toBe(true);

      // Ensure no hardcoded data
      expect(mockDataFactory.validateNoHardcodedData(taskData)).toBe(true);
    });

    it('should provide detailed validation reports for UI misalignment', () => {
      const invalidFormData = {
        description: 'Too short', // < 50 characters
        title: 'x', // < 10 characters  
        passport_number: 'INVALID', // Wrong format
        email: 'not-an-email',
        preferred_language: 'xx' // Invalid language code
      };

      const report = mockDataFactory.validateUICompatibility(invalidFormData);
      expect(report.isValid).toBe(false);
      
      // Check that all problematic fields are detected
      const invalidFields = report.fieldValidations.filter(f => !f.isValid);
      expect(invalidFields.length).toBe(5); // All 5 fields should be invalid
      
      // Check specific error messages
      const descriptionError = invalidFields.find(f => f.fieldName === 'description');
      expect(descriptionError?.errors[0]).toContain('must be at least 50 characters');
      
      const titleError = invalidFields.find(f => f.fieldName === 'title');
      expect(titleError?.errors[0]).toContain('must be at least 10 characters');
    });

    it('should validate complex nested data structures for UI alignment', () => {
      const complexTestData = {
        user: mockDataFactory.generateTestUser({
          seed: 'complex-ui-test-user',
          locale: 'zh-CN',
          role: 'customer'
        }),
        case: mockDataFactory.generateTestCase({
          seed: 'complex-ui-test-case'
        }),
        task: mockDataFactory.generateTestTask({
          seed: 'complex-ui-test-task',
          taskType: 'consultation'
        })
      };

      // Validate each component
      expect(mockDataFactory.validateUICompatibility(complexTestData.user.user).isValid).toBe(true);
      if (complexTestData.user.profile) {
        expect(mockDataFactory.validateUICompatibility(complexTestData.user.profile).isValid).toBe(true);
      }
      expect(mockDataFactory.validateUICompatibility(complexTestData.case.case).isValid).toBe(true);
      expect(mockDataFactory.validateUICompatibility(complexTestData.task.task).isValid).toBe(true);

      // Ensure no hardcoded data in the entire structure
      expect(mockDataFactory.validateNoHardcodedData(complexTestData)).toBe(true);
    });
  });

  describe('Data Consistency and Seed Validation', () => {
    it('should maintain data consistency across multiple generations', () => {
      const seed = 'consistency-test-seed';
      const iterations = 10;
      
      const firstGeneration = mockDataFactory.generateTestUser({ 
        seed, 
        locale: 'zh-CN', 
        role: 'customer' 
      });
      
      // 生成相同种子的数据多次，验证一致性
      for (let i = 0; i < iterations; i++) {
        const currentGeneration = mockDataFactory.generateTestUser({ 
          seed, 
          locale: 'zh-CN', 
          role: 'customer' 
        });
        
        expect(currentGeneration.user.first_name).toBe(firstGeneration.user.first_name);
        expect(currentGeneration.user.last_name).toBe(firstGeneration.user.last_name);
        expect(currentGeneration.user.email).toBe(firstGeneration.user.email);
        expect(currentGeneration.profile?.passport_number).toBe(firstGeneration.profile?.passport_number);
        
        // 验证每次生成的数据都没有硬编码模式
        expect(mockDataFactory.validateNoHardcodedData(currentGeneration)).toBe(true);
      }
    });

    it('should generate unique data for different seeds', () => {
      const baseSeeds = ['seed-a', 'seed-b', 'seed-c', 'seed-d', 'seed-e'];
      const generatedEmails = new Set<string>();
      const generatedPassports = new Set<string>();
      
      baseSeeds.forEach(seed => {
        const userData = mockDataFactory.generateTestUser({ 
          seed, 
          locale: 'en-US', 
          role: 'customer' 
        });
        
        // 验证邮箱和护照号码的唯一性
        expect(generatedEmails.has(userData.user.email)).toBe(false);
        expect(generatedPassports.has(userData.profile?.passport_number || '')).toBe(false);
        
        generatedEmails.add(userData.user.email);
        if (userData.profile?.passport_number) {
          generatedPassports.add(userData.profile.passport_number);
        }
        
        // 验证没有硬编码数据
        expect(mockDataFactory.validateNoHardcodedData(userData)).toBe(true);
      });
    });
  });
});