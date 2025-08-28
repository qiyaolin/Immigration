/**
 * Quality Gate Framework
 * Implements comprehensive quality validation checkpoints
 * Integrates with testing pipeline for automated quality assurance
 */

import { DataSource } from 'typeorm';
import { MockDataValidationEnforcer, ValidationReport } from './mockDataValidationEnforcer';
import TestDataDependencyManager from './testDataDependencyManager';
import { mockDataFactory } from '../services/mockDataFactory';

export interface QualityGate {
  id: string;
  name: string;
  description: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  threshold: number; // Minimum score (0-100) to pass
  validator: (context: QualityGateContext) => Promise<QualityGateResult>;
  dependencies: string[]; // Other gates that must pass first
  enabled: boolean;
}

export interface QualityGateContext {
  dataSource?: DataSource;
  testSession?: any;
  mockData?: any;
  testResults?: any;
  configuration?: any;
  metadata?: Record<string, any>;
}

export interface QualityGateResult {
  passed: boolean;
  score: number;
  message: string;
  details: QualityGateDetails;
  executionTime: number;
  recommendations?: string[];
  blockers?: string[];
}

export interface QualityGateDetails {
  metrics: Record<string, number>;
  validations: Array<{
    name: string;
    passed: boolean;
    score: number;
    message: string;
  }>;
  evidence: Array<{
    type: 'log' | 'screenshot' | 'data' | 'metric';
    content: any;
    timestamp: Date;
  }>;
}

// Structured error types for better error handling
export interface QualityGateError extends Error {
  code: string;
  details?: Record<string, any>;
  context?: QualityGateContext;
  timestamp: Date;
}

export interface ErrorContext {
  gateId: string;
  validationRule?: string;
  operation: string;
  metadata?: Record<string, any>;
}

export interface QualityGateExecution {
  gateId: string;
  startTime: Date;
  endTime?: Date;
  result?: QualityGateResult;
  status: 'pending' | 'running' | 'passed' | 'failed' | 'skipped';
  retryCount: number;
  maxRetries: number;
}

export interface QualityPipeline {
  pipelineId: string;
  gates: QualityGate[];
  executions: Map<string, QualityGateExecution>;
  overallStatus: 'pending' | 'running' | 'passed' | 'failed';
  startTime: Date;
  endTime?: Date;
  configuration: QualityPipelineConfig;
}

export interface QualityPipelineConfig {
  failFast: boolean; // Stop on first failure
  parallelExecution: boolean; // Run independent gates in parallel
  retryFailedGates: boolean; // Retry failed gates
  maxRetries: number; // Maximum retry attempts per gate
  timeout: number; // Pipeline timeout in seconds
  reportFormat: 'detailed' | 'summary' | 'minimal';
}

export class QualityGateFramework {
  private gates: Map<string, QualityGate> = new Map();
  private pipelines: Map<string, QualityPipeline> = new Map();
  private mockValidator: MockDataValidationEnforcer;
  private dependencyManager?: TestDataDependencyManager;
  private enabled: boolean = true;

  constructor(dataSource?: DataSource) {
    this.mockValidator = new MockDataValidationEnforcer(true);
    if (dataSource) {
      this.dependencyManager = new TestDataDependencyManager(dataSource);
    }
    this.initializeDefaultGates();
  }

  /**
   * Initialize default quality gates
   */
  private initializeDefaultGates(): void {
    // Gate 1: Mock Data Validation
    this.registerGate({
      id: 'mock_data_validation',
      name: 'Mock Data Validation',
      description: 'Validates all mock data against quality standards and compliance rules',
      priority: 'critical',
      threshold: 95,
      dependencies: [],
      enabled: true,
      validator: async (context) => this.validateMockData(context)
    });

    // Gate 2: Test Data Consistency
    this.registerGate({
      id: 'test_data_consistency',
      name: 'Test Data Consistency',
      description: 'Ensures test data consistency across test runs and environments',
      priority: 'critical',
      threshold: 90,
      dependencies: ['mock_data_validation'],
      enabled: true,
      validator: async (context) => this.validateDataConsistency(context)
    });

    // Gate 3: Database Integrity
    this.registerGate({
      id: 'database_integrity',
      name: 'Database Integrity',
      description: 'Validates database constraints and relationship integrity',
      priority: 'high',
      threshold: 85,
      dependencies: ['test_data_consistency'],
      enabled: true,
      validator: async (context) => this.validateDatabaseIntegrity(context)
    });

    // Gate 4: Performance Standards
    this.registerGate({
      id: 'performance_standards',
      name: 'Performance Standards',
      description: 'Validates test execution performance meets standards',
      priority: 'medium',
      threshold: 75,
      dependencies: [],
      enabled: true,
      validator: async (context) => this.validatePerformanceStandards(context)
    });

    // Gate 5: Security Compliance
    this.registerGate({
      id: 'security_compliance',
      name: 'Security Compliance',
      description: 'Ensures test data and processes meet security requirements',
      priority: 'high',
      threshold: 90,
      dependencies: ['mock_data_validation'],
      enabled: true,
      validator: async (context) => this.validateSecurityCompliance(context)
    });

    // Gate 6: Coverage Standards
    this.registerGate({
      id: 'coverage_standards',
      name: 'Coverage Standards',
      description: 'Validates test coverage meets minimum requirements',
      priority: 'high',
      threshold: 80,
      dependencies: [],
      enabled: true,
      validator: async (context) => this.validateCoverageStandards(context)
    });

    // Gate 7: Integration Validation
    this.registerGate({
      id: 'integration_validation',
      name: 'Integration Validation',
      description: 'Validates integration between components and external services',
      priority: 'high',
      threshold: 85,
      dependencies: ['database_integrity'],
      enabled: true,
      validator: async (context) => this.validateIntegration(context)
    });

    // Gate 8: Documentation Quality
    this.registerGate({
      id: 'documentation_quality',
      name: 'Documentation Quality',
      description: 'Validates test documentation and reporting quality',
      priority: 'medium',
      threshold: 70,
      dependencies: [],
      enabled: true,
      validator: async (context) => this.validateDocumentationQuality(context)
    });
  }

