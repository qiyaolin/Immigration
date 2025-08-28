#!/usr/bin/env ts-node

/**
 * Phase 3 Test Execution Script
 * Automated test runner for comprehensive testing framework
 * Integrates with Docker environment and CI/CD pipelines
 */

import { testFrameworkRunner, TestSuiteResult } from '../tests/testFrameworkRunner';
import { performance } from 'perf_hooks';

interface TestExecutionOptions {
  environment: 'development' | 'ci' | 'production';
  dockerRequired: boolean;
  reportFormat: 'json' | 'console' | 'both';
  outputFile?: string;
  verbose: boolean;
  failFast: boolean;
  components: {
    dependencyManagement: boolean;
    dataValidation: boolean;
    qualityGates: boolean;
  };
}

class Phase3TestExecutor {
  private options: TestExecutionOptions;

  constructor(options: Partial<TestExecutionOptions> = {}) {
    this.options = {
      environment: 'development',
      dockerRequired: true,
      reportFormat: 'both',
      verbose: false,
      failFast: false,
      components: {
        dependencyManagement: true,
        dataValidation: true,
        qualityGates: true
      },
      ...options
    };
  }

  /**
   * Execute Phase 3 test suite
   */
  async execute(): Promise<void> {
    const startTime = performance.now();
    
    console.log('🚀 Starting Phase 3 Comprehensive Testing Framework');
    console.log('================================================');
    console.log(`Environment: ${this.options.environment}`);
    console.log(`Docker Required: ${this.options.dockerRequired}`);
    console.log(`Components: ${Object.entries(this.options.components)
      .filter(([, enabled]) => enabled)
      .map(([name]) => name)
      .join(', ')}`);
    console.log('');

    try {
      // Configure test framework runner
      testFrameworkRunner.updateConfig({
        enableDependencyManagement: this.options.components.dependencyManagement,
        enableDataValidation: this.options.components.dataValidation,
        enableQualityGates: this.options.components.qualityGates,
        performanceMode: this.options.environment,
        dockerEnvironment: this.options.dockerRequired,
        strictMode: this.options.environment !== 'development',
        reportingLevel: this.options.verbose ? 'detailed' : 'standard',
        timeoutMinutes: this.options.environment === 'ci' ? 3 : 10,
        maxConcurrentTests: this.options.environment === 'ci' ? 2 : 5
      });

      // Execute test suite
      const sessionId = `phase3-${Date.now()}`;
      const results = await testFrameworkRunner.runTestSuite(sessionId);

      // Calculate execution time
      const executionTime = performance.now() - startTime;
      results.framework.executionTime = Math.round(executionTime);

      // Output results
      await this.outputResults(results);

      // Handle test failures
      if (results.results.failedTests > 0 || results.results.overallScore < 70) {
        console.error('❌ Test suite failed - see details above');
        
        if (this.options.failFast) {
          process.exit(1);
        }
      } else {
        console.log('✅ All tests passed successfully!');
      }

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('💥 Test execution failed:', errorMessage);
      
      if (this.options.verbose) {
        const stackTrace = error instanceof Error ? error.stack : 'No stack trace available';
        console.error('Stack trace:', stackTrace);
      }
      
      if (this.options.failFast || this.options.environment === 'ci') {
        process.exit(1);
      }
    }
  }

  /**
   * Output test results in specified format
   */
  private async outputResults(results: TestSuiteResult): Promise<void> {
    if (this.options.reportFormat === 'console' || this.options.reportFormat === 'both') {
      this.outputConsoleReport(results);
    }

    if (this.options.reportFormat === 'json' || this.options.reportFormat === 'both') {
      await this.outputJsonReport(results);
    }
  }

