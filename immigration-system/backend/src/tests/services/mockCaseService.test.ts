/**
 * Backend Mock Case Service Integration Tests
 * Validates that Mock service methods work correctly for backend testing
 */

import { describe, it, expect } from '@jest/globals';
import { mockDataFactory } from '../../services/mockDataFactory';
import type { CaseType, CasePriority } from '../../models/Case';

describe('Backend Mock Case Service', () => {
  const mockService = mockDataFactory.createMockCaseService();

  it('should generate case statistics with proper structure', async () => {
    const stats = await mockService.getCaseStats();
    
    expect(stats).toBeDefined();
    expect(stats.total).toBeGreaterThan(0);
    expect(stats.by_status).toBeDefined();
    expect(stats.by_type).toBeDefined();
    expect(stats.by_priority).toBeDefined();
    expect(stats.overdue_count).toBeGreaterThanOrEqual(0);
    expect(stats.completed_this_month).toBeGreaterThanOrEqual(0);
    expect(stats.avg_processing_time).toBeGreaterThan(0);
    
    // Validate data types
    expect(typeof stats.total).toBe('number');
    expect(typeof stats.by_status).toBe('object');
    expect(typeof stats.by_type).toBe('object');
    expect(typeof stats.by_priority).toBe('object');
  });

  it('should provide getCaseStatistics alias method', async () => {
    const stats = await mockService.getCaseStatistics();
    
    expect(stats).toBeDefined();
    expect(stats.total).toBeGreaterThan(0);
    expect(stats.by_status).toBeDefined();
    expect(stats.by_type).toBeDefined();
    expect(stats.by_priority).toBeDefined();
  });

  it('should handle createCase with dynamic data', async () => {
    const createData = {
      customer_id: 'cust123',
      case_type: 'work_permit' as CaseType,
      priority: 'high' as CasePriority,
      notes: 'Test case creation'
    };

    const result = await mockService.createCase(createData);
    
    expect(result).toBeDefined();
    expect(result.case_type).toBeDefined();
    expect(result.priority).toBeDefined();
    expect(result.case_number).toBeDefined();
  });

  it('should handle getCases with filters and pagination', async () => {
    const filters = {
      status: 'processing',
      case_type: 'work_permit'
    };
    
    const pagination = {
      page: 1,
      limit: 10
    };

    const result = await mockService.getCases(filters, pagination);
    
    expect(result).toBeDefined();
    expect(result.cases).toBeDefined();
    expect(Array.isArray(result.cases)).toBe(true);
    expect(result.total).toBeGreaterThanOrEqual(0);
    expect(result.page).toBe(1);
    expect(result.limit).toBe(10);
  });

  it('should handle getCaseById with proper case structure', async () => {
    const caseId = 'test-case-001';
    const result = await mockService.getCaseById(caseId);
    
    expect(result).toBeDefined();
    expect(result.case_type).toBeDefined();
    expect(result.status).toBeDefined();
    expect(result.priority).toBeDefined();
    expect(result.case_number).toBeDefined();
  });

  it('should handle updateCase with data merge', async () => {
    const caseId = 'test-case-002';
    const updateData = {
      status: 'approved',
      notes: 'Updated notes'
    };

    const result = await mockService.updateCase(caseId, updateData);
    
    expect(result).toBeDefined();
    expect(result.status).toBe('approved');
    expect(result.notes).toBe('Updated notes');
  });

  it('should handle updateCaseStatus correctly', async () => {
    const caseId = 'test-case-003';
    const newStatus = 'processing';
    const userId = 'user123';
    const reason = 'Test status update';

    const result = await mockService.updateCaseStatus(caseId, newStatus, userId, reason);
    
    expect(result).toBeDefined();
    expect(result.status).toBe(newStatus);
  });

  it('should validate Mock data has no hardcoded patterns', () => {
    const hardcodedPatterns = [
      '张文案', '李复核', 'John Smith', '约翰·史密斯',
      'A1234567', 'zhang@company.com', 'li@company.com',
      'test@example.com', 'customer@test.com'
    ];

    const testCaseData = mockDataFactory.generateTestCase({ 
      seed: 'validation-test' 
    });
    
    const testStats = mockDataFactory.generateCaseStats({
      seed: 'stats-validation'
    });

    const testData = { testCaseData, testStats };
    
    hardcodedPatterns.forEach(pattern => {
      expect(JSON.stringify(testData)).not.toContain(pattern);
    });
  });

  it('should ensure data consistency with same seeds', () => {
    const seed = 'consistency-test';
    
    const stats1 = mockDataFactory.generateCaseStats({ seed });
    const stats2 = mockDataFactory.generateCaseStats({ seed });
    
    expect(stats1.total).toBe(stats2.total);
    expect(stats1.overdue_count).toBe(stats2.overdue_count);
    expect(stats1.avg_processing_time).toBe(stats2.avg_processing_time);
  });

  it('should ensure data variety with different seeds', () => {
    const stats1 = mockDataFactory.generateCaseStats({ seed: 'seed1' });
    const stats2 = mockDataFactory.generateCaseStats({ seed: 'seed2' });
    
    // With different seeds, at least some values should be different
    const isDifferent = stats1.total !== stats2.total || 
                       stats1.overdue_count !== stats2.overdue_count ||
                       stats1.avg_processing_time !== stats2.avg_processing_time;
    
    expect(isDifferent).toBe(true);
  });
});