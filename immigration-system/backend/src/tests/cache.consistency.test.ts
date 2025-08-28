import { DataSource } from 'typeorm';
import { CacheService } from '../services/cache.service';
import { FormService, FormTemplate } from '../services/form.service';
import { mockDataFactory } from '../services/mockDataFactory';
import { v4 as uuidv4 } from 'uuid';
import { createClient } from 'redis';

describe('Cache Consistency Tests', () => {
  let dataSource: DataSource;
  let cacheService: CacheService;
  let formService: FormService;
  let testUserId: string;
  let testFormId: string;
  let testRedisClient: any;

  beforeAll(async () => {
    // 初始化测试环境
    const { AppDataSource } = await import('../config/database');
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }
    dataSource = AppDataSource.dataSource;
    
    cacheService = new CacheService();
    formService = new FormService(dataSource);
    
    // 创建测试专用Redis客户端连接到正确端口
    testRedisClient = createClient({
      socket: {
        host: 'localhost',
        port: 6380 // 测试环境Redis端口
      }
    });

    try {
      await testRedisClient.connect();
      console.log('Test Redis connected successfully');
    } catch (error) {
      console.warn('Redis connection failed, tests may not work:', error);
    }

    // 生成测试用户和表格ID
    const authData = mockDataFactory.generateAuthData({ seed: 'cache-test-user' });
    testUserId = authData.userId;
    testFormId = uuidv4();
  }, 60000);

  afterAll(async () => {
    // 清理测试缓存
    if (testRedisClient?.isOpen) {
      await testRedisClient.flushDb();
      await testRedisClient.quit();
    }
    
    const { AppDataSource } = await import('../config/database');
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });

  beforeEach(async () => {
    // 每个测试前清理Redis
    if (testRedisClient?.isOpen) {
      await testRedisClient.flushDb();
    }
  });

  describe('表格模板缓存一致性', () => {
    test('模板缓存与数据源一致性', async () => {
      // 第一次调用 - 应该从数据源加载并缓存
      const templates1 = await formService.getFormTemplates();
      expect(templates1).toBeDefined();
      expect(templates1.length).toBeGreaterThan(0);

      // 验证模板已缓存
      const cachedList = await cacheService.getCachedTemplateList();
      expect(cachedList).toBeDefined();
      expect(cachedList?.length).toBe(templates1.length);

      // 第二次调用 - 应该从缓存获取
      const templates2 = await formService.getFormTemplates();
      expect(templates2).toEqual(templates1);

      // 验证模板内容一致性
      for (const template of templates1) {
        const cachedTemplate = await cacheService.getCachedFormTemplate(template.form_type);
        expect(cachedTemplate).toEqual(template);
      }
    });

    test('单个模板缓存一致性', async () => {
      const formType = 'IMM0008';
      
      // 通过getFormTemplate获取（应该触发缓存）
      const service = formService as any; // 访问私有方法用于测试
      const template1 = await service.getFormTemplate(formType);
      expect(template1).toBeDefined();

      // 验证缓存存在
      const cachedTemplate = await cacheService.getCachedFormTemplate(formType);
      expect(cachedTemplate).toEqual(template1);

      // 再次获取应该从缓存返回
      const template2 = await service.getFormTemplate(formType);
      expect(template2).toEqual(template1);
    });

    test('模板缓存清除一致性', async () => {
      // 先缓存一些模板
      await formService.getFormTemplates();
      
      // 验证缓存存在
      const cachedList = await cacheService.getCachedTemplateList();
      expect(cachedList?.length).toBeGreaterThan(0);

      // 清除缓存
      const clearResult = await formService.clearTemplateCache();
      expect(clearResult).toBe(true);

      // 验证缓存已清除
      const clearedList = await cacheService.getCachedTemplateList();
      expect(clearedList).toBeNull();
    });
  });

  describe('用户会话缓存一致性', () => {
    test('会话数据缓存与更新一致性', async () => {
      const sessionData = {
        userId: testUserId,
        lastAccessed: new Date(),
        isActive: true,
        metadata: {
          email: 'test@example.com',
          role: 'case_worker'
        }
      };

      // 缓存会话数据
      const cacheResult = await cacheService.cacheUserSession(testUserId, sessionData);
      expect(cacheResult).toBe(true);

      // 获取会话数据
      const retrievedSession = await cacheService.getUserSession(testUserId);
      expect(retrievedSession).toBeDefined();
      expect(retrievedSession?.userId).toBe(testUserId);
      expect(retrievedSession?.isActive).toBe(true);

      // 验证通过FormService获取会话的一致性
      const sessionFromService = await formService.getUserSession(testUserId);
      expect(sessionFromService?.userId).toBe(testUserId);
    });

    test('会话FormID更新一致性', async () => {
      // 更新会话中的FormID
      const updateResult = await cacheService.updateSessionFormId(testUserId, testFormId);
      expect(updateResult).toBe(true);

      // 验证更新后的会话数据
      const session = await cacheService.getUserSession(testUserId);
      expect(session?.formId).toBe(testFormId);
      expect(session?.userId).toBe(testUserId);
    });

    test('活跃会话列表一致性', async () => {
      const testUser2 = mockDataFactory.generateAuthData({ seed: 'session-test-user2' }).userId;
      const testUser3 = mockDataFactory.generateAuthData({ seed: 'session-test-user3' }).userId;

      // 创建多个活跃会话
      await cacheService.cacheUserSession(testUserId, {
        userId: testUserId,
        lastAccessed: new Date(),
        isActive: true
      });

      await cacheService.cacheUserSession(testUser2, {
        userId: testUser2,
        lastAccessed: new Date(),
        isActive: true
      });

      await cacheService.cacheUserSession(testUser3, {
        userId: testUser3,
        lastAccessed: new Date(),
        isActive: false // 非活跃
      });

      // 获取活跃会话
      const activeSessions = await cacheService.getActiveUserSessions();
      expect(activeSessions.length).toBe(2); // 只包含活跃会话
      
      const userIds = activeSessions.map(s => s.userId);
      expect(userIds).toContain(testUserId);
      expect(userIds).toContain(testUser2);
      expect(userIds).not.toContain(testUser3);
    });
  });

  describe('表格草稿缓存一致性', () => {
    test('草稿保存与获取一致性', async () => {
      const formData = mockDataFactory.generateIRCCForm('IMM0008', { 
        locale: 'en-CA', 
        validData: true, 
        seed: 'save-get-test' 
      });
      
      // 保存草稿
      const saveResult = await cacheService.saveFormDraft(testFormId, testUserId, formData);
      expect(saveResult).toBe(true);

      // 获取草稿
      const draft = await cacheService.getFormDraft(testFormId, testUserId);
      expect(draft).toBeDefined();
      expect(draft?.formId).toBe(testFormId);
      expect(draft?.userId).toBe(testUserId);
      expect(draft?.formData).toEqual(formData);

      // 验证通过FormService的一致性
      const draftFromService = await formService.getFormDraft(testFormId, testUserId);
      expect(draftFromService?.formData).toEqual(formData);
    });

    test('用户草稿列表一致性', async () => {
      const form1Data = mockDataFactory.generateIRCCForm('IMM0008', { 
        locale: 'en-CA', 
        validData: true, 
        seed: 'draft1' 
      });
      const form2Data = mockDataFactory.generateIRCCForm('work_permit', { 
        locale: 'en-CA', 
        validData: true, 
        seed: 'draft2' 
      });
      const testForm2Id = uuidv4();

      // 保存多个草稿
      await cacheService.saveFormDraft(testFormId, testUserId, form1Data);
      await cacheService.saveFormDraft(testForm2Id, testUserId, form2Data);

      // 等待确保时间戳不同
      await new Promise(resolve => setTimeout(resolve, 10));

      // 获取用户所有草稿
      const drafts = await cacheService.getUserDrafts(testUserId);
      expect(drafts.length).toBe(2);

      // 验证排序（最新的在前）
      expect(drafts[0].lastSaved >= drafts[1].lastSaved).toBe(true);

      // 验证通过FormService的一致性
      const draftsFromService = await formService.getUserDrafts(testUserId);
      expect(draftsFromService.length).toBe(2);
    });

    test('草稿删除一致性', async () => {
      const formData = mockDataFactory.generateIRCCForm('IMM0008', { 
        locale: 'en-CA', 
        validData: true, 
        seed: 'delete-test' 
      });
      
      // 先保存草稿
      await cacheService.saveFormDraft(testFormId, testUserId, formData);
      
      // 验证草稿存在
      const draftBefore = await cacheService.getFormDraft(testFormId, testUserId);
      expect(draftBefore).toBeDefined();

      // 删除草稿
      const deleteResult = await cacheService.deleteFormDraft(testFormId, testUserId);
      expect(deleteResult).toBe(true);

      // 验证草稿已删除
      const draftAfter = await cacheService.getFormDraft(testFormId, testUserId);
      expect(draftAfter).toBeNull();

      // 验证通过FormService的一致性
      const draftFromService = await formService.getFormDraft(testFormId, testUserId);
      expect(draftFromService).toBeNull();
    });
  });

  describe('缓存过期和TTL一致性', () => {
    test('表格模板缓存TTL', async () => {
      // 获取模板（触发缓存）
      await formService.getFormTemplates();
      
      // 检查缓存TTL
      const keys = await redisClient.keys('form_template:*');
      expect(keys.length).toBeGreaterThan(0);

      for (const key of keys) {
        const ttl = await redisClient.ttl(key);
        expect(ttl).toBeGreaterThan(0); // 应该有过期时间
        expect(ttl).toBeLessThanOrEqual(86400); // 不超过24小时
      }
    });

    test('用户会话缓存TTL', async () => {
      await cacheService.cacheUserSession(testUserId, {
        userId: testUserId,
        lastAccessed: new Date(),
        isActive: true
      });

      const ttl = await redisClient.ttl(`user_session:${testUserId}`);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(1800); // 不超过30分钟
    });

    test('表格草稿缓存TTL', async () => {
      const formData = mockDataFactory.generateIRCCForm('IMM0008', { 
        locale: 'en-CA', 
        validData: true, 
        seed: 'concurrent-test' 
      });
      
      await cacheService.saveFormDraft(testFormId, testUserId, formData);

      const ttl = await redisClient.ttl(`form_draft:${testFormId}:${testUserId}`);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(3600); // 不超过1小时
    });
  });

  describe('缓存故障恢复测试', () => {
    test('Redis连接失败时的降级处理', async () => {
      // 模拟Redis连接失败
      await redisClient.quit();

      // FormService应该仍能正常工作（不使用缓存）
      const templates = await formService.getFormTemplates();
      expect(templates).toBeDefined();
      expect(templates.length).toBeGreaterThan(0);

      // 重新连接Redis用于后续测试
      await redisClient.connect();
    });

    test('缓存数据损坏时的处理', async () => {
      // 写入无效数据到缓存
      await redisClient.set('form_template:test', 'invalid-json-data');

      // 获取模板时应该优雅处理错误
      const cachedTemplate = await cacheService.getCachedFormTemplate('test');
      expect(cachedTemplate).toBeNull(); // 应该返回null而不是抛异常
    });
  });

  describe('并发访问一致性', () => {
    test('并发缓存操作一致性', async () => {
      const formData1 = mockDataFactory.generateIRCCForm('IMM0008', { 
        locale: 'en-CA', 
        validData: true, 
        seed: 'test1' 
      });
      const formData2 = mockDataFactory.generateIRCCForm('work_permit', { 
        locale: 'en-CA', 
        validData: true, 
        seed: 'test2' 
      });

      // 并发保存不同用户的草稿  
      const user2 = mockDataFactory.generateAuthData({ seed: 'cache-test-user2' }).userId;
      
      const promises = [
        cacheService.saveFormDraft(testFormId, testUserId, formData1),
        cacheService.saveFormDraft(testFormId, user2, formData2)
      ];

      const results = await Promise.all(promises);
      expect(results[0]).toBe(true);
      expect(results[1]).toBe(true);

      // 验证两个草稿都正确保存且独立
      const draft1 = await cacheService.getFormDraft(testFormId, testUserId);
      const draft2 = await cacheService.getFormDraft(testFormId, user2);

      expect(draft1?.formData).toEqual(formData1);
      expect(draft2?.formData).toEqual(formData2);
      expect(draft1?.formData).not.toEqual(draft2?.formData);
    });

    test('高频读写操作一致性', async () => {
      const formData = mockDataFactory.generateIRCCForm('IMM0008', { 
        locale: 'en-CA', 
        validData: true, 
        seed: 'highfreq' 
      });
      
      // 快速连续更新草稿
      const updatePromises = Array(10).fill(null).map(async (_, index) => {
        const updatedData = { ...formData, sequence: index };
        return cacheService.saveFormDraft(testFormId, testUserId, updatedData);
      });

      const results = await Promise.all(updatePromises);
      expect(results.every(r => r === true)).toBe(true);

      // 验证最终状态
      const finalDraft = await cacheService.getFormDraft(testFormId, testUserId);
      expect(finalDraft).toBeDefined();
      expect(finalDraft?.formData.sequence).toBeDefined();
    });
  });

  describe('缓存统计和监控', () => {
    test('缓存统计准确性', async () => {
      // 创建一些缓存数据
      await formService.getFormTemplates(); // 缓存模板
      await cacheService.cacheUserSession(testUserId, {
        userId: testUserId,
        lastAccessed: new Date(),
        isActive: true
      });
      await cacheService.saveFormDraft(testFormId, testUserId, { test: 'data' });

      // 获取统计信息
      const stats = await cacheService.getCacheStats();
      
      expect(stats.totalKeys).toBeGreaterThan(0);
      expect(stats.formTemplates).toBeGreaterThan(0);
      expect(stats.userSessions).toBe(1);
      expect(stats.formDrafts).toBe(1);
      expect(stats.memoryUsage).toBeDefined();
    });

    test('Redis健康检查', async () => {
      const pingResult = await cacheService.ping();
      expect(pingResult).toBe(true);
    });
  });

  describe('数据完整性验证', () => {
    test('草稿数据完整性', async () => {
      const originalData = mockDataFactory.generateIRCCForm('IMM0008', { 
        locale: 'en-CA', 
        validData: true, 
        seed: 'integrity-test' 
      });
      
      // 确保生成的数据不包含硬编码内容
      const dataString = JSON.stringify(originalData);
      const hardcodedPatterns = [
        '张文案', '李复核', 'John Smith', '约翰·史密斯',
        'A1234567', 'zhang@company.com', 'li@company.com',
        'test@example.com', 'user-1', 'case-001'
      ];

      hardcodedPatterns.forEach(pattern => {
        expect(dataString).not.toContain(pattern);
      });

      // 保存并验证完整性
      await cacheService.saveFormDraft(testFormId, testUserId, originalData);
      const retrievedDraft = await cacheService.getFormDraft(testFormId, testUserId);
      
      expect(retrievedDraft?.formData).toEqual(originalData);
    });

    test('缓存版本控制', async () => {
      const data1 = { version: 1, data: 'first' };
      const data2 = { version: 2, data: 'second' };

      // 保存第一个版本
      await cacheService.saveFormDraft(testFormId, testUserId, data1);
      const draft1 = await cacheService.getFormDraft(testFormId, testUserId);
      
      // 等待确保时间戳不同
      await new Promise(resolve => setTimeout(resolve, 10));

      // 保存第二个版本
      await cacheService.saveFormDraft(testFormId, testUserId, data2);
      const draft2 = await cacheService.getFormDraft(testFormId, testUserId);

      // 验证版本递增
      expect(draft2?.version).toBeGreaterThan(draft1?.version!);
      expect(draft2?.formData).toEqual(data2);
    });
  });

  describe('缓存清理和维护', () => {
    test('过期草稿清理', async () => {
      // 手动设置一个没有TTL的key来模拟异常情况
      await redisClient.set(`form_draft:${testFormId}:${testUserId}`, JSON.stringify({
        formId: testFormId,
        userId: testUserId,
        formData: { test: 'data' },
        lastSaved: new Date(),
        version: Date.now()
      }));

      // 验证key存在
      const exists = await redisClient.exists(`form_draft:${testFormId}:${testUserId}`);
      expect(exists).toBe(1);

      // 执行清理
      const cleanedCount = await cacheService.cleanupExpiredDrafts();
      expect(cleanedCount).toBeGreaterThanOrEqual(0);
    });

    test('全量缓存清除', async () => {
      // 创建一些缓存数据
      await formService.getFormTemplates();
      await cacheService.cacheUserSession(testUserId, {
        userId: testUserId,
        lastAccessed: new Date(),
        isActive: true
      });

      // 验证数据存在
      const statsBefore = await cacheService.getCacheStats();
      expect(statsBefore.totalKeys).toBeGreaterThan(0);

      // 清空所有缓存
      const clearResult = await cacheService.clearAllCache();
      expect(clearResult).toBe(true);

      // 验证缓存已清空
      const statsAfter = await cacheService.getCacheStats();
      expect(statsAfter.totalKeys).toBe(0);
    });
  });
});