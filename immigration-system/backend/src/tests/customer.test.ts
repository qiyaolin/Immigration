import request from 'supertest';
import { DataSource } from 'typeorm';
import app from '../app';
import { CustomerProfile } from '../models/CustomerProfile';
import { User } from '../models/User';
import { AppDataSource } from '../config/database';

describe('Customer API', () => {
  let dataSource: DataSource;
  let authToken: string;
  let testUserId: string;

  beforeAll(async () => {
    dataSource = AppDataSource;
    await dataSource.initialize();
    
    // Create test user and get auth token
    const userResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'testcustomer@test.com',
        password: 'password123',
        role: 'customer'
      });
    
    testUserId = userResponse.body.user.id;
    
    const loginResponse = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'testcustomer@test.com',
        password: 'password123'
      });
    
    authToken = loginResponse.body.token;
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  describe('POST /api/customers/profile', () => {
    it('should create customer profile successfully', async () => {
      const profileData = {
        first_name: 'John',
        last_name: 'Doe',
        chinese_name: '约翰·多伊',
        phone: '+1 (514) 123-4567',
        wechat: 'johndoe123',
        date_of_birth: '1990-01-01',
        passport_number: 'AB123456',
        current_address: '123 Main St, Montreal, QC',
        preferred_language: 'zh-CN',
        source_channel: 'wechat'
      };

      const response = await request(app)
        .post('/api/customers/profile')
        .set('Authorization', `Bearer ${authToken}`)
        .send(profileData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.first_name).toBe(profileData.first_name);
      expect(response.body.data.user_id).toBe(testUserId);
    });

    it('should not allow duplicate profiles', async () => {
      const profileData = {
        first_name: 'Jane',
        last_name: 'Smith',
        phone: '+1 (514) 987-6543',
        date_of_birth: '1985-05-15'
      };

      await request(app)
        .post('/api/customers/profile')
        .set('Authorization', `Bearer ${authToken}`)
        .send(profileData)
        .expect(409);
    });
  });

  describe('GET /api/customers/profile', () => {
    it('should get customer profile', async () => {
      const response = await request(app)
        .get('/api/customers/profile')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.first_name).toBe('John');
    });
  });

  describe('PUT /api/customers/profile', () => {
    it('should update customer profile', async () => {
      const updateData = {
        chinese_name: '更新的中文名',
        phone: '+1 (514) 999-8888'
      };

      const response = await request(app)
        .put('/api/customers/profile')
        .set('Authorization', `Bearer ${authToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.chinese_name).toBe(updateData.chinese_name);
      expect(response.body.data.phone).toBe(updateData.phone);
    });
  });

  describe('GET /api/customers/search', () => {
    it('should require appropriate authorization', async () => {
      await request(app)
        .get('/api/customers/search')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(403); // Customer role shouldn't have access
    });
  });
});