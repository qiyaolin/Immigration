import request from 'supertest';
import testApp from './testApp';
import jwt from 'jsonwebtoken';
import { getCurrentConfig } from '../config/env';
import { setupTestEnvironment, cleanupTestEnvironment } from './setup';
import { mockDataFactory } from '../services/mockDataFactory';

describe('User Management API', () => {
  let adminToken: string;
  let managerToken: string;
  let testUserId: string;
  let _testUserData: any;

  beforeAll(async () => {
    const config = getCurrentConfig();
    
    adminToken = jwt.sign(
      { id: 'admin-id', email: 'admin@test.com', role: 'admin' },
      config.jwt.secret,
      { expiresIn: '1h' }
    );

    managerToken = jwt.sign(
      { id: 'manager-id', email: 'manager@test.com', role: 'manager' },
      config.jwt.secret,
      { expiresIn: '1h' }
    );
  });

  beforeEach(async () => {
    await setupTestEnvironment();
  });

  afterEach(async () => {
    await cleanupTestEnvironment();
  });

  describe('POST /api/users', () => {
    it('should create a new customer user', async () => {
      const userData = mockDataFactory.generateUserData({
        role: 'customer',
        seed: 'customer-create-test'
      });

      const response = await request(testApp)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(userData)
        .expect(201);

      expect(response.body.message).toBe('User created successfully');
      expect(response.body.user.email).toBe(userData.email);
      expect(response.body.user.role).toBe(userData.role);
      expect(response.body.user.status).toBe('pending');
      
      testUserId = response.body.user.id;
      // testUserData = userData; // Not needed for this test
    });

    it('should create a consultant user', async () => {
      const userData = mockDataFactory.generateUserData({
        role: 'consultant',
        seed: 'consultant-create-test'
      });

      const response = await request(testApp)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(userData)
        .expect(201);

      expect(response.body.user.role).toBe('consultant');
    });

    it('should reject invalid email', async () => {
      const userData = mockDataFactory.generateUserData({
        role: 'customer',
        seed: 'invalid-email-test'
      });
      // Override email with invalid format
      userData.email = 'invalid-email';

      const response = await request(testApp)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(userData)
        .expect(400);

      expect(response.body.message).toBe('Validation error');
    });

    it('should reject duplicate email', async () => {
      const userData = mockDataFactory.generateUserData({
        role: 'customer',
        seed: 'duplicate-email-test'
      });

      // First create a user
      await request(testApp)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(userData)
        .expect(201);

      // Try to create duplicate
      await request(testApp)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(userData)
        .expect(409);
    });

    it('should reject unauthorized access', async () => {
      const userData = mockDataFactory.generateUserData({
        role: 'customer',
        seed: 'unauthorized-test'
      });

      await request(testApp)
        .post('/api/users')
        .send(userData)
        .expect(401);
    });
  });

  describe('GET /api/users/:id', () => {
    it('should get user by ID', async () => {
      // Create a user first for this test
      const userData = mockDataFactory.generateUserData({
        role: 'customer',
        seed: 'get-user-test'
      });
      
      const createResponse = await request(testApp)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(userData)
        .expect(201);

      const userId = createResponse.body.user.id;

      const response = await request(testApp)
        .get(`/api/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.user.id).toBe(userId);
      expect(response.body.user.email).toBe(userData.email);
      expect(response.body.user).not.toHaveProperty('password_hash');
    });

    it('should return 404 for non-existent user', async () => {
      await request(testApp)
        .get('/api/users/550e8400-e29b-41d4-a716-446655440999')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
    });

    it('should reject unauthorized access', async () => {
      await request(testApp)
        .get(`/api/users/${testUserId}`)
        .expect(401);
    });
  });

  describe('GET /api/users', () => {
    it('should get all users with pagination', async () => {
      const response = await request(testApp)
        .get('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.users).toBeInstanceOf(Array);
      expect(response.body.pagination).toHaveProperty('page');
      expect(response.body.pagination).toHaveProperty('limit');
      expect(response.body.pagination).toHaveProperty('total');
    });

    it('should filter users by role', async () => {
      const response = await request(testApp)
        .get('/api/users?role=customer')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      response.body.users.forEach((user: any) => {
        expect(user.role).toBe('customer');
      });
    });

    it('should filter users by status', async () => {
      const response = await request(testApp)
        .get('/api/users?status=pending')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      response.body.users.forEach((user: any) => {
        expect(user.status).toBe('pending');
      });
    });

    it('should allow manager access', async () => {
      await request(testApp)
        .get('/api/users')
        .set('Authorization', `Bearer ${managerToken}`)
        .expect(200);
    });
  });

  describe('PUT /api/users/:id', () => {
    it('should update user status', async () => {
      // Create a user first for this test
      const userData = mockDataFactory.generateUserData({
        role: 'customer',
        seed: 'update-status-test'
      });
      
      const createResponse = await request(testApp)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(userData)
        .expect(201);

      const userId = createResponse.body.user.id;
      
      const updateData = {
        status: 'active'
      };

      const response = await request(testApp)
        .put(`/api/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body.user.status).toBe('active');
    });

    it('should update user role', async () => {
      // Create a user first for this test
      const userData = mockDataFactory.generateUserData({
        role: 'customer',
        seed: 'update-role-test'
      });
      
      const createResponse = await request(testApp)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(userData)
        .expect(201);

      const userId = createResponse.body.user.id;
      
      const updateData = {
        role: 'consultant'
      };

      const response = await request(testApp)
        .put(`/api/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body.user.role).toBe('consultant');
    });

    it('should reject invalid role', async () => {
      const updateData = {
        role: 'invalid_role'
      };

      await request(testApp)
        .put(`/api/users/non-existent-id`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send(updateData)
        .expect(400);
    });

    it('should return 404 for non-existent user', async () => {
      const updateData = {
        status: 'active'
      };

      await request(testApp)
        .put('/api/users/550e8400-e29b-41d4-a716-446655440999')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(updateData)
        .expect(404);
    });
  });

  describe('GET /api/users/me', () => {
    it('should get current user info', async () => {
      // Create a user first for this test
      const userData = mockDataFactory.generateUserData({
        role: 'consultant',
        seed: 'me-endpoint-test'
      });
      
      const createResponse = await request(testApp)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(userData)
        .expect(201);

      const userId = createResponse.body.user.id;
      
      const userToken = jwt.sign(
        { id: userId, email: userData.email, role: 'consultant' },
        getCurrentConfig().jwt.secret,
        { expiresIn: '1h' }
      );

      const response = await request(testApp)
        .get('/api/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body.user.id).toBe(userId);
      expect(response.body.user).not.toHaveProperty('password_hash');
    });

    it('should reject unauthenticated request', async () => {
      await request(testApp)
        .get('/api/users/me')
        .expect(401);
    });
  });

  describe('DELETE /api/users/:id', () => {
    it('should delete user (admin only)', async () => {
      // Create a user first for this test
      const userData = mockDataFactory.generateUserData({
        role: 'customer',
        seed: 'delete-test'
      });
      
      const createResponse = await request(testApp)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(userData)
        .expect(201);

      const userId = createResponse.body.user.id;
      
      await request(testApp)
        .delete(`/api/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      await request(testApp)
        .get(`/api/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
    });

    it('should reject manager delete access', async () => {
      const userData = mockDataFactory.generateUserData({
        role: 'customer',
        seed: 'manager-delete-test'
      });

      const createResponse = await request(testApp)
        .post('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(userData)
        .expect(201);

      await request(testApp)
        .delete(`/api/users/${createResponse.body.user.id}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .expect(403);
    });
  });
});