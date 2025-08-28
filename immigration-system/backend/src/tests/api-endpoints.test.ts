import request from 'supertest';
import app from '../app';

describe('API Endpoints Health Check', () => {
  test('should respond to health check', async () => {
    const response = await request(app)
      .get('/health');
    
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('OK');
  });

  test('should have collaboration endpoints available', async () => {
    // Test that endpoints exist (they should return 401 without auth)
    const endpoints = [
      '/api/v1/collaboration/statistics',
      '/api/v1/review-status/dashboard',
      '/api/v1/review-status/statistics'
    ];

    for (const endpoint of endpoints) {
      const response = await request(app).get(endpoint);
      
      // Should be 401 (unauthorized) not 404 (not found)
      expect(response.status).toBe(401);
    }
  });

  test('should handle invalid endpoints', async () => {
    const response = await request(app)
      .get('/api/v1/non-existent-endpoint');
    
    expect(response.status).toBe(404);
  });
});