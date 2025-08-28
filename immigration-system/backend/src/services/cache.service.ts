import { redisClient } from '../config/redis';
import { logger } from '../config/logging';
import { FormTemplate } from './form.service';

export interface CacheOptions {
  ttl?: number; // Time to live in seconds
  keyPrefix?: string;
}

export interface SessionData {
  userId: string;
  formId?: string;
  lastAccessed: Date;
  isActive: boolean;
  metadata?: Record<string, any>;
}

export interface FormDraft {
  formId: string;
  userId: string;
  formData: Record<string, any>;
  lastSaved: Date;
  version: number;
}

/**
 * Redis缓存服务
 * 提供表格模板、用户会话和表格草稿的缓存功能
 */
export class CacheService {
  private defaultTTL = 3600; // 1小时默认过期时间
  private templateTTL = 86400; // 模板24小时缓存
  private sessionTTL = 1800; // 会话30分钟缓存
  private draftTTL = 3600; // 草稿1小时缓存

  constructor() {}

  /**
   * 通用缓存设置方法
   */
  async set(key: string, value: any, options?: CacheOptions): Promise<boolean> {
    try {
      const finalKey = options?.keyPrefix ? `${options.keyPrefix}:${key}` : key;
      const ttl = options?.ttl || this.defaultTTL;
      const serializedValue = JSON.stringify(value);

      await redisClient.setEx(finalKey, ttl, serializedValue);
      logger.debug('Cache set successfully', { key: finalKey, ttl });
      
      return true;
    } catch (error) {
      logger.error('Failed to set cache', { error, key });
      return false;
    }
  }

  /**
   * 通用缓存获取方法
   */
  async get<T>(key: string, keyPrefix?: string): Promise<T | null> {
    try {
      const finalKey = keyPrefix ? `${keyPrefix}:${key}` : key;
      const cachedValue = await redisClient.get(finalKey);
      
      if (!cachedValue) {
        logger.debug('Cache miss', { key: finalKey });
        return null;
      }

      const parsedValue = JSON.parse(cachedValue) as T;
      logger.debug('Cache hit', { key: finalKey });
      
      return parsedValue;
    } catch (error) {
      logger.error('Failed to get cache', { error, key });
      return null;
    }
  }

  /**
   * 删除缓存
   */
  async delete(key: string, keyPrefix?: string): Promise<boolean> {
    try {
      const finalKey = keyPrefix ? `${keyPrefix}:${key}` : key;
      const result = await redisClient.del(finalKey);
      
      logger.debug('Cache deleted', { key: finalKey, deleted: result > 0 });
      return result > 0;
    } catch (error) {
      logger.error('Failed to delete cache', { error, key });
      return false;
    }
  }

  /**
   * 批量删除缓存（支持模式匹配）
   */
  async deletePattern(pattern: string): Promise<number> {
    try {
      const keys = await redisClient.keys(pattern);
      if (keys.length === 0) {
        return 0;
      }

      const result = await redisClient.del(keys);
      logger.debug('Cache pattern deleted', { pattern, deletedCount: result });
      
      return result;
    } catch (error) {
      logger.error('Failed to delete cache pattern', { error, pattern });
      return 0;
    }
  }

  // ========= 表格模板缓存 =========

  /**
   * 缓存表格模板
   */
  async cacheFormTemplate(formType: string, template: FormTemplate): Promise<boolean> {
    return this.set(formType, template, {
      ttl: this.templateTTL,
      keyPrefix: 'form_template'
    });
  }

  /**
   * 获取缓存的表格模板
   */
  async getCachedFormTemplate(formType: string): Promise<FormTemplate | null> {
    return this.get<FormTemplate>(formType, 'form_template');
  }

  /**
   * 批量缓存表格模板
   */
  async cacheFormTemplates(templates: FormTemplate[]): Promise<boolean> {
    try {
      const pipeline = redisClient.multi();
      
      templates.forEach(template => {
        const key = `form_template:${template.form_type}`;
        pipeline.setEx(key, this.templateTTL, JSON.stringify(template));
      });

      // 同时缓存模板列表
      const templateList = templates.map(t => ({
        form_type: t.form_type,
        name: t.name,
        version: t.version
      }));
      pipeline.setEx('form_template:list', this.templateTTL, JSON.stringify(templateList));

      await pipeline.exec();
      logger.info('Form templates cached successfully', { count: templates.length });
      
      return true;
    } catch (error) {
      logger.error('Failed to cache form templates', { error });
      return false;
    }
  }

  /**
   * 获取缓存的模板列表
   */
  async getCachedTemplateList(): Promise<Array<{form_type: string; name: string; version: string}> | null> {
    return this.get<Array<{form_type: string; name: string; version: string}>>('list', 'form_template');
  }

  /**
   * 清除表格模板缓存
   */
  async clearFormTemplateCache(): Promise<number> {
    return this.deletePattern('form_template:*');
  }

  // ========= 用户会话缓存 =========

  /**
   * 缓存用户会话数据
   */
  async cacheUserSession(userId: string, sessionData: SessionData): Promise<boolean> {
    return this.set(userId, sessionData, {
      ttl: this.sessionTTL,
      keyPrefix: 'user_session'
    });
  }

  /**
   * 获取用户会话数据
   */
  async getUserSession(userId: string): Promise<SessionData | null> {
    const session = await this.get<SessionData>(userId, 'user_session');
    
    if (session) {
      // 更新最后访问时间
      session.lastAccessed = new Date();
      await this.cacheUserSession(userId, session);
    }
    
    return session;
  }

