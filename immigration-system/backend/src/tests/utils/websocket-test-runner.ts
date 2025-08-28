/**
 * WebSocket Test Runner Utility
 * WebSocket连接测试运行器 - 手动测试和监控工具
 */

import { createServer } from 'http';
import { AddressInfo } from 'net';
import { io, Socket } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import { SocketServer } from '../../websocket/socketServer';
import { SocketEvents } from '../../types/socket';
import { logger } from '../../config/logging';

interface TestConfig {
  userCount: number;
  operationsPerUser: number;
  testDuration: number; // in seconds
  serverUrl?: string;
  enableLogging: boolean;
  testScenarios: TestScenario[];
}

interface TestScenario {
  name: string;
  type: 'connection' | 'collaboration' | 'performance' | 'stability';
  enabled: boolean;
  config?: any;
}

interface TestResults {
  scenario: string;
  startTime: Date;
  endTime: Date;
  duration: number;
  metrics: {
    totalConnections: number;
    successfulConnections: number;
    failedConnections: number;
    totalOperations: number;
    successfulOperations: number;
    failedOperations: number;
    avgResponseTime: number;
    minResponseTime: number;
    maxResponseTime: number;
    memoryUsage: NodeJS.MemoryUsage;
  };
  errors: Array<{
    timestamp: Date;
    error: string;
    context?: any;
  }>;
}

export class WebSocketTestRunner {
  private httpServer: any;
  private socketServer: SocketServer;
  private serverUrl: string = '';
  private testUsers: any[] = [];
  private authTokens: string[] = [];
  private config: TestConfig;
  private results: TestResults[] = [];

  constructor(config: TestConfig) {
    this.config = config;
  }

  /**
   * 初始化测试环境
   */
  async initialize(): Promise<void> {
    try {
      // Setup server
      this.httpServer = createServer();
      this.socketServer = new SocketServer(this.httpServer);
      
      await new Promise<void>((resolve) => {
        this.httpServer.listen(0, () => {
          const address = this.httpServer.address() as AddressInfo;
          this.serverUrl = this.config.serverUrl || `http://localhost:${address.port}`;
          resolve();
        });
      });

      // Create test users and tokens
      for (let i = 0; i < this.config.userCount; i++) {
        const testUser = {
          id: `test-user-${i}`,
          email: `test_user_${i}@websocket-test.com`,
          role: i % 3 === 0 ? 'admin' : (i % 3 === 1 ? 'document_processor' : 'manager'),
          status: 'active'
        };
        
        const token = jwt.sign(
          { userId: testUser.id, email: testUser.email, role: testUser.role },
          process.env.JWT_SECRET || 'test-secret'
        );
        
        this.testUsers.push(testUser);
        this.authTokens.push(token);
      }

      if (this.config.enableLogging) {
        console.log(`✅ WebSocket Test Runner initialized`);
        console.log(`📍 Server URL: ${this.serverUrl}`);
        console.log(`👥 Test users created: ${this.config.userCount}`);
      }
    } catch (error) {
      throw new Error(`Failed to initialize test environment: ${error}`);
    }
  }

