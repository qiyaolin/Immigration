/**
 * Quality Gate Framework Tests
 * Tests the fixed quality gateway framework functionality
 */

import { qualityGateFramework, QualityGateFramework } from './qualityGateFramework';

describe('Quality Gate Framework Repair Tests', () => {
  let framework: QualityGateFramework;
  
  beforeEach(() => {
    // Create a fresh instance for each test
    framework = new QualityGateFramework();
  });

  afterEach(() => {
    // Clean up any test pipelines
    const pipelines = (framework as any).pipelines;
    if (pipelines) {
      pipelines.clear();
    }
  });

  describe('Error Handling Fixes', () => {
    test('should handle structured errors properly', async () => {
      // Test pipeline creation
      const pipeline = framework.createPipeline('test-pipeline', [
        'mock_data_validation',
        'test_data_consistency'
      ]);
      
      expect(pipeline).toBeDefined();
      expect(pipeline.pipelineId).toBe('test-pipeline');
      expect(pipeline.gates.length).toBeGreaterThan(0);
    });

    test('should execute mock data validation gate without property access errors', async () => {
      const pipeline = framework.createPipeline('mock-validation-test', [
        'mock_data_validation'
      ]);
      
      const result = await framework.executePipeline('mock-validation-test', {
        testSession: {
          sessionId: 'test-session',
          config: { locale: 'en-US', seed: 'test-seed' }
        }
      });
      
      expect(result).toBeDefined();
      expect(result.pipelineId).toBe('mock-validation-test');
      expect(typeof result.overallScore).toBe('number');
      expect(result.totalGates).toBeGreaterThan(0);
    });

    test('should handle data consistency validation', async () => {
      const pipeline = framework.createPipeline('consistency-test', [
        'test_data_consistency'
      ]);
      
      const result = await framework.executePipeline('consistency-test', {
        testSession: {
          sessionId: 'consistency-session',
          config: { locale: 'en-US', seed: 'consistency-seed' }
        }
      });
      
      expect(result).toBeDefined();
      expect(result.pipelineId).toBe('consistency-test');
      expect(typeof result.overallScore).toBe('number');
    });

    test('should properly validate performance standards', async () => {
      const pipeline = framework.createPipeline('performance-test', [
        'performance_standards'
      ]);
      
      const result = await framework.executePipeline('performance-test');
      
      expect(result).toBeDefined();
      expect(result.pipelineId).toBe('performance-test');
      expect(typeof result.overallScore).toBe('number');
      expect(result.executionTime).toBeDefined();
      expect(typeof result.executionTime).toBe('number');
    });
  });

  describe('Enhanced Validation Registration', () => {
    test('should register custom validation rules', () => {
      // Create a custom validator
      const customValidator = jest.fn().mockResolvedValue({
        passed: true,
        score: 95,
        message: 'Custom validation passed',
        details: {
          metrics: { customCheck: 1 },
          validations: [{
            name: 'Custom Rule',
            passed: true,
            score: 95,
            message: 'All good'
          }],
          evidence: []
        },
        executionTime: 10
      });

      // Register the custom rule
      expect(() => {
        framework.registerValidationRule('mock_data_validation', 'custom_rule', customValidator);
      }).not.toThrow();
    });

    test('should configure validation rules dynamically', () => {
      expect(() => {
        framework.configureValidationRules({
          'mock_data_validation': {
            enabled: true,
            threshold: 90
          },
          'performance_standards': {
            enabled: false,
            threshold: 75
          }
        });
      }).not.toThrow();
    });
  });

  describe('Pipeline Management', () => {
    test('should create pipeline with default configuration', () => {
      const pipeline = framework.createPipeline('default-test', [
        'mock_data_validation',
        'test_data_consistency'
      ]);
      
      expect(pipeline.configuration.failFast).toBe(true);
      expect(pipeline.configuration.maxRetries).toBe(2);
      expect(pipeline.configuration.timeout).toBe(300);
    });

    test('should create pipeline with custom configuration', () => {
      const customConfig = {
        failFast: false,
        parallelExecution: true,
        maxRetries: 5,
        timeout: 600
      };
      
      const pipeline = framework.createPipeline('custom-test', [
        'mock_data_validation'
      ], customConfig);
      
      expect(pipeline.configuration.failFast).toBe(false);
      expect(pipeline.configuration.parallelExecution).toBe(true);
      expect(pipeline.configuration.maxRetries).toBe(5);
      expect(pipeline.configuration.timeout).toBe(600);
    });

    test('should get pipeline status', () => {
      framework.createPipeline('status-test', ['mock_data_validation']);
      
      const status = framework.getPipelineStatus('status-test');
      expect(status).toBeDefined();
      expect(status!.pipelineId).toBe('status-test');
      expect(status!.overallStatus).toBe('pending');
    });

    test('should list all gates', () => {
      const gates = framework.listGates();
      expect(gates.length).toBeGreaterThan(0);
      
      const gateNames = gates.map(gate => gate.name);
      expect(gateNames).toContain('Mock Data Validation');
      expect(gateNames).toContain('Test Data Consistency');
      expect(gateNames).toContain('Performance Standards');
    });

    test('should cleanup pipeline', () => {
      framework.createPipeline('cleanup-test', ['mock_data_validation']);
      
      let status = framework.getPipelineStatus('cleanup-test');
      expect(status).toBeDefined();
      
      framework.cleanupPipeline('cleanup-test');
      
      status = framework.getPipelineStatus('cleanup-test');
      expect(status).toBeUndefined();
    });
  });

  describe('Quality Gates Integration', () => {
    test('should execute comprehensive quality pipeline', async () => {
      const pipeline = framework.createPipeline('comprehensive-test', [
        'mock_data_validation',
        'test_data_consistency',
        'performance_standards',
        'security_compliance'
      ]);
      
      const result = await framework.executePipeline('comprehensive-test', {
        testSession: {
          sessionId: 'comprehensive-session',
          config: { locale: 'en-US', seed: 'comprehensive-seed' }
        }
      });
      
      expect(result).toBeDefined();
      expect(result.totalGates).toBe(4);
      expect(typeof result.overallScore).toBe('number');
      expect(result.gateResults.size).toBe(4);
      expect(result.summary).toBeDefined();
    });

    test('should handle gate dependencies correctly', async () => {
      const pipeline = framework.createPipeline('dependency-test', [
        'mock_data_validation',
        'test_data_consistency', // depends on mock_data_validation
        'database_integrity' // depends on test_data_consistency
      ]);
      
      const result = await framework.executePipeline('dependency-test');
      
      expect(result).toBeDefined();
      expect(result.totalGates).toBe(3);
    });
  });

  describe('Framework Stability', () => {
    test('should maintain framework state across multiple operations', async () => {
      // Create multiple pipelines
      framework.createPipeline('stability-test-1', ['mock_data_validation']);
      framework.createPipeline('stability-test-2', ['performance_standards']);
      
      // Execute them
      const result1 = await framework.executePipeline('stability-test-1');
      const result2 = await framework.executePipeline('stability-test-2');
      
      expect(result1.pipelineId).toBe('stability-test-1');
      expect(result2.pipelineId).toBe('stability-test-2');
      
      // Verify both pipelines are tracked
      expect(framework.getPipelineStatus('stability-test-1')).toBeDefined();
      expect(framework.getPipelineStatus('stability-test-2')).toBeDefined();
    });

    test('should handle framework enable/disable', () => {
      framework.setEnabled(false);
      
      const pipeline = framework.createPipeline('disabled-test', ['mock_data_validation']);
      expect(pipeline).toBeDefined();
      
      framework.setEnabled(true);
      expect(() => {
        framework.createPipeline('enabled-test', ['mock_data_validation']);
      }).not.toThrow();
    });
  });
});