  /**
   * 更新用户会话中的表格ID
   */
  async updateSessionFormId(userId: string, formId: string): Promise<boolean> {
    const session = await this.getUserSession(userId);
    if (!session) {
      // 创建新会话
      const newSession: SessionData = {
        userId,
        formId,
        lastAccessed: new Date(),
        isActive: true
      };
      return this.cacheUserSession(userId, newSession);
    }

    session.formId = formId;
    session.lastAccessed = new Date();
    return this.cacheUserSession(userId, session);
  }

  /**
   * 删除用户会话
   */
  async removeUserSession(userId: string): Promise<boolean> {
    return this.delete(userId, 'user_session');
  }

  /**
   * 获取活跃用户会话列表
   */
  async getActiveUserSessions(): Promise<SessionData[]> {
    try {
      const keys = await redisClient.keys('user_session:*');
      const sessions: SessionData[] = [];

      for (const key of keys) {
        const sessionData = await redisClient.get(key);
        if (sessionData) {
          const session = JSON.parse(sessionData) as SessionData;
          if (session.isActive) {
            sessions.push(session);
          }
        }
      }

      return sessions;
    } catch (error) {
      logger.error('Failed to get active user sessions', { error });
      return [];
    }
  }

  // ========= 表格草稿自动保存 =========

  /**
   * 保存表格草稿
   */
  async saveFormDraft(formId: string, userId: string, formData: Record<string, any>): Promise<boolean> {
    const draft: FormDraft = {
      formId,
      userId,
      formData,
      lastSaved: new Date(),
      version: Date.now() // 使用时间戳作为版本号
    };

    return this.set(`${formId}:${userId}`, draft, {
      ttl: this.draftTTL,
      keyPrefix: 'form_draft'
    });
  }

  /**
   * 获取表格草稿
   */
  async getFormDraft(formId: string, userId: string): Promise<FormDraft | null> {
    return this.get<FormDraft>(`${formId}:${userId}`, 'form_draft');
  }

  /**
   * 删除表格草稿
   */
  async deleteFormDraft(formId: string, userId: string): Promise<boolean> {
    return this.delete(`${formId}:${userId}`, 'form_draft');
  }

  /**
   * 获取用户的所有草稿
   */
  async getUserDrafts(userId: string): Promise<FormDraft[]> {
    try {
      const keys = await redisClient.keys(`form_draft:*:${userId}`);
      const drafts: FormDraft[] = [];

      for (const key of keys) {
        const draftData = await redisClient.get(key);
        if (draftData) {
          drafts.push(JSON.parse(draftData) as FormDraft);
        }
      }

      // 按最后保存时间排序
      return drafts.sort((a, b) => new Date(b.lastSaved).getTime() - new Date(a.lastSaved).getTime());
    } catch (error) {
      logger.error('Failed to get user drafts', { error, userId });
      return [];
    }
  }

  /**
   * 清理过期草稿（手动清理，Redis会自动过期）
   */
  async cleanupExpiredDrafts(): Promise<number> {
    try {
      const keys = await redisClient.keys('form_draft:*');
      let cleanedCount = 0;

      for (const key of keys) {
        const ttl = await redisClient.ttl(key);
        if (ttl === -1) { // 没有设置过期时间的key
          await redisClient.del(key);
          cleanedCount++;
        }
      }

      logger.info('Cleaned expired drafts', { cleanedCount });
      return cleanedCount;
    } catch (error) {
      logger.error('Failed to cleanup expired drafts', { error });
      return 0;
    }
  }

  // ========= 缓存统计和监控 =========

  /**
   * 获取缓存统计信息
   */
  async getCacheStats(): Promise<{
    totalKeys: number;
    formTemplates: number;
    userSessions: number;
    formDrafts: number;
    memoryUsage: string;
  }> {
    try {
      const totalKeys = await redisClient.dbSize();
      const templateKeys = await redisClient.keys('form_template:*');
      const sessionKeys = await redisClient.keys('user_session:*');
      const draftKeys = await redisClient.keys('form_draft:*');
      const info = await redisClient.info('memory');
      
      const memoryMatch = info.match(/used_memory_human:(.+)/);
      const memoryUsage = memoryMatch ? memoryMatch[1].trim() : 'unknown';

      return {
        totalKeys,
        formTemplates: templateKeys.length,
        userSessions: sessionKeys.length,
        formDrafts: draftKeys.length,
        memoryUsage
      };
    } catch (error) {
      logger.error('Failed to get cache stats', { error });
      return {
        totalKeys: 0,
        formTemplates: 0,
        userSessions: 0,
        formDrafts: 0,
        memoryUsage: 'unknown'
      };
    }
  }

  /**
   * 检查Redis连接状态
   */
  async ping(): Promise<boolean> {
    try {
      const result = await redisClient.ping();
      return result === 'PONG';
    } catch (error) {
      logger.error('Redis ping failed', { error });
      return false;
    }
  }

  /**
   * 清空所有缓存（谨慎使用）
   */
  async clearAllCache(): Promise<boolean> {
    try {
      await redisClient.flushDb();
      logger.warn('All cache cleared');
      return true;
    } catch (error) {
      logger.error('Failed to clear all cache', { error });
      return false;
    }
  }
}

export const cacheService = new CacheService();