/**
 * Test Framework Runner
 * Orchestrates comprehensive testing framework execution
 * Provides unified interface for running all Phase 3 components
 */

import { DataSource } from 'typeorm';
import TestDataDependencyManager from './testDataDependencyManager';
import { mockDataValidationEnforcer } from './mockDataValidationEnforcer';
import { mockDataFactory } from '../services/mockDataFactory';
import { qualityGateFramework, QualityPipelineResult } from './qualityGateFramework';
import { testDb } from './testDatabase';

export interface TestFrameworkConfig {
  enableQualityGates: boolean;
  enableDataValidation: boolean;
  enableDependencyManagement: boolean;
  strictMode: boolean;
  performanceMode: 'development' | 'ci' | 'production';
  reportingLevel: 'minimal' | 'standard' | 'detailed';
  dockerEnvironment: boolean;
  maxConcurrentTests: number;
  timeoutMinutes: number;
}

export interface TestSuiteResult {
  framework: {
    version: string;
    configVersion: string;
    executionTime: number;
    environment: string;
  };
  results: {
    totalTests: number;
    passedTests: number;
    failedTests: number;
    skippedTests: number;
    overallScore: number;
    passRate: number;
  };
  components: {
    dependencyManagement: ComponentResult;
    dataValidation: ComponentResult;
    qualityGates: ComponentResult;
  };
  qualityPipeline?: QualityPipelineResult;
  recommendations: string[];
  evidence: TestEvidence[];
  timestamp: Date;
}

export interface ComponentResult {
  enabled: boolean;
  passed: boolean;
  score: number;
  executionTime: number;
  tests: Array<{
    name: string;
    passed: boolean;
    score: number;
    message: string;
    duration: number;
  }>;
  errors: string[];
  warnings: string[];
}

export interface TestEvidence {
  type: 'performance' | 'validation' | 'data' | 'configuration' | 'error';
  component: string;
  title: string;
  content: any;
  timestamp: Date;
  severity: 'low' | 'medium' | 'high' | 'critical';
}

export class TestFrameworkRunner {
  private config: TestFrameworkConfig;
  private dataSource?: DataSource;
  private dependencyManager?: TestDataDependencyManager;
  private evidence: TestEvidence[] = [];

  constructor(config: Partial<TestFrameworkConfig> = {}) {
    this.config = {
      enableQualityGates: true,
      enableDataValidation: true,
      enableDependencyManagement: true,
      strictMode: true,
      performanceMode: 'development',
      reportingLevel: 'detailed',
      dockerEnvironment: true,
      maxConcurrentTests: 5,
      timeoutMinutes: 10,
      ...config
    };

    this.initializeFramework();
  }

  /**
   * Initialize testing framework
   */
  private initializeFramework(): void {
    // Configure mock data validation enforcer
    mockDataValidationEnforcer.setStrictMode(this.config.strictMode);

    // Configure quality gates
    qualityGateFramework.setEnabled(this.config.enableQualityGates);

    this.addEvidence('configuration', 'TestFrameworkRunner', 'Framework Initialized', {
      config: this.config,
      timestamp: new Date()
    }, 'low');
  }

  /**
   * Initialize database connection
   */
  async initializeDatabase(): Promise<void> {
    if (!this.config.dockerEnvironment) {
      this.addEvidence('configuration', 'Database', 'Docker Environment Disabled', {
        message: 'Skipping database initialization - Docker environment disabled'
      }, 'medium');
      return;
    }

    try {
      this.dataSource = await testDb.initialize();
      
      if (this.config.enableDependencyManagement) {
        this.dependencyManager = new TestDataDependencyManager(this.dataSource);
      }

      this.addEvidence('configuration', 'Database', 'Database Initialized', {
        isConnected: this.dataSource?.isInitialized || false,
        dependencyManagerEnabled: this.config.enableDependencyManagement
      }, 'low');

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.addEvidence('error', 'Database', 'Database Initialization Failed', {
        error: errorMessage,
        dockerEnvironment: this.config.dockerEnvironment
      }, 'critical');
      
      throw new Error(`Database initialization failed: ${errorMessage}`);
    }
  }

