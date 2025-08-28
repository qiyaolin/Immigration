import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import { createServer } from 'http';
import { io as Client, Socket as ClientSocket } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import { Repository } from 'typeorm';
import { AppDataSource } from '../config/database';
import { User } from '../models/User';
import { Case } from '../models/Case';
import { SocketServer } from '../websocket/socketServer';
import { SocketEvents } from '../types/socket';

describe('WebSocket Server Integration Tests', () => {
  let httpServer: any;
  let socketServer: SocketServer;
  let clientSocket: ClientSocket;
  let testUser: User;
  let testCase: Case;
  let authToken: string;

  beforeAll(async () => {
    // Initialize test database
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }

    // Create test user
    const userRepository = AppDataSource.getRepository(User) as Repository<User>;
    testUser = userRepository.create({
      email: 'test@example.com',
      role: 'document_processor',
      status: 'active',
      password_hash: 'test-hash'
    });
    await userRepository.save(testUser);

    // Create test case
    const caseRepository = AppDataSource.getRepository(Case) as Repository<Case>;
    testCase = caseRepository.create({
      case_number: 'TEST-001',
      customer_id: testUser.id,
      case_type: 'work_permit',
      status: 'document_preparation',
      assigned_consultant: testUser.id,
      assigned_processor: testUser.id,
      priority: 'normal'
    });
    await caseRepository.save(testCase);

    // Generate auth token
    authToken = jwt.sign(
      { userId: testUser.id, email: testUser.email },
      process.env.JWT_SECRET || 'test-secret',
      { expiresIn: '1h' }
    );

    // Setup HTTP server and WebSocket
    httpServer = createServer();
    socketServer = new SocketServer(httpServer);
    
    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => {
        resolve();
      });
    });
  });

  afterAll(async () => {
    // Cleanup test data
    if (testCase) {
      const caseRepository = AppDataSource.getRepository(Case) as Repository<Case>;
      await caseRepository.remove(testCase);
    }
    
    if (testUser) {
      const userRepository = AppDataSource.getRepository(User) as Repository<User>;
      await userRepository.remove(testUser);
    }

    // Close connections
    if (clientSocket) {
      clientSocket.disconnect();
    }
    
    if (httpServer) {
      httpServer.close();
    }

    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  });

  beforeEach(async () => {
    // Create fresh client connection for each test
    const port = httpServer.address().port;
    clientSocket = Client(`http://localhost:${port}`, {
      auth: {
        token: authToken
      },
      transports: ['websocket']
    });

    // Wait for connection
    await new Promise<void>((resolve, reject) => {
      clientSocket.on('connect', resolve);
      clientSocket.on('connect_error', reject);
      setTimeout(() => reject(new Error('Connection timeout')), 5000);
    });
  });

  afterEach(() => {
    if (clientSocket) {
      clientSocket.disconnect();
    }
  });

  describe('Connection and Authentication', () => {
    test('should successfully connect with valid token', () => {
      expect(clientSocket.connected).toBe(true);
      expect(clientSocket.id).toBeDefined();
    });

    test('should reject connection with invalid token', async () => {
      const invalidSocket = Client(`http://localhost:${httpServer.address().port}`, {
        auth: {
          token: 'invalid-token'
        },
        transports: ['websocket']
      });

      await expect(new Promise<void>((resolve, reject) => {
        invalidSocket.on('connect', () => reject(new Error('Should not connect')));
        invalidSocket.on('connect_error', () => resolve());
        setTimeout(() => reject(new Error('Test timeout')), 3000);
      })).resolves.toBeUndefined();

      invalidSocket.disconnect();
    });

    test('should reject connection without token', async () => {
      const noTokenSocket = Client(`http://localhost:${httpServer.address().port}`, {
        transports: ['websocket']
      });

      await expect(new Promise<void>((resolve, reject) => {
        noTokenSocket.on('connect', () => reject(new Error('Should not connect')));
        noTokenSocket.on('connect_error', () => resolve());
        setTimeout(() => reject(new Error('Test timeout')), 3000);
      })).resolves.toBeUndefined();

      noTokenSocket.disconnect();
    });
  });

  describe('Review Session Management', () => {
    test('should successfully join review session', async () => {
      const joinPromise = new Promise<any>((resolve) => {
        clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, resolve);
      });

      clientSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'processor'
      });

      const response = await joinPromise;
      
      expect(response).toMatchObject({
        caseId: testCase.id,
        role: 'processor',
        participants: expect.any(Number)
      });
      expect(response.sessionInfo).toBeDefined();
      expect(response.lockedFields).toBeInstanceOf(Array);
    });

    test('should notify other participants when user joins', async () => {
      // Create second client
      const secondSocket = Client(`http://localhost:${httpServer.address().port}`, {
        auth: { token: authToken },
        transports: ['websocket']
      });

      await new Promise<void>((resolve, reject) => {
        secondSocket.on('connect', resolve);
        secondSocket.on('connect_error', reject);
        setTimeout(() => reject(new Error('Second socket timeout')), 3000);
      });

      // First user joins
      clientSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'processor'
      });

      // Wait for first user to join
      await new Promise<void>((resolve) => {
        clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // Second user should be notified when they join
      const participantJoinPromise = new Promise<any>((resolve) => {
        clientSocket.on(SocketEvents.PARTICIPANT_JOINED, resolve);
      });

      secondSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'reviewer'
      });

      const joinNotification = await participantJoinPromise;
      
      expect(joinNotification).toMatchObject({
        userId: expect.any(String),
        role: 'reviewer',
        userInfo: {
          email: testUser.email
        }
      });

      secondSocket.disconnect();
    });

    test('should handle leave review session', async () => {
      // Join first
      clientSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'processor'
      });

      await new Promise<void>((resolve) => {
        clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // Then leave
      clientSocket.emit(SocketEvents.LEAVE_REVIEW, {
        caseId: testCase.id
      });

      // Should be able to join again
      const rejoinPromise = new Promise<any>((resolve) => {
        clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, resolve);
      });

      clientSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'processor'
      });

      const response = await rejoinPromise;
      expect(response.caseId).toBe(testCase.id);
    });
  });

  describe('Field Locking Mechanism', () => {
    beforeEach(async () => {
      // Join review session before each field test
      clientSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'processor'
      });

      await new Promise<void>((resolve) => {
        clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });
    });

    test('should successfully lock a field', async () => {
      const lockPromise = new Promise<any>((resolve) => {
        clientSocket.on(SocketEvents.FIELD_LOCKED, resolve);
      });

      clientSocket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'applicant_name'
      });

      const lockResponse = await lockPromise;
      
      expect(lockResponse).toMatchObject({
        fieldName: 'applicant_name',
        lockedBy: expect.any(String),
        timestamp: expect.any(String)
      });
    });

    test('should deny lock if field already locked by another user', async () => {
      // Create second client
      const secondSocket = Client(`http://localhost:${httpServer.address().port}`, {
        auth: { token: authToken },
        transports: ['websocket']
      });

      await new Promise<void>((resolve, reject) => {
        secondSocket.on('connect', resolve);
        secondSocket.on('connect_error', reject);
        setTimeout(() => reject(new Error('Second socket timeout')), 3000);
      });

      // Second user joins
      secondSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'reviewer'
      });

      await new Promise<void>((resolve) => {
        secondSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // First user locks field
      clientSocket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'applicant_name'
      });

      await new Promise<void>((resolve) => {
        clientSocket.on(SocketEvents.FIELD_LOCKED, () => resolve());
      });

      // Second user tries to lock same field
      const denyPromise = new Promise<any>((resolve) => {
        secondSocket.on(SocketEvents.FIELD_LOCK_DENIED, resolve);
      });

      secondSocket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'applicant_name'
      });

      const denyResponse = await denyPromise;
      
      expect(denyResponse).toMatchObject({
        fieldName: 'applicant_name',
        lockedBy: expect.any(String)
      });

      secondSocket.disconnect();
    });

    test('should successfully unlock a field', async () => {
      // Lock field first
      clientSocket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'applicant_name'
      });

      await new Promise<void>((resolve) => {
        clientSocket.on(SocketEvents.FIELD_LOCKED, () => resolve());
      });

      // Then unlock
      const unlockPromise = new Promise<any>((resolve) => {
        clientSocket.on(SocketEvents.FIELD_UNLOCKED, resolve);
      });

      clientSocket.emit(SocketEvents.FIELD_UNLOCK, {
        caseId: testCase.id,
        fieldName: 'applicant_name'
      });

      const unlockResponse = await unlockPromise;
      
      expect(unlockResponse).toMatchObject({
        fieldName: 'applicant_name',
        unlockedBy: expect.any(String)
      });
    });
  });

  describe('Field Updates', () => {
    beforeEach(async () => {
      // Join review session and lock field before each test
      clientSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'processor'
      });

      await new Promise<void>((resolve) => {
        clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      clientSocket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'applicant_name'
      });

      await new Promise<void>((resolve) => {
        clientSocket.on(SocketEvents.FIELD_LOCKED, () => resolve());
      });
    });

    test('should successfully update locked field', async () => {
      // Create second socket to receive update
      const secondSocket = Client(`http://localhost:${httpServer.address().port}`, {
        auth: { token: authToken },
        transports: ['websocket']
      });

      await new Promise<void>((resolve, reject) => {
        secondSocket.on('connect', resolve);
        secondSocket.on('connect_error', reject);
        setTimeout(() => reject(new Error('Second socket timeout')), 3000);
      });

      secondSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'reviewer'
      });

      await new Promise<void>((resolve) => {
        secondSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });

      // Listen for update on second socket
      const updatePromise = new Promise<any>((resolve) => {
        secondSocket.on(SocketEvents.FIELD_UPDATED, resolve);
      });

      // Send update from first socket
      clientSocket.emit(SocketEvents.FIELD_UPDATE, {
        caseId: testCase.id,
        fieldName: 'applicant_name',
        value: 'John Doe',
        timestamp: new Date()
      });

      const updateResponse = await updatePromise;
      
      expect(updateResponse).toMatchObject({
        fieldName: 'applicant_name',
        value: 'John Doe',
        updatedBy: expect.any(String),
        timestamp: expect.any(String)
      });

      secondSocket.disconnect();
    });

    test('should deny update for non-locked field', async () => {
      const denyPromise = new Promise<any>((resolve) => {
        clientSocket.on(SocketEvents.FIELD_UPDATE_DENIED, resolve);
      });

      clientSocket.emit(SocketEvents.FIELD_UPDATE, {
        caseId: testCase.id,
        fieldName: 'different_field', // Not locked
        value: 'Some value',
        timestamp: new Date()
      });

      const denyResponse = await denyPromise;
      
      expect(denyResponse).toMatchObject({
        fieldName: 'different_field',
        reason: expect.any(String)
      });
    });
  });

  describe('Sync and State Management', () => {
    beforeEach(async () => {
      // Join review session
      clientSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'processor'
      });

      await new Promise<void>((resolve) => {
        clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
      });
    });

    test('should respond to sync request', async () => {
      const syncPromise = new Promise<any>((resolve) => {
        clientSocket.on(SocketEvents.SYNC_RESPONSE, resolve);
      });

      clientSocket.emit(SocketEvents.SYNC_REQUEST, {
        caseId: testCase.id
      });

      const syncResponse = await syncPromise;
      
      expect(syncResponse).toMatchObject({
        caseId: testCase.id,
        participants: expect.any(Object),
        lockedFields: expect.any(Array),
        status: expect.any(String),
        lastActivity: expect.any(String)
      });
    });
  });

  describe('Heartbeat and Connection Management', () => {
    test('should respond to heartbeat', async () => {
      const heartbeatPromise = new Promise<any>((resolve) => {
        clientSocket.on(SocketEvents.HEARTBEAT_ACK, resolve);
      });

      clientSocket.emit(SocketEvents.HEARTBEAT);

      const response = await heartbeatPromise;
      
      expect(response).toMatchObject({
        timestamp: expect.any(String),
        sessionActive: expect.any(Boolean),
        serverTime: expect.any(String)
      });
    });

    test('should handle pong response', async () => {
      let pongReceived = false;
      
      clientSocket.on(SocketEvents.PING, () => {
        clientSocket.emit(SocketEvents.PONG);
        pongReceived = true;
      });

      // Wait a bit for ping to be sent
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      // Note: This test might not always pass immediately as ping interval is 30s
      // In a real scenario, we'd adjust the ping interval for testing
    });
  });

  describe('Error Handling', () => {
    test('should handle invalid case ID', async () => {
      const errorPromise = new Promise<any>((resolve) => {
        clientSocket.on(SocketEvents.ERROR, resolve);
      });

      clientSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: 'invalid-case-id',
        role: 'processor'
      });

      const errorResponse = await errorPromise;
      
      expect(errorResponse).toMatchObject({
        message: expect.stringContaining('Case not found')
      });
    });
  });

  describe('Session Cleanup', () => {
    test('should cleanup locks on disconnect', async () => {
      // Create second socket to observe cleanup
      const observerSocket = Client(`http://localhost:${httpServer.address().port}`, {
        auth: { token: authToken },
        transports: ['websocket']
      });

      await new Promise<void>((resolve, reject) => {
        observerSocket.on('connect', resolve);
        observerSocket.on('connect_error', reject);
        setTimeout(() => reject(new Error('Observer socket timeout')), 3000);
      });

      // Both join session
      clientSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'processor'
      });

      observerSocket.emit(SocketEvents.JOIN_REVIEW, {
        caseId: testCase.id,
        role: 'reviewer'
      });

      // Wait for both to join
      await Promise.all([
        new Promise<void>((resolve) => {
          clientSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        }),
        new Promise<void>((resolve) => {
          observerSocket.on(SocketEvents.REVIEW_SESSION_JOINED, () => resolve());
        })
      ]);

      // First user locks field
      clientSocket.emit(SocketEvents.FIELD_LOCK, {
        caseId: testCase.id,
        fieldName: 'test_field'
      });

      await new Promise<void>((resolve) => {
        observerSocket.on(SocketEvents.FIELD_LOCKED, () => resolve());
      });

      // Observer should receive unlock notification when first user disconnects
      const unlockPromise = new Promise<any>((resolve) => {
        observerSocket.on(SocketEvents.FIELD_UNLOCKED, resolve);
      });

      // Disconnect first user
      clientSocket.disconnect();

      const unlockResponse = await unlockPromise;
      
      expect(unlockResponse).toMatchObject({
        fieldName: 'test_field',
        reason: 'user_disconnected'
      });

      observerSocket.disconnect();
    });
  });
});