  /**
   * 运行所有启用的测试场景
   */
  async runTests(): Promise<TestResults[]> {
    this.results = [];

    for (const scenario of this.config.testScenarios) {
      if (!scenario.enabled) continue;

      try {
        const result = await this.runScenario(scenario);
        this.results.push(result);
        
        if (this.config.enableLogging) {
          this.logTestResult(result);
        }
      } catch (error) {
        if (this.config.enableLogging) {
          console.error(`❌ Scenario ${scenario.name} failed:`, error);
        }
      }

      // Wait between scenarios
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    return this.results;
  }

  /**
   * 运行单个测试场景
   */
  private async runScenario(scenario: TestScenario): Promise<TestResults> {
    const startTime = new Date();
    const result: TestResults = {
      scenario: scenario.name,
      startTime,
      endTime: new Date(),
      duration: 0,
      metrics: {
        totalConnections: 0,
        successfulConnections: 0,
        failedConnections: 0,
        totalOperations: 0,
        successfulOperations: 0,
        failedOperations: 0,
        avgResponseTime: 0,
        minResponseTime: Infinity,
        maxResponseTime: 0,
        memoryUsage: process.memoryUsage()
      },
      errors: []
    };

    try {
      switch (scenario.type) {
        case 'connection':
          await this.runConnectionTest(result);
          break;
        case 'collaboration':
          await this.runCollaborationTest(result);
          break;
        case 'performance':
          await this.runPerformanceTest(result);
          break;
        case 'stability':
          await this.runStabilityTest(result);
          break;
        default:
          throw new Error(`Unknown scenario type: ${scenario.type}`);
      }
    } catch (error) {
      result.errors.push({
        timestamp: new Date(),
        error: error instanceof Error ? error.message : String(error)
      });
    }

    result.endTime = new Date();
    result.duration = result.endTime.getTime() - startTime.getTime();
    result.metrics.memoryUsage = process.memoryUsage();

    return result;
  }

  /**
   * 连接测试场景
   */
  private async runConnectionTest(result: TestResults): Promise<void> {
    const connections = [];
    const responseTimes: number[] = [];

    for (let i = 0; i < this.config.userCount; i++) {
      const startTime = Date.now();
      result.metrics.totalConnections++;

      try {
        const socket = await this.createTestClient(i);
        const responseTime = Date.now() - startTime;
        responseTimes.push(responseTime);
        
        result.metrics.successfulConnections++;
        result.metrics.minResponseTime = Math.min(result.metrics.minResponseTime, responseTime);
        result.metrics.maxResponseTime = Math.max(result.metrics.maxResponseTime, responseTime);
        
        connections.push(socket);
      } catch (error) {
        result.metrics.failedConnections++;
        result.errors.push({
          timestamp: new Date(),
          error: error instanceof Error ? error.message : String(error),
          context: { userIndex: i }
        });
      }
    }

    if (responseTimes.length > 0) {
      result.metrics.avgResponseTime = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
    }

    // Cleanup connections
    for (const socket of connections) {
      socket.disconnect();
    }
  }

  /**
   * 协作测试场景
   */
  private async runCollaborationTest(result: TestResults): Promise<void> {
    const sockets: Socket[] = [];
    const caseId = 'test-collaboration-case';

    try {
      // Create multiple connections
      for (let i = 0; i < Math.min(this.config.userCount, 5); i++) {
        const socket = await this.createTestClient(i);
        sockets.push(socket);
        result.metrics.successfulConnections++;

        // Join review session
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Join timeout')), 5000);
          
          socket.emit(SocketEvents.JOIN_REVIEW, {
            caseId,
            role: i % 2 === 0 ? 'processor' : 'reviewer'
          });
          
          socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => {
            clearTimeout(timer);
            result.metrics.successfulOperations++;
            resolve();
          });

          socket.on(SocketEvents.ERROR, (error) => {
            clearTimeout(timer);
            result.metrics.failedOperations++;
            reject(error);
          });
        });
        
        result.metrics.totalOperations++;
      }

      // Test field operations
      const responseTimes: number[] = [];
      
      for (let opIndex = 0; opIndex < this.config.operationsPerUser; opIndex++) {
        for (const socket of sockets) {
          const fieldName = `collab.test_field_${opIndex}`;
          const startTime = Date.now();
          
          try {
            // Lock field
            await new Promise<void>((resolve, reject) => {
              const timer = setTimeout(() => reject(new Error('Lock timeout')), 3000);
              
              socket.emit(SocketEvents.FIELD_LOCK, {
                caseId,
                fieldName
              });
              
              socket.once(SocketEvents.FIELD_LOCKED, () => {
                clearTimeout(timer);
                resolve();
              });

              socket.once(SocketEvents.FIELD_LOCK_DENIED, () => {
                clearTimeout(timer);
                resolve(); // Not an error, just conflict
              });
            });

            // Update field if locked successfully
            socket.emit(SocketEvents.FIELD_UPDATE, {
              caseId,
              fieldName,
              value: `Test value ${Date.now()}`,
              timestamp: new Date()
            });

            await new Promise<void>((resolve, reject) => {
              const timer = setTimeout(() => reject(new Error('Update timeout')), 3000);
              
              socket.once('field-update-confirmed', () => {
                clearTimeout(timer);
                resolve();
              });

              socket.once(SocketEvents.FIELD_UPDATE_DENIED, () => {
                clearTimeout(timer);
                resolve(); // Expected in concurrent scenarios
              });
            });

            const responseTime = Date.now() - startTime;
            responseTimes.push(responseTime);
            result.metrics.successfulOperations++;
            
          } catch (error) {
            result.metrics.failedOperations++;
            result.errors.push({
              timestamp: new Date(),
              error: error instanceof Error ? error.message : String(error),
              context: { fieldName, operation: 'lock_update' }
            });
          }
          
          result.metrics.totalOperations++;
        }
      }

