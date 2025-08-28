/**
 * WebSocket Performance and Stability Tests
 * WebSocket连接稳定性和性能测试
 */

import { createServer } from 'http';
import { AddressInfo } from 'net';
import { io, Socket } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import { SocketServer } from '../websocket/socketServer';
import { AppDataSource } from '../config/database';
import { User } from '../models/User';
import { Case } from '../models/Case';
import { SocketEvents } from '../types/socket';

interface PerformanceMetrics {
  connectionTime: number;
  authTime: number;
  joinSessionTime: number;
  fieldLockTime: number;
  fieldUpdateTime: number;
  syncRequestTime: number;
  avgResponseTime: number;
  totalTestTime: number;
  memoryUsage: NodeJS.MemoryUsage;
  errorCount: number;
  successCount: number;
}

interface StabilityMetrics {
  reconnectionCount: number;
  connectionDrops: number;
  authFailures: number;
  lockConflicts: number;
  updateFailures: number;
  sessionTimeouts: number;
  totalOperations: number;
  successRate: number;
}

describe('WebSocket Performance and Stability Tests', () => {
  let httpServer: any;
  let socketServer: SocketServer;
  let serverUrl: string;
  const testUsers: User[] = [];
  let testCase: Case;
  const authTokens: string[] = [];

  beforeAll(async () => {
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }

    // Create test users
    const userRepository = AppDataSource.getRepository(User);
    for (let i = 0; i < 20; i++) { // Create 20 users for load testing
      const user = userRepository.create({
        email: `perf_user_${i}@test.com`,
        password_hash: 'test-hash',
        role: i < 10 ? 'document_processor' : 'manager',
        status: 'active'
      });
      const savedUser = await userRepository.save(user);
      testUsers.push(savedUser);
      
      const token = jwt.sign(
        { userId: savedUser.id, email: savedUser.email, role: savedUser.role },
        process.env.JWT_SECRET || 'test-secret'
      );
      authTokens.push(token);
    }

    // Create test case
    const caseRepository = AppDataSource.getRepository(Case);
    testCase = caseRepository.create({
      case_number: 'TEST-PERF-001',
      customer_id: testUsers[0].id,
      case_type: 'permanent_residence',
      status: 'document_review',
      assigned_processor: testUsers[0].id,
      reviewer_processor: testUsers[1].id,
      priority: 'high'
    });
    await caseRepository.save(testCase);
  });

  beforeEach(async () => {
    httpServer = createServer();
    socketServer = new SocketServer(httpServer);
    
    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => {
        const address = httpServer.address() as AddressInfo;
        serverUrl = `http://localhost:${address.port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    if (httpServer?.listening) {
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  });

  afterAll(async () => {
    // Cleanup test data
    if (AppDataSource.isInitialized) {
      try {
        const caseRepository = AppDataSource.getRepository(Case);
        const userRepository = AppDataSource.getRepository(User);
        
        if (testCase?.id) {
          await caseRepository.delete(testCase.id);
        }
        
        for (const user of testUsers) {
          if (user?.id) {
            await userRepository.delete(user.id);
          }
        }
      } catch (error) {
        console.warn('Performance test cleanup error:', error);
      }

      await AppDataSource.destroy();
    }
  });

  /**
   * 创建性能测试客户端
   */
  const createPerformanceClient = async (userIndex: number): Promise<{ socket: Socket; metrics: PerformanceMetrics }> => {
    const startTime = Date.now();
    const metrics: PerformanceMetrics = {
      connectionTime: 0,
      authTime: 0,
      joinSessionTime: 0,
      fieldLockTime: 0,
      fieldUpdateTime: 0,
      syncRequestTime: 0,
      avgResponseTime: 0,
      totalTestTime: 0,
      memoryUsage: process.memoryUsage(),
      errorCount: 0,
      successCount: 0
    };

    return new Promise((resolve, reject) => {
      const socket = io(serverUrl, {
        auth: { token: authTokens[userIndex] },
        autoConnect: false
      });

      socket.on('connect', () => {
        metrics.connectionTime = Date.now() - startTime;
        metrics.authTime = metrics.connectionTime; // Auth happens during connection
        metrics.successCount++;
        resolve({ socket, metrics });
      });

      socket.on('connect_error', (error) => {
        metrics.errorCount++;
        reject(error);
      });

      setTimeout(() => {
        metrics.errorCount++;
        reject(new Error('Performance client connection timeout'));
      }, 10000);

      socket.connect();
    });
  };

  /**
   * 执行完整的协作工作流性能测试
   */
  const runCollaborationWorkflowTest = async (socket: Socket, metrics: PerformanceMetrics, fieldPrefix: string): Promise<void> => {
    // Join session performance
    const joinStart = Date.now();
    socket.emit(SocketEvents.JOIN_REVIEW, {
      caseId: testCase.id,
      role: 'processor'
    });
    
    await new Promise<void>((resolve) => {
      socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => {
        metrics.joinSessionTime = Date.now() - joinStart;
        metrics.successCount++;
        resolve();
      });
    });

    // Field lock performance
    const lockStart = Date.now();
    const fieldName = `${fieldPrefix}.performance_test_field`;
    
    socket.emit(SocketEvents.FIELD_LOCK, {
      caseId: testCase.id,
      fieldName
    });
    
    await new Promise<void>((resolve) => {
      socket.on(SocketEvents.FIELD_LOCKED, () => {
        metrics.fieldLockTime = Date.now() - lockStart;
        metrics.successCount++;
        resolve();
      });
    });

    // Field update performance
    const updateStart = Date.now();
    
    socket.emit(SocketEvents.FIELD_UPDATE, {
      caseId: testCase.id,
      fieldName,
      value: `Performance test value ${Date.now()}`,
      timestamp: new Date(),
      metadata: { updateType: 'edit' }
    });
    
    await new Promise<void>((resolve) => {
      socket.on('field-update-confirmed', () => {
        metrics.fieldUpdateTime = Date.now() - updateStart;
        metrics.successCount++;
        resolve();
      });
    });

    // Sync request performance
    const syncStart = Date.now();
    
    socket.emit(SocketEvents.SYNC_REQUEST, {
      caseId: testCase.id,
      requestedData: ['participants', 'lockedFields', 'sessionState']
    });
    
    await new Promise<void>((resolve) => {
      socket.on(SocketEvents.SYNC_RESPONSE, () => {
        metrics.syncRequestTime = Date.now() - syncStart;
        metrics.successCount++;
        resolve();
      });
    });

    // Field unlock
    socket.emit(SocketEvents.FIELD_UNLOCK, {
      caseId: testCase.id,
      fieldName
    });
    
    await new Promise<void>((resolve) => {
      socket.on(SocketEvents.FIELD_UNLOCKED, () => {
        metrics.successCount++;
        resolve();
      });
    });
  };

  describe('Connection Performance Tests', () => {
    test('should establish connections within acceptable time limits', async () => {
      const connectionPromises = [];
      const userCount = 10;

      for (let i = 0; i < userCount; i++) {
        connectionPromises.push(createPerformanceClient(i));
      }

      const results = await Promise.allSettled(connectionPromises);
      const successful = results.filter(r => r.status === 'fulfilled') as PromiseFulfilledResult<any>[];
      
      expect(successful.length).toBeGreaterThanOrEqual(8); // At least 80% success rate

      // Analyze connection performance
      const connectionTimes = successful.map(r => r.value.metrics.connectionTime);
      const avgConnectionTime = connectionTimes.reduce((a, b) => a + b, 0) / connectionTimes.length;
      const maxConnectionTime = Math.max(...connectionTimes);

      expect(avgConnectionTime).toBeLessThan(2000); // Average < 2 seconds
      expect(maxConnectionTime).toBeLessThan(5000); // Max < 5 seconds

      console.log(`Connection Performance: Avg: ${avgConnectionTime.toFixed(2)}ms, Max: ${maxConnectionTime}ms, Success: ${successful.length}/${userCount}`);

      // Cleanup connections
      for (const result of successful) {
        result.value.socket.disconnect();
      }
    });

    test('should handle concurrent authentication efficiently', async () => {
      const concurrentCount = 15;
      const startTime = Date.now();
      
      const authPromises = Array.from({ length: concurrentCount }, (_, i) => 
        createPerformanceClient(i % testUsers.length)
      );

      const results = await Promise.allSettled(authPromises);
      const successful = results.filter(r => r.status === 'fulfilled') as PromiseFulfilledResult<any>[];
      const totalTime = Date.now() - startTime;

      expect(successful.length).toBeGreaterThanOrEqual(12); // At least 80% success rate
      expect(totalTime).toBeLessThan(10000); // Total time < 10 seconds

      // Calculate authentication throughput
      const throughput = successful.length / (totalTime / 1000);
      expect(throughput).toBeGreaterThan(1); // At least 1 auth/second

      console.log(`Auth Performance: ${successful.length}/${concurrentCount} successful in ${totalTime}ms (${throughput.toFixed(2)} auth/sec)`);

      // Cleanup
      for (const result of successful) {
        result.value.socket.disconnect();
      }
    });
  });

  describe('Collaboration Workflow Performance', () => {
    test('should handle complete collaboration workflows efficiently', async () => {
      const clientCount = 5;
      const clients = [];

      // Create multiple clients
      for (let i = 0; i < clientCount; i++) {
        const client = await createPerformanceClient(i);
        clients.push(client);
      }

      // Run collaboration workflows in parallel
      const workflowPromises = clients.map(async (client, index) => {
        try {
          await runCollaborationWorkflowTest(client.socket, client.metrics, `workflow_${index}`);
          return client.metrics;
        } catch (error) {
          client.metrics.errorCount++;
          throw error;
        }
      });

      const workflowResults = await Promise.allSettled(workflowPromises);
      const successfulWorkflows = workflowResults.filter(r => r.status === 'fulfilled') as PromiseFulfilledResult<PerformanceMetrics>[];
      
      expect(successfulWorkflows.length).toBeGreaterThanOrEqual(4); // At least 80% success

      // Analyze performance metrics
      if (successfulWorkflows.length > 0) {
        const metrics = successfulWorkflows.map(r => r.value);
        const avgMetrics = {
          connectionTime: metrics.reduce((sum, m) => sum + m.connectionTime, 0) / metrics.length,
          joinSessionTime: metrics.reduce((sum, m) => sum + m.joinSessionTime, 0) / metrics.length,
          fieldLockTime: metrics.reduce((sum, m) => sum + m.fieldLockTime, 0) / metrics.length,
          fieldUpdateTime: metrics.reduce((sum, m) => sum + m.fieldUpdateTime, 0) / metrics.length,
          syncRequestTime: metrics.reduce((sum, m) => sum + m.syncRequestTime, 0) / metrics.length
        };

        // Performance assertions
        expect(avgMetrics.connectionTime).toBeLessThan(1500);
        expect(avgMetrics.joinSessionTime).toBeLessThan(500);
        expect(avgMetrics.fieldLockTime).toBeLessThan(300);
        expect(avgMetrics.fieldUpdateTime).toBeLessThan(400);
        expect(avgMetrics.syncRequestTime).toBeLessThan(600);

        console.log('Workflow Performance Metrics:', {
          clients: successfulWorkflows.length,
          avgConnectionTime: avgMetrics.connectionTime.toFixed(2) + 'ms',
          avgJoinTime: avgMetrics.joinSessionTime.toFixed(2) + 'ms',
          avgLockTime: avgMetrics.fieldLockTime.toFixed(2) + 'ms',
          avgUpdateTime: avgMetrics.fieldUpdateTime.toFixed(2) + 'ms',
          avgSyncTime: avgMetrics.syncRequestTime.toFixed(2) + 'ms'
        });
      }

      // Cleanup
      for (const client of clients) {
        client.socket.disconnect();
      }
    });

    test('should maintain performance under sustained load', async () => {
      const socket = await createPerformanceClient(0);
      
      await new Promise<void>((resolve) => {
        socket.socket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
        socket.socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      const operationCount = 100;
      const operationTimes: number[] = [];
      const fieldName = 'performance.sustained_load_field';

      // Lock field once
      socket.socket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName
      });
      await new Promise<void>((resolve) => {
        socket.socket.on(SocketEvents.FIELD_LOCKED, () => resolve());
      });

      // Perform sustained updates
      for (let i = 0; i < operationCount; i++) {
        const operationStart = Date.now();
        
        socket.socket.emit(SocketEvents.FIELD_UPDATE, {
          caseId: testCase.id,
          fieldName,
          value: `Sustained_update_${i}_${Date.now()}`,
          timestamp: new Date(),
          metadata: { updateType: 'edit' }
        });

        await new Promise<void>((resolve) => {
          socket.socket.once('field-update-confirmed', () => {
            operationTimes.push(Date.now() - operationStart);
            resolve();
          });
        });
      }

      // Analyze performance degradation
      const firstQuarter = operationTimes.slice(0, 25);
      const lastQuarter = operationTimes.slice(-25);
      
      const avgFirst = firstQuarter.reduce((a, b) => a + b, 0) / firstQuarter.length;
      const avgLast = lastQuarter.reduce((a, b) => a + b, 0) / lastQuarter.length;
      
      // Performance should not degrade by more than 50%
      const performanceDegradation = (avgLast - avgFirst) / avgFirst;
      expect(performanceDegradation).toBeLessThan(0.5);

      console.log(`Sustained Load Performance: First quarter avg: ${avgFirst.toFixed(2)}ms, Last quarter avg: ${avgLast.toFixed(2)}ms, Degradation: ${(performanceDegradation * 100).toFixed(1)}%`);

      socket.socket.disconnect();
    });
  });

  describe('Connection Stability Tests', () => {
    test('should handle network interruption simulation', async () => {
      const socket = await createPerformanceClient(0);
      const stability: StabilityMetrics = {
        reconnectionCount: 0,
        connectionDrops: 0,
        authFailures: 0,
        lockConflicts: 0,
        updateFailures: 0,
        sessionTimeouts: 0,
        totalOperations: 0,
        successRate: 0
      };

      await new Promise<void>((resolve) => {
        socket.socket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
        socket.socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // Set up stability monitoring
      socket.socket.on('reconnect', () => {
        stability.reconnectionCount++;
      });

      socket.socket.on('disconnect', () => {
        stability.connectionDrops++;
      });

      socket.socket.on('connect_error', () => {
        stability.authFailures++;
      });

      socket.socket.on(SocketEvents.FIELD_LOCK_DENIED, () => {
        stability.lockConflicts++;
      });

      socket.socket.on(SocketEvents.FIELD_UPDATE_DENIED, () => {
        stability.updateFailures++;
      });

      // Simulate network issues by forcing disconnections
      for (let cycle = 0; cycle < 3; cycle++) {
        stability.totalOperations++;
        
        // Perform operation
        socket.socket.emit(SocketEvents.FIELD_LOCK, {
          caseId: testCase.id,
          fieldName: `stability.cycle_${cycle}_field`
        });

        try {
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Operation timeout')), 3000);
            socket.socket.once(SocketEvents.FIELD_LOCKED, () => {
              clearTimeout(timer);
              resolve();
            });
            socket.socket.once(SocketEvents.ERROR, () => {
              clearTimeout(timer);
              reject(new Error('Lock operation failed'));
            });
          });
          
          stability.successCount++;
        } catch (error) {
          stability.lockConflicts++;
        }

        // Force disconnect for network interruption simulation
        if (cycle < 2) {
          socket.socket.disconnect();
          
          // Wait for reconnection
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('Reconnection timeout')), 5000);
            socket.socket.once('connect', () => {
              clearTimeout(timer);
              resolve();
            });
            socket.socket.connect();
          });

          // Rejoin session after reconnection
          await new Promise<void>((resolve) => {
            socket.socket.emit(SocketEvents.JOIN_REVIEW, {
              caseId: testCase.id,
              role: 'processor'
            });
            socket.socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
          });
        }
      }

      stability.successRate = stability.successCount / stability.totalOperations;
      
      // Stability expectations
      expect(stability.successRate).toBeGreaterThan(0.6); // At least 60% success rate under network stress
      expect(stability.reconnectionCount).toBeGreaterThanOrEqual(2); // Should have reconnected

      console.log('Stability Metrics:', {
        successRate: (stability.successRate * 100).toFixed(1) + '%',
        reconnections: stability.reconnectionCount,
        connectionDrops: stability.connectionDrops,
        lockConflicts: stability.lockConflicts
      });

      socket.socket.disconnect();
    });

    test('should handle concurrent session stress test', async () => {
      const concurrentSessions = 8;
      const operationsPerSession = 20;
      
      const sessionPromises = Array.from({ length: concurrentSessions }, async (_, sessionIndex) => {
        const client = await createPerformanceClient(sessionIndex % testUsers.length);
        const results = {
          sessionId: sessionIndex,
          operations: 0,
          errors: 0,
          avgResponseTime: 0
        };

        try {
          // Join session
          await new Promise<void>((resolve) => {
            client.socket.emit(SocketEvents.JOIN_REVIEW, {
              caseId: testCase.id,
              role: sessionIndex % 2 === 0 ? 'processor' : 'reviewer'
            });
            client.socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
          });

          const operationTimes: number[] = [];

          // Perform operations
          for (let opIndex = 0; opIndex < operationsPerSession; opIndex++) {
            const opStart = Date.now();
            const fieldName = `stress.session_${sessionIndex}_op_${opIndex}`;
            
            try {
              // Lock
              client.socket.emit(SocketEvents.FIELD_LOCK, {
                caseId: testCase.id,
                fieldName
              });
              
              await new Promise<void>((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('Lock timeout')), 2000);
                client.socket.once(SocketEvents.FIELD_LOCKED, () => {
                  clearTimeout(timer);
                  resolve();
                });
                client.socket.once(SocketEvents.FIELD_LOCK_DENIED, () => {
                  clearTimeout(timer);
                  reject(new Error('Lock denied'));
                });
              });

              // Update
              client.socket.emit(SocketEvents.FIELD_UPDATE, {
                caseId: testCase.id,
                fieldName,
                value: `Stress_value_${sessionIndex}_${opIndex}`,
                timestamp: new Date()
              });

              await new Promise<void>((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('Update timeout')), 2000);
                client.socket.once('field-update-confirmed', () => {
                  clearTimeout(timer);
                  resolve();
                });
              });

              // Unlock
              client.socket.emit(SocketEvents.FIELD_UNLOCK, {
                caseId: testCase.id,
                fieldName
              });

              await new Promise<void>((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('Unlock timeout')), 2000);
                client.socket.once(SocketEvents.FIELD_UNLOCKED, () => {
                  clearTimeout(timer);
                  resolve();
                });
              });

              operationTimes.push(Date.now() - opStart);
              results.operations++;
              
            } catch (error) {
              results.errors++;
            }
          }

          results.avgResponseTime = operationTimes.reduce((a, b) => a + b, 0) / operationTimes.length;
          
        } finally {
          client.socket.disconnect();
        }

        return results;
      });

      const sessionResults = await Promise.allSettled(sessionPromises);
      const successfulSessions = sessionResults.filter(r => r.status === 'fulfilled') as PromiseFulfilledResult<any>[];
      
      expect(successfulSessions.length).toBeGreaterThanOrEqual(6); // At least 75% sessions complete

      // Analyze stress test results
      const totalOperations = successfulSessions.reduce((sum, r) => sum + r.value.operations, 0);
      const totalErrors = successfulSessions.reduce((sum, r) => sum + r.value.errors, 0);
      const errorRate = totalErrors / (totalOperations + totalErrors);
      
      expect(errorRate).toBeLessThan(0.2); // Error rate should be < 20%

      const avgResponseTimes = successfulSessions.map(r => r.value.avgResponseTime);
      const overallAvgResponseTime = avgResponseTimes.reduce((a, b) => a + b, 0) / avgResponseTimes.length;
      
      expect(overallAvgResponseTime).toBeLessThan(1000); // Should average < 1 second per complete operation

      console.log(`Stress Test Results: ${totalOperations} successful operations, ${totalErrors} errors (${(errorRate * 100).toFixed(1)}% error rate), avg response: ${overallAvgResponseTime.toFixed(2)}ms`);
    });
  });

  describe('Memory Leak Detection', () => {
    test('should not leak memory during extended operation', async () => {
      const initialMemory = process.memoryUsage();
      const cycles = 10;
      const clientsPerCycle = 5;

      for (let cycle = 0; cycle < cycles; cycle++) {
        const cycleClients = [];
        
        // Create clients for this cycle
        for (let i = 0; i < clientsPerCycle; i++) {
          const client = await createPerformanceClient(i);
          cycleClients.push(client);
        }

        // Perform operations
        await Promise.all(cycleClients.map(async (client, index) => {
          await runCollaborationWorkflowTest(client.socket, client.metrics, `cycle_${cycle}_client_${index}`);
        }));

        // Disconnect and cleanup
        for (const client of cycleClients) {
          client.socket.disconnect();
        }

        // Force garbage collection if available
        if (global.gc) {
          global.gc();
        }

        await new Promise(resolve => setTimeout(resolve, 100));
      }

      const finalMemory = process.memoryUsage();
      const memoryGrowth = finalMemory.heapUsed - initialMemory.heapUsed;
      const memoryGrowthMB = memoryGrowth / (1024 * 1024);

      // Memory growth should be minimal (< 20MB after extensive operations)
      expect(memoryGrowthMB).toBeLessThan(20);

      console.log(`Memory Leak Test: Initial: ${(initialMemory.heapUsed / 1024 / 1024).toFixed(2)}MB, Final: ${(finalMemory.heapUsed / 1024 / 1024).toFixed(2)}MB, Growth: ${memoryGrowthMB.toFixed(2)}MB`);
    });
  });

  describe('Transport Layer Performance', () => {
    test('should compare WebSocket vs Polling performance', async () => {
      const testTransport = async (transport: 'websocket' | 'polling') => {
        const socket = io(serverUrl, {
          auth: { token: authTokens[0] },
          transports: [transport],
          autoConnect: false
        });

        const metrics = {
          connectionTime: 0,
          operationTime: 0,
          totalTime: 0
        };

        const startTime = Date.now();

        await new Promise<void>((resolve, reject) => {
          socket.on('connect', () => {
            metrics.connectionTime = Date.now() - startTime;
            resolve();
          });
          socket.on('connect_error', reject);
          setTimeout(() => reject(new Error(`${transport} connection timeout`)), 5000);
          socket.connect();
        });

        // Perform standard operations
        const operationStart = Date.now();

        await new Promise<void>((resolve) => {
          socket.emit(SocketEvents.JOIN_REVIEW, {
            caseId: testCase.id,
            role: 'processor'
          });
          socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        });

        socket.emit(SocketEvents.SYNC_REQUEST, {
          caseId: testCase.id
        });

        await new Promise<void>((resolve) => {
          socket.on(SocketEvents.SYNC_RESPONSE, () => resolve());
        });

        metrics.operationTime = Date.now() - operationStart;
        metrics.totalTime = Date.now() - startTime;

        socket.disconnect();
        return metrics;
      };

      const [wsMetrics, pollingMetrics] = await Promise.all([
        testTransport('websocket'),
        testTransport('polling')
      ]);

      // WebSocket should generally be faster than polling
      expect(wsMetrics.connectionTime).toBeLessThan(pollingMetrics.connectionTime * 1.5);
      expect(wsMetrics.operationTime).toBeLessThan(pollingMetrics.operationTime * 1.5);

      console.log('Transport Comparison:', {
        websocket: {
          connection: wsMetrics.connectionTime + 'ms',
          operation: wsMetrics.operationTime + 'ms',
          total: wsMetrics.totalTime + 'ms'
        },
        polling: {
          connection: pollingMetrics.connectionTime + 'ms',
          operation: pollingMetrics.operationTime + 'ms',
          total: pollingMetrics.totalTime + 'ms'
        }
      });
    });
  });

  describe('Advanced Collaboration Scenarios', () => {
    test('should handle field lock expiration under load', async () => {
      const socket = await createPerformanceClient(0);
      
      await new Promise<void>((resolve) => {
        socket.socket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
        socket.socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // Lock field with short expiration (simulate by manual override)
      const fieldName = 'expiration.load_test';
      socket.socket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName
      });

      await new Promise<void>((resolve) => {
        socket.socket.on(SocketEvents.FIELD_LOCKED, () => resolve());
      });

      // Manually expire the lock for testing
      const sessionInfo = socketServer.getSessionInfo(testCase.id);
      const lock = sessionInfo?.lockedFields.get(fieldName);
      if (lock) {
        lock.expiresAt = new Date(Date.now() - 1000); // Expired 1 second ago
      }

      // Try to update expired field
      const denyPromise = new Promise<any>((resolve) => {
        socket.socket.on(SocketEvents.FIELD_UPDATE_DENIED, resolve);
      });

      socket.socket.emit(SocketEvents.FIELD_UPDATE, {
        caseId: testCase.id,
        fieldName,
        value: 'This should fail due to expiration',
        timestamp: new Date()
      });

      const denyResponse = await denyPromise;
      expect(denyResponse.reason).toBe('field_not_locked');
      expect(denyResponse.details).toContain('expired');

      socket.socket.disconnect();
    });

    test('should validate cross-session data integrity', async () => {
      // Create two separate review sessions with different cases
      const caseRepository = AppDataSource.getRepository(Case);
      const secondTestCase = caseRepository.create({
        case_number: 'TEST-INTEGRITY-002',
        customer_id: testUsers[1].id,
        case_type: 'visitor_visa',
        status: 'document_review',
        assigned_processor: testUsers[1].id,
        reviewer_processor: testUsers[2].id,
        priority: 'medium'
      });
      await caseRepository.save(secondTestCase);

      const [session1Socket, session2Socket] = await Promise.all([
        createPerformanceClient(0),
        createPerformanceClient(1)
      ]);

      // Join different sessions
      await Promise.all([
        new Promise<void>((resolve) => {
          session1Socket.socket.emit(SocketEvents.JOIN_REVIEW, {
            caseId: testCase.id,
            role: 'processor'
          });
          session1Socket.socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        }),
        new Promise<void>((resolve) => {
          session2Socket.socket.emit(SocketEvents.JOIN_REVIEW, {
            caseId: secondTestCase.id,
            role: 'processor'
          });
          session2Socket.socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        })
      ]);

      // Perform operations in both sessions
      const fieldName = 'integrity.cross_session_field';
      
      // Both lock fields with same name in different sessions
      await Promise.all([
        new Promise<void>((resolve) => {
          session1Socket.socket.emit(SocketEvents.FIELD_LOCK, {
            caseId: testCase.id,
            fieldName
          });
          session1Socket.socket.on(SocketEvents.FIELD_LOCKED, () => resolve());
        }),
        new Promise<void>((resolve) => {
          session2Socket.socket.emit(SocketEvents.FIELD_LOCK, {
            caseId: secondTestCase.id,
            fieldName
          });
          session2Socket.socket.on(SocketEvents.FIELD_LOCKED, () => resolve());
        })
      ]);

      // Both should succeed (different sessions, same field name allowed)
      expect(socketServer.getActiveSessionsCount()).toBe(2);
      
      // Verify session isolation
      const session1Info = socketServer.getSessionInfo(testCase.id);
      const session2Info = socketServer.getSessionInfo(secondTestCase.id);
      
      expect(session1Info?.lockedFields.has(fieldName)).toBe(true);
      expect(session2Info?.lockedFields.has(fieldName)).toBe(true);
      
      // Sessions should be completely independent
      expect(session1Info?.caseId).toBe(testCase.id);
      expect(session2Info?.caseId).toBe(secondTestCase.id);

      // Cleanup
      session1Socket.socket.disconnect();
      session2Socket.socket.disconnect();
      
      await new Promise(resolve => setTimeout(resolve, 200));
      await caseRepository.delete(secondTestCase.id);
    });
  });

  describe('WebSocket Security and Rate Limiting', () => {
    test('should enforce rate limiting on rapid events', async () => {
      const socket = await createPerformanceClient(0);

      await new Promise<void>((resolve) => {
        socket.socket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
        socket.socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // Send rapid events to trigger rate limiting (> 10 per second)
      const rapidEvents = 15;
      const errorPromise = new Promise<any>((resolve) => {
        socket.socket.on(SocketEvents.ERROR, resolve);
      });

      for (let i = 0; i < rapidEvents; i++) {
        socket.socket.emit(SocketEvents.HEARTBEAT);
      }

      const errorResponse = await errorPromise;
      expect(errorResponse.code).toBe('RATE_LIMIT_EXCEEDED');
      expect(errorResponse.message).toContain('Too many events');

      socket.socket.disconnect();
    });

    test('should validate session permissions correctly', async () => {
      // Create socket with user who doesn't have access to the case
      const unauthorizedSocket = io(serverUrl, {
        auth: { token: authTokens[3] }, // admin user but not assigned to case
        autoConnect: false
      });

      await new Promise<void>((resolve, reject) => {
        unauthorizedSocket.on('connect', () => resolve());
        unauthorizedSocket.on('connect_error', reject);
        unauthorizedSocket.connect();
        setTimeout(() => reject(new Error('Unauthorized connection timeout')), 3000);
      });

      // Try to join review session - should be allowed for admin
      const joinPromise = new Promise<any>((resolve) => {
        unauthorizedSocket.on(SocketEvents.REVIEW_SESSION_JOINED, resolve);
      });

      unauthorizedSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'reviewer'
      });

      const joinResponse = await joinPromise;
      expect(joinResponse.caseId).toBe(testCase.id); // Admin should have access

      unauthorizedSocket.disconnect();
    });
  });
});