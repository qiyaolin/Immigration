import { FormTemplate } from '../services/form.service';
import { FormType } from '../models/Form';
import { mockDataFactory } from '../services/mockDataFactory';

// 模拟Redis客户端
const mockRedisClient = {
  isConnected: true,
  data: new Map<string, { value: string; ttl?: number; expiry?: number }>(),
  
  async setEx(key: string, ttl: number, value: string): Promise<void> {
    this.data.set(key, { 
      value, 
      ttl, 
      expiry: Date.now() + (ttl * 1000) 
    });
  },
  
  async get(key: string): Promise<string | null> {
    const item = this.data.get(key);
    if (!item) return null;
    
    if (item.expiry && Date.now() > item.expiry) {
      this.data.delete(key);
      return null;
    }
    
    return item.value;
  },
  
  async del(key: string | string[]): Promise<number> {
    if (Array.isArray(key)) {
      let deletedCount = 0;
      key.forEach(k => {
        if (this.data.delete(k)) deletedCount++;
      });
      return deletedCount;
    } else {
      return this.data.delete(key) ? 1 : 0;
    }
  },
  
  async keys(pattern: string): Promise<string[]> {
    const regex = new RegExp(pattern.replace(/\*/g, '.*'));
    return Array.from(this.data.keys()).filter(key => regex.test(key));
  },
  
  async flushDb(): Promise<void> {
    this.data.clear();
  },
  
  async ping(): Promise<string> {
    return 'PONG';
  },
  
  async ttl(key: string): Promise<number> {
    const item = this.data.get(key);
    if (!item || !item.expiry) return -1;
    
    const remaining = Math.floor((item.expiry - Date.now()) / 1000);
    return remaining > 0 ? remaining : -2;
  },
  
  async dbSize(): Promise<number> {
    return this.data.size;
  },
  
  async info(section: string): Promise<string> {
    return `used_memory_human:1.5M`;
  },
  
  multi() {
    const operations: Array<() => Promise<any>> = [];
    return {
      setEx: (key: string, ttl: number, value: string) => {
        operations.push(() => mockRedisClient.setEx(key, ttl, value));
        return this;
      },
      exec: async () => {
        await Promise.all(operations.map(op => op()));
        return operations.map(() => ['OK']);
      }
    };
  }
};

// 模拟redisClient模块
jest.mock('../config/redis', () => ({
  redisClient: mockRedisClient
}));

import { CacheService, SessionData, FormDraft } from '../services/cache.service';

