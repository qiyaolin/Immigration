#!/usr/bin/env ts-node

/**
 * Performance test script for forms table optimization
 * Tests query performance to ensure <200ms response time
 */

import { getRepository } from 'typeorm';
import { Form } from '../models/Form';
import { Case } from '../models/Case';
import { User } from '../models/User';
import { mockDataFactory } from '../services/mockDataFactory';

interface PerformanceResult {
  query: string;
  duration: number;
  passed: boolean;
  rowCount: number;
}

class FormsPerformanceTest {
  private readonly PERFORMANCE_THRESHOLD = 200; // 200ms threshold
  
  async runPerformanceTests(): Promise<PerformanceResult[]> {
    console.log('🚀 Starting forms table performance tests...');
    console.log(`📊 Performance threshold: ${this.PERFORMANCE_THRESHOLD}ms\n`);
    
    const results: PerformanceResult[] = [];
    
    // Test 1: Query forms by case_id
    results.push(await this.testQueryByCaseId());
    
    // Test 2: Query forms by status  
    results.push(await this.testQueryByStatus());
    
    // Test 3: Complex join query with annotations count
    results.push(await this.testComplexJoinQuery());
    
    // Test 4: Query by form_type and status
    results.push(await this.testQueryByTypeAndStatus());
    
    return results;
  }
  
  private async testQueryByCaseId(): Promise<PerformanceResult> {
    const startTime = Date.now();
    
    try {
      const formRepo = getRepository(Form);
      const result = await formRepo
        .createQueryBuilder('forms')
        .where('forms.case_id = :caseId', { caseId: 'sample-uuid' })
        .andWhere('forms.status != :status', { status: 'archived' })
        .getMany();
        
      const duration = Date.now() - startTime;
      
      return {
        query: 'Query forms by case_id',
        duration,
        passed: duration < this.PERFORMANCE_THRESHOLD,
        rowCount: result.length
      };
    } catch (error) {
      return {
        query: 'Query forms by case_id',
        duration: Date.now() - startTime,
        passed: false,
        rowCount: 0
      };
    }
  }
  
  private async testQueryByStatus(): Promise<PerformanceResult> {
    const startTime = Date.now();
    
    try {
      const formRepo = getRepository(Form);
      const result = await formRepo
        .createQueryBuilder('forms')
        .where('forms.status = :status', { status: 'pending_validation' })
        .orderBy('forms.priority', 'DESC')
        .addOrderBy('forms.created_at', 'ASC')
        .getMany();
        
      const duration = Date.now() - startTime;
      
      return {
        query: 'Query forms by status',
        duration,
        passed: duration < this.PERFORMANCE_THRESHOLD,
        rowCount: result.length
      };
    } catch (error) {
      return {
        query: 'Query forms by status',
        duration: Date.now() - startTime,
        passed: false,
        rowCount: 0
      };
    }
  }
  
  private async testComplexJoinQuery(): Promise<PerformanceResult> {
    const startTime = Date.now();
    
    try {
      const formRepo = getRepository(Form);
      const result = await formRepo
        .createQueryBuilder('f')
        .leftJoin('form_annotations', 'fa', 'fa.form_id = f.id AND fa.status = :annotationStatus', 
          { annotationStatus: 'active' })
        .select([
          'f.*',
          'COUNT(fa.id) as annotation_count'
        ])
        .where('f.case_id = :caseId', { caseId: 'sample-uuid' })
        .groupBy('f.id')
        .orderBy('f.created_at', 'DESC')
        .getRawMany();
        
      const duration = Date.now() - startTime;
      
      return {
        query: 'Complex join with annotations count',
        duration,
        passed: duration < this.PERFORMANCE_THRESHOLD,
        rowCount: result.length
      };
    } catch (error) {
      return {
        query: 'Complex join with annotations count',
        duration: Date.now() - startTime,
        passed: false,
        rowCount: 0
      };
    }
  }
  
  private async testQueryByTypeAndStatus(): Promise<PerformanceResult> {
    const startTime = Date.now();
    
    try {
      const formRepo = getRepository(Form);
      const result = await formRepo
        .createQueryBuilder('f')
        .innerJoin(Case, 'c', 'c.id = f.case_id')
        .select([
          'f.*',
          'c.case_type',
          'c.status as case_status'
        ])
        .where('f.form_type = :formType', { formType: 'work_permit' })
        .andWhere('f.status IN (:...statuses)', { statuses: ['validated', 'finalized'] })
        .andWhere('c.status = :caseStatus', { caseStatus: 'active' })
        .orderBy('f.due_date', 'ASC', 'NULLS LAST')
        .getRawMany();
        
      const duration = Date.now() - startTime;
      
      return {
        query: 'Query by form_type and status with case join',
        duration,
        passed: duration < this.PERFORMANCE_THRESHOLD,
        rowCount: result.length
      };
    } catch (error) {
      return {
        query: 'Query by form_type and status with case join',
        duration: Date.now() - startTime,
        passed: false,
        rowCount: 0
      };
    }
  }
  
  printResults(results: PerformanceResult[]): void {
    console.log('\n📊 Performance Test Results');
    console.log('=' * 50);
    
    let allPassed = true;
    
    results.forEach((result, index) => {
      const status = result.passed ? '✅ PASS' : '❌ FAIL';
      console.log(`${index + 1}. ${result.query}`);
      console.log(`   Duration: ${result.duration}ms (threshold: ${this.PERFORMANCE_THRESHOLD}ms)`);
      console.log(`   Rows: ${result.rowCount}`);
      console.log(`   Status: ${status}\n`);
      
      if (!result.passed) {
        allPassed = false;
      }
    });
    
    console.log('=' * 50);
    console.log(`Overall Result: ${allPassed ? '✅ ALL TESTS PASSED' : '❌ SOME TESTS FAILED'}`);
    
    if (!allPassed) {
      console.log('⚠️  Performance optimization may be needed for failing queries');
    }
  }
}

// Export for use in other tests
export { FormsPerformanceTest };

// CLI execution
if (require.main === module) {
  async function main() {
    try {
      const testRunner = new FormsPerformanceTest();
      const results = await testRunner.runPerformanceTests();
      testRunner.printResults(results);
      
      process.exit(results.every(r => r.passed) ? 0 : 1);
    } catch (error) {
      console.error('❌ Performance test failed:', error);
      process.exit(1);
    }
  }
  
  main();
}