      if (responseTimes.length > 0) {
        result.metrics.avgResponseTime = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
        result.metrics.minResponseTime = Math.min(...responseTimes);
        result.metrics.maxResponseTime = Math.max(...responseTimes);
      }

    } finally {
      // Cleanup
      for (const socket of sockets) {
        socket.disconnect();
      }
    }
  }

  /**
   * 性能测试场景
   */
  private async runPerformanceTest(result: TestResults): Promise<void> {
    const socket = await this.createTestClient(0);
    result.metrics.successfulConnections++;

    try {
      const caseId = 'test-performance-case';
      
      // Join session
      await new Promise<void>((resolve, reject) => {
        socket.emit(SocketEvents.JOIN_REVIEW, {
          caseId,
          role: 'processor'
        });
        
        socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        socket.on(SocketEvents.ERROR, reject);
        setTimeout(() => reject(new Error('Join timeout')), 5000);
      });

      const responseTimes: number[] = [];
      const operationCount = this.config.operationsPerUser * 5; // Intensive performance test

      // Performance test loop
      for (let i = 0; i < operationCount; i++) {
        const startTime = Date.now();
        result.metrics.totalOperations++;

        try {
          // Rapid sync requests to test performance
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Sync timeout')), 2000);
            
            socket.emit(SocketEvents.SYNC_REQUEST, {
              caseId,
              requestedData: ['participants', 'sessionState']
            });
            
            socket.once(SocketEvents.SYNC_RESPONSE, () => {
              clearTimeout(timer);
              resolve();
            });
          });

          const responseTime = Date.now() - startTime;
          responseTimes.push(responseTime);
          result.metrics.successfulOperations++;
          
          result.metrics.minResponseTime = Math.min(result.metrics.minResponseTime, responseTime);
          result.metrics.maxResponseTime = Math.max(result.metrics.maxResponseTime, responseTime);
          
        } catch (error) {
          result.metrics.failedOperations++;
          result.errors.push({
            timestamp: new Date(),
            error: error instanceof Error ? error.message : String(error),
            context: { operation: 'sync_request', iteration: i }
          });
        }
      }

      if (responseTimes.length > 0) {
        result.metrics.avgResponseTime = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
      }

    } finally {
      socket.disconnect();
    }
  }

  /**
   * 稳定性测试场景
   */
  private async runStabilityTest(result: TestResults): Promise<void> {
    const testDuration = this.config.testDuration * 1000; // Convert to milliseconds
    const startTime = Date.now();
    let socket: Socket | null = null;

    const reconnectionAttempts: number[] = [];
    let operationCycle = 0;

    while (Date.now() - startTime < testDuration) {
      try {
        // Create/recreate connection
        if (!socket || !socket.connected) {
          socket = await this.createTestClient(0);
          result.metrics.successfulConnections++;
        }

        const caseId = 'test-stability-case';
        
        // Join session if not already joined
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Join timeout')), 3000);
          
          socket!.emit(SocketEvents.JOIN_REVIEW, {
            caseId,
            role: 'processor'
          });
          
          socket!.once(SocketEvents.REVIEW_SESSION_JOINED, () => {
            clearTimeout(timer);
            resolve();
          });
        });

        // Perform stability operations
        const fieldName = `stability.cycle_${operationCycle}`;
        const operationStart = Date.now();

        try {
          // Lock → Update → Unlock cycle
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Lock timeout')), 2000);
            socket!.emit(SocketEvents.FIELD_LOCK, { caseId, fieldName });
            socket!.once(SocketEvents.FIELD_LOCKED, () => {
              clearTimeout(timer);
              resolve();
            });
            socket!.once(SocketEvents.FIELD_LOCK_DENIED, () => {
              clearTimeout(timer);
              resolve(); // Continue even if denied
            });
          });

          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Update timeout')), 2000);
            socket!.emit(SocketEvents.FIELD_UPDATE, {
              caseId,
              fieldName,
              value: `Stability_test_${operationCycle}_${Date.now()}`,
              timestamp: new Date()
            });
            socket!.once('field-update-confirmed', () => {
              clearTimeout(timer);
              resolve();
            });
            socket!.once(SocketEvents.FIELD_UPDATE_DENIED, () => {
              clearTimeout(timer);
              resolve(); // Continue even if denied
            });
          });

          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Unlock timeout')), 2000);
            socket!.emit(SocketEvents.FIELD_UNLOCK, { caseId, fieldName });
            socket!.once(SocketEvents.FIELD_UNLOCKED, () => {
              clearTimeout(timer);
              resolve();
            });
          });

          const responseTime = Date.now() - operationStart;
          result.metrics.successfulOperations++;
          result.metrics.avgResponseTime = (result.metrics.avgResponseTime + responseTime) / 2;
          
        } catch (error) {
          result.metrics.failedOperations++;
          result.errors.push({
            timestamp: new Date(),
            error: error instanceof Error ? error.message : String(error),
            context: { operationCycle, fieldName }
          });
        }

        result.metrics.totalOperations++;
        operationCycle++;

        // Simulate occasional disconnections for stability testing
        if (operationCycle % 20 === 0) {
          socket.disconnect();
          await new Promise(resolve => setTimeout(resolve, 100));
        }

      } catch (error) {
        result.metrics.failedConnections++;
        result.errors.push({
          timestamp: new Date(),
          error: error instanceof Error ? error.message : String(error),
          context: { cycle: operationCycle }
        });

        // Wait before retry
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    if (socket) {
      socket.disconnect();
    }
  }

  /**
   * 创建测试客户端连接
   */
  private createTestClient(userIndex: number): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const socket = io(this.serverUrl, {
        auth: { token: this.authTokens[userIndex] },
        autoConnect: false
      });

      socket.on('connect', () => resolve(socket));
      socket.on('connect_error', reject);
      
      setTimeout(() => {
        reject(new Error('Client connection timeout'));
      }, 10000);

      socket.connect();
    });
  }

  /**
   * 生成测试报告
   */
  generateReport(): string {
    const report = [];
    report.push('='.repeat(60));
    report.push('WebSocket Performance and Stability Test Report');
    report.push('='.repeat(60));
    report.push('');

    for (const result of this.results) {
      report.push(`📋 Scenario: ${result.scenario}`);
      report.push(`⏱️  Duration: ${result.duration}ms`);
      report.push('');

      report.push('Connection Metrics:');
      report.push(`  🔗 Total: ${result.metrics.totalConnections}`);
      report.push(`  ✅ Success: ${result.metrics.successfulConnections}`);
      report.push(`  ❌ Failed: ${result.metrics.failedConnections}`);
      report.push(`  📊 Success Rate: ${((result.metrics.successfulConnections / result.metrics.totalConnections) * 100).toFixed(1)}%`);
      report.push('');

      report.push('Operation Metrics:');
      report.push(`  🎯 Total: ${result.metrics.totalOperations}`);
      report.push(`  ✅ Success: ${result.metrics.successfulOperations}`);
      report.push(`  ❌ Failed: ${result.metrics.failedOperations}`);
      report.push(`  📊 Success Rate: ${((result.metrics.successfulOperations / result.metrics.totalOperations) * 100).toFixed(1)}%`);
      report.push('');

      if (result.metrics.avgResponseTime > 0) {
        report.push('Response Time Metrics:');
        report.push(`  📈 Average: ${result.metrics.avgResponseTime.toFixed(2)}ms`);
        report.push(`  ⚡ Minimum: ${result.metrics.minResponseTime}ms`);
        report.push(`  🐌 Maximum: ${result.metrics.maxResponseTime}ms`);
        report.push('');
      }

      if (result.errors.length > 0) {
        report.push('❌ Errors:');
        result.errors.slice(0, 5).forEach(error => { // Show first 5 errors
          report.push(`  ${error.timestamp.toISOString()}: ${error.error}`);
        });
        if (result.errors.length > 5) {
          report.push(`  ... and ${result.errors.length - 5} more errors`);
        }
        report.push('');
      }

      report.push('Memory Usage:');
      const memory = result.metrics.memoryUsage;
      report.push(`  🧠 Heap Used: ${(memory.heapUsed / 1024 / 1024).toFixed(2)}MB`);
      report.push(`  💾 Heap Total: ${(memory.heapTotal / 1024 / 1024).toFixed(2)}MB`);
      report.push(`  🏪 External: ${(memory.external / 1024 / 1024).toFixed(2)}MB`);
      report.push('');

      report.push('-'.repeat(40));
      report.push('');
    }

    // Overall summary
    const totalConnections = this.results.reduce((sum, r) => sum + r.metrics.totalConnections, 0);
    const totalSuccessfulConnections = this.results.reduce((sum, r) => sum + r.metrics.successfulConnections, 0);
    const totalOperations = this.results.reduce((sum, r) => sum + r.metrics.totalOperations, 0);
    const totalSuccessfulOperations = this.results.reduce((sum, r) => sum + r.metrics.successfulOperations, 0);

    report.push('📊 Overall Summary:');
    report.push(`  📡 Connection Success Rate: ${((totalSuccessfulConnections / totalConnections) * 100).toFixed(1)}%`);
    report.push(`  ⚙️  Operation Success Rate: ${((totalSuccessfulOperations / totalOperations) * 100).toFixed(1)}%`);
    report.push(`  🏆 Test Scenarios Completed: ${this.results.length}`);
    
    const avgAvgResponseTime = this.results
      .filter(r => r.metrics.avgResponseTime > 0)
      .reduce((sum, r) => sum + r.metrics.avgResponseTime, 0) / this.results.length;
    
    if (avgAvgResponseTime > 0) {
      report.push(`  📈 Overall Avg Response Time: ${avgAvgResponseTime.toFixed(2)}ms`);
    }

    return report.join('\n');
  }

  /**
   * 记录测试结果
   */
  private logTestResult(result: TestResults): void {
    console.log(`\n📋 ${result.scenario} completed in ${result.duration}ms`);
    console.log(`  🔗 Connections: ${result.metrics.successfulConnections}/${result.metrics.totalConnections}`);
    console.log(`  ⚙️  Operations: ${result.metrics.successfulOperations}/${result.metrics.totalOperations}`);
    
    if (result.metrics.avgResponseTime > 0) {
      console.log(`  📈 Avg Response: ${result.metrics.avgResponseTime.toFixed(2)}ms`);
    }
    
    if (result.errors.length > 0) {
      console.log(`  ❌ Errors: ${result.errors.length}`);
    }
  }

  /**
   * 清理测试环境
   */
  async cleanup(): Promise<void> {
    if (this.httpServer?.listening) {
      await new Promise<void>((resolve) => {
        this.httpServer.close(() => resolve());
      });
    }

    if (this.config.enableLogging) {
      console.log('🧹 Test environment cleaned up');
    }
  }
}

