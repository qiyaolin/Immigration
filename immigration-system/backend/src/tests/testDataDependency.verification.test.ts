/**
 * TestDataDependencyManager verification test
 * Tests the fixed foreign key constraint handling
 */

import { AppDataSource } from '../config/database';
import TestDataDependencyManager from './testDataDependencyManager';
import { mockDataFactory } from '../services/mockDataFactory';

describe('TestDataDependencyManager - Foreign Key Fix Verification', () => {
  let manager: TestDataDependencyManager;

  beforeAll(async () => {
    // 使用测试数据库连接
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }
    manager = new TestDataDependencyManager(AppDataSource.dataSource);
  });

  afterAll(async () => {
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });

  beforeEach(async () => {
    // 清理测试数据
    await AppDataSource.dataSource.synchronize(true);
  });

  describe('Entity Creation Sequence', () => {
    it('should create entities in correct dependency order for case workflow', async () => {
      const sessionId = 'test-case-workflow-fk';
      
      // 创建测试场景
      const scenario = await manager.createTestScenario(sessionId, 'case_workflow', {
        entityCount: 2,
        seed: 'fk-test-workflow'
      });

      // 验证实体创建成功
      expect(scenario.users).toHaveLength(5); // 3 staff + 2 customer users
      expect(scenario.customers).toHaveLength(2);
      expect(scenario.cases).toHaveLength(2);
      expect(scenario.tasks).toHaveLength(4); // 2 per case
      expect(scenario.documents).toHaveLength(2);

      // 验证外键关系正确
      for (const case_ of scenario.cases) {
        expect(case_.customer_id).toBeDefined();
        // 验证customer_id确实引用User表，不是CustomerProfile表
        const userExists = scenario.users.some(u => u.id === case_.customer_id);
        expect(userExists).toBe(true);
      }

      for (const task of scenario.tasks) {
        expect(task.case_id).toBeDefined();
        expect(task.assigned_by).toBeDefined();
        
        // 验证case存在
        const caseExists = scenario.cases.some(c => c.id === task.case_id);
        expect(caseExists).toBe(true);
        
        // 验证分配用户存在
        const assigneeExists = scenario.users.some(u => u.id === task.assigned_to);
        const assignerExists = scenario.users.some(u => u.id === task.assigned_by);
        expect(assigneeExists).toBe(true);
        expect(assignerExists).toBe(true);
      }

      await manager.cleanupTestSession(sessionId);
    });

    it('should create entities in correct dependency order for document review', async () => {
      const sessionId = 'test-document-review-fk';
      
      const scenario = await manager.createTestScenario(sessionId, 'document_review', {
        entityCount: 2,
        seed: 'fk-test-review'
      });

      // 验证ReviewTask的所有外键
      for (const review of scenario.reviews) {
        expect(review.document_id).toBeDefined();
        expect(review.case_id).toBeDefined();
        expect(review.assigned_to).toBeDefined();

        // 验证document存在
        const documentExists = scenario.documents.some(d => d.id === review.document_id);
        expect(documentExists).toBe(true);
        
        // 验证case存在
        const caseExists = scenario.cases.some(c => c.id === review.case_id);
        expect(caseExists).toBe(true);
        
        // 验证reviewer存在
        const reviewerExists = scenario.users.some(u => u.id === review.assigned_to);
        expect(reviewerExists).toBe(true);
      }

      // 验证Annotation的外键
      for (const annotation of scenario.annotations) {
        expect(annotation.document_id).toBeDefined();
        expect(annotation.created_by).toBeDefined();

        // 验证document存在
        const documentExists = scenario.documents.some(d => d.id === annotation.document_id);
        expect(documentExists).toBe(true);
        
        // 验证creator存在
        const creatorExists = scenario.users.some(u => u.id === annotation.created_by);
        expect(creatorExists).toBe(true);
      }

      await manager.cleanupTestSession(sessionId);
    });

    it('should validate session data correctly with fixed validation rules', async () => {
      const sessionId = 'test-validation-fk';
      
      await manager.createTestSession(sessionId, { seed: 'validation-test' });
      
      // 添加用户
      manager.addDependency(sessionId, 'user1', 'user');
      
      // 添加客户（依赖用户）
      manager.addDependency(sessionId, 'customer1', 'customer', ['user1']);
      
      // 添加案例（依赖用户，不是客户）
      manager.addDependency(sessionId, 'case1', 'case', ['user1']);
      
      // 创建实体
      await manager.createTestData(sessionId);
      
      // 验证会话数据
      const validation = await manager.validateSessionData(sessionId);
      
      expect(validation.isValid).toBe(true);
      expect(validation.errors).toHaveLength(0);
      
      // 检查会话统计
      const stats = manager.getSessionStats(sessionId);
      expect(stats).not.toBeNull();
      expect(stats!.entityCount).toBe(3);
      expect(stats!.types.user).toBe(1);
      expect(stats!.types.customer).toBe(1);
      expect(stats!.types.case).toBe(1);

      await manager.cleanupTestSession(sessionId);
    });
  });

  describe('Foreign Key Constraint Handling', () => {
    it('should enforce strict foreign key validation', async () => {
      const sessionId = 'test-strict-validation';
      
      await manager.createTestSession(sessionId, { seed: 'strict-test' });
      
      // 尝试创建没有依赖的案例（应该失败）
      manager.addDependency(sessionId, 'orphan-case', 'case', []);
      
      // 应该在创建时抛出错误
      await expect(manager.createTestData(sessionId)).rejects.toThrow(
        'Case entity missing required customer_id foreign key'
      );

      await manager.cleanupTestSession(sessionId);
    });

    it('should handle complex dependency chains correctly', async () => {
      const sessionId = 'test-complex-dependencies';
      
      await manager.createTestSession(sessionId, { seed: 'complex-test' });
      
      // 创建复杂的依赖链：User -> CustomerProfile -> Case -> Document -> ReviewTask -> Annotation
      manager.addDependency(sessionId, 'user1', 'user', [], 6);
      manager.addDependency(sessionId, 'customer1', 'customer', ['user1'], 5);
      manager.addDependency(sessionId, 'case1', 'case', ['user1'], 4); // Case依赖User，不是Customer
      manager.addDependency(sessionId, 'doc1', 'document', ['case1', 'user1'], 3);
      manager.addDependency(sessionId, 'review1', 'review', ['doc1', 'case1', 'user1'], 2);
      manager.addDependency(sessionId, 'annotation1', 'annotation', ['doc1', 'user1'], 1);
      
      // 创建所有实体
      await expect(manager.createTestData(sessionId)).resolves.not.toThrow();
      
      // 验证会话数据
      const validation = await manager.validateSessionData(sessionId);
      expect(validation.isValid).toBe(true);
      expect(validation.errors).toHaveLength(0);

      await manager.cleanupTestSession(sessionId);
    });
  });
});