  /**
   * Output console report
   */
  private outputConsoleReport(results: TestSuiteResult): void {
    console.log('\n📊 Test Results Summary');
    console.log('========================');
    console.log(`Overall Score: ${results.results.overallScore}/100`);
    console.log(`Pass Rate: ${results.results.passRate}%`);
    console.log(`Total Tests: ${results.results.totalTests}`);
    console.log(`Passed: ${results.results.passedTests} ✅`);
    console.log(`Failed: ${results.results.failedTests} ❌`);
    console.log(`Skipped: ${results.results.skippedTests} ⏭️`);
    console.log(`Execution Time: ${results.framework.executionTime}ms`);
    console.log('');

    // Component results
    console.log('📋 Component Results');
    console.log('====================');
    
    Object.entries(results.components).forEach(([name, component]) => {
      const status = component.enabled ? (component.passed ? '✅' : '❌') : '⏭️';
      const enabledText = component.enabled ? '' : ' (disabled)';
      console.log(`${status} ${this.capitalizeFirst(name)}${enabledText}: ${component.score}/100 (${component.executionTime}ms)`);
      
      if (this.options.verbose && component.enabled) {
        component.tests.forEach(test => {
          const testStatus = test.passed ? '  ✅' : '  ❌';
          console.log(`${testStatus} ${test.name}: ${test.score}/100 - ${test.message} (${test.duration}ms)`);
        });
        
        if (component.errors.length > 0) {
          console.log('  🚨 Errors:');
          component.errors.forEach(error => console.log(`    - ${error}`));
        }
        
        if (component.warnings.length > 0) {
          console.log('  ⚠️  Warnings:');
          component.warnings.forEach(warning => console.log(`    - ${warning}`));
        }
      }
    });

    // Quality pipeline results
    if (results.qualityPipeline) {
      console.log('\n🛡️ Quality Pipeline');
      console.log('===================');
      console.log(`Status: ${results.qualityPipeline.status} ${results.qualityPipeline.status === 'passed' ? '✅' : '❌'}`);
      console.log(`Score: ${results.qualityPipeline.overallScore}/100`);
      console.log(`Gates: ${results.qualityPipeline.passedGates}/${results.qualityPipeline.totalGates} passed`);
      console.log(`Execution Time: ${results.qualityPipeline.executionTime}ms`);

      if (this.options.verbose) {
        console.log('\nGate Details:');
        for (const [gateId, gateResult] of results.qualityPipeline.gateResults.entries()) {
          const gateStatus = gateResult.passed ? '✅' : '❌';
          console.log(`  ${gateStatus} ${gateId}: ${gateResult.score}/100 - ${gateResult.message}`);
        }
      }
    }

    // Recommendations
    if (results.recommendations.length > 0) {
      console.log('\n💡 Recommendations');
      console.log('==================');
      results.recommendations.forEach((rec, index) => {
        console.log(`${index + 1}. ${rec}`);
      });
    }

    // Evidence summary (if verbose)
    if (this.options.verbose && results.evidence.length > 0) {
      console.log('\n🔍 Evidence Summary');
      console.log('===================');
      
      const evidenceByType = results.evidence.reduce((acc, ev) => {
        acc[ev.type] = (acc[ev.type] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      Object.entries(evidenceByType).forEach(([type, count]) => {
        console.log(`${type}: ${count} items`);
      });

      // Show critical evidence
      const criticalEvidence = results.evidence.filter(e => e.severity === 'critical');
      if (criticalEvidence.length > 0) {
        console.log('\n🚨 Critical Evidence:');
        criticalEvidence.forEach(ev => {
          console.log(`  - [${ev.component}] ${ev.title}: ${JSON.stringify(ev.content, null, 2).slice(0, 200)}...`);
        });
      }
    }

    console.log('\n' + '='.repeat(50));
    console.log(`🏁 Phase 3 Testing Framework Execution Complete`);
    console.log('='.repeat(50));
  }

  /**
   * Output JSON report
   */
  private async outputJsonReport(results: TestSuiteResult): Promise<void> {
    const fs = require('fs').promises;
    const path = require('path');

    const outputFile = this.options.outputFile || 
      path.join(process.cwd(), `phase3-test-results-${Date.now()}.json`);

    try {
      // Prepare JSON-serializable results
      const jsonResults = {
        ...results,
        qualityPipeline: results.qualityPipeline ? {
          ...results.qualityPipeline,
          gateResults: Object.fromEntries(results.qualityPipeline.gateResults.entries())
        } : undefined
      };

      await fs.writeFile(outputFile, JSON.stringify(jsonResults, null, 2));
      console.log(`📄 JSON report saved to: ${outputFile}`);

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error(`❌ Failed to save JSON report: ${errorMessage}`);
    }
  }

  /**
   * Capitalize first letter of string
   */
  private capitalizeFirst(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }
}

/**
 * Parse command line arguments
 */
function parseArgs(): TestExecutionOptions {
  const args = process.argv.slice(2);
  const options: Partial<TestExecutionOptions> = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    
    switch (arg) {
      case '--env':
      case '--environment':
        options.environment = args[++i] as 'development' | 'ci' | 'production';
        break;
      
      case '--no-docker':
        options.dockerRequired = false;
        break;
      
      case '--format':
        options.reportFormat = args[++i] as 'json' | 'console' | 'both';
        break;
      
      case '--output':
      case '-o':
        options.outputFile = args[++i];
        break;
      
      case '--verbose':
      case '-v':
        options.verbose = true;
        break;
      
      case '--fail-fast':
        options.failFast = true;
        break;
      
      case '--no-dependency-management':
        options.components = { 
          dependencyManagement: false,
          dataValidation: options.components?.dataValidation ?? true,
          qualityGates: options.components?.qualityGates ?? true
        };
        break;
      
      case '--no-data-validation':
        options.components = { 
          dependencyManagement: options.components?.dependencyManagement ?? true,
          dataValidation: false,
          qualityGates: options.components?.qualityGates ?? true
        };
        break;
      
      case '--no-quality-gates':
        options.components = { 
          dependencyManagement: options.components?.dependencyManagement ?? true,
          dataValidation: options.components?.dataValidation ?? true,
          qualityGates: false
        };
        break;
      
      case '--help':
      case '-h':
        printUsage();
        process.exit(0);
        break;
    }
  }

  return options as TestExecutionOptions;
}

/**
 * Print usage information
 */
function printUsage(): void {
  console.log(`
Phase 3 Test Execution Script

Usage: npm run test:phase3 [options]

Options:
  --env <env>                Set environment (development|ci|production)
  --no-docker                Disable Docker requirement
  --format <format>          Output format (json|console|both)
  --output, -o <file>        JSON output file path
  --verbose, -v              Enable verbose output
  --fail-fast                Exit on first failure
  --no-dependency-management Disable dependency management tests
  --no-data-validation       Disable data validation tests
  --no-quality-gates         Disable quality gates tests
  --help, -h                 Show this help message

Examples:
  npm run test:phase3
  npm run test:phase3 -- --env ci --fail-fast
  npm run test:phase3 -- --verbose --format json --output results.json
  npm run test:phase3 -- --no-docker --no-quality-gates
`);
}

/**
 * Main execution function
 */
async function main(): Promise<void> {
  try {
    const options = parseArgs();
    const executor = new Phase3TestExecutor(options);
    await executor.execute();
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('💥 Fatal error:', errorMessage);
    process.exit(1);
  }
}

// Execute if running directly
if (require.main === module) {
  main().catch(error => {
    console.error('💥 Unhandled error:', error);
    process.exit(1);
  });
}

export { Phase3TestExecutor };