/**
 * Mock Case Service Integration Tests
 * Validates that Mock service methods work correctly for frontend testing
 */

import { describe, it, expect } from 'vitest';
import { mockDataFactory } from '../../services/mockDataFactory';
import type { CaseQueryParams } from '../../types/case';

describe('Mock Case Service', () => {
  const mockService = mockDataFactory.createMockCaseService();

  it('should generate getCases with proper structure', async () => {
    const params: CaseQueryParams = {
      page: 1,
      limit: 10,
      status: 'processing',
      case_type: 'work_permit'
    };

    const result = await mockService.getCases(params);
    
    expect(result).toBeDefined();
    expect(result.cases).toBeDefined();
    expect(Array.isArray(result.cases)).toBe(true);
    expect(result.total).toBeGreaterThanOrEqual(0);
    expect(result.page).toBe(1);
    expect(result.limit).toBe(10);
    expect(result.total_pages).toBeGreaterThanOrEqual(0);
  });

  it('should generate getCaseStats with correct data structure', async () => {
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

  it('should generate getCaseById with proper case structure', async () => {
    const caseId = 'test-case-001';
    const result = await mockService.getCaseById(caseId);
    
    expect(result).toBeDefined();
    expect(result.id).toBeDefined();
    expect(result.case_number).toBeDefined();
    expect(result.case_type).toBeDefined();
    expect(result.status).toBeDefined();
    expect(result.priority).toBeDefined();
    expect(result.created_at).toBeDefined();
    expect(result.customer).toBeDefined();
    expect(result.consultant).toBeDefined();
  });

  it('should handle createCase with dynamic data generation', async () => {
    const createData = {
      customer_id: 'cust123',
      case_type: 'work_permit',
      priority: 'high',
      notes: 'Test case creation'
    };

    const result = await mockService.createCase(createData);
    
    expect(result).toBeDefined();
    expect(result.id).toBeDefined();
    expect(result.case_number).toBeDefined();
    expect(result.case_type).toBeDefined();
    expect(result.priority).toBeDefined();
  });

  it('should handle updateCaseStatus correctly', async () => {
    const caseId = 'test-case-002';
    const statusData = { status: 'approved' };

    const result = await mockService.updateCaseStatus(caseId, statusData);
    
    expect(result).toBeDefined();
    expect(result.status).toBe('approved');
  });

  it('should handle getUserSuggestions for different roles', async () => {
    const consultantSuggestions = await mockService.getUserSuggestions('consultant');
    const processorSuggestions = await mockService.getUserSuggestions('processor');
    
    expect(Array.isArray(consultantSuggestions)).toBe(true);
    expect(Array.isArray(processorSuggestions)).toBe(true);
    expect(consultantSuggestions.length).toBeGreaterThan(0);
    expect(processorSuggestions.length).toBeGreaterThan(0);
    
    consultantSuggestions.forEach(user => {
      expect(user.id).toBeDefined();
      expect(user.name).toBeDefined();
      expect(user.email).toBeDefined();
    });
  });

  it('should handle getCustomerSuggestions with query', async () => {
    const query = 'test query';
    const suggestions = await mockService.getCustomerSuggestions(query);
    
    expect(Array.isArray(suggestions)).toBe(true);
    expect(suggestions.length).toBeGreaterThan(0);
    
    suggestions.forEach(customer => {
      expect(customer.id).toBeDefined();
      expect(customer.name).toBeDefined();
      expect(customer.email).toBeDefined();
    });
  });

  it('should handle exportCases and return proper Blob', async () => {
    const params = { page: 1, limit: 100 };
    const result = await mockService.exportCases(params);
    
    expect(result).toBeInstanceOf(Blob);
    expect(result.type).toBe('application/xlsx');
  });

  it('should validate no hardcoded data in Mock service output', async () => {
    const hardcodedPatterns = [
      '张文案', '李复核', 'John Smith', '约翰·史密斯',
      'A1234567', 'zhang@company.com', 'li@company.com',
      'customer@test.com', 'user-1', 'case-001'
    ];

    const caseList = await mockService.getCases();
    const stats = await mockService.getCaseStats();
    const userSuggestions = await mockService.getUserSuggestions('consultant');

    const testData = { caseList, stats, userSuggestions };
    
    hardcodedPatterns.forEach(pattern => {
      expect(JSON.stringify(testData)).not.toContain(pattern);
    });
  });

  it('should provide consistent data with same parameters', async () => {
    const params = { page: 1, limit: 5 };
    
    const result1 = await mockService.getCases(params);
    const result2 = await mockService.getCases(params);
    
    // Data should be consistent for the same parameters
    expect(result1.total).toBe(result2.total);
    expect(result1.page).toBe(result2.page);
    expect(result1.limit).toBe(result2.limit);
  });
});