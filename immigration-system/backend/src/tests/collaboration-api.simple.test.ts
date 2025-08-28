import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../app';
import { AppDataSource } from '../config/database';
import { User } from '../models/User';
import { Case } from '../models/Case';

describe('Collaboration API Simple Tests', () => {
  let userRepository: any;
  let caseRepository: any;
  let testUser: User;
  let testCase: Case;
  let authToken: string;

  beforeAll(async () => {
    // Initialize test database
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }
    
    userRepository = AppDataSource.getRepository(User);
    caseRepository = AppDataSource.getRepository(Case);

    // Create test user
    testUser = await userRepository.save({
      id: 'test-user-1',
      email: 'test@example.com',
      password_hash: 'hash',
      role: 'document_processor',
      status: 'active'
    });

    // Create test case
    testCase = await caseRepository.save({
      id: 'test-case-1',
      case_number: 'TEST-001',
      customer_id: 'customer-1',
      case_type: 'work_permit',
      status: 'document_preparation',
      assigned_processor: testUser.id,
      priority: 'normal'
    });

    // Generate auth token
    authToken = jwt.sign(
      { userId: testUser.id, email: testUser.email, role: testUser.role },
      process.env.JWT_SECRET || 'test-secret',
      { expiresIn: '1h' }
    );
  });

  afterAll(async () => {
    // Clean up test data
    if (AppDataSource.isInitialized) {
      await userRepository.clear();
      await caseRepository.clear();
    }
  });

  describe('Collaboration Session Management', () => {
    test('should create collaboration session', async () => {
      const response = await request(app)
        .post(`/api/v1/collaboration/cases/${testCase.id}/session`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          reviewType: 'case'
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.caseId).toBe(testCase.id);
      expect(response.body.data.sessionId).toBe(`session-${testCase.id}`);
    });

    test('should get collaboration statistics', async () => {
      const response = await request(app)
        .get('/api/v1/collaboration/statistics')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('operations');
      expect(response.body.data).toHaveProperty('activeConflicts');
      expect(response.body.data).toHaveProperty('activeSessions');
    });

    test('should synchronize data between clients', async () => {
      const response = await request(app)
        .post(`/api/v1/collaboration/cases/${testCase.id}/sync`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          fields: ['client_name', 'client_email']
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.caseId).toBe(testCase.id);
      expect(response.body.data).toHaveProperty('fields');
    });

    test('should get operation history', async () => {
      const response = await request(app)
        .get(`/api/v1/collaboration/cases/${testCase.id}/history`)
        .set('Authorization', `Bearer ${authToken}`)
        .query({ limit: 10 });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.history).toBeInstanceOf(Array);
    });

    test('should perform manual cleanup', async () => {
      const response = await request(app)
        .post('/api/v1/collaboration/cleanup')
        .set('Authorization', `Bearer ${authToken}`)
        .send();

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('locksCleared');
      expect(response.body.data).toHaveProperty('conflictsExpired');
    });
  });

  describe('Review Status Management', () => {
    test('should update review status', async () => {
      const response = await request(app)
        .put(`/api/v1/review-status/cases/${testCase.id}/status`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          status: 'under_review',
          reason: 'Starting review process'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.caseId).toBe(testCase.id);
      expect(response.body.data.status).toBe('under_review');
    });

    test('should get review status history', async () => {
      const response = await request(app)
        .get(`/api/v1/review-status/cases/${testCase.id}/history`)
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.history).toBeInstanceOf(Array);
    });

    test('should get user notifications', async () => {
      const response = await request(app)
        .get('/api/v1/review-status/notifications')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.notifications).toBeInstanceOf(Array);
      expect(response.body.data).toHaveProperty('unreadCount');
    });

    test('should get dashboard data', async () => {
      const response = await request(app)
        .get('/api/v1/review-status/dashboard')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('recentNotifications');
      expect(response.body.data).toHaveProperty('unreadCount');
      expect(response.body.data).toHaveProperty('notificationsByType');
    });

    test('should get statistics', async () => {
      const response = await request(app)
        .get('/api/v1/review-status/statistics')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('totalStatusUpdates');
      expect(response.body.data).toHaveProperty('totalNotifications');
    });

    test('should create custom notification', async () => {
      const response = await request(app)
        .post('/api/v1/review-status/notifications')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          targetUserId: testUser.id,
          type: 'status_change',
          caseId: testCase.id,
          title: 'Test Notification',
          message: 'This is a test notification',
          priority: 'normal'
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('notificationId');
    });
  });

  describe('Error Handling and Validation', () => {
    test('should reject unauthorized requests', async () => {
      const response = await request(app)
        .post(`/api/v1/collaboration/cases/${testCase.id}/session`)
        .send({ reviewType: 'case' });

      expect(response.status).toBe(401);
    });

    test('should validate input data', async () => {
      const response = await request(app)
        .post(`/api/v1/collaboration/cases/invalid-uuid/session`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ reviewType: 'invalid-type' });

      expect(response.status).toBe(400);
    });

    test('should validate review status input', async () => {
      const response = await request(app)
        .put(`/api/v1/review-status/cases/invalid-uuid/status`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          status: ''
        });

      expect(response.status).toBe(400);
    });
  });
});