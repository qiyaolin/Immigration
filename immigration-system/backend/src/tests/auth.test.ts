import request from 'supertest';
import testApp from './testApp';
import { setupTestEnvironment, cleanupTestEnvironment } from './setup';

describe('Authentication System', () => {
  beforeEach(async () => {
    await setupTestEnvironment();
  });

  afterEach(async () => {
    await cleanupTestEnvironment();
  });

  describe('POST /api/auth/register', () => {
    it('should register a new user successfully', async () => {
      const userData = {
        email: 'test@example.com',
        password: 'password123',
        role: 'customer'
      };

      const response = await request(testApp)
        .post('/api/auth/register')
        .send(userData)
        .expect(201);

      expect(response.body.message).toBe('User created successfully');
      expect(response.body.user.email).toBe(userData.email);
      expect(response.body.user.role).toBe(userData.role);
    });

    it('should reject duplicate email registration', async () => {
      const userData = {
        email: 'duplicate@example.com',
        password: 'password123',
        role: 'customer'
      };

      await request(testApp)
        .post('/api/auth/register')
        .send(userData)
        .expect(201);

      await request(testApp)
        .post('/api/auth/register')
        .send(userData)
        .expect(400);
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await request(testApp)
        .post('/api/auth/register')
        .send({
          email: 'login-test@example.com',
          password: 'password123',
          role: 'customer'
        });
    });

    it('should login with valid credentials', async () => {
      const response = await request(testApp)
        .post('/api/auth/login')
        .send({
          email: 'login-test@example.com',
          password: 'password123'
        })
        .expect(200);

      expect(response.body.token).toBeDefined();
      expect(response.body.user.email).toBe('login-test@example.com');
    });

    it('should reject invalid credentials', async () => {
      await request(testApp)
        .post('/api/auth/login')
        .send({
          email: 'login-test@example.com',
          password: 'wrongpassword'
        })
        .expect(401);
    });
  });

  describe('GET /api/auth/validate', () => {
    let token: string;

    beforeEach(async () => {
      await request(testApp)
        .post('/api/auth/register')
        .send({
          email: 'validate-test@example.com',
          password: 'password123',
          role: 'customer'
        });

      const loginResponse = await request(testApp)
        .post('/api/auth/login')
        .send({
          email: 'validate-test@example.com',
          password: 'password123'
        });

      token = loginResponse.body.token;
    });

    it('should validate valid token', async () => {
      const response = await request(testApp)
        .get('/api/auth/validate')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(response.body.valid).toBe(true);
      expect(response.body.user.email).toBe('validate-test@example.com');
    });

    it('should reject invalid token', async () => {
      await request(testApp)
        .get('/api/auth/validate')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);
    });
  });
});