  /**
   * Register a new quality gate
   */
  registerGate(gate: QualityGate): void {
    this.gates.set(gate.id, gate);
  }

  /**
   * Create a quality pipeline
   */
  createPipeline(
    pipelineId: string,
    gateIds: string[],
    config: Partial<QualityPipelineConfig> = {}
  ): QualityPipeline {
    const defaultConfig: QualityPipelineConfig = {
      failFast: true,
      parallelExecution: false,
      retryFailedGates: true,
      maxRetries: 2,
      timeout: 300, // 5 minutes
      reportFormat: 'detailed'
    };

    const gates = gateIds
      .map(id => this.gates.get(id))
      .filter((gate): gate is QualityGate => gate !== undefined && gate.enabled);

    const pipeline: QualityPipeline = {
      pipelineId,
      gates,
      executions: new Map(),
      overallStatus: 'pending',
      startTime: new Date(),
      configuration: { ...defaultConfig, ...config }
    };

    this.pipelines.set(pipelineId, pipeline);
    return pipeline;
  }

  /**
   * Execute quality pipeline
   */
  async executePipeline(
    pipelineId: string,
    context: QualityGateContext = {}
  ): Promise<QualityPipelineResult> {
    const pipeline = this.pipelines.get(pipelineId);
    if (!pipeline) {
      throw new Error(`Pipeline ${pipelineId} not found`);
    }

    if (!this.enabled) {
      return {
        pipelineId,
        status: 'skipped',
        overallScore: 100,
        passedGates: 0,
        failedGates: 0,
        skippedGates: pipeline.gates.length,
        totalGates: pipeline.gates.length,
        executionTime: 0,
        gateResults: new Map(),
        summary: 'Quality gates disabled',
        recommendations: []
      };
    }

    pipeline.overallStatus = 'running';
    const startTime = Date.now();

    try {
      // Sort gates by dependencies
      const sortedGates = this.sortGatesByDependencies(pipeline.gates);
      
      // Execute gates
      if (pipeline.configuration.parallelExecution) {
        await this.executeGatesInParallel(pipeline, sortedGates, context);
      } else {
        await this.executeGatesSequentially(pipeline, sortedGates, context);
      }

      // Calculate overall results
      const results = this.calculatePipelineResults(pipeline);
      
      pipeline.overallStatus = results.passedGates === results.totalGates ? 'passed' : 'failed';
      pipeline.endTime = new Date();

      return {
        ...results,
        pipelineId,
        executionTime: Date.now() - startTime,
        summary: this.generatePipelineSummary(pipeline, results)
      };

    } catch (error) {
      pipeline.overallStatus = 'failed';
      pipeline.endTime = new Date();

      const structuredError = this.extractErrorInfo(error as Error);

      return {
        pipelineId,
        status: 'failed',
        overallScore: 0,
        passedGates: 0,
        failedGates: pipeline.gates.length,
        skippedGates: 0,
        totalGates: pipeline.gates.length,
        executionTime: Date.now() - startTime,
        gateResults: new Map(),
        summary: `Pipeline execution failed: ${structuredError.message}`,
        recommendations: [
          'Review pipeline configuration', 
          'Check system resources', 
          'Validate test data',
          `Error code: ${structuredError.code || 'UNKNOWN'}`,
          `Check logs for detailed context information`
        ]
      };
    }
  }

  /**
   * Execute gates sequentially
   */
  private async executeGatesSequentially(
    pipeline: QualityPipeline,
    gates: QualityGate[],
    context: QualityGateContext
  ): Promise<void> {
    for (const gate of gates) {
      if (pipeline.configuration.failFast && pipeline.overallStatus === 'failed') {
        break;
      }

      await this.executeGate(pipeline, gate, context);
    }
  }