  /**
   * Run comprehensive test suite
   */
  async runTestSuite(testSessionId: string = 'framework-test-suite'): Promise<TestSuiteResult> {
    const startTime = Date.now();
    
    this.addEvidence('configuration', 'TestSuite', 'Test Suite Started', {
      sessionId: testSessionId,
      config: this.config
    }, 'low');

    try {
      // Initialize database if needed
      await this.initializeDatabase();

      const results: TestSuiteResult = {
        framework: {
          version: '3.0.0',
          configVersion: 'phase3',
          executionTime: 0,
          environment: this.config.dockerEnvironment ? 'docker' : 'local'
        },
        results: {
          totalTests: 0,
          passedTests: 0,
          failedTests: 0,
          skippedTests: 0,
          overallScore: 0,
          passRate: 0
        },
        components: {
          dependencyManagement: await this.testDependencyManagement(testSessionId),
          dataValidation: await this.testDataValidation(),
          qualityGates: await this.testQualityGates(testSessionId)
        },
        recommendations: [],
        evidence: this.evidence,
        timestamp: new Date()
      };

      // Run quality pipeline if enabled
      if (this.config.enableQualityGates) {
        results.qualityPipeline = await this.runQualityPipeline(testSessionId);
      }

      // Calculate overall results
      this.calculateOverallResults(results);

      // Generate recommendations
      results.recommendations = this.generateRecommendations(results);

      results.framework.executionTime = Date.now() - startTime;

      this.addEvidence('performance', 'TestSuite', 'Test Suite Completed', {
        executionTime: results.framework.executionTime,
        overallScore: results.results.overallScore,
        passRate: results.results.passRate
      }, 'low');

      return results;

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.addEvidence('error', 'TestSuite', 'Test Suite Failed', {
        error: errorMessage,
        executionTime: Date.now() - startTime
      }, 'critical');

      throw error;
    } finally {
      await this.cleanup(testSessionId);
    }
  }

