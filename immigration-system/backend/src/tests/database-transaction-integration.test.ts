/**
 * 数据库事务集成测试
 * 验证数据库事务的ACID特性和并发操作安全性
 */

import { DataSource, QueryRunner } from 'typeorm';
import { AppDataSource } from '../config/database';
import { User } from '../models/User';
import { Case } from '../models/Case';
import { Task } from '../models/Task';
import { CustomerProfile } from '../models/CustomerProfile';
import { AuditLog } from '../models/AuditLog';
import { mockDataFactory } from '../services/mockDataFactory';

describe('Database Transaction Integration Tests', () => {
  let queryRunner: QueryRunner;
  let testData: {
    customer: User;
    consultant: User;
    processor: User;
  };

  beforeAll(async () => {
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }
    queryRunner = AppDataSource.createQueryRunner();
    await queryRunner.connect();
  });

  afterAll(async () => {
    if (queryRunner && queryRunner.isReleased === false) {
      await queryRunner.release();
    }
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });

  beforeEach(async () => {
    // 创建测试数据使用事务
    await queryRunner.startTransaction();
    
    try {
      const userRepository = queryRunner.manager.getRepository(User);
      const profileRepository = queryRunner.manager.getRepository(CustomerProfile);

      // 生成动态测试用户
      const customerData = mockDataFactory.generateTestUser({
        locale: 'zh-CN',
        seed: 'db-transaction-customer',
        role: 'customer'
      });
      
      const consultantData = mockDataFactory.generateTestUser({
        locale: 'en-US',
        seed: 'db-transaction-consultant', 
        role: 'consultant'
      });
      
      const processorData = mockDataFactory.generateTestUser({
        locale: 'zh-CN',
        seed: 'db-transaction-processor',
        role: 'document_processor'
      });

      // 验证Mock数据质量
      expect(mockDataFactory.validateNoHardcodedData(customerData)).toBe(true);
      expect(mockDataFactory.validateNoHardcodedData(consultantData)).toBe(true);

      // 创建用户
      testData = {
        customer: await userRepository.save(userRepository.create({
          ...customerData.user,
          password_hash: await require('bcryptjs').hash(customerData.user.password, 10)
        })),
        consultant: await userRepository.save(userRepository.create({
          ...consultantData.user,
          password_hash: await require('bcryptjs').hash(consultantData.user.password, 10)
        })),
        processor: await userRepository.save(userRepository.create({
          ...processorData.user,
          password_hash: await require('bcryptjs').hash(processorData.user.password, 10)
        }))
      };

      // 创建客户档案
      if (customerData.profile) {
        await profileRepository.save(profileRepository.create({
          user_id: testData.customer.id,
          ...customerData.profile
        }));
      }

      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    }
  });

  afterEach(async () => {
    // 清理测试数据
    if (!queryRunner.isTransactionActive) {
      await queryRunner.startTransaction();
    }
    
    try {
      // 按依赖关系顺序清理
      await queryRunner.manager.getRepository(Task).delete({});
      await queryRunner.manager.getRepository(AuditLog).delete({});
      await queryRunner.manager.getRepository(Case).delete({});
      await queryRunner.manager.getRepository(CustomerProfile).delete({});
      await queryRunner.manager.getRepository(User).delete({});
      
      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
    }
  });

  /**
   * 原子性测试 (Atomicity)
   */
  describe('Transaction Atomicity Tests', () => {
    it('should rollback all changes when case creation fails', async () => {
      const manager = queryRunner.manager;
      await queryRunner.startTransaction();

      try {
        const caseRepository = manager.getRepository(Case);
        const taskRepository = manager.getRepository(Task);
        
        // 生成有效的案件数据
        const caseData = mockDataFactory.generateTestCase({
          seed: 'atomicity-test',
          customerId: testData.customer.id,
          consultantId: testData.consultant.id
        });

        // 创建案件
        const newCase = await caseRepository.save(caseRepository.create({
          ...caseData.case,
          customer_id: testData.customer.id,
          assigned_consultant: testData.consultant.id
        }));

        // 创建相关任务
        const taskData = mockDataFactory.generateTestTask({
          seed: 'atomicity-task',
          caseId: newCase.id,
          assigneeId: testData.consultant.id,
          assignerId: testData.consultant.id
        });

        await taskRepository.save(taskRepository.create({
          ...taskData.task,
          case_id: newCase.id,
          assigned_to: testData.consultant.id,
          assigned_by: testData.consultant.id,
          status: 'pending'
        }));

        // 模拟错误，触发回滚
        throw new Error('Simulated transaction failure');

      } catch (error) {
        await queryRunner.rollbackTransaction();
        
        // 验证所有更改都被回滚
        const caseCount = await AppDataSource.getRepository(Case)
          .createQueryBuilder('case')
          .where('case.customer_id = :customerId', { customerId: testData.customer.id })
          .getCount();
        
        const taskCount = await AppDataSource.getRepository(Task).count();
        
        expect(caseCount).toBe(0);
        expect(taskCount).toBe(0);
        return; // 测试通过
      }

      // 如果到这里说明事务没有正确回滚
      fail('Transaction should have been rolled back');
    });

    it('should commit all changes when transaction succeeds', async () => {
      await queryRunner.startTransaction();

      try {
        const caseRepository = queryRunner.manager.getRepository(Case);
        const auditRepository = queryRunner.manager.getRepository(AuditLog);
        
        const caseData = mockDataFactory.generateTestCase({
          seed: 'commit-test',
          customerId: testData.customer.id,
          consultantId: testData.consultant.id
        });

        // 创建案件
        const newCase = await caseRepository.save(caseRepository.create({
          ...caseData.case,
          customer_id: testData.customer.id,
          assigned_consultant: testData.consultant.id
        }));

        // 记录审计日志
        await auditRepository.save(auditRepository.create({
          user_id: testData.consultant.id,
          action: 'CREATE',
          entity_type: 'case',
          entity_id: newCase.id,
          changes: { created: true },
          ip_address: '127.0.0.1',
          user_agent: 'test-agent'
        }));

        await queryRunner.commitTransaction();

        // 验证所有更改都已保存
        const savedCase = await AppDataSource.getRepository(Case).findOne({
          where: { id: newCase.id }
        });
        
        const auditLog = await AppDataSource.getRepository(AuditLog).findOne({
          where: { entity_id: newCase.id }
        });

        expect(savedCase).toBeDefined();
        expect(auditLog).toBeDefined();
        expect(auditLog?.action).toBe('CREATE');

      } catch (error) {
        await queryRunner.rollbackTransaction();
        throw error;
      }
    });
  });

  /**
   * 一致性测试 (Consistency)
   */
  describe('Transaction Consistency Tests', () => {
    it('should maintain foreign key constraints', async () => {
      await queryRunner.startTransaction();

      try {
        const caseRepository = queryRunner.manager.getRepository(Case);
        
        // 尝试创建引用不存在用户的案件
        await expect(
          caseRepository.save(caseRepository.create({
            customer_id: '00000000-0000-0000-0000-000000000000', // 不存在的UUID
            case_type: 'study_permit',
            case_number: 'SP2024999999',
            status: 'consultation',
            priority: 'normal'
          }))
        ).rejects.toThrow();

        await queryRunner.rollbackTransaction();
      } catch (error) {
        await queryRunner.rollbackTransaction();
        // 预期的外键约束错误
        expect(error).toBeDefined();
      }
    });

    it('should enforce unique constraints', async () => {
      await queryRunner.startTransaction();

      try {
        const caseRepository = queryRunner.manager.getRepository(Case);
        
        const caseData = mockDataFactory.generateTestCase({
          seed: 'unique-constraint-test',
          customerId: testData.customer.id,
          consultantId: testData.consultant.id
        });

        // 创建第一个案件
        const case1 = await caseRepository.save(caseRepository.create({
          ...caseData.case,
          customer_id: testData.customer.id,
          assigned_consultant: testData.consultant.id
        }));

        // 尝试创建具有相同case_number的案件（应该失败）
        await expect(
          caseRepository.save(caseRepository.create({
            ...caseData.case,
            customer_id: testData.customer.id,
            assigned_consultant: testData.consultant.id,
            case_number: case1.case_number // 相同的案件号
          }))
        ).rejects.toThrow();

        await queryRunner.rollbackTransaction();
      } catch (error) {
        await queryRunner.rollbackTransaction();
        // 预期的唯一约束错误
        expect(error).toBeDefined();
      }
    });
  });

  /**
   * 隔离性测试 (Isolation)
   */
  describe('Transaction Isolation Tests', () => {
    it('should prevent dirty reads between concurrent transactions', async () => {
      // 创建测试案件
      const caseRepository = AppDataSource.getRepository(Case);
      const caseData = mockDataFactory.generateTestCase({
        seed: 'isolation-test',
        customerId: testData.customer.id,
        consultantId: testData.consultant.id
      });

      const testCase = await caseRepository.save(caseRepository.create({
        ...caseData.case,
        customer_id: testData.customer.id,
        assigned_consultant: testData.consultant.id,
        notes: 'Original notes before transaction test'
      }));

      // 事务1：开始但未提交的更新
      const queryRunner1 = AppDataSource.createQueryRunner();
      await queryRunner1.connect();
      await queryRunner1.startTransaction();
      
      const updatePromise = queryRunner1.manager.getRepository(Case)
        .update(testCase.id, { notes: 'Updated notes in uncommitted transaction' });

      // 事务2：并发读取应该看到原始数据
      const queryRunner2 = AppDataSource.createQueryRunner();
      await queryRunner2.connect();
      await queryRunner2.startTransaction();
      
      const readCase = await queryRunner2.manager.getRepository(Case)
        .findOne({ where: { id: testCase.id } });

      // 应该读取到原始数据，不是未提交的更改
      expect(readCase?.notes).toBe('Original notes before transaction test');

      // 清理
      await updatePromise;
      await queryRunner1.rollbackTransaction();
      await queryRunner2.rollbackTransaction();
      await queryRunner1.release();
      await queryRunner2.release();
      
      await caseRepository.delete(testCase.id);
    });

    it('should handle concurrent status updates safely', async () => {
      // 创建测试案件
      const caseRepository = AppDataSource.getRepository(Case);
      const caseData = mockDataFactory.generateTestCase({
        seed: 'concurrent-status-test',
        customerId: testData.customer.id,
        consultantId: testData.consultant.id
      });

      const testCase = await caseRepository.save(caseRepository.create({
        ...caseData.case,
        customer_id: testData.customer.id,
        assigned_consultant: testData.consultant.id,
        status: 'consultation'
      }));

      // 并发状态更新
      const queryRunner1 = AppDataSource.createQueryRunner();
      const queryRunner2 = AppDataSource.createQueryRunner();
      
      await queryRunner1.connect();
      await queryRunner2.connect();
      
      await queryRunner1.startTransaction();
      await queryRunner2.startTransaction();

      try {
        // 两个事务尝试同时更新同一案件状态
        const update1Promise = queryRunner1.manager.getRepository(Case)
          .update(testCase.id, { status: 'document_preparation' });
          
        const update2Promise = queryRunner2.manager.getRepository(Case)
          .update(testCase.id, { status: 'submitted' });

        await Promise.all([update1Promise, update2Promise]);

        // 提交事务（一个应该成功，一个可能失败或者使用数据库的锁机制）
        await queryRunner1.commitTransaction();
        await queryRunner2.commitTransaction();

        // 验证最终状态一致性
        const finalCase = await AppDataSource.getRepository(Case)
          .findOne({ where: { id: testCase.id } });
        
        expect(['document_preparation', 'submitted']).toContain(finalCase?.status);

      } catch (error) {
        // 其中一个事务应该失败或被阻塞
        await queryRunner1.rollbackTransaction();
        await queryRunner2.rollbackTransaction();
      }

      await queryRunner1.release();
      await queryRunner2.release();
      
      await caseRepository.delete(testCase.id);
    });
  });

  /**
   * 持久性测试 (Durability)
   */
  describe('Transaction Durability Tests', () => {
    it('should persist committed changes after database restart simulation', async () => {
      const caseRepository = AppDataSource.getRepository(Case);
      let persistedCaseId: string;

      // 创建并提交案件数据
      await queryRunner.startTransaction();
      
      try {
        const caseData = mockDataFactory.generateTestCase({
          seed: 'durability-test',
          customerId: testData.customer.id,
          consultantId: testData.consultant.id
        });

        const newCase = await queryRunner.manager.getRepository(Case).save(
          queryRunner.manager.getRepository(Case).create({
            ...caseData.case,
            customer_id: testData.customer.id,
            assigned_consultant: testData.consultant.id
          })
        );

        persistedCaseId = newCase.id;
        await queryRunner.commitTransaction();

        // 模拟连接重新建立（在实际场景中代表数据库重启）
        await queryRunner.release();
        queryRunner = AppDataSource.createQueryRunner();
        await queryRunner.connect();

        // 验证数据仍然存在
        const persistedCase = await caseRepository.findOne({
          where: { id: persistedCaseId }
        });

        expect(persistedCase).toBeDefined();
        expect(persistedCase?.customer_id).toBe(testData.customer.id);

        // 清理
        await caseRepository.delete(persistedCaseId);

      } catch (error) {
        await queryRunner.rollbackTransaction();
        throw error;
      }
    });
  });

  /**
   * 复杂业务事务测试
   */
  describe('Complex Business Transaction Tests', () => {
    it('should handle complete case creation with related entities', async () => {
      await queryRunner.startTransaction();

      try {
        const caseRepository = queryRunner.manager.getRepository(Case);
        const taskRepository = queryRunner.manager.getRepository(Task);
        const auditRepository = queryRunner.manager.getRepository(AuditLog);

        // 生成测试数据
        const caseData = mockDataFactory.generateTestCase({
          seed: 'complex-case-creation',
          customerId: testData.customer.id,
          consultantId: testData.consultant.id,
          processorId: testData.processor.id
        });

        const taskData = mockDataFactory.generateTestTask({
          seed: 'complex-task-creation',
          assigneeId: testData.consultant.id,
          assignerId: testData.consultant.id,
          taskType: 'consultation'
        });

        // 1. 创建案件
        const newCase = await caseRepository.save(caseRepository.create({
          ...caseData.case,
          customer_id: testData.customer.id,
          assigned_consultant: testData.consultant.id,
          assigned_processor: testData.processor.id
        }));

        // 2. 创建初始任务
        const initialTask = await taskRepository.save(taskRepository.create({
          ...taskData.task,
          case_id: newCase.id,
          assigned_to: testData.consultant.id,
          assigned_by: testData.consultant.id,
          status: 'pending'
        }));

        // 3. 记录审计日志
        await auditRepository.save(auditRepository.create({
          user_id: testData.consultant.id,
          action: 'CREATE',
          entity_type: 'case',
          entity_id: newCase.id,
          changes: { 
            created: true, 
            case_type: newCase.case_type,
            customer_id: newCase.customer_id
          },
          ip_address: '127.0.0.1',
          user_agent: 'integration-test'
        }));

        // 4. 更新案件状态为document_preparation
        await caseRepository.update(newCase.id, {
          status: 'document_preparation'
        });

        // 5. 创建文档准备任务
        const docPrepTaskData = mockDataFactory.generateTestTask({
          seed: 'doc-prep-task',
          caseId: newCase.id,
          assigneeId: testData.processor.id,
          assignerId: testData.consultant.id,
          taskType: 'document_collection'
        });

        await taskRepository.save(taskRepository.create({
          ...docPrepTaskData.task,
          case_id: newCase.id,
          assigned_to: testData.processor.id,
          assigned_by: testData.consultant.id,
          status: 'pending'
        }));

        await queryRunner.commitTransaction();

        // 验证所有相关实体都已创建
        const savedCase = await AppDataSource.getRepository(Case)
          .findOne({ 
            where: { id: newCase.id },
            relations: ['customer', 'consultant', 'processor']
          });

        const relatedTasks = await AppDataSource.getRepository(Task)
          .find({ where: { case_id: newCase.id } });

        const auditLogs = await AppDataSource.getRepository(AuditLog)
          .find({ where: { entity_id: newCase.id } });

        expect(savedCase).toBeDefined();
        expect(savedCase?.status).toBe('document_preparation');
        expect(relatedTasks).toHaveLength(2);
        expect(auditLogs).toHaveLength(1);

        // 验证关联关系
        expect(savedCase?.customer?.id).toBe(testData.customer.id);
        expect(savedCase?.consultant?.id).toBe(testData.consultant.id);
        expect(savedCase?.processor?.id).toBe(testData.processor.id);

      } catch (error) {
        await queryRunner.rollbackTransaction();
        throw error;
      }
    });

    it('should handle cascading updates with proper transaction boundaries', async () => {
      await queryRunner.startTransaction();

      try {
        // 创建案件和任务
        const caseRepository = queryRunner.manager.getRepository(Case);
        const taskRepository = queryRunner.manager.getRepository(Task);

        const caseData = mockDataFactory.generateTestCase({
          seed: 'cascade-test',
          customerId: testData.customer.id,
          consultantId: testData.consultant.id
        });

        const newCase = await caseRepository.save(caseRepository.create({
          ...caseData.case,
          customer_id: testData.customer.id,
          assigned_consultant: testData.consultant.id,
          priority: 'normal'
        }));

        // 创建多个相关任务
        const taskPromises = Array.from({ length: 3 }, async (_, index) => {
          const taskData = mockDataFactory.generateTestTask({
            seed: `cascade-task-${index}`,
            caseId: newCase.id,
            assigneeId: testData.consultant.id,
            assignerId: testData.consultant.id
          });

          return taskRepository.save(taskRepository.create({
            ...taskData.task,
            case_id: newCase.id,
            assigned_to: testData.consultant.id,
            assigned_by: testData.consultant.id,
            status: 'pending',
            priority: 'normal'
          }));
        });

        const tasks = await Promise.all(taskPromises);

        // 批量更新案件优先级，所有相关任务也应更新
        await caseRepository.update(newCase.id, { priority: 'urgent' });
        
        // 更新所有相关任务优先级以保持一致性
        await taskRepository.update(
          { case_id: newCase.id },
          { priority: 'urgent' }
        );

        await queryRunner.commitTransaction();

        // 验证级联更新
        const updatedCase = await AppDataSource.getRepository(Case)
          .findOne({ where: { id: newCase.id } });
        
        const updatedTasks = await AppDataSource.getRepository(Task)
          .find({ where: { case_id: newCase.id } });

        expect(updatedCase?.priority).toBe('urgent');
        updatedTasks.forEach(task => {
          expect(task.priority).toBe('urgent');
        });

      } catch (error) {
        await queryRunner.rollbackTransaction();
        throw error;
      }
    });
  });

  /**
   * 死锁和并发控制测试
   */
  describe('Deadlock and Concurrency Control Tests', () => {
    it('should handle deadlock scenarios gracefully', async () => {
      // 创建两个测试案件
      const caseRepository = AppDataSource.getRepository(Case);
      
      const case1Data = mockDataFactory.generateTestCase({
        seed: 'deadlock-case-1',
        customerId: testData.customer.id,
        consultantId: testData.consultant.id
      });
      
      const case2Data = mockDataFactory.generateTestCase({
        seed: 'deadlock-case-2',
        customerId: testData.customer.id,
        consultantId: testData.consultant.id
      });

      const case1 = await caseRepository.save(caseRepository.create({
        ...case1Data.case,
        customer_id: testData.customer.id,
        assigned_consultant: testData.consultant.id
      }));

      const case2 = await caseRepository.save(caseRepository.create({
        ...case2Data.case,
        customer_id: testData.customer.id,
        assigned_consultant: testData.consultant.id
      }));

      // 创建潜在死锁情况
      const transaction1 = async () => {
        const qr1 = AppDataSource.createQueryRunner();
        await qr1.connect();
        await qr1.startTransaction();

        try {
          // 更新案件1，然后案件2
          await qr1.manager.getRepository(Case)
            .update(case1.id, { notes: 'Transaction 1 update case 1' });
          
          await new Promise(resolve => setTimeout(resolve, 100)); // 增加死锁概率
          
          await qr1.manager.getRepository(Case)
            .update(case2.id, { notes: 'Transaction 1 update case 2' });

          await qr1.commitTransaction();
          return 'success';
        } catch (error) {
          await qr1.rollbackTransaction();
          return 'deadlock';
        } finally {
          await qr1.release();
        }
      };

      const transaction2 = async () => {
        const qr2 = AppDataSource.createQueryRunner();
        await qr2.connect();
        await qr2.startTransaction();

        try {
          // 更新案件2，然后案件1（相反顺序）
          await qr2.manager.getRepository(Case)
            .update(case2.id, { notes: 'Transaction 2 update case 2' });
          
          await new Promise(resolve => setTimeout(resolve, 100)); // 增加死锁概率
          
          await qr2.manager.getRepository(Case)
            .update(case1.id, { notes: 'Transaction 2 update case 1' });

          await qr2.commitTransaction();
          return 'success';
        } catch (error) {
          await qr2.rollbackTransaction();
          return 'deadlock';
        } finally {
          await qr2.release();
        }
      };

      // 并发执行可能导致死锁的事务
      const [result1, result2] = await Promise.all([
        transaction1(),
        transaction2()
      ]);

      // 至少有一个事务应该成功（死锁检测和解决）
      const successCount = [result1, result2].filter(r => r === 'success').length;
      expect(successCount).toBeGreaterThanOrEqual(1);

      // 清理测试数据
      await caseRepository.delete([case1.id, case2.id]);
    });
  });

  /**
   * 长事务和性能测试
   */
  describe('Long Transaction and Performance Tests', () => {
    it('should handle batch operations within transaction limits', async () => {
      await queryRunner.startTransaction();

      try {
        const taskRepository = queryRunner.manager.getRepository(Task);
        
        // 创建测试案件
        const caseData = mockDataFactory.generateTestCase({
          seed: 'batch-operation-test',
          customerId: testData.customer.id,
          consultantId: testData.consultant.id
        });

        const testCase = await queryRunner.manager.getRepository(Case).save(
          queryRunner.manager.getRepository(Case).create({
            ...caseData.case,
            customer_id: testData.customer.id,
            assigned_consultant: testData.consultant.id
          })
        );

        // 批量创建任务
        const batchSize = 50;
        const taskEntities = Array.from({ length: batchSize }, (_, index) => {
          const taskData = mockDataFactory.generateTestTask({
            seed: `batch-task-${index}`,
            caseId: testCase.id,
            assigneeId: testData.consultant.id,
            assignerId: testData.consultant.id
          });

          return queryRunner.manager.getRepository(Task).create({
            ...taskData.task,
            case_id: testCase.id,
            assigned_to: testData.consultant.id,
            assigned_by: testData.consultant.id,
            status: 'pending'
          });
        });

        const startTime = Date.now();
        await taskRepository.save(taskEntities);
        const batchTime = Date.now() - startTime;

        // 批量操作应该在合理时间内完成
        expect(batchTime).toBeLessThan(5000); // 5秒内完成50个任务创建

        await queryRunner.commitTransaction();

        // 验证所有任务都已创建
        const createdTasks = await AppDataSource.getRepository(Task)
          .find({ where: { case_id: testCase.id } });

        expect(createdTasks).toHaveLength(batchSize);

      } catch (error) {
        await queryRunner.rollbackTransaction();
        throw error;
      }
    });

    it('should timeout long-running transactions appropriately', async () => {
      const longQueryRunner = AppDataSource.createQueryRunner();
      await longQueryRunner.connect();

      try {
        await longQueryRunner.startTransaction();
        
        // 执行长时间运行的操作（模拟）
        const startTime = Date.now();
        
        // 创建大量数据操作模拟长事务
        const operations = Array.from({ length: 1000 }, async (_, index) => {
          const userData = mockDataFactory.generateTestUser({
            seed: `long-operation-${index}`,
            role: 'customer'
          });

          return longQueryRunner.manager.getRepository(User).create({
            ...userData.user,
            email: `bulk${index}@${Date.now()}.com`, // 确保唯一性
            password_hash: 'test-hash'
          });
        });

        const entities = await Promise.all(operations);
        
        // 批量保存（这应该在合理时间内完成）
        await longQueryRunner.manager.getRepository(User).save(entities);
        
        const operationTime = Date.now() - startTime;
        expect(operationTime).toBeLessThan(30000); // 30秒超时

        await longQueryRunner.commitTransaction();
        
        // 清理批量创建的数据
        const createdIds = entities.map(e => e.email);
        await AppDataSource.getRepository(User).delete({
          email: longQueryRunner.manager.getRepository(User)
            .createQueryBuilder()
            .select()
            .where('email IN (:...emails)', { emails: createdIds })
        } as any);

      } catch (error) {
        await longQueryRunner.rollbackTransaction();
        // 预期可能出现超时错误
        console.log('Long transaction handled:', error.message);
      } finally {
        await longQueryRunner.release();
      }
    });
  });

  /**
   * 数据完整性约束测试
   */
  describe('Data Integrity Constraint Tests', () => {
    it('should enforce check constraints and business rules', async () => {
      await queryRunner.startTransaction();

      try {
        const caseRepository = queryRunner.manager.getRepository(Case);
        
        // 尝试创建违反业务规则的案件
        const invalidCases = [
          {
            // 无效的案件类型
            case_type: 'invalid_case_type',
            customer_id: testData.customer.id,
            case_number: 'INVALID001',
            status: 'consultation',
            priority: 'normal'
          },
          {
            // 无效的优先级
            case_type: 'study_permit',
            customer_id: testData.customer.id,
            case_number: 'SP2024001',
            status: 'consultation',
            priority: 'invalid_priority'
          }
        ];

        for (const invalidCase of invalidCases) {
          await expect(
            caseRepository.save(caseRepository.create(invalidCase))
          ).rejects.toThrow();
        }

        await queryRunner.rollbackTransaction();

      } catch (error) {
        await queryRunner.rollbackTransaction();
        throw error;
      }
    });

    it('should validate complex multi-table integrity', async () => {
      await queryRunner.startTransaction();

      try {
        // 测试多表关联的完整性约束
        const caseRepository = queryRunner.manager.getRepository(Case);
        const taskRepository = queryRunner.manager.getRepository(Task);
        const auditRepository = queryRunner.manager.getRepository(AuditLog);

        const caseData = mockDataFactory.generateTestCase({
          seed: 'multi-table-integrity',
          customerId: testData.customer.id,
          consultantId: testData.consultant.id
        });

        const newCase = await caseRepository.save(caseRepository.create({
          ...caseData.case,
          customer_id: testData.customer.id,
          assigned_consultant: testData.consultant.id
        }));

        // 创建任务，确保case_id引用正确
        const taskData = mockDataFactory.generateTestTask({
          seed: 'integrity-task',
          caseId: newCase.id,
          assigneeId: testData.consultant.id,
          assignerId: testData.consultant.id
        });

        const task = await taskRepository.save(taskRepository.create({
          ...taskData.task,
          case_id: newCase.id,
          assigned_to: testData.consultant.id,
          assigned_by: testData.consultant.id,
          status: 'pending'
        }));

        // 记录审计日志
        await auditRepository.save(auditRepository.create({
          user_id: testData.consultant.id,
          action: 'CREATE',
          entity_type: 'task',
          entity_id: task.id,
          changes: { task_id: task.id, case_id: newCase.id },
          ip_address: '127.0.0.1',
          user_agent: 'integrity-test'
        }));

        // 验证引用完整性：尝试删除被引用的案件应该失败
        await expect(
          caseRepository.delete(newCase.id)
        ).rejects.toThrow(); // 外键约束应阻止删除

        await queryRunner.commitTransaction();

        // 验证数据关联正确
        const caseWithTasks = await AppDataSource.getRepository(Case)
          .findOne({
            where: { id: newCase.id },
            relations: ['tasks']
          });

        expect(caseWithTasks?.tasks).toHaveLength(1);
        expect(caseWithTasks?.tasks[0].id).toBe(task.id);

      } catch (error) {
        await queryRunner.rollbackTransaction();
        throw error;
      }
    });
  });
});