/**
 * 预定义的测试配置
 */
export const defaultTestConfigs = {
  quick: {
    userCount: 3,
    operationsPerUser: 5,
    testDuration: 10,
    enableLogging: true,
    testScenarios: [
      { name: 'Quick Connection Test', type: 'connection', enabled: true },
      { name: 'Basic Collaboration', type: 'collaboration', enabled: true }
    ]
  } as TestConfig,

  comprehensive: {
    userCount: 10,
    operationsPerUser: 20,
    testDuration: 30,
    enableLogging: true,
    testScenarios: [
      { name: 'Connection Load Test', type: 'connection', enabled: true },
      { name: 'Multi-User Collaboration', type: 'collaboration', enabled: true },
      { name: 'Performance Under Load', type: 'performance', enabled: true },
      { name: 'Long-Term Stability', type: 'stability', enabled: true }
    ]
  } as TestConfig,

  production: {
    userCount: 50,
    operationsPerUser: 100,
    testDuration: 300, // 5 minutes
    enableLogging: false,
    testScenarios: [
      { name: 'Production Load Test', type: 'connection', enabled: true },
      { name: 'Enterprise Collaboration', type: 'collaboration', enabled: true },
      { name: 'High-Performance Test', type: 'performance', enabled: true },
      { name: 'Production Stability', type: 'stability', enabled: true }
    ]
  } as TestConfig
};

/**
 * 命令行测试运行器
 */
export async function runWebSocketTests(configName: keyof typeof defaultTestConfigs = 'quick'): Promise<void> {
  const config = defaultTestConfigs[configName];
  const runner = new WebSocketTestRunner(config);

  try {
    console.log(`🚀 Starting WebSocket tests with ${configName} configuration...`);
    
    await runner.initialize();
    const results = await runner.runTests();
    
    console.log('\n' + runner.generateReport());
    
    // Determine overall test success
    const overallSuccess = results.every(r => 
      r.metrics.successfulConnections / r.metrics.totalConnections > 0.8 &&
      r.metrics.successfulOperations / r.metrics.totalOperations > 0.7
    );

    if (overallSuccess) {
      console.log('\n🎉 All WebSocket tests passed with acceptable performance!');
    } else {
      console.log('\n⚠️  Some WebSocket tests did not meet performance thresholds');
    }

  } catch (error) {
    console.error('❌ WebSocket test runner failed:', error);
    throw error;
  } finally {
    await runner.cleanup();
  }
}

// Export for direct usage
if (require.main === module) {
  const configName = process.argv[2] as keyof typeof defaultTestConfigs || 'quick';
  runWebSocketTests(configName).catch(console.error);
}