describe('Cache Service Basic Tests', () => {
  let cacheService: CacheService;
  let testUserId: string;
  let testFormId: string;

  beforeAll(() => {
    cacheService = new CacheService();
    
    // 生成测试ID
    const authData = mockDataFactory.generateAuthData({ seed: 'basic-cache-test' });
    testUserId = authData.userId;
    testFormId = 'form-test-12345';
  });

  beforeEach(async () => {
    // 清理模拟Redis数据
    await mockRedisClient.flushDb();
  });

  describe('基础缓存功能', () => {
    test('基础设置和获取', async () => {
      const testData = { test: 'value', number: 42 };
      
      // 设置缓存
      const setResult = await cacheService.set('test-key', testData, { ttl: 3600 });
      expect(setResult).toBe(true);

      // 获取缓存
      const retrievedData = await cacheService.get('test-key');
      expect(retrievedData).toEqual(testData);
    });

    test('键前缀功能', async () => {
      const testData = { prefixed: true };
      
      await cacheService.set('test', testData, { keyPrefix: 'prefix', ttl: 3600 });
      
      const retrieved = await cacheService.get('test', 'prefix');
      expect(retrieved).toEqual(testData);
      
      const withoutPrefix = await cacheService.get('test');
      expect(withoutPrefix).toBeNull();
    });

    test('缓存删除', async () => {
      await cacheService.set('delete-test', { data: true });
      
      // 验证存在
      const beforeDelete = await cacheService.get('delete-test');
      expect(beforeDelete).toEqual({ data: true });
      
      // 删除
      const deleteResult = await cacheService.delete('delete-test');
      expect(deleteResult).toBe(true);
      
      // 验证已删除
      const afterDelete = await cacheService.get('delete-test');
      expect(afterDelete).toBeNull();
    });
  });

  describe('表格模板缓存', () => {
    test('单个模板缓存', async () => {
      const template: FormTemplate = {
        form_type: 'IMM0008' as FormType,
        name: 'Test Template',
        description: 'Test Description',
        version: '1.0',
        fields: [
          {
            name: 'test_field',
            type: 'text',
            required: true,
            label: 'Test Field'
          }
        ],
        sections: []
      };

      // 缓存模板
      const cacheResult = await cacheService.cacheFormTemplate('IMM0008', template);
      expect(cacheResult).toBe(true);

      // 获取缓存模板
      const cached = await cacheService.getCachedFormTemplate('IMM0008');
      expect(cached).toEqual(template);
    });

    test('批量模板缓存', async () => {
      const templates: FormTemplate[] = [
        { form_type: 'IMM0008' as FormType, name: 'Form 1', description: 'Desc 1', version: '1.0', fields: [], sections: [] },
        { form_type: 'work_permit' as FormType, name: 'Form 2', description: 'Desc 2', version: '1.0', fields: [], sections: [] }
      ];

      const result = await cacheService.cacheFormTemplates(templates);
      expect(result).toBe(true);

      const list = await cacheService.getCachedTemplateList();
      expect(list).toBeDefined();
      expect(list?.length).toBe(2);
    });
  });

  describe('用户会话缓存', () => {
    test('会话数据缓存', async () => {
      const sessionData: SessionData = {
        userId: testUserId,
        lastAccessed: new Date(),
        isActive: true,
        metadata: { role: 'test_user' }
      };

      const result = await cacheService.cacheUserSession(testUserId, sessionData);
      expect(result).toBe(true);

      const retrieved = await cacheService.getUserSession(testUserId);
      expect(retrieved?.userId).toBe(testUserId);
      expect(retrieved?.isActive).toBe(true);
    });

    test('会话FormID更新', async () => {
      const updateResult = await cacheService.updateSessionFormId(testUserId, testFormId);
      expect(updateResult).toBe(true);

      const session = await cacheService.getUserSession(testUserId);
      expect(session?.formId).toBe(testFormId);
      expect(session?.userId).toBe(testUserId);
    });
  });

  describe('表格草稿缓存', () => {
    test('草稿保存和获取', async () => {
      const formData = mockDataFactory.generateIRCCForm('IMM0008', {
        locale: 'en-CA',
        validData: true,
        seed: 'draft-test'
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
    });

    test('用户草稿列表', async () => {
      const formData1 = { field1: 'value1' };
      const formData2 = { field2: 'value2' };
      const form2Id = 'form-test-67890';

      await cacheService.saveFormDraft(testFormId, testUserId, formData1);
      await cacheService.saveFormDraft(form2Id, testUserId, formData2);

      const drafts = await cacheService.getUserDrafts(testUserId);
      expect(drafts.length).toBe(2);
    });

    test('草稿删除', async () => {
      const formData = { test: 'delete' };
      
      await cacheService.saveFormDraft(testFormId, testUserId, formData);
      
      // 验证存在
      const draftBefore = await cacheService.getFormDraft(testFormId, testUserId);
      expect(draftBefore).toBeDefined();

      // 删除
      const deleteResult = await cacheService.deleteFormDraft(testFormId, testUserId);
      expect(deleteResult).toBe(true);

      // 验证已删除
      const draftAfter = await cacheService.getFormDraft(testFormId, testUserId);
      expect(draftAfter).toBeNull();
    });
  });

  describe('缓存监控功能', () => {
    test('缓存统计', async () => {
      // 创建一些缓存数据
      await cacheService.cacheUserSession(testUserId, {
        userId: testUserId,
        lastAccessed: new Date(),
        isActive: true
      });

      await cacheService.saveFormDraft(testFormId, testUserId, { test: 'stats' });

      const stats = await cacheService.getCacheStats();
      expect(stats.totalKeys).toBeGreaterThan(0);
      expect(stats.userSessions).toBe(1);
      expect(stats.formDrafts).toBe(1);
    });

    test('健康检查', async () => {
      const pingResult = await cacheService.ping();
      expect(pingResult).toBe(true);
    });
  });

  describe('数据完整性', () => {
    test('生成数据无硬编码', () => {
      const formData = mockDataFactory.generateIRCCForm('IMM0008', {
        locale: 'en-CA',
        validData: true,
        seed: 'integrity-test'
      });

      const dataString = JSON.stringify(formData);
      const hardcodedPatterns = [
        '张文案', '李复核', 'John Smith', '约翰·史密斯',
        'A1234567', 'zhang@company.com', 'li@company.com',
        'test@example.com'
      ];

      hardcodedPatterns.forEach(pattern => {
        expect(dataString).not.toContain(pattern);
      });
    });
  });
});