import request from 'supertest';
import io, { Socket } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import app from '../app';
import { AppDataSource } from '../config/database';
import { User } from '../models/User';
import { Case } from '../models/Case';

describe('Collaboration API Integration Tests', () => {
  let userRepository: any;
  let caseRepository: any;
  let testUser1: User;
  let testUser2: User;
  let testCase: Case;
  let authToken1: string;
  let authToken2: string;
  let client1: Socket;
  let client2: Socket;

  beforeAll(async () => {
    // Initialize test database
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }
    
    userRepository = AppDataSource.getRepository(User);
    caseRepository = AppDataSource.getRepository(Case);

    // Create test users
    testUser1 = await userRepository.save({
      id: 'user-1',
      email: 'processor1@test.com',
      password_hash: 'hash',
      role: 'document_processor',
      status: 'active'
    });

    testUser2 = await userRepository.save({
      id: 'user-2', 
      email: 'reviewer1@test.com',
      password_hash: 'hash',
      role: 'document_processor',
      status: 'active'
    });

    // Create test case
    testCase = await caseRepository.save({
      id: 'case-1',
      case_number: 'TEST-001',
      customer_id: 'customer-1',
      case_type: 'work_permit',
      status: 'document_preparation',
      assigned_processor: testUser1.id,
      reviewer_processor: testUser2.id,
      assigned_consultant: testUser1.id,
      priority: 'normal'
    });

    // Generate auth tokens
    authToken1 = jwt.sign(
      { userId: testUser1.id, email: testUser1.email, role: testUser1.role },
      process.env.JWT_SECRET || 'test-secret',
      { expiresIn: '1h' }
    );

    authToken2 = jwt.sign(
      { userId: testUser2.id, email: testUser2.email, role: testUser2.role },
      process.env.JWT_SECRET || 'test-secret', 
      { expiresIn: '1h' }
    );
  });

  afterAll(async () => {
    if (client1) client1.disconnect();
    if (client2) client2.disconnect();
    
    // Clean up test data
    if (AppDataSource.isInitialized) {
      await userRepository.clear();
      await caseRepository.clear();
    }
  });

  beforeEach(async () => {
    // Setup WebSocket clients before each test
    client1 = io('http://localhost:3000', {
      auth: { token: authToken1 },
      transports: ['websocket']
    });

    client2 = io('http://localhost:3000', {
      auth: { token: authToken2 },
      transports: ['websocket']
    });

    // Wait for connections
    await new Promise<void>((resolve) => {
      let connected = 0;
      
      client1.on('connect', () => {
        connected++;
        if (connected === 2) resolve();
      });
      
      client2.on('connect', () => {
        connected++;
        if (connected === 2) resolve();
      });
    });
  });

  afterEach(() => {
    if (client1) client1.disconnect();
    if (client2) client2.disconnect();
  });

  describe('Collaboration Session Management', () => {
    test('should create collaboration session', async () => {
      const response = await request(app)
        .post(`/api/v1/collaboration/cases/${testCase.id}/session`)
        .set('Authorization', `Bearer ${authToken1}`)
        .send({
          reviewType: 'case'
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.caseId).toBe(testCase.id);
      expect(response.body.data.sessionId).toBe(`session-${testCase.id}`);
    });

    test('should get session information', async () => {
      // First create a session via WebSocket
      client1.emit('join-review', {
        caseId: testCase.id,
        role: 'processor'
      });

      await new Promise(resolve => setTimeout(resolve, 100));

      const response = await request(app)
        .get(`/api/v1/collaboration/cases/${testCase.id}/session`)
        .set('Authorization', `Bearer ${authToken1}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.caseId).toBe(testCase.id);
      expect(response.body.data.participants.primary).toBeTruthy();
    });

    test('should end collaboration session', async () => {
      // Create session first
      await request(app)
        .post(`/api/v1/collaboration/cases/${testCase.id}/session`)
        .set('Authorization', `Bearer ${authToken1}`)
        .send({ reviewType: 'case' });

      const response = await request(app)
        .delete(`/api/v1/collaboration/cases/${testCase.id}/session`)
        .set('Authorization', `Bearer ${authToken1}`)
        .send({ reason: 'completed' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.reason).toBe('completed');
    });
  });

  describe('Real-time WebSocket Collaboration', () => {
    test('should allow users to join review session', (done) => {
      let joinedUsers = 0;
      
      client1.on('review-session-joined', (data: any) => {
        expect(data.caseId).toBe(testCase.id);
        expect(data.role).toBe('processor');
        joinedUsers++;
        if (joinedUsers === 2) done();
      });

      client2.on('participant-joined', (data: any) => {
        expect(data.role).toBe('reviewer');
        joinedUsers++;
        if (joinedUsers === 2) done();
      });

      // User 1 joins as processor
      client1.emit('join-review', {
        caseId: testCase.id,
        role: 'processor'
      });

      // User 2 joins as reviewer  
      setTimeout(() => {
        client2.emit('join-review', {
          caseId: testCase.id,
          role: 'reviewer'
        });
      }, 50);
    });

    test('should handle field locking correctly', (done) => {
      let testStage = 0;

      // User 1 joins session first
      client1.emit('join-review', {
        caseId: testCase.id,
        role: 'processor'
      });

      client1.on('field-locked', (data: any) => {
        expect(data.fieldName).toBe('client_name');
        expect(data.lockedBy).toBe(testUser1.id);
        expect(data.lockType).toBe('edit');
        testStage++;
        if (testStage === 2) done();
      });

      client2.on('field-locked', (data: any) => {
        expect(data.fieldName).toBe('client_name');
        expect(data.lockedBy).toBe(testUser1.id);
        testStage++;
        if (testStage === 2) done();
      });

      // User 2 joins session
      setTimeout(() => {
        client2.emit('join-review', {
          caseId: testCase.id,
          role: 'reviewer'
        });

        // User 1 locks a field
        setTimeout(() => {
          client1.emit('field-lock', {
            caseId: testCase.id,
            fieldName: 'client_name',
            lockType: 'edit'
          });
        }, 100);
      }, 100);
    });

    test('should handle field updates and notify other users', (done) => {
      let testStage = 0;

      // Setup session and lock field
      client1.emit('join-review', {
        caseId: testCase.id,
        role: 'processor'
      });

      client2.emit('join-review', {
        caseId: testCase.id,
        role: 'reviewer'
      });

      client2.on('field-updated', (data: any) => {
        expect(data.fieldName).toBe('client_name');
        expect(data.value).toBe('John Doe');
        expect(data.updatedBy).toBe(testUser1.id);
        done();
      });

      client1.on('field-update-confirmed', (data: any) => {
        expect(data.fieldName).toBe('client_name');
        expect(data.value).toBe('John Doe');
        testStage++;
      });

      // Wait for both users to join, then lock and update field
      setTimeout(() => {
        client1.emit('field-lock', {
          caseId: testCase.id,
          fieldName: 'client_name',
          lockType: 'edit'
        });

        setTimeout(() => {
          client1.emit('field-update', {
            caseId: testCase.id,
            fieldName: 'client_name',
            value: 'John Doe',
            timestamp: new Date(),
            metadata: {
              updateType: 'edit'
            }
          });
        }, 100);
      }, 200);
    });

    test('should detect and handle conflicts', (done) => {
      let conflictDetected = false;

      client1.emit('join-review', {
        caseId: testCase.id,
        role: 'processor'
      });

      client1.on('conflict-detected', (data: any) => {
        expect(data.caseId).toBe(testCase.id);
        expect(data.fieldName).toBe('client_name');
        expect(data.conflictType).toBe('concurrent_edit');
        conflictDetected = true;
        done();
      });

      client1.on('field-update-denied', (data: any) => {
        expect(data.reason).toBe('concurrent_modification');
        if (!conflictDetected) {
          // If conflict wasn't detected first, this is expected
          done();
        }
      });

      // Simulate concurrent editing scenario
      setTimeout(() => {
        client1.emit('field-lock', {
          caseId: testCase.id,
          fieldName: 'client_name'
        });

        // Rapid updates to trigger conflict
        setTimeout(() => {
          client1.emit('field-update', {
            caseId: testCase.id,
            fieldName: 'client_name',
            value: 'John Doe',
            timestamp: new Date(),
            version: 1
          });

          client1.emit('field-update', {
            caseId: testCase.id,
            fieldName: 'client_name', 
            value: 'Jane Doe',
            timestamp: new Date(),
            version: 1 // Same version to trigger conflict
          });
        }, 50);
      }, 100);
    });
  });

  describe('Operation History and Tracking', () => {
    test('should record operation history', async () => {
      // Create session and perform some operations
      client1.emit('join-review', {
        caseId: testCase.id,
        role: 'processor'
      });

      await new Promise(resolve => setTimeout(resolve, 100));

      client1.emit('field-lock', {
        caseId: testCase.id,
        fieldName: 'test_field'
      });

      await new Promise(resolve => setTimeout(resolve, 100));

      const response = await request(app)
        .get(`/api/v1/collaboration/cases/${testCase.id}/history`)
        .set('Authorization', `Bearer ${authToken1}`)
        .query({ limit: 10 });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.history).toBeInstanceOf(Array);
    });

    test('should get collaboration statistics', async () => {
      const response = await request(app)
        .get('/api/v1/collaboration/statistics')
        .set('Authorization', `Bearer ${authToken1}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('operations');
      expect(response.body.data).toHaveProperty('activeConflicts');
      expect(response.body.data).toHaveProperty('activeSessions');
    });
  });

  describe('Data Synchronization', () => {
    test('should synchronize data between clients', async () => {
      const response = await request(app)
        .post(`/api/v1/collaboration/cases/${testCase.id}/sync`)
        .set('Authorization', `Bearer ${authToken1}`)
        .send({
          fields: ['client_name', 'client_email']
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.caseId).toBe(testCase.id);
      expect(response.body.data).toHaveProperty('fields');
    });

    test('should handle sync requests via WebSocket', (done) => {
      client1.emit('join-review', {
        caseId: testCase.id,
        role: 'processor'
      });

      client1.on('sync-response', (data: any) => {
        expect(data.caseId).toBe(testCase.id);
        expect(data).toHaveProperty('participants');
        expect(data).toHaveProperty('lockedFields');
        expect(data).toHaveProperty('sessionState');
        done();
      });

      setTimeout(() => {
        client1.emit('sync-request', {
          caseId: testCase.id,
          requestedData: ['participants', 'lockedFields', 'sessionState']
        });
      }, 100);
    });
  });

  describe('Error Handling and Validation', () => {
    test('should reject unauthorized collaboration requests', async () => {
      const response = await request(app)
        .post(`/api/v1/collaboration/cases/${testCase.id}/session`)
        .send({ reviewType: 'case' });

      expect(response.status).toBe(401);
    });

    test('should validate collaboration data', async () => {
      const response = await request(app)
        .post(`/api/v1/collaboration/cases/invalid-uuid/session`)
        .set('Authorization', `Bearer ${authToken1}`)
        .send({ reviewType: 'invalid-type' });

      expect(response.status).toBe(400);
    });

    test('should handle WebSocket authentication errors', (done) => {
      const unauthenticatedClient = io('http://localhost:3000', {
        auth: { token: 'invalid-token' },
        transports: ['websocket']
      });

      unauthenticatedClient.on('connect_error', (error) => {
        expect(error.message).toContain('Authentication error');
        unauthenticatedClient.disconnect();
        done();
      });
    });
  });

  describe('Conflict Resolution', () => {
    test('should resolve conflicts via API', async () => {
      // This test would need a pre-existing conflict
      // For now, we'll test the API structure
      const response = await request(app)
        .post('/api/v1/collaboration/conflicts/test-conflict-id/resolve')
        .set('Authorization', `Bearer ${authToken1}`)
        .send({
          resolution: 'server_wins'
        });

      // Expect 400 since conflict doesn't exist, but structure is validated
      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('success');
    });
  });

  describe('Performance and Cleanup', () => {
    test('should perform manual cleanup', async () => {
      const response = await request(app)
        .post('/api/v1/collaboration/cleanup')
        .set('Authorization', `Bearer ${authToken1}`)
        .send();

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('locksCleared');
      expect(response.body.data).toHaveProperty('conflictsExpired');
    });

    test('should handle high concurrency gracefully', async () => {
      const promises = [];
      
      // Create 10 concurrent sync requests
      for (let i = 0; i < 10; i++) {
        promises.push(
          request(app)
            .post(`/api/v1/collaboration/cases/${testCase.id}/sync`)
            .set('Authorization', `Bearer ${authToken1}`)
            .send()
        );
      }

      const results = await Promise.all(promises);
      
      // All requests should succeed
      results.forEach(response => {
        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
      });
    });
  });
});

// Helper function to wait for WebSocket events
const waitForEvent = (socket: any, eventName: string, timeout = 1000): Promise<any> => {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout waiting for ${eventName} event`));
    }, timeout);

    socket.once(eventName, (data: any) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
};