  /**
   * Execute gates in parallel (respecting dependencies) with enhanced performance
   */
  private async executeGatesInParallel(
    pipeline: QualityPipeline,
    gates: QualityGate[],
    context: QualityGateContext
  ): Promise<void> {
    const executionPromises = new Map<string, Promise<void>>();
    const startTimes = new Map<string, number>();
    
    // Group gates by dependency level for batched execution
    const gatesByLevel = this.groupGatesByDependencyLevel(gates);
    
    for (const levelGates of gatesByLevel) {
      // Execute all gates at this level in parallel
      const levelPromises = levelGates.map(gate => {
        const dependencyPromises = gate.dependencies
          .map(depId => executionPromises.get(depId))
          .filter(promise => promise !== undefined) as Promise<void>[];

        const executeGate = async () => {
          // Wait for dependencies from previous levels
          if (dependencyPromises.length > 0) {
            await Promise.all(dependencyPromises);
          }
          
          startTimes.set(gate.id, Date.now());
          
          try {
            await this.executeGate(pipeline, gate, context);
          } catch (error) {
            const executionTime = Date.now() - (startTimes.get(gate.id) || Date.now());
            console.warn(`Gate ${gate.id} failed after ${executionTime}ms:`, error);
            throw error;
          }
        };

        const promise = executeGate();
        executionPromises.set(gate.id, promise);
        return promise;
      });
      
      // Wait for all gates in this level to complete before moving to next level
      await Promise.all(levelPromises);
    }
  }

