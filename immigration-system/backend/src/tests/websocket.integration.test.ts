import { createServer } from 'http';
import { AddressInfo } from 'net';
import { io, Socket } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import { SocketServer } from '../websocket/socketServer';
import { AppDataSource } from '../config/database';
import { User } from '../models/User';
import { Case } from '../models/Case';
import { SocketEvents } from '../types/socket';

describe('WebSocket Integration Tests', () => {
  let httpServer: any;
  let socketServer: SocketServer;
  let clientSocket: Socket;
  let secondClientSocket: Socket;
  let serverUrl: string;
  let testUser: User;
  let testUser2: User;
  let testCase: Case;
  let authToken: string;
  let authToken2: string;

  beforeAll(async () => {
    // 初始化数据库连接
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }

    // 创建测试用户
    const userRepository = AppDataSource.getRepository(User);
    
    testUser = userRepository.create({
      email: 'processor@test.com',
      password_hash: 'test-hash',
      role: 'document_processor',
      status: 'active'
    });
    await userRepository.save(testUser);

    testUser2 = userRepository.create({
      email: 'reviewer@test.com',
      password_hash: 'test-hash-2',
      role: 'document_processor',
      status: 'active'
    });
    await userRepository.save(testUser2);

    // 创建测试案例
    const caseRepository = AppDataSource.getRepository(Case);
    testCase = caseRepository.create({
      case_number: 'TEST-WS-001',
      customer_id: testUser.id, // Use an existing user as the customer
      case_type: 'study_permit',
      status: 'document_preparation',
      assigned_processor: testUser.id,
      reviewer_processor: testUser2.id,
      priority: 'normal'
    });
    await caseRepository.save(testCase);

    // 生成JWT令牌
    authToken = jwt.sign(
      { userId: testUser.id, email: testUser.email, role: testUser.role },
      process.env.JWT_SECRET || 'test-secret'
    );

    authToken2 = jwt.sign(
      { userId: testUser2.id, email: testUser2.email, role: testUser2.role },
      process.env.JWT_SECRET || 'test-secret'
    );
  });

  beforeEach(async () => {
    // 创建HTTP服务器
    httpServer = createServer();
    
    // 创建WebSocket服务器
    socketServer = new SocketServer(httpServer);
    
    // 启动服务器
    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => {
        const address = httpServer.address() as AddressInfo;
        serverUrl = `http://localhost:${address.port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    // 断开客户端连接
    if (clientSocket?.connected) {
      clientSocket.disconnect();
    }
    if (secondClientSocket?.connected) {
      secondClientSocket.disconnect();
    }
    
    // 关闭服务器
    if (httpServer && httpServer.listening) {
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    }
    
    // 等待一下确保清理完成
    await new Promise(resolve => setTimeout(resolve, 100));
  });

  afterAll(async () => {
    // 清理测试数据
    if (AppDataSource.isInitialized) {
      try {
        const caseRepository = AppDataSource.getRepository(Case);
        const userRepository = AppDataSource.getRepository(User);
        
        // 删除测试数据
        if (testCase && testCase.id) {
          await caseRepository.delete(testCase.id);
        }
        if (testUser && testUser.id) {
          await userRepository.delete(testUser.id);
        }
        if (testUser2 && testUser2.id) {
          await userRepository.delete(testUser2.id);
        }
      } catch (error) {
        console.warn('Test cleanup error:', error);
      }
    
    // 关闭数据库连接
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
    }
  });

  describe('Connection and Authentication', () => {
    it('should successfully connect with valid JWT token', (done) => {
      clientSocket = io(serverUrl, {
        auth: { token: authToken },
        autoConnect: false
      });

      clientSocket.on('connect', () => {
        expect(clientSocket.connected).toBe(true);
        done();
      });

      clientSocket.on('connect_error', (error: Error) => {
        fail(`Connection failed: ${error.message}`);
      });

      clientSocket.connect();
    });

    it('should reject connection with invalid JWT token', (done) => {
      clientSocket = io(serverUrl, {
        auth: { token: 'invalid-token' },
        autoConnect: false
      });

      clientSocket.on('connect', () => {
        fail('Should not connect with invalid token');
      });

      clientSocket.on('connect_error', (error: Error) => {
        expect(error.message).toContain('Authentication error');
        done();
      });

      clientSocket.connect();
    });

    it('should reject connection without token', (done) => {
      clientSocket = io(serverUrl, {
        autoConnect: false
      });

      clientSocket.on('connect', () => {
        fail('Should not connect without token');
      });

      clientSocket.on('connect_error', (error: Error) => {
        expect(error.message).toContain('Authentication error');
        done();
      });

      clientSocket.connect();
    });
  });

  describe('Review Session Management', () => {
    beforeEach((done) => {
      clientSocket = io(serverUrl, {
        auth: { token: authToken },
        autoConnect: false
      });

      clientSocket.on('connect', () => done());
      clientSocket.connect();
    });

    it('should allow user to join review session', (done) => {
      clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, (data: any) => {
        expect(data.caseId).toBe(testCase.id);
        expect(data.role).toBe('processor');
        expect(data.participants).toBe(1);
        done();
      });

      clientSocket.on(SocketEvents.ERROR, (error: any) => {
        fail(`Join review failed: ${JSON.stringify(error)}`);
      });

      clientSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'processor'
      });
    });

    it('should notify other participants when someone joins', (done) => {
      const _joinCount = 0;

      // 第一个用户连接
      clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => {
        // 第二个用户连接
        secondClientSocket = io(serverUrl, {
          auth: { token: authToken2 },
          autoConnect: false
        });

        secondClientSocket.on('connect', () => {
          secondClientSocket.emit(SocketEvents.JOIN_REVIEW, {
            caseId: testCase.id,
            role: 'reviewer'
          });
        });

        secondClientSocket.connect();
      });

      // 监听参与者加入通知
      clientSocket.on(SocketEvents.PARTICIPANT_JOINED, (data: any) => {
        expect(data.userId).toBe(testUser2.id);
        expect(data.role).toBe('reviewer');
        expect(data.userInfo.email).toBe(testUser2.email);
        done();
      });

      clientSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'processor'
      });
    });

    it('should allow user to leave review session', (done) => {
      clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => {
        clientSocket.emit(SocketEvents.LEAVE_REVIEW, {
          caseId: testCase.id
        });
      });

      // 由于用户离开后没有其他参与者，不会收到通知
      // 我们通过检查会话状态来验证
      setTimeout(() => {
        const sessionInfo = socketServer.getSessionInfo(testCase.id);
        expect(sessionInfo).toBeUndefined(); // 会话应该被清理
        done();
      }, 100);

      clientSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'processor'
      });
    });
  });

  describe('Field Locking', () => {
    beforeEach((done) => {
      clientSocket = io(serverUrl, {
        auth: { token: authToken },
        autoConnect: false
      });

      clientSocket.on('connect', () => {
        clientSocket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
      });

      clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => done());
      clientSocket.connect();
    });

    it('should allow user to lock field', (done) => {
      clientSocket.on(SocketEvents.FIELD_LOCKED, (data: any) => {
        expect(data.fieldName).toBe('applicant_name');
        expect(data.lockedBy).toBe(testUser.id);
        expect(data.lockType).toBe('edit');
        expect(data.expiresAt).toBeDefined();
        done();
      });

      clientSocket.on(SocketEvents.FIELD_LOCK_DENIED, (data: any) => {
        fail(`Field lock denied: ${JSON.stringify(data)}`);
      });

      clientSocket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'applicant_name',
        lockType: 'edit'
      });
    });

    it('should deny field lock if already locked by another user', (done) => {
      // 设置两个客户端
      secondClientSocket = io(serverUrl, {
        auth: { token: authToken2 },
        autoConnect: false
      });

      let lockSteps = 0;

      clientSocket.on(SocketEvents.FIELD_LOCKED, () => {
        lockSteps++;
        if (lockSteps === 1) {
          // 第一个用户锁定成功，现在尝试第二个用户锁定
          secondClientSocket.emit(SocketEvents.FIELD_LOCK, {
            caseId: testCase.id,
            fieldName: 'applicant_name',
            lockType: 'edit'
          });
        }
      });

      secondClientSocket.on('connect', () => {
        secondClientSocket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'reviewer'
        });
      });

      secondClientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => {
        // 第一个用户锁定字段
        clientSocket.emit(SocketEvents.FIELD_LOCK, {
          caseId: testCase.id,
          fieldName: 'applicant_name',
          lockType: 'edit'
        });
      });

      secondClientSocket.on(SocketEvents.FIELD_LOCK_DENIED, (data: any) => {
        expect(data.fieldName).toBe('applicant_name');
        expect(data.reason).toBe('already_locked');
        expect(data.lockedBy).toBe(testUser.id);
        done();
      });

      secondClientSocket.connect();
    });

    it('should allow user to unlock their own field', (done) => {
      let lockUnlockSteps = 0;

      clientSocket.on(SocketEvents.FIELD_LOCKED, () => {
        lockUnlockSteps++;
        if (lockUnlockSteps === 1) {
          // 字段锁定成功，现在解锁
          clientSocket.emit(SocketEvents.FIELD_UNLOCK, {
            caseId: testCase.id,
            fieldName: 'applicant_name'
          });
        }
      });

      clientSocket.on(SocketEvents.FIELD_UNLOCKED, (data: any) => {
        expect(data.fieldName).toBe('applicant_name');
        expect(data.unlockedBy).toBe(testUser.id);
        expect(data.reason).toBe('manual');
        done();
      });

      clientSocket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'applicant_name',
        lockType: 'edit'
      });
    });
  });

  describe('Field Updates', () => {
    beforeEach((done) => {
      clientSocket = io(serverUrl, {
        auth: { token: authToken },
        autoConnect: false
      });

      let setupSteps = 0;

      clientSocket.on('connect', () => {
        clientSocket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
      });

      clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => {
        setupSteps++;
        if (setupSteps === 1) {
          clientSocket.emit(SocketEvents.FIELD_LOCK, {
            caseId: testCase.id,
            fieldName: 'applicant_name',
            lockType: 'edit'
          });
        }
      });

      clientSocket.on(SocketEvents.FIELD_LOCKED, () => done());
      clientSocket.connect();
    });

    it('should allow user to update locked field', (done) => {
      clientSocket.on('field-update-confirmed', (data: any) => {
        expect(data.fieldName).toBe('applicant_name');
        expect(data.value).toBe('Updated Name');
        done();
      });

      clientSocket.on(SocketEvents.FIELD_UPDATE_DENIED, (data: any) => {
        fail(`Field update denied: ${JSON.stringify(data)}`);
      });

      clientSocket.emit(SocketEvents.FIELD_UPDATE, {
        caseId: testCase.id,
        fieldName: 'applicant_name',
        value: 'Updated Name',
        timestamp: new Date(),
        metadata: {
          updateType: 'edit'
        }
      });
    });

    it('should deny field update if field is not locked', (done) => {
      // 先解锁字段
      clientSocket.on(SocketEvents.FIELD_UNLOCKED, () => {
        // 尝试更新未锁定的字段
        clientSocket.emit(SocketEvents.FIELD_UPDATE, {
          caseId: testCase.id,
          fieldName: 'applicant_name',
          value: 'Updated Name',
          timestamp: new Date(),
          metadata: {
            updateType: 'edit'
          }
        });
      });

      clientSocket.on(SocketEvents.FIELD_UPDATE_DENIED, (data: any) => {
        expect(data.fieldName).toBe('applicant_name');
        expect(data.reason).toBe('field_not_locked');
        done();
      });

      clientSocket.emit(SocketEvents.FIELD_UNLOCK, {
        caseId: testCase.id,
        fieldName: 'applicant_name'
      });
    });
  });

  describe('Data Synchronization', () => {
    beforeEach((done) => {
      clientSocket = io(serverUrl, {
        auth: { token: authToken },
        autoConnect: false
      });

      clientSocket.on('connect', () => {
        clientSocket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
      });

      clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => done());
      clientSocket.connect();
    });

    it('should respond to sync request with session data', (done) => {
      clientSocket.on(SocketEvents.SYNC_RESPONSE, (data: any) => {
        expect(data.caseId).toBe(testCase.id);
        expect(data.participants).toBeDefined();
        expect(data.lockedFields).toBeDefined();
        expect(data.sessionState).toBeDefined();
        expect(Array.isArray(data.participants)).toBe(true);
        expect(Array.isArray(data.lockedFields)).toBe(true);
        done();
      });

      clientSocket.emit(SocketEvents.SYNC_REQUEST, {
        caseId: testCase.id,
        requestedData: ['participants', 'lockedFields', 'sessionState']
      });
    });
  });

  describe('Error Handling', () => {
    beforeEach((done) => {
      clientSocket = io(serverUrl, {
        auth: { token: authToken },
        autoConnect: false
      });

      clientSocket.on('connect', () => done());
      clientSocket.connect();
    });

    it('should handle invalid case ID', (done) => {
      clientSocket.on(SocketEvents.ERROR, (error: any) => {
        expect(error.message).toContain('Case not found');
        done();
      });

      clientSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: 'invalid-case-id',
        role: 'processor'
      });
    });

    it('should handle operations without joining session', (done) => {
      clientSocket.on(SocketEvents.ERROR, (error: any) => {
        expect(error.message).toContain('Review session not found');
        done();
      });

      clientSocket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'applicant_name',
        lockType: 'edit'
      });
    });
  });

  describe('Disconnection Cleanup', () => {
    it('should clean up session when user disconnects', (done) => {
      clientSocket = io(serverUrl, {
        auth: { token: authToken },
        autoConnect: false
      });

      clientSocket.on('connect', () => {
        clientSocket.emit(SocketEvents.JOIN_REVIEW, {
          caseId: testCase.id,
          role: 'processor'
        });
      });

      clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => {
        // 验证会话存在
        expect(socketServer.getSessionInfo(testCase.id)).toBeDefined();
        
        // 断开连接
        clientSocket.disconnect();
        
        // 等待清理完成
        setTimeout(() => {
          const sessionInfo = socketServer.getSessionInfo(testCase.id);
          expect(sessionInfo).toBeUndefined();
          done();
        }, 100);
      });

      clientSocket.connect();
    });
  });
});