  /**
   * Test dependency management component
   */
  private async testDependencyManagement(sessionId: string): Promise<ComponentResult> {
    const startTime = Date.now();
    const component: ComponentResult = {
      enabled: this.config.enableDependencyManagement,
      passed: true,
      score: 0,
      executionTime: 0,
      tests: [],
      errors: [],
      warnings: []
    };

    if (!this.config.enableDependencyManagement || !this.dependencyManager) {
      component.score = 100;
      component.executionTime = Date.now() - startTime;
      component.tests.push({
        name: 'Dependency Management (Disabled)',
        passed: true,
        score: 100,
        message: 'Dependency management disabled in configuration',
        duration: 0
      });
      return component;
    }

    try {
      // Test 1: Create test session
      const testStart = Date.now();
      const session = await this.dependencyManager.createTestSession(`${sessionId}-dm`, {
        locale: 'en-US',
        seed: 'dependency-test'
      });
      
      const sessionTest = {
        name: 'Create Test Session',
        passed: session.sessionId === `${sessionId}-dm`,
        score: session.sessionId === `${sessionId}-dm` ? 100 : 0,
        message: session.sessionId === `${sessionId}-dm` 
          ? 'Test session created successfully'
          : 'Failed to create test session',
        duration: Date.now() - testStart
      };
      component.tests.push(sessionTest);

      // Test 2: Create test scenario
      const scenarioStart = Date.now();
      const scenario = await this.dependencyManager.createTestScenario(
        `${sessionId}-dm`,
        'case_workflow',
        { entityCount: 1 }
      );

      const scenarioTest = {
        name: 'Create Test Scenario',
        passed: scenario.users.length > 0 && scenario.customers.length > 0,
        score: scenario.users.length > 0 && scenario.customers.length > 0 ? 100 : 0,
        message: `Created scenario with ${scenario.users.length} users, ${scenario.customers.length} customers`,
        duration: Date.now() - scenarioStart
      };
      component.tests.push(scenarioTest);

      // Test 3: Validate session data
      const validationStart = Date.now();
      const validation = await this.dependencyManager.validateSessionData(`${sessionId}-dm`);

      const validationTest = {
        name: 'Validate Session Data',
        passed: validation.isValid,
        score: validation.isValid ? 100 : Math.max(0, 100 - validation.errors.length * 20),
        message: validation.isValid 
          ? 'Session data validation passed'
          : `Validation failed: ${validation.errors.join(', ')}`,
        duration: Date.now() - validationStart
      };
      component.tests.push(validationTest);

      if (!validation.isValid) {
        component.errors.push(...validation.errors);
        component.warnings.push(...validation.warnings);
      }

      // Calculate component results
      const totalScore = component.tests.reduce((sum, test) => sum + test.score, 0);
      component.score = component.tests.length > 0 ? Math.round(totalScore / component.tests.length) : 0;
      component.passed = component.tests.every(test => test.passed);

      this.addEvidence('data', 'DependencyManagement', 'Test Results', {
        sessionId: `${sessionId}-dm`,
        scenario,
        validation,
        tests: component.tests
      }, component.passed ? 'low' : 'high');

    } catch (error) {
      component.passed = false;
      component.score = 0;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      component.errors.push(errorMessage);

      component.tests.push({
        name: 'Dependency Management Error',
        passed: false,
        score: 0,
        message: `Error: ${errorMessage}`,
        duration: Date.now() - startTime
      });

      const errorStack = error instanceof Error ? error.stack : 'No stack trace available';
      this.addEvidence('error', 'DependencyManagement', 'Component Test Failed', {
        error: errorMessage,
        stack: errorStack
      }, 'critical');
    }

    component.executionTime = Date.now() - startTime;
    return component;
  }

  /**
   * Test data validation component
   */
  private async testDataValidation(): Promise<ComponentResult> {
    const startTime = Date.now();
    const component: ComponentResult = {
      enabled: this.config.enableDataValidation,
      passed: true,
      score: 0,
      executionTime: 0,
      tests: [],
      errors: [],
      warnings: []
    };

    if (!this.config.enableDataValidation) {
      component.score = 100;
      component.executionTime = Date.now() - startTime;
      component.tests.push({
        name: 'Data Validation (Disabled)',
        passed: true,
        score: 100,
        message: 'Data validation disabled in configuration',
        duration: 0
      });
      return component;
    }

    try {
      // Test 1: Hardcoded data detection
      const testStart = Date.now();
      const userData = mockDataFactory.generateUserData({
        seed: 'validation-test',
        locale: 'en-US'
      });

      const validationReport = mockDataValidationEnforcer.validateMockData(userData, {
        locale: 'en-US',
        entityType: 'user',
        seed: 'test-seed'
      });
      
      component.tests.push({
        name: 'Hardcoded Data Detection',
        passed: validationReport.isValid,
        score: validationReport.overallScore || 0,
        message: validationReport.isValid ? 'No hardcoded data detected' : 'Hardcoded data found',
        duration: Date.now() - testStart
      });

      // Test 2: Full validation suite
      const validationStart = Date.now();
      const validation = mockDataValidationEnforcer.validateMockData(userData, {
        entityType: 'user',
        seed: 'validation-test',
        locale: 'en-US'
      });

      const validationTest = {
        name: 'Full Validation Suite',
        passed: validation.isValid,
        score: validation.overallScore,
        message: validation.isValid 
          ? `Validation passed with score ${validation.overallScore}/100`
          : `Validation failed: ${validation.errors.join(', ')}`,
        duration: Date.now() - validationStart
      };
      component.tests.push(validationTest);

      if (!validation.isValid) {
        component.errors.push(...validation.errors);
        component.warnings.push(...validation.warnings);
      }

      // Test 3: Performance validation
      const perfStart = Date.now();
      const largeDataset = [];
      for (let i = 0; i < 10; i++) {
        largeDataset.push(mockDataFactory.generateUserData({
          seed: `perf-test-${i}`
        }));
      }
      const perfTime = Date.now() - perfStart;

      const perfTest = {
        name: 'Performance Validation',
        passed: perfTime < 1000, // Under 1 second for 10 items
        score: perfTime < 1000 ? 100 : Math.max(0, 100 - Math.floor(perfTime / 100)),
        message: `Generated 10 datasets in ${perfTime}ms`,
        duration: perfTime
      };
      component.tests.push(perfTest);

      // Calculate component results
      const totalScore = component.tests.reduce((sum, test) => sum + test.score, 0);
      component.score = component.tests.length > 0 ? Math.round(totalScore / component.tests.length) : 0;
      component.passed = component.tests.every(test => test.passed);

      this.addEvidence('validation', 'DataValidation', 'Test Results', {
        userData,
        validation,
        performanceTime: perfTime,
        tests: component.tests
      }, component.passed ? 'low' : 'medium');

    } catch (error) {
      component.passed = false;
      component.score = 0;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      component.errors.push(errorMessage);

      component.tests.push({
        name: 'Data Validation Error',
        passed: false,
        score: 0,
        message: `Error: ${errorMessage}`,
        duration: Date.now() - startTime
      });

      const errorStack = error instanceof Error ? error.stack : 'No stack trace available';
      this.addEvidence('error', 'DataValidation', 'Component Test Failed', {
        error: errorMessage,
        stack: errorStack
      }, 'critical');
    }

    component.executionTime = Date.now() - startTime;
    return component;
  }