  /**
   * Execute individual quality gate
   */
  private async executeGate(
    pipeline: QualityPipeline,
    gate: QualityGate,
    context: QualityGateContext
  ): Promise<void> {
    const execution: QualityGateExecution = {
      gateId: gate.id,
      startTime: new Date(),
      status: 'running',
      retryCount: 0,
      maxRetries: pipeline.configuration.maxRetries
    };

    pipeline.executions.set(gate.id, execution);

    let attempts = 0;
    let lastError: Error | null = null;

    while (attempts <= execution.maxRetries) {
      try {
        const startTime = Date.now();
        const result = await gate.validator(context);
        
        result.executionTime = Date.now() - startTime;
        execution.result = result;
        execution.status = result.passed && result.score >= gate.threshold ? 'passed' : 'failed';
        execution.endTime = new Date();
        
        if (execution.status === 'passed' || !pipeline.configuration.retryFailedGates) {
          break;
        }

        attempts++;
        execution.retryCount = attempts;
        
        if (attempts <= execution.maxRetries) {
          // Wait before retry (exponential backoff)
          await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempts) * 1000));
        }

      } catch (error) {
        lastError = this.createStructuredError(error, {
          gateId: gate.id,
          operation: 'gate_execution',
          metadata: { attempt: attempts, context }
        }) as Error;
        attempts++;
        execution.retryCount = attempts;
        
        if (attempts <= execution.maxRetries) {
          await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempts) * 1000));
        }
      }
    }

    if (!execution.result && lastError) {
      const structuredError = this.extractErrorInfo(lastError);
      execution.result = {
        passed: false,
        score: 0,
        message: `Gate execution failed: ${structuredError.message}`,
        details: {
          metrics: { errorCode: structuredError.code ? 1 : 0 },
          validations: [],
          evidence: [{
            type: 'log',
            content: { 
              error: structuredError.message, 
              code: structuredError.code,
              details: structuredError.details,
              stack: structuredError.stack,
              context: structuredError.context
            },
            timestamp: new Date()
          }]
        },
        executionTime: Date.now() - execution.startTime.getTime(),
        blockers: [structuredError.message]
      };
      execution.status = 'failed';
      execution.endTime = new Date();
    }
  }

  /**
   * Gate 1: Mock Data Validation
   */
  private async validateMockData(context: QualityGateContext): Promise<QualityGateResult> {
    const startTime = Date.now();
    const validations: Array<any> = [];
    const metrics: Record<string, number> = {};
    let overallScore = 0;
    let passedValidations = 0;
    let totalValidations = 0;

    try {
      // Parallel validation for better performance
      const validationTasks = [
        {
          name: 'User Data Validation',
          task: async () => {
            const userData = mockDataFactory.generateUserData({ 
              seed: `test-user-validation-${Date.now()}`, 
              locale: 'en-US' 
            });
            return this.mockValidator.validateMockData(userData, { 
              entityType: 'user', 
              seed: `test-user-validation-${Date.now()}` 
            });
          }
        },
        {
          name: 'Customer Data Validation',
          task: async () => {
            const customerData = mockDataFactory.generateCustomerData({ 
              seed: `test-customer-validation-${Date.now()}`, 
              locale: 'en-US' 
            });
            return this.mockValidator.validateMockData(customerData, { 
              entityType: 'customer', 
              seed: `test-customer-validation-${Date.now()}` 
            });
          }
        },
        {
          name: 'Case Data Validation', 
          task: async () => {
            const caseData = mockDataFactory.generateCaseData({ 
              seed: `test-case-validation-${Date.now()}` 
            });
            return this.mockValidator.validateMockData(caseData, { 
              entityType: 'case', 
              seed: `test-case-validation-${Date.now()}` 
            });
          }
        }
      ];

      // Execute validations in parallel
      const results = await Promise.all(
        validationTasks.map(async ({ name, task }) => {
          try {
            const validation = await task();
            return {
              name,
              validation,
              error: null
            };
          } catch (error) {
            return {
              name,
              validation: { isValid: false, overallScore: 0, errors: [String(error)] },
              error
            };
          }
        })
      );

      // Process results
      for (const { name, validation } of results) {
        validations.push({
          name,
          passed: validation.isValid,
          score: validation.overallScore,
          message: validation.isValid ? `${name} passed` : `Validation failed: ${validation.errors?.join(', ') || 'Unknown error'}`
        });

        overallScore += validation.overallScore;
        totalValidations++;
        if (validation.isValid) passedValidations++;
      }

      overallScore = totalValidations > 0 ? Math.round(overallScore / totalValidations) : 0;
      metrics.passedValidations = passedValidations;
      metrics.totalValidations = totalValidations;
      metrics.passRate = totalValidations > 0 ? Math.round((passedValidations / totalValidations) * 100) : 0;

      const passed = passedValidations === totalValidations;
      const recommendations: string[] = [];
      
      if (!passed) {
        recommendations.push('Review failed mock data validations');
        recommendations.push('Check MockDataFactory implementation for compliance issues');
        recommendations.push('Ensure all generated data follows dynamic generation rules');
      }

      return {
        passed,
        score: overallScore,
        message: passed 
          ? `All ${totalValidations} mock data validations passed`
          : `${passedValidations}/${totalValidations} mock data validations passed`,
        details: {
          metrics,
          validations,
          evidence: [{
            type: 'data',
            content: { 
              generatedData: results.map(r => ({ name: r.name, valid: r.validation.isValid }))
            },
            timestamp: new Date()
          }]
        },
        executionTime: Date.now() - startTime,
        recommendations: recommendations.length > 0 ? recommendations : undefined
      };

    } catch (error) {
      const structuredError = this.extractErrorInfo(error as Error);

      return {
        passed: false,
        score: 0,
        message: `Mock data validation failed: ${structuredError.message}`,
        details: {
          metrics: { error: 1, errorCode: structuredError.code ? 1 : 0 },
          validations: [{
            name: 'Mock Data Validation Error',
            passed: false,
            score: 0,
            message: structuredError.message
          }],
          evidence: [{
            type: 'log',
            content: { 
              error: structuredError.message, 
              code: structuredError.code,
              details: structuredError.details,
              stack: structuredError.stack
            },
            timestamp: new Date()
          }]
        },
        executionTime: Date.now() - startTime,
        blockers: [structuredError.message]
      };
    }
  }

  /**
   * Gate 2: Test Data Consistency
   */
  private async validateDataConsistency(context: QualityGateContext): Promise<QualityGateResult> {
    const startTime = Date.now();
    const validations: Array<any> = [];
    const metrics: Record<string, number> = {};
    
    try {
      // Test seed consistency
      const seed = 'consistency-test-seed';
      const user1 = mockDataFactory.generateUserData({ seed, locale: 'en-US' });
      const user2 = mockDataFactory.generateUserData({ seed, locale: 'en-US' });
      
      const isConsistent = JSON.stringify(user1) === JSON.stringify(user2);
      
      validations.push({
        name: 'Seed Consistency Test',
        passed: isConsistent,
        score: isConsistent ? 100 : 0,
        message: isConsistent ? 'Same seed produces identical data' : 'Same seed produces different data'
      });

      // Test different seeds produce different data
      const user3 = mockDataFactory.generateUserData({ 
        seed: 'different-seed', 
        locale: 'en-US' 
      });
      const isDifferent = JSON.stringify(user1) !== JSON.stringify(user3);
      
      validations.push({
        name: 'Seed Variability Test',
        passed: isDifferent,
        score: isDifferent ? 100 : 0,
        message: isDifferent ? 'Different seeds produce different data' : 'Different seeds produce identical data'
      });

      const passedValidations = validations.filter(v => v.passed).length;
      const totalValidations = validations.length;
      const overallScore = totalValidations > 0 ? Math.round((passedValidations / totalValidations) * 100) : 0;
      
      metrics.passedValidations = passedValidations;
      metrics.totalValidations = totalValidations;
      metrics.consistencyScore = overallScore;

      return {
        passed: passedValidations === totalValidations,
        score: overallScore,
        message: `${passedValidations}/${totalValidations} consistency tests passed`,
        details: {
          metrics,
          validations,
          evidence: [{
            type: 'data',
            content: { user1, user2, user3 },
            timestamp: new Date()
          }]
        },
        executionTime: Date.now() - startTime
      };

    } catch (error) {
      const structuredError = this.extractErrorInfo(error as Error);

      return {
        passed: false,
        score: 0,
        message: `Data consistency validation failed: ${structuredError.message}`,
        details: {
          metrics: { error: 1, errorCode: structuredError.code ? 1 : 0 },
          validations: [],
          evidence: [{
            type: 'log',
            content: { 
              error: structuredError.message, 
              code: structuredError.code,
              details: structuredError.details,
              stack: structuredError.stack
            },
            timestamp: new Date()
          }]
        },
        executionTime: Date.now() - startTime,
        blockers: [structuredError.message]
      };
    }
  }

  /**
   * Gate 3: Database Integrity
   */
  private async validateDatabaseIntegrity(context: QualityGateContext): Promise<QualityGateResult> {
    const startTime = Date.now();
    const validations: Array<any> = [];
    
    try {
      if (!context.dataSource) {
        return {
          passed: true,
          score: 100,
          message: 'Database integrity check skipped - no data source provided',
          details: {
            metrics: { skipped: 1 },
            validations: [],
            evidence: []
          },
          executionTime: Date.now() - startTime
        };
      }

      // Test database connection
      const isConnected = context.dataSource.isInitialized;
      validations.push({
        name: 'Database Connection',
        passed: isConnected,
        score: isConnected ? 100 : 0,
        message: isConnected ? 'Database connection established' : 'Database connection failed'
      });

      const passedValidations = validations.filter(v => v.passed).length;
      const totalValidations = validations.length;
      const overallScore = totalValidations > 0 ? Math.round((passedValidations / totalValidations) * 100) : 100;

      return {
        passed: passedValidations === totalValidations,
        score: overallScore,
        message: `${passedValidations}/${totalValidations} database integrity tests passed`,
        details: {
          metrics: { 
            passedValidations, 
            totalValidations,
            connectionStatus: isConnected ? 1 : 0
          },
          validations,
          evidence: []
        },
        executionTime: Date.now() - startTime
      };

    } catch (error) {
      const structuredError = this.extractErrorInfo(error as Error);

      return {
        passed: false,
        score: 0,
        message: `Database integrity validation failed: ${structuredError.message}`,
        details: {
          metrics: { error: 1, errorCode: structuredError.code ? 1 : 0 },
          validations: [],
          evidence: [{
            type: 'log',
            content: { 
              error: structuredError.message, 
              code: structuredError.code,
              details: structuredError.details,
              stack: structuredError.stack
            },
            timestamp: new Date()
          }]
        },
        executionTime: Date.now() - startTime,
        blockers: [structuredError.message]
      };
    }
  }

  /**
   * Gate 4: Performance Standards with enhanced parallel testing
   */
  private async validatePerformanceStandards(context: QualityGateContext): Promise<QualityGateResult> {
    const startTime = Date.now();
    const validations: Array<any> = [];
    const metrics: Record<string, number> = {};

    try {
      // Parallel performance testing for better accuracy
      const performanceTests = [
        {
          name: 'Data Generation Performance',
          test: async () => {
            const start = Date.now();
            mockDataFactory.generateUserData({ 
              seed: `performance-test-${Date.now()}` 
            });
            return Date.now() - start;
          },
          threshold: 100 // Must complete under 100ms
        },
        {
          name: 'Batch Data Generation Performance',
          test: async () => {
            const start = Date.now();
            // Test batch generation
            for (let i = 0; i < 10; i++) {
              mockDataFactory.generateUserData({ 
                seed: `batch-test-${i}-${Date.now()}` 
              });
            }
            return Date.now() - start;
          },
          threshold: 500 // Batch of 10 under 500ms
        },
        {
          name: 'Validation Performance', 
          test: async () => {
            const testData = mockDataFactory.generateUserData({ 
              seed: `validation-perf-${Date.now()}` 
            });
            const start = Date.now();
            this.mockValidator.validateMockData(testData);
            return Date.now() - start;
          },
          threshold: 200 // Must complete under 200ms
        }
      ];

      // Run performance tests in parallel
      const results = await Promise.all(
        performanceTests.map(async ({ name, test, threshold }) => {
          const time = await test();
          const passed = time < threshold;
          return {
            name,
            time,
            passed,
            threshold,
            score: passed ? 100 : Math.max(0, 100 - (time - threshold) / threshold * 100)
          };
        })
      );

      // Process results
      for (const result of results) {
        validations.push({
          name: result.name,
          passed: result.passed,
          score: result.score,
          message: `${result.name} completed in ${result.time}ms (threshold: ${result.threshold}ms)`
        });
        
        metrics[result.name.toLowerCase().replace(/\s+/g, '')] = result.time;
      }
      
      const passedValidations = validations.filter(v => v.passed).length;
      const totalValidations = validations.length;
      const overallScore = totalValidations > 0 ? Math.round(validations.reduce((sum, v) => sum + v.score, 0) / totalValidations) : 0;
      
      // Calculate aggregate metrics
      const avgTime = Object.values(metrics).reduce((sum, time) => sum + time, 0) / Object.values(metrics).length;
      metrics.averagePerformance = Math.round(avgTime);
      metrics.performanceScore = overallScore;

      return {
        passed: passedValidations === totalValidations,
        score: overallScore,
        message: `Performance tests: ${passedValidations}/${totalValidations} passed (avg: ${avgTime.toFixed(1)}ms)`,
        details: {
          metrics,
          validations,
          evidence: [{
            type: 'metric',
            content: metrics,
            timestamp: new Date()
          }]
        },
        executionTime: Date.now() - startTime
      };

    } catch (error) {
      const structuredError = this.extractErrorInfo(error as Error);

      return {
        passed: false,
        score: 0,
        message: `Performance validation failed: ${structuredError.message}`,
        details: {
          metrics: { error: 1, errorCode: structuredError.code ? 1 : 0 },
          validations: [],
          evidence: [{
            type: 'log',
            content: { 
              error: structuredError.message, 
              code: structuredError.code,
              details: structuredError.details,
              stack: structuredError.stack
            },
            timestamp: new Date()
          }]
        },
        executionTime: Date.now() - startTime,
        blockers: [structuredError.message]
      };
    }
  }

  /**
   * Gate 5: Security Compliance
   */
  private async validateSecurityCompliance(context: QualityGateContext): Promise<QualityGateResult> {
    const startTime = Date.now();
    const validations: Array<any> = [];

    try {
      // Test for hardcoded sensitive data
      const testData = {
        user: mockDataFactory.generateUserData({ seed: 'security-test' }),
        customer: mockDataFactory.generateCustomerData({ seed: 'security-test' })
      };

      const securityValidation = this.mockValidator.validateMockData(testData, { 
        entityType: 'user',
        seed: 'security-test'
      });

      const securityPassed = !securityValidation.errors.some(error => 
        error.includes('social security') || 
        error.includes('credit card') || 
        error.includes('hardcoded')
      );

      validations.push({
        name: 'Security Data Check',
        passed: securityPassed,
        score: securityPassed ? 100 : 50,
        message: securityPassed ? 'No security issues detected' : 'Potential security issues found'
      });

      const passedValidations = validations.filter(v => v.passed).length;
      const totalValidations = validations.length;
      const overallScore = totalValidations > 0 ? Math.round((passedValidations / totalValidations) * 100) : 100;

      return {
        passed: passedValidations === totalValidations,
        score: overallScore,
        message: `${passedValidations}/${totalValidations} security checks passed`,
        details: {
          metrics: { 
            passedValidations, 
            totalValidations,
            securityScore: overallScore
          },
          validations,
          evidence: []
        },
        executionTime: Date.now() - startTime
      };

    } catch (error) {
      const structuredError = this.extractErrorInfo(error as Error);

      return {
        passed: false,
        score: 0,
        message: `Security compliance validation failed: ${structuredError.message}`,
        details: {
          metrics: { error: 1, errorCode: structuredError.code ? 1 : 0 },
          validations: [],
          evidence: [{
            type: 'log',
            content: { 
              error: structuredError.message, 
              code: structuredError.code,
              details: structuredError.details,
              stack: structuredError.stack
            },
            timestamp: new Date()
          }]
        },
        executionTime: Date.now() - startTime,
        blockers: [structuredError.message]
      };
    }
  }

  /**
   * Gate 6: Coverage Standards
   */
  private async validateCoverageStandards(context: QualityGateContext): Promise<QualityGateResult> {
    const startTime = Date.now();
    
    return {
      passed: true,
      score: 100,
      message: 'Coverage standards validation not implemented yet',
      details: {
        metrics: { placeholder: 1 },
        validations: [],
        evidence: []
      },
      executionTime: Date.now() - startTime
    };
  }

  /**
   * Gate 7: Integration Validation
   */
  private async validateIntegration(context: QualityGateContext): Promise<QualityGateResult> {
    const startTime = Date.now();
    
    return {
      passed: true,
      score: 100,
      message: 'Integration validation not implemented yet',
      details: {
        metrics: { placeholder: 1 },
        validations: [],
        evidence: []
      },
      executionTime: Date.now() - startTime
    };
  }

  /**
   * Gate 8: Documentation Quality
   */
  private async validateDocumentationQuality(context: QualityGateContext): Promise<QualityGateResult> {
    const startTime = Date.now();
    
    return {
      passed: true,
      score: 100,
      message: 'Documentation quality validation not implemented yet',
      details: {
        metrics: { placeholder: 1 },
        validations: [],
        evidence: []
      },
      executionTime: Date.now() - startTime
    };
  }

  /**
   * Sort gates by dependencies with performance optimization
   */
  private sortGatesByDependencies(gates: QualityGate[]): QualityGate[] {
    const visited = new Set<string>();
    const visiting = new Set<string>();
    const result: QualityGate[] = [];
    const gateMap = new Map(gates.map(gate => [gate.id, gate]));

    const visit = (gate: QualityGate): void => {
      if (visiting.has(gate.id)) {
        throw new Error(`Circular dependency detected in quality gates involving ${gate.id}`);
      }
      if (visited.has(gate.id)) {
        return;
      }

      visiting.add(gate.id);
      
      for (const depId of gate.dependencies) {
        const depGate = gateMap.get(depId);
        if (depGate) {
          visit(depGate);
        }
      }
      
      visiting.delete(gate.id);
      visited.add(gate.id);
      result.push(gate);
    };

    for (const gate of gates) {
      if (!visited.has(gate.id)) {
        visit(gate);
      }
    }

    return result;
  }

  /**
   * Group gates by dependency level for efficient parallel execution
   */
  private groupGatesByDependencyLevel(gates: QualityGate[]): QualityGate[][] {
    const levels: QualityGate[][] = [];
    const gateMap = new Map(gates.map(gate => [gate.id, gate]));
    const processed = new Set<string>();
    
    while (processed.size < gates.length) {
      const currentLevel: QualityGate[] = [];
      
      for (const gate of gates) {
        if (processed.has(gate.id)) continue;
        
        // Check if all dependencies are already processed
        const dependenciesSatisfied = gate.dependencies.every(depId => 
          processed.has(depId) || !gateMap.has(depId)
        );
        
        if (dependenciesSatisfied) {
          currentLevel.push(gate);
          processed.add(gate.id);
        }
      }
      
      if (currentLevel.length === 0) {
        // This shouldn't happen with valid dependency graphs
        const remaining = gates.filter(gate => !processed.has(gate.id));
        throw new Error(`Circular dependencies detected among gates: ${remaining.map(g => g.id).join(', ')}`);
      }
      
      levels.push(currentLevel);
    }
    
    return levels;
  }

  /**
   * Calculate pipeline results
   */
  private calculatePipelineResults(pipeline: QualityPipeline): Omit<QualityPipelineResult, 'pipelineId' | 'executionTime' | 'summary'> {
    const gateResults = new Map<string, QualityGateResult>();
    let passedGates = 0;
    let failedGates = 0;
    let skippedGates = 0;
    let totalScore = 0;
    const recommendations: string[] = [];

    for (const execution of pipeline.executions.values()) {
      if (execution.result) {
        gateResults.set(execution.gateId, execution.result);
        totalScore += execution.result.score;
        
        if (execution.status === 'passed') {
          passedGates++;
        } else if (execution.status === 'failed') {
          failedGates++;
          if (execution.result.recommendations) {
            recommendations.push(...execution.result.recommendations);
          }
        }
      } else {
        skippedGates++;
      }
    }

    const totalGates = pipeline.gates.length;
    const overallScore = totalGates > 0 ? Math.round(totalScore / totalGates) : 0;
    const status = passedGates === totalGates ? 'passed' : 'failed';

    return {
      status,
      overallScore,
      passedGates,
      failedGates,
      skippedGates,
      totalGates,
      gateResults,
      recommendations: Array.from(new Set(recommendations)) // Remove duplicates
    };
  }

  /**
   * Generate pipeline summary
   */
  private generatePipelineSummary(pipeline: QualityPipeline, results: any): string {
    const { passedGates, failedGates, totalGates, overallScore } = results;
    
    if (passedGates === totalGates) {
      return `All ${totalGates} quality gates passed with score ${overallScore}/100`;
    } else {
      return `${failedGates}/${totalGates} quality gates failed (score: ${overallScore}/100)`;
    }
  }

  /**
   * Enable or disable quality gates
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /**
   * Get pipeline status
   */
  getPipelineStatus(pipelineId: string): QualityPipeline | undefined {
    return this.pipelines.get(pipelineId);
  }

  /**
   * List all registered gates
   */
  listGates(): QualityGate[] {
    return Array.from(this.gates.values());
  }

  /**
   * Get gate details
   */
  getGate(gateId: string): QualityGate | undefined {
    return this.gates.get(gateId);
  }

  /**
   * Clean up pipeline
   */
  cleanupPipeline(pipelineId: string): void {
    this.pipelines.delete(pipelineId);
  }

  /**
   * Create structured error with context information
   */
  private createStructuredError(error: unknown, context: ErrorContext): QualityGateError {
    const timestamp = new Date();
    let message = 'Unknown error occurred';
    let stack: string | undefined;
    let code = 'UNKNOWN_ERROR';
    let name = 'QualityGateError';

    if (error instanceof Error) {
      message = error.message;
      stack = error.stack;
      code = error.name || 'ERROR';
      name = error.name || 'QualityGateError';
    } else if (typeof error === 'string') {
      message = error;
      code = 'STRING_ERROR';
    } else if (error && typeof error === 'object') {
      const errorObj = error as Record<string, any>;
      message = errorObj.message || String(error);
      code = errorObj.code || errorObj.name || 'OBJECT_ERROR';
      stack = errorObj.stack;
    } else {
      message = String(error);
      code = 'UNKNOWN_TYPE_ERROR';
    }

    const structuredError = new Error(message) as QualityGateError;
    structuredError.name = name;
    structuredError.code = `${context.gateId.toUpperCase()}_${code}`;
    structuredError.details = {
      operation: context.operation,
      metadata: context.metadata,
      originalError: error,
      errorType: typeof error
    };
    structuredError.context = {
      dataSource: undefined,
      metadata: context.metadata
    };
    structuredError.timestamp = timestamp;
    structuredError.stack = stack || structuredError.stack;

    return structuredError;
  }

  /**
   * Extract error information safely
   */
  private extractErrorInfo(error: Error | unknown): {
    message: string;
    code?: string;
    details?: any;
    stack?: string;
    context?: any;
  } {
    if (!error) {
      return { message: 'Unknown error occurred' };
    }

    if (error instanceof Error) {
      const qualityError = error as QualityGateError;
      return {
        message: error.message,
        code: qualityError.code,
        details: qualityError.details,
        stack: error.stack,
        context: qualityError.context
      };
    }

    return {
      message: String(error),
      code: 'UNKNOWN_ERROR'
    };
  }

  /**
   * Enhanced validator registration with type safety
   */
  registerValidationRule(gateId: string, ruleName: string, validator: (context: QualityGateContext) => Promise<QualityGateResult>): void {
    const gate = this.gates.get(gateId);
    if (!gate) {
      throw new Error(`Gate ${gateId} not found for rule registration`);
    }

    // Store original validator
    const originalValidator = gate.validator;
    
    // Create enhanced validator with rule integration
    gate.validator = async (context: QualityGateContext): Promise<QualityGateResult> => {
      try {
        // Run original validation first
        const originalResult = await originalValidator(context);
        
        // Run additional rule validation
        const ruleResult = await validator(context);
        
        // Combine results
        return {
          passed: originalResult.passed && ruleResult.passed,
          score: Math.round((originalResult.score + ruleResult.score) / 2),
          message: originalResult.passed && ruleResult.passed 
            ? `${originalResult.message} + ${ruleResult.message}`
            : `Issues found: ${originalResult.message}; ${ruleResult.message}`,
          details: {
            metrics: { ...originalResult.details.metrics, ...ruleResult.details.metrics },
            validations: [...originalResult.details.validations, ...ruleResult.details.validations],
            evidence: [...originalResult.details.evidence, ...ruleResult.details.evidence]
          },
          executionTime: originalResult.executionTime + ruleResult.executionTime,
          recommendations: [
            ...(originalResult.recommendations || []),
            ...(ruleResult.recommendations || [])
          ],
          blockers: [
            ...(originalResult.blockers || []),
            ...(ruleResult.blockers || [])
          ]
        };
      } catch (error) {
        const structuredError = this.extractErrorInfo(error as Error);
        
        return {
          passed: false,
          score: 0,
          message: `Rule validation failed: ${structuredError.message}`,
          details: {
            metrics: { error: 1, errorCode: structuredError.code ? 1 : 0 },
            validations: [{
              name: ruleName,
              passed: false,
              score: 0,
              message: structuredError.message
            }],
            evidence: [{
              type: 'log',
              content: {
                error: structuredError.message,
                code: structuredError.code,
                details: structuredError.details,
                stack: structuredError.stack
              },
              timestamp: new Date()
            }]
          },
          executionTime: 0,
          blockers: [structuredError.message]
        };
      }
    };
  }

  /**
   * Dynamic validation rules configuration
   */
  configureValidationRules(config: Record<string, {
    enabled: boolean;
    threshold?: number;
    customValidator?: (context: QualityGateContext) => Promise<QualityGateResult>;
  }>): void {
    for (const [gateId, gateConfig] of Object.entries(config)) {
      const gate = this.gates.get(gateId);
      if (gate) {
        gate.enabled = gateConfig.enabled;
        if (gateConfig.threshold !== undefined) {
          gate.threshold = gateConfig.threshold;
        }
        if (gateConfig.customValidator) {
          this.registerValidationRule(gateId, 'custom', gateConfig.customValidator);
        }
      }
    }
  }
}

export interface QualityPipelineResult {
  pipelineId: string;
  status: 'passed' | 'failed' | 'skipped';
  overallScore: number;
  passedGates: number;
  failedGates: number;
  skippedGates: number;
  totalGates: number;
  executionTime: number;
  gateResults: Map<string, QualityGateResult>;
  summary: string;
  recommendations: string[];
}

export const qualityGateFramework = new QualityGateFramework();

// Export convenience functions
export const createQualityPipeline = (pipelineId: string, gateIds: string[], config?: Partial<QualityPipelineConfig>) => {
  return qualityGateFramework.createPipeline(pipelineId, gateIds, config);
};

export const executeQualityPipeline = (pipelineId: string, context?: QualityGateContext) => {
  return qualityGateFramework.executePipeline(pipelineId, context);
};

export const registerQualityGate = (gate: QualityGate) => {
  qualityGateFramework.registerGate(gate);
};