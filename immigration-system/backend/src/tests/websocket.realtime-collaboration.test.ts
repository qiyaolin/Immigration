/**
 * WebSocket Real-Time Collaboration Integration Tests
 * 实时协作功能集成测试 - 多用户并发场景测试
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

describe('WebSocket Real-Time Collaboration Tests', () => {
  let httpServer: any;
  let socketServer: SocketServer;
  let serverUrl: string;
  const testUsers: User[] = [];
  let testCase: Case;
  const authTokens: string[] = [];
  let clientSockets: Socket[] = [];

  beforeAll(async () => {
    // Initialize database connection
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }

    // Create multiple test users for collaboration testing
    const userRepository = AppDataSource.getRepository(User);
    const userRoles = [
      { email: 'processor1@test.com', role: 'document_processor' },
      { email: 'reviewer1@test.com', role: 'manager' },
      { email: 'processor2@test.com', role: 'document_processor' },
      { email: 'admin@test.com', role: 'admin' }
    ];

    for (const userData of userRoles) {
      const user = userRepository.create({
        email: userData.email,
        password_hash: 'test-hash',
        role: userData.role,
        status: 'active'
      });
      const savedUser = await userRepository.save(user);
      testUsers.push(savedUser);
      
      // Generate JWT token for each user
      const token = jwt.sign(
        { userId: savedUser.id, email: savedUser.email, role: savedUser.role },
        process.env.JWT_SECRET || 'test-secret'
      );
      authTokens.push(token);
    }

    // Create test case
    const caseRepository = AppDataSource.getRepository(Case);
    testCase = caseRepository.create({
      case_number: 'TEST-COLLAB-001',
      customer_id: testUsers[0].id,
      case_type: 'permanent_residence',
      status: 'document_preparation',
      assigned_processor: testUsers[0].id,
      reviewer_processor: testUsers[1].id,
      priority: 'high'
    });
    await caseRepository.save(testCase);
  });

  beforeEach(async () => {
    // Create fresh server for each test
    httpServer = createServer();
    socketServer = new SocketServer(httpServer);
    
    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => {
        const address = httpServer.address() as AddressInfo;
        serverUrl = `http://localhost:${address.port}`;
        resolve();
      });
    });

    clientSockets = [];
  });

  afterEach(async () => {
    // Disconnect all clients
    for (const socket of clientSockets) {
      if (socket?.connected) {
        socket.disconnect();
      }
    }
    clientSockets = [];
    
    // Close server
    if (httpServer?.listening) {
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    }
    
    await new Promise(resolve => setTimeout(resolve, 100));
  });

  afterAll(async () => {
    // Clean up test data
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
        console.warn('Test cleanup error:', error);
      }

      await AppDataSource.destroy();
    }
  });

  /**
   * 创建WebSocket客户端连接
   */
  const createClientSocket = (userIndex: number): Promise<Socket> => {
    return new Promise((resolve, reject) => {
      const socket = io(serverUrl, {
        auth: { token: authTokens[userIndex] },
        autoConnect: false
      });

      socket.on('connect', () => {
        clientSockets.push(socket);
        resolve(socket);
      });

      socket.on('connect_error', (error) => {
        reject(error);
      });

      setTimeout(() => {
        reject(new Error('Connection timeout'));
      }, 5000);

      socket.connect();
    });
  };

  /**
   * 等待事件响应
   */
  const waitForEvent = <T = any>(socket: Socket, event: string, timeout = 5000): Promise<T> => {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Event ${event} timeout after ${timeout}ms`));
      }, timeout);

      socket.once(event, (data: T) => {
        clearTimeout(timer);
        resolve(data);
      });
    });
  };

  describe('Multi-User Collaboration Scenarios', () => {
    test('should handle multiple users joining same review session', async () => {
      // Create connections for processor and reviewer
      const [processorSocket, reviewerSocket] = await Promise.all([
        createClientSocket(0), // processor1
        createClientSocket(1)  // reviewer1
      ]);

      // Both users join the same review session
      const [processorJoined, reviewerJoined] = await Promise.all([
        waitForEvent(processorSocket, SocketEvents.REVIEW_SESSION_JOINED),
        waitForEvent(reviewerSocket, SocketEvents.REVIEW_SESSION_JOINED)
      ]);

      processorSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'processor'
      });

      reviewerSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'reviewer'
      });

      await Promise.all([processorJoined, reviewerJoined]);

      expect(processorJoined.caseId).toBe(testCase.id);
      expect(reviewerJoined.caseId).toBe(testCase.id);
      expect(socketServer.getActiveSessionsCount()).toBe(1);

      const sessionInfo = socketServer.getSessionInfo(testCase.id);
      expect(sessionInfo?.participants.primary).toBeDefined();
      expect(sessionInfo?.participants.reviewer).toBeDefined();
    });

    test('should handle concurrent field locking by multiple users', async () => {
      const [user1Socket, user2Socket] = await Promise.all([
        createClientSocket(0),
        createClientSocket(2)
      ]);

      // Both join the session
      await Promise.all([
        new Promise<void>((resolve) => {
          user1Socket.emit(SocketEvents.JOIN_REVIEW, {
            caseId: testCase.id,
            role: 'processor'
          });
          user1Socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        }),
        new Promise<void>((resolve) => {
          user2Socket.emit(SocketEvents.JOIN_REVIEW, {
            caseId: testCase.id,
            role: 'reviewer'
          });
          user2Socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        })
      ]);

      // User1 locks field first
      const lockPromise = waitForEvent(user2Socket, SocketEvents.FIELD_LOCKED);
      user1Socket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'personal_info.full_name'
      });
      await lockPromise;

      // User2 tries to lock the same field - should be denied
      const denyPromise = waitForEvent(user2Socket, SocketEvents.FIELD_LOCK_DENIED);
      user2Socket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'personal_info.full_name'
      });
      
      const denyResponse = await denyPromise;
      expect(denyResponse.fieldName).toBe('personal_info.full_name');
      expect(denyResponse.reason).toBe('already_locked');
      expect(denyResponse.lockedBy).toBe(testUsers[0].id);
    });

    test('should broadcast field updates to all participants', async () => {
      const [editorSocket, observer1Socket, observer2Socket] = await Promise.all([
        createClientSocket(0),
        createClientSocket(1),
        createClientSocket(2)
      ]);

      // All join the session
      await Promise.all([
        new Promise<void>((resolve) => {
          editorSocket.emit(SocketEvents.JOIN_REVIEW, {
            caseId: testCase.id,
            role: 'processor'
          });
          editorSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        }),
        new Promise<void>((resolve) => {
          observer1Socket.emit(SocketEvents.JOIN_REVIEW, {
            caseId: testCase.id,
            role: 'reviewer'
          });
          observer1Socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        }),
        new Promise<void>((resolve) => {
          observer2Socket.emit(SocketEvents.JOIN_REVIEW, {
            caseId: testCase.id,
            role: 'processor'
          });
          observer2Socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        })
      ]);

      // Editor locks and updates field
      await waitForEvent(observer1Socket, SocketEvents.FIELD_LOCKED);
      editorSocket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'application.employment_history'
      });

      // Set up listeners for field update
      const [observer1Update, observer2Update] = await Promise.all([
        waitForEvent(observer1Socket, SocketEvents.FIELD_UPDATED),
        waitForEvent(observer2Socket, SocketEvents.FIELD_UPDATED),
        new Promise<void>((resolve) => {
          // Send update after setting up listeners
          setTimeout(() => {
            editorSocket.emit(SocketEvents.FIELD_UPDATE, {
              caseId: testCase.id,
              fieldName: 'application.employment_history',
              value: {
                company: 'Tech Corp Inc.',
                position: 'Senior Software Engineer',
                startDate: '2020-01-15',
                endDate: '2024-06-30'
              },
              timestamp: new Date(),
              metadata: { updateType: 'edit' }
            });
            resolve();
          }, 100);
        })
      ]);

      expect(observer1Update.fieldName).toBe('application.employment_history');
      expect(observer1Update.value.company).toBe('Tech Corp Inc.');
      expect(observer1Update.updatedBy).toBe(testUsers[0].id);
      
      expect(observer2Update.fieldName).toBe('application.employment_history');
      expect(observer2Update.value.company).toBe('Tech Corp Inc.');
    });

    test('should handle rapid sequential field operations', async () => {
      const [rapidSocket] = await Promise.all([
        createClientSocket(0)
      ]);

      // Join session
      await new Promise<void>((resolve) => {
        rapidSocket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
        rapidSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // Perform rapid sequence of lock → update → unlock operations
      const fieldNames = [
        'personal.first_name',
        'personal.last_name', 
        'personal.date_of_birth',
        'contact.email',
        'contact.phone'
      ];

      const operations = [];
      for (const fieldName of fieldNames) {
        operations.push(
          new Promise<void>(async (resolve) => {
            // Lock
            rapidSocket.emit(SocketEvents.FIELD_LOCK, {
              caseId: testCase.id,
              fieldName
            });
            await waitForEvent(rapidSocket, SocketEvents.FIELD_LOCKED);

            // Update
            rapidSocket.emit(SocketEvents.FIELD_UPDATE, {
              caseId: testCase.id,
              fieldName,
              value: `Updated_${fieldName}_${Date.now()}`,
              timestamp: new Date()
            });
            await waitForEvent(rapidSocket, 'field-update-confirmed');

            // Unlock
            rapidSocket.emit(SocketEvents.FIELD_UNLOCK, {
              caseId: testCase.id,
              fieldName
            });
            await waitForEvent(rapidSocket, SocketEvents.FIELD_UNLOCKED);

            resolve();
          })
        );
      }

      // All operations should complete successfully
      await Promise.all(operations);

      // Verify no fields are locked after all operations
      const syncResponse = await new Promise<any>((resolve) => {
        rapidSocket.emit(SocketEvents.SYNC_REQUEST, {
          caseId: testCase.id,
          requestedData: ['lockedFields']
        });
        rapidSocket.on(SocketEvents.SYNC_RESPONSE, resolve);
      });

      expect(syncResponse.lockedFields).toHaveLength(0);
    });
  });

  describe('Connection Stability Tests', () => {
    test('should handle connection drops and reconnections gracefully', async () => {
      const socket = await createClientSocket(0);

      // Join session
      await new Promise<void>((resolve) => {
        socket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
        socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // Lock a field before disconnect
      socket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'test.reconnection_field'
      });
      await waitForEvent(socket, SocketEvents.FIELD_LOCKED);

      // Verify field is locked
      expect(socketServer.getSessionInfo(testCase.id)?.lockedFields.has('test.reconnection_field')).toBe(true);

      // Simulate connection drop
      socket.disconnect();
      
      // Wait for cleanup
      await new Promise(resolve => setTimeout(resolve, 200));

      // Verify field was unlocked after disconnect
      const sessionInfo = socketServer.getSessionInfo(testCase.id);
      if (sessionInfo) {
        expect(sessionInfo.lockedFields.has('test.reconnection_field')).toBe(false);
      }
    });

    test('should handle multiple rapid connections and disconnections', async () => {
      const connectionPromises = [];
      
      // Create 5 rapid connections
      for (let i = 0; i < 5; i++) {
        connectionPromises.push(createClientSocket(i % testUsers.length));
      }

      const sockets = await Promise.all(connectionPromises);

      // All should join the same session
      const joinPromises = sockets.map(socket => 
        new Promise<void>((resolve) => {
          socket.emit(SocketEvents.JOIN_REVIEW, {
            caseId: testCase.id,
            role: Math.random() > 0.5 ? 'processor' : 'reviewer'
          });
          socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        })
      );

      await Promise.all(joinPromises);

      // Verify session exists and has participants
      expect(socketServer.getActiveSessionsCount()).toBe(1);
      const sessionInfo = socketServer.getSessionInfo(testCase.id);
      expect(sessionInfo).toBeDefined();

      // Disconnect all rapidly
      for (const socket of sockets) {
        socket.disconnect();
      }

      // Wait for cleanup
      await new Promise(resolve => setTimeout(resolve, 300));

      // Session should be cleaned up
      expect(socketServer.getSessionInfo(testCase.id)).toBeUndefined();
    });
  });

  describe('Performance and Load Tests', () => {
    test('should handle high-frequency field updates', async () => {
      const socket = await createClientSocket(0);

      await new Promise<void>((resolve) => {
        socket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
        socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // Lock field
      socket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'performance.test_field'
      });
      await waitForEvent(socket, SocketEvents.FIELD_LOCKED);

      const startTime = Date.now();
      const updateCount = 50;
      const confirmations = [];

      // Send rapid updates
      for (let i = 0; i < updateCount; i++) {
        confirmations.push(waitForEvent(socket, 'field-update-confirmed'));
        
        socket.emit(SocketEvents.FIELD_UPDATE, {
          caseId: testCase.id,
          fieldName: 'performance.test_field',
          value: `Update_${i}_${Date.now()}`,
          timestamp: new Date(),
          metadata: { updateType: 'edit' }
        });
      }

      // Wait for all confirmations
      await Promise.all(confirmations);
      
      const endTime = Date.now();
      const duration = endTime - startTime;
      const avgResponseTime = duration / updateCount;

      expect(avgResponseTime).toBeLessThan(100); // Should average < 100ms per update
      console.log(`Performance: ${updateCount} updates in ${duration}ms (avg: ${avgResponseTime.toFixed(2)}ms)`);
    });

    test('should handle concurrent field operations from multiple users', async () => {
      const [socket1, socket2, socket3] = await Promise.all([
        createClientSocket(0),
        createClientSocket(1),
        createClientSocket(2)
      ]);

      // All join session
      await Promise.all([
        new Promise<void>((resolve) => {
          socket1.emit(SocketEvents.JOIN_REVIEW, { caseId: testCase.id, role: 'processor' });
          socket1.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        }),
        new Promise<void>((resolve) => {
          socket2.emit(SocketEvents.JOIN_REVIEW, { caseId: testCase.id, role: 'reviewer' });
          socket2.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        }),
        new Promise<void>((resolve) => {
          socket3.emit(SocketEvents.JOIN_REVIEW, { caseId: testCase.id, role: 'processor' });
          socket3.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        })
      ]);

      // Each user tries to lock different fields simultaneously
      const fields = ['section.field_a', 'section.field_b', 'section.field_c'];
      const lockPromises = [
        waitForEvent(socket2, SocketEvents.FIELD_LOCKED),
        waitForEvent(socket2, SocketEvents.FIELD_LOCKED),
        waitForEvent(socket2, SocketEvents.FIELD_LOCKED)
      ];

      socket1.emit(SocketEvents.FIELD_LOCK, { caseId: testCase.id, fieldName: fields[0] });
      socket2.emit(SocketEvents.FIELD_LOCK, { caseId: testCase.id, fieldName: fields[1] });
      socket3.emit(SocketEvents.FIELD_LOCK, { caseId: testCase.id, fieldName: fields[2] });

      await Promise.all(lockPromises);

      // Verify all fields are locked by different users
      const sessionInfo = socketServer.getSessionInfo(testCase.id);
      expect(sessionInfo?.lockedFields.size).toBe(3);
      expect(sessionInfo?.lockedFields.has(fields[0])).toBe(true);
      expect(sessionInfo?.lockedFields.has(fields[1])).toBe(true);
      expect(sessionInfo?.lockedFields.has(fields[2])).toBe(true);
    });
  });

  describe('Error Recovery and Edge Cases', () => {
    test('should handle malformed event data gracefully', async () => {
      const socket = await createClientSocket(0);

      await new Promise<void>((resolve) => {
        socket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
        socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // Send malformed field lock request
      const errorPromise = waitForEvent(socket, SocketEvents.ERROR);
      
      socket.emit(SocketEvents.FIELD_LOCK, {
        // Missing caseId
        fieldName: 'test.field'
      });

      const errorResponse = await errorPromise;
      expect(errorResponse.code).toBeDefined();
      expect(errorResponse.message).toBeDefined();
    });

    test('should handle expired field locks', async () => {
      const socket = await createClientSocket(0);

      await new Promise<void>((resolve) => {
        socket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
        socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // Lock field
      socket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'expiry.test_field'
      });
      await waitForEvent(socket, SocketEvents.FIELD_LOCKED);

      // Manually expire the field lock for testing
      const sessionInfo = socketServer.getSessionInfo(testCase.id);
      if (sessionInfo?.lockedFields.has('expiry.test_field')) {
        const lock = sessionInfo.lockedFields.get('expiry.test_field');
        if (lock) {
          lock.expiresAt = new Date(Date.now() - 1000); // Expire 1 second ago
        }
      }

      // Try to update expired field - should be denied
      const denyPromise = waitForEvent(socket, SocketEvents.FIELD_UPDATE_DENIED);
      
      socket.emit(SocketEvents.FIELD_UPDATE, {
        caseId: testCase.id,
        fieldName: 'expiry.test_field',
        value: 'This should fail',
        timestamp: new Date()
      });

      const denyResponse = await denyPromise;
      expect(denyResponse.reason).toBe('field_not_locked');
      expect(denyResponse.details).toContain('expired');
    });

    test('should handle invalid case access permissions', async () => {
      const socket = await createClientSocket(3); // admin user

      // Try to join review for case not assigned to this user
      const errorPromise = waitForEvent(socket, SocketEvents.ERROR);
      
      socket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: 'invalid-case-id-999',
        role: 'processor'
      });

      const errorResponse = await errorPromise;
      expect(errorResponse.message).toContain('Case not found');
    });
  });

  describe('Real-Time Synchronization Tests', () => {
    test('should maintain data consistency across multiple clients', async () => {
      const [client1, client2, client3] = await Promise.all([
        createClientSocket(0),
        createClientSocket(1),
        createClientSocket(2)
      ]);

      // All join session
      await Promise.all([
        new Promise<void>((resolve) => {
          client1.emit(SocketEvents.JOIN_REVIEW, { caseId: testCase.id, role: 'processor' });
          client1.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        }),
        new Promise<void>((resolve) => {
          client2.emit(SocketEvents.JOIN_REVIEW, { caseId: testCase.id, role: 'reviewer' });
          client2.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        }),
        new Promise<void>((resolve) => {
          client3.emit(SocketEvents.JOIN_REVIEW, { caseId: testCase.id, role: 'processor' });
          client3.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        })
      ]);

      // Request sync data from all clients
      const syncPromises = [client1, client2, client3].map(socket => 
        new Promise<any>((resolve) => {
          socket.emit(SocketEvents.SYNC_REQUEST, {
            caseId: testCase.id,
            requestedData: ['participants', 'lockedFields', 'sessionState']
          });
          socket.on(SocketEvents.SYNC_RESPONSE, resolve);
        })
      );

      const [sync1, sync2, sync3] = await Promise.all(syncPromises);

      // All clients should receive identical sync data
      expect(sync1.participants.length).toBe(sync2.participants.length);
      expect(sync2.participants.length).toBe(sync3.participants.length);
      expect(sync1.lockedFields.length).toBe(sync2.lockedFields.length);
      expect(sync2.lockedFields.length).toBe(sync3.lockedFields.length);

      // All should show same session state
      expect(sync1.sessionState.status).toBe('active');
      expect(sync2.sessionState.status).toBe('active');
      expect(sync3.sessionState.status).toBe('active');
    });

    test('should handle heartbeat and connection monitoring', async () => {
      const socket = await createClientSocket(0);

      await new Promise<void>((resolve) => {
        socket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
        socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // Test heartbeat functionality
      const heartbeatPromise = waitForEvent(socket, SocketEvents.HEARTBEAT_ACK);
      
      socket.emit(SocketEvents.HEARTBEAT);
      
      const heartbeatResponse = await heartbeatPromise;
      expect(heartbeatResponse.timestamp).toBeDefined();
      expect(heartbeatResponse.sessionActive).toBe(true);
      expect(heartbeatResponse.serverTime).toBeDefined();
    });
  });

  describe('Notification System Integration', () => {
    test('should handle review task notifications through WebSocket', async () => {
      const [assigneeSocket, managerSocket] = await Promise.all([
        createClientSocket(0), // processor
        createClientSocket(1)  // manager
      ]);

      // Both join session
      await Promise.all([
        new Promise<void>((resolve) => {
          assigneeSocket.emit(SocketEvents.JOIN_REVIEW, { caseId: testCase.id, role: 'processor' });
          assigneeSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        }),
        new Promise<void>((resolve) => {
          managerSocket.emit(SocketEvents.JOIN_REVIEW, { caseId: testCase.id, role: 'reviewer' });
          managerSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        })
      ]);

      // Test notification service integration
      const notificationService = socketServer.getNotificationService();
      expect(notificationService).toBeDefined();

      // Verify sockets are properly tracked
      expect(socketServer.getActiveSessionsCount()).toBe(1);
      
      const sessionInfo = socketServer.getSessionInfo(testCase.id);
      expect(sessionInfo?.participants.primary).toBeDefined();
      expect(sessionInfo?.participants.reviewer).toBeDefined();
    });
  });

  describe('Field Conflict Resolution Tests', () => {
    test('should detect and handle concurrent modification conflicts', async () => {
      const [editor1Socket, editor2Socket] = await Promise.all([
        createClientSocket(0),
        createClientSocket(2)
      ]);

      // Both join session
      await Promise.all([
        new Promise<void>((resolve) => {
          editor1Socket.emit(SocketEvents.JOIN_REVIEW, { caseId: testCase.id, role: 'processor' });
          editor1Socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        }),
        new Promise<void>((resolve) => {
          editor2Socket.emit(SocketEvents.JOIN_REVIEW, { caseId: testCase.id, role: 'reviewer' });
          editor2Socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        })
      ]);

      // Editor1 locks and starts editing
      editor1Socket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'conflict.test_field'
      });
      await waitForEvent(editor1Socket, SocketEvents.FIELD_LOCKED);

      // Editor1 makes update
      editor1Socket.emit(SocketEvents.FIELD_UPDATE, {
        caseId: testCase.id,
        fieldName: 'conflict.test_field',
        value: 'Editor1 Value',
        timestamp: new Date(),
        version: 1
      });
      await waitForEvent(editor1Socket, 'field-update-confirmed');

      // Editor1 unlocks
      editor1Socket.emit(SocketEvents.FIELD_UNLOCK, {
        caseId: testCase.id,
        fieldName: 'conflict.test_field'
      });
      await waitForEvent(editor1Socket, SocketEvents.FIELD_UNLOCKED);

      // Editor2 now locks and tries to update with old version
      editor2Socket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'conflict.test_field'
      });
      await waitForEvent(editor2Socket, SocketEvents.FIELD_LOCKED);

      // This update should trigger conflict detection
      const conflictPromise = waitForEvent(editor2Socket, SocketEvents.CONFLICT_DETECTED);
      
      editor2Socket.emit(SocketEvents.FIELD_UPDATE, {
        caseId: testCase.id,
        fieldName: 'conflict.test_field',
        value: 'Editor2 Value',
        timestamp: new Date(),
        version: 1 // Old version
      });

      const conflictResponse = await conflictPromise;
      expect(conflictResponse.fieldName).toBe('conflict.test_field');
      expect(conflictResponse.conflictType).toBeDefined();
    });
  });

  describe('Memory and Resource Management', () => {
    test('should cleanup inactive sessions automatically', async () => {
      const socket = await createClientSocket(0);

      await new Promise<void>((resolve) => {
        socket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
        socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // Verify session exists
      expect(socketServer.getSessionInfo(testCase.id)).toBeDefined();

      // Manually set last activity to old time to simulate inactivity
      const sessionInfo = socketServer.getSessionInfo(testCase.id);
      if (sessionInfo) {
        sessionInfo.lastActivity = new Date(Date.now() - 40 * 60 * 1000); // 40 minutes ago
      }

      // Disconnect socket to trigger cleanup
      socket.disconnect();
      
      // Wait for cleanup process
      await new Promise(resolve => setTimeout(resolve, 200));

      // Session should be cleaned up
      expect(socketServer.getSessionInfo(testCase.id)).toBeUndefined();
    });

    test('should track memory usage during high-load scenarios', async () => {
      const initialMemory = process.memoryUsage();
      
      // Create multiple sessions with multiple users
      const sessionCount = 10;
      const usersPerSession = 3;
      const sessions = [];

      for (let sessionIndex = 0; sessionIndex < sessionCount; sessionIndex++) {
        const sessionSockets = [];
        
        for (let userIndex = 0; userIndex < usersPerSession; userIndex++) {
          const socket = await createClientSocket(userIndex % testUsers.length);
          sessionSockets.push(socket);
          
          await new Promise<void>((resolve) => {
            socket.emit(SocketEvents.JOIN_REVIEW, {
              caseId: testCase.id,
              role: userIndex === 0 ? 'processor' : 'reviewer'
            });
            socket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
          });
        }
        
        sessions.push(sessionSockets);
      }

      const peakMemory = process.memoryUsage();
      const memoryIncrease = peakMemory.heapUsed - initialMemory.heapUsed;

      // Memory increase should be reasonable (< 50MB for test load)
      expect(memoryIncrease).toBeLessThan(50 * 1024 * 1024);

      // Clean up all sessions
      for (const sessionSockets of sessions) {
        for (const socket of sessionSockets) {
          socket.disconnect();
        }
      }

      await new Promise(resolve => setTimeout(resolve, 300));

      const finalMemory = process.memoryUsage();
      const memoryLeakage = finalMemory.heapUsed - initialMemory.heapUsed;
      
      // Memory should return close to initial levels (allow 10MB variance)
      expect(memoryLeakage).toBeLessThan(10 * 1024 * 1024);

      console.log(`Memory test: Initial: ${(initialMemory.heapUsed / 1024 / 1024).toFixed(2)}MB, Peak: ${(peakMemory.heapUsed / 1024 / 1024).toFixed(2)}MB, Final: ${(finalMemory.heapUsed / 1024 / 1024).toFixed(2)}MB`);
    });
  });

  describe('Cross-Browser and Transport Compatibility', () => {
    test('should support both WebSocket and polling transports', async () => {
      // Test WebSocket transport
      const wsSocket = io(serverUrl, {
        auth: { token: authTokens[0] },
        transports: ['websocket'],
        autoConnect: false
      });

      // Test polling transport
      const pollingSocket = io(serverUrl, {
        auth: { token: authTokens[1] },
        transports: ['polling'],
        autoConnect: false
      });

      const [wsConnected, pollingConnected] = await Promise.all([
        new Promise<void>((resolve, reject) => {
          wsSocket.on('connect', () => {
            clientSockets.push(wsSocket);
            resolve();
          });
          wsSocket.on('connect_error', reject);
          wsSocket.connect();
          setTimeout(() => reject(new Error('WS timeout')), 3000);
        }),
        new Promise<void>((resolve, reject) => {
          pollingSocket.on('connect', () => {
            clientSockets.push(pollingSocket);
            resolve();
          });
          pollingSocket.on('connect_error', reject);
          pollingSocket.connect();
          setTimeout(() => reject(new Error('Polling timeout')), 3000);
        })
      ]);

      expect(wsConnected).toBeUndefined(); // Promise resolved
      expect(pollingConnected).toBeUndefined(); // Promise resolved
      expect(wsSocket.connected).toBe(true);
      expect(pollingSocket.connected).toBe(true);
    });
  });
});