  /**
   * Test quality gates component
   */
  private async testQualityGates(sessionId: string): Promise<ComponentResult> {
    const startTime = Date.now();
    const component: ComponentResult = {
      enabled: this.config.enableQualityGates,
      passed: true,
      score: 0,
      executionTime: 0,
      tests: [],
      errors: [],
      warnings: []
    };

    if (!this.config.enableQualityGates) {
      component.score = 100;
      component.executionTime = Date.now() - startTime;
      component.tests.push({
        name: 'Quality Gates (Disabled)',
        passed: true,
        score: 100,
        message: 'Quality gates disabled in configuration',
        duration: 0
      });
      return component;
    }

    try {
      // Test 1: Gate registration
      const gateStart = Date.now();
      const gates = qualityGateFramework.listGates();
      
      const gateTest = {
        name: 'Gate Registration',
        passed: gates.length > 0,
        score: gates.length > 0 ? 100 : 0,
        message: `${gates.length} quality gates registered`,
        duration: Date.now() - gateStart
      };
      component.tests.push(gateTest);

      // Test 2: Pipeline creation
      const pipelineStart = Date.now();
      const pipeline = qualityGateFramework.createPipeline(
        `${sessionId}-qg`,
        ['mock_data_validation', 'performance_standards'],
        { failFast: false, timeout: 60 }
      );

      const pipelineTest = {
        name: 'Pipeline Creation',
        passed: pipeline.gates.length === 2,
        score: pipeline.gates.length === 2 ? 100 : 0,
        message: `Pipeline created with ${pipeline.gates.length} gates`,
        duration: Date.now() - pipelineStart
      };
      component.tests.push(pipelineTest);

      // Test 3: Pipeline execution (basic test)
      const execStart = Date.now();
      const mockData = mockDataFactory.generateUserData({
        seed: 'quality-gate-test'
      });

      const execResult = await qualityGateFramework.executePipeline(`${sessionId}-qg`, {
        dataSource: this.dataSource,
        mockData
      });

      const execTest = {
        name: 'Pipeline Execution',
        passed: execResult.status === 'passed',
        score: execResult.overallScore,
        message: `Pipeline ${execResult.status} with score ${execResult.overallScore}/100`,
        duration: Date.now() - execStart
      };
      component.tests.push(execTest);

      // Calculate component results
      const totalScore = component.tests.reduce((sum, test) => sum + test.score, 0);
      component.score = component.tests.length > 0 ? Math.round(totalScore / component.tests.length) : 0;
      component.passed = component.tests.every(test => test.passed);

      this.addEvidence('validation', 'QualityGates', 'Test Results', {
        gates: gates.length,
        pipeline: pipeline.pipelineId,
        execution: execResult,
        tests: component.tests
      }, component.passed ? 'low' : 'medium');

    } catch (error) {
      component.passed = false;
      component.score = 0;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      component.errors.push(errorMessage);

      component.tests.push({
        name: 'Quality Gates Error',
        passed: false,
        score: 0,
        message: `Error: ${errorMessage}`,
        duration: Date.now() - startTime
      });

      const errorStack = error instanceof Error ? error.stack : 'No stack trace available';
      this.addEvidence('error', 'QualityGates', 'Component Test Failed', {
        error: errorMessage,
        stack: errorStack
      }, 'critical');
    }

    component.executionTime = Date.now() - startTime;
    return component;
  }

  /**
   * Run comprehensive quality pipeline
   */
  private async runQualityPipeline(sessionId: string): Promise<QualityPipelineResult> {
    const mockData = mockDataFactory.generateUserData({
      seed: `${sessionId}-pipeline`,
      locale: 'en-US'
    });

    const _pipeline = qualityGateFramework.createPipeline(
      `${sessionId}-comprehensive`,
      [
        'mock_data_validation',
        'test_data_consistency',
        'performance_standards',
        'security_compliance'
      ],
      {
        failFast: false,
        parallelExecution: false,
        retryFailedGates: true,
        maxRetries: 1,
        timeout: this.config.timeoutMinutes * 60
      }
    );

    const result = await qualityGateFramework.executePipeline(`${sessionId}-comprehensive`, {
      dataSource: this.dataSource,
      testSession: sessionId,
      mockData
    });

    this.addEvidence('validation', 'QualityPipeline', 'Pipeline Execution', {
      pipelineId: result.pipelineId,
      status: result.status,
      overallScore: result.overallScore,
      executionTime: result.executionTime,
      gateResults: Array.from(result.gateResults.entries()).map(([id, result]) => ({
        gateId: id,
        passed: result.passed,
        score: result.score,
        message: result.message
      }))
    }, result.status === 'passed' ? 'low' : 'high');

    return result;
  }

  /**
   * Calculate overall test results
   */
  private calculateOverallResults(results: TestSuiteResult): void {
    const components = Object.values(results.components);
    
    // Count total tests
    results.results.totalTests = components.reduce((sum, comp) => sum + comp.tests.length, 0);
    results.results.passedTests = components.reduce((sum, comp) => sum + comp.tests.filter(t => t.passed).length, 0);
    results.results.failedTests = components.reduce((sum, comp) => sum + comp.tests.filter(t => !t.passed).length, 0);
    results.results.skippedTests = components.reduce((sum, comp) => 
      sum + comp.tests.filter(_t => !comp.enabled).length, 0
    );

    // Calculate overall score
    const enabledComponents = components.filter(comp => comp.enabled);
    results.results.overallScore = enabledComponents.length > 0 
      ? Math.round(enabledComponents.reduce((sum, comp) => sum + comp.score, 0) / enabledComponents.length)
      : 100;

    // Calculate pass rate
    results.results.passRate = results.results.totalTests > 0 
      ? Math.round((results.results.passedTests / results.results.totalTests) * 100)
      : 100;
  }

  /**
   * Generate recommendations based on test results
   */
  private generateRecommendations(results: TestSuiteResult): string[] {
    const recommendations: string[] = [];

    // Overall performance recommendations
    if (results.results.overallScore < 80) {
      recommendations.push('Overall test score is below 80% - review failed components');
    }

    if (results.results.passRate < 90) {
      recommendations.push('Pass rate is below 90% - investigate failing tests');
    }

    // Component-specific recommendations
    if (results.components.dependencyManagement.enabled && !results.components.dependencyManagement.passed) {
      recommendations.push('Dependency management tests failed - check database connection and test data setup');
    }

    if (results.components.dataValidation.enabled && !results.components.dataValidation.passed) {
      recommendations.push('Data validation tests failed - review MockDataFactory implementation');
    }

    if (results.components.qualityGates.enabled && !results.components.qualityGates.passed) {
      recommendations.push('Quality gates tests failed - check gate configurations and thresholds');
    }

    // Performance recommendations
    const totalExecutionTime = results.framework.executionTime;
    if (totalExecutionTime > 60000) { // Over 1 minute
      recommendations.push('Test execution time is high - consider optimizing test data generation');
    }

    // Evidence-based recommendations
    const criticalEvidence = this.evidence.filter(e => e.severity === 'critical');
    if (criticalEvidence.length > 0) {
      recommendations.push(`${criticalEvidence.length} critical issues found - immediate attention required`);
    }

    const errorEvidence = this.evidence.filter(e => e.type === 'error');
    if (errorEvidence.length > 0) {
      recommendations.push(`${errorEvidence.length} errors detected - review error logs for details`);
    }

    if (recommendations.length === 0) {
      recommendations.push('All tests passed successfully - framework is operating correctly');
    }

    return recommendations;
  }

  /**
   * Add evidence to collection
   */
  private addEvidence(
    type: TestEvidence['type'],
    component: string,
    title: string,
    content: any,
    severity: TestEvidence['severity']
  ): void {
    this.evidence.push({
      type,
      component,
      title,
      content,
      timestamp: new Date(),
      severity
    });
  }

  /**
   * Cleanup resources
   */
  private async cleanup(sessionId: string): Promise<void> {
    try {
      // Clean up dependency manager sessions
      if (this.dependencyManager) {
        await this.dependencyManager.cleanupTestSession(`${sessionId}-dm`);
      }

      // Clean up quality gate pipelines
      qualityGateFramework.cleanupPipeline(`${sessionId}-qg`);
      qualityGateFramework.cleanupPipeline(`${sessionId}-comprehensive`);

      // Clear validation cache
      mockDataValidationEnforcer.clearCache();

      // Close database connection
      if (this.dataSource?.isInitialized) {
        await this.dataSource.destroy();
      }

      this.addEvidence('configuration', 'Cleanup', 'Cleanup Completed', {
        sessionId,
        timestamp: new Date()
      }, 'low');

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.addEvidence('error', 'Cleanup', 'Cleanup Failed', {
        error: errorMessage,
        sessionId
      }, 'medium');
    }
  }

  /**
   * Get framework configuration
   */
  getConfig(): TestFrameworkConfig {
    return { ...this.config };
  }

  /**
   * Update framework configuration
   */
  updateConfig(updates: Partial<TestFrameworkConfig>): void {
    this.config = { ...this.config, ...updates };
    this.initializeFramework();
  }

  /**
   * Get collected evidence
   */
  getEvidence(): TestEvidence[] {
    return [...this.evidence];
  }

  /**
   * Clear collected evidence
   */
  clearEvidence(): void {
    this.evidence = [];
  }
}

// Export default runner instance with production-ready configuration
export const testFrameworkRunner = new TestFrameworkRunner({
  enableQualityGates: true,
  enableDataValidation: true,
  enableDependencyManagement: true,
  strictMode: true,
  performanceMode: 'development',
  reportingLevel: 'detailed',
  dockerEnvironment: true,
  maxConcurrentTests: 3,
  timeoutMinutes: 5
});