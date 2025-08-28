import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import express, { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import {
  securityHeaders,
  apiLimiter,
  authLimiter,
  sqlInjectionProtection,
  xssProtection,
  requestValidation,
  ipFilter,
  securityLogger,
  csrfProtection,
  generateCSRFToken
} from '../../middlewares/security';

describe('Security Middleware', () => {
  let app: express.Application;

  beforeEach(() => {
    app = express();
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));
  });

  describe('Security Headers', () => {
    beforeEach(() => {
      app.use(securityHeaders);
      app.get('/test', (req, res) => res.json({ success: true }));
    });

    it('should set security headers', async () => {
      const response = await request(app).get('/test');
      
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-frame-options']).toBe('DENY');
      expect(response.headers['x-xss-protection']).toBe('0');
      expect(response.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(response.headers['x-powered-by']).toBeUndefined();
    });

    it('should set CSP headers', async () => {
      const response = await request(app).get('/test');
      
      expect(response.headers['content-security-policy']).toContain("default-src 'self'");
      expect(response.headers['content-security-policy']).toContain("script-src 'self'");
    });

    it('should set HSTS header in production', async () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      
      const response = await request(app).get('/test');
      
      expect(response.headers['strict-transport-security']).toContain('max-age=31536000');
      
      process.env.NODE_ENV = originalEnv;
    });
  });

  describe('Rate Limiting', () => {
    it('should limit API requests', async () => {
      app.use('/api', apiLimiter);
      app.get('/api/test', (req, res) => res.json({ success: true }));
      
      // Make requests up to the limit
      const requests = [];
      for (let i = 0; i < 101; i++) {
        requests.push(request(app).get('/api/test'));
      }
      
      const responses = await Promise.all(requests);
      const tooManyRequests = responses.filter(r => r.status === 429);
      
      // At least one request should be rate limited
      expect(tooManyRequests.length).toBeGreaterThan(0);
    });

    it('should have stricter limits for auth endpoints', async () => {
      app.use('/auth/login', authLimiter);
      app.post('/auth/login', (req, res) => res.json({ success: true }));
      
      // Make 6 requests (limit is 5)
      const requests = [];
      for (let i = 0; i < 6; i++) {
        requests.push(request(app).post('/auth/login'));
      }
      
      const responses = await Promise.all(requests);
      const lastResponse = responses[responses.length - 1];
      
      expect(lastResponse.status).toBe(429);
      expect(lastResponse.body.error).toContain('Too many authentication attempts');
    });
  });

  describe('SQL Injection Protection', () => {
    beforeEach(() => {
      app.use(sqlInjectionProtection);
      app.post('/test', (req, res) => res.json({ received: req.body }));
      app.get('/test', (req, res) => res.json({ query: req.query }));
    });

    it('should block SQL injection in request body', async () => {
      const maliciousPayloads = [
        { username: "admin' OR '1'='1" },
        { query: "SELECT * FROM users WHERE id = 1; DROP TABLE users;" },
        { input: "1' UNION SELECT * FROM passwords--" },
        { data: "'; DELETE FROM users; --" }
      ];

      for (const payload of maliciousPayloads) {
        const response = await request(app)
          .post('/test')
          .send(payload);
        
        expect(response.status).toBe(400);
        expect(response.body.error).toBe('Invalid input detected');
      }
    });

    it('should block SQL injection in query parameters', async () => {
      const response = await request(app)
        .get('/test')
        .query({ search: "'; DROP TABLE users; --" });
      
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid query parameters');
    });

    it('should allow normal requests', async () => {
      const normalPayload = {
        username: 'john.doe',
        email: 'john@example.com',
        message: 'This is a normal message without SQL'
      };

      const response = await request(app)
        .post('/test')
        .send(normalPayload);
      
      expect(response.status).toBe(200);
      expect(response.body.received).toEqual(normalPayload);
    });
  });

  describe('XSS Protection', () => {
    beforeEach(() => {
      app.use(xssProtection);
      app.post('/test', (req, res) => res.json({ sanitized: req.body }));
    });

    it('should sanitize XSS attempts in request body', async () => {
      const xssPayloads = [
        { input: '<script>alert("XSS")</script>' },
        { html: '<iframe src="evil.com"></iframe>' },
        { onclick: '<div onclick="stealCookies()">Click me</div>' },
        { js: 'javascript:alert(1)' }
      ];

      for (const payload of xssPayloads) {
        const response = await request(app)
          .post('/test')
          .send(payload);
        
        expect(response.status).toBe(200);
        
        // Check that dangerous content is removed/escaped
        const sanitized = JSON.stringify(response.body.sanitized);
        expect(sanitized).not.toContain('<script>');
        expect(sanitized).not.toContain('<iframe>');
        expect(sanitized).not.toContain('onclick=');
        expect(sanitized).not.toContain('javascript:');
      }
    });

    it('should preserve safe content', async () => {
      const safePayload = {
        name: 'John Doe',
        message: 'This is a safe message',
        count: 123
      };

      const response = await request(app)
        .post('/test')
        .send(safePayload);
      
      expect(response.status).toBe(200);
      expect(response.body.sanitized.name).toBe('John Doe');
      expect(response.body.sanitized.message).toBe('This is a safe message');
      expect(response.body.sanitized.count).toBe(123);
    });

    it('should handle nested objects', async () => {
      const nestedPayload = {
        user: {
          name: 'Jane',
          bio: '<script>alert("nested")</script>'
        },
        comments: [
          { text: 'Normal comment' },
          { text: '<img src=x onerror="alert(1)">' }
        ]
      };

      const response = await request(app)
        .post('/test')
        .send(nestedPayload);
      
      expect(response.status).toBe(200);
      expect(response.body.sanitized.user.name).toBe('Jane');
      expect(response.body.sanitized.user.bio).not.toContain('<script>');
      expect(response.body.sanitized.comments[1].text).not.toContain('onerror=');
    });
  });

  describe('Request Validation', () => {
    beforeEach(() => {
      app.use(requestValidation);
      app.post('/test', (req, res) => res.json({ success: true }));
      app.put('/test', (req, res) => res.json({ success: true }));
    });

    it('should reject invalid content types for POST', async () => {
      const response = await request(app)
        .post('/test')
        .set('Content-Type', 'text/plain')
        .send('plain text');
      
      expect(response.status).toBe(415);
      expect(response.body.error).toBe('Unsupported Media Type');
    });

    it('should accept valid content types', async () => {
      const jsonResponse = await request(app)
        .post('/test')
        .send({ data: 'test' });
      
      expect(jsonResponse.status).toBe(200);
      
      const formResponse = await request(app)
        .post('/test')
        .type('form')
        .send('field=value');
      
      expect(formResponse.status).toBe(200);
    });

    it('should reject oversized requests', async () => {
      const originalMaxSize = process.env.MAX_REQUEST_SIZE;
      process.env.MAX_REQUEST_SIZE = '100'; // 100 bytes
      
      const largePayload = { data: 'x'.repeat(200) };
      
      const response = await request(app)
        .post('/test')
        .send(largePayload);
      
      expect(response.status).toBe(413);
      expect(response.body.error).toBe('Request Entity Too Large');
      
      process.env.MAX_REQUEST_SIZE = originalMaxSize;
    });
  });

  describe('IP Filtering', () => {
    it('should block blacklisted IPs', async () => {
      app.use(ipFilter({ blacklist: ['127.0.0.1', '::1'] }));
      app.get('/test', (req, res) => res.json({ success: true }));
      
      const response = await request(app).get('/test');
      
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Access denied');
    });

    it('should allow whitelisted IPs only', async () => {
      app.use(ipFilter({ whitelist: ['192.168.1.1'] }));
      app.get('/test', (req, res) => res.json({ success: true }));
      
      const response = await request(app).get('/test');
      
      // Default test IP won't be in whitelist
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('Access denied');
    });

    it('should allow all IPs when no filters configured', async () => {
      app.use(ipFilter());
      app.get('/test', (req, res) => res.json({ success: true }));
      
      const response = await request(app).get('/test');
      
      expect(response.status).toBe(200);
    });
  });

  describe('CSRF Protection', () => {
    it('should skip CSRF for GET requests', async () => {
      app.use((req: any, res, next) => {
        req.session = { csrfToken: 'test-token' };
        next();
      });
      app.use(csrfProtection);
      app.get('/test', (req, res) => res.json({ success: true }));
      
      const response = await request(app).get('/test');
      
      expect(response.status).toBe(200);
    });

    it('should require CSRF token for POST requests without auth', async () => {
      app.use((req: any, res, next) => {
        req.session = { csrfToken: 'valid-token' };
        next();
      });
      app.use(csrfProtection);
      app.post('/test', (req, res) => res.json({ success: true }));
      
      // Request without CSRF token
      const responseWithoutToken = await request(app)
        .post('/test')
        .send({ data: 'test' });
      
      expect(responseWithoutToken.status).toBe(403);
      expect(responseWithoutToken.body.error).toBe('Invalid CSRF token');
      
      // Request with valid CSRF token
      const responseWithToken = await request(app)
        .post('/test')
        .set('X-CSRF-Token', 'valid-token')
        .send({ data: 'test' });
      
      expect(responseWithToken.status).toBe(200);
    });

    it('should skip CSRF for authenticated API requests', async () => {
      app.use((req: any, res, next) => {
        req.session = { csrfToken: 'test-token' };
        next();
      });
      app.use(csrfProtection);
      app.post('/test', (req, res) => res.json({ success: true }));
      
      const response = await request(app)
        .post('/test')
        .set('Authorization', 'Bearer some-jwt-token')
        .send({ data: 'test' });
      
      expect(response.status).toBe(200);
    });
  });

  describe('Security Logger', () => {
    let consoleWarnSpy: jest.SpyInstance;

    beforeEach(() => {
      consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation();
      app.use(securityLogger);
    });

    afterEach(() => {
      consoleWarnSpy.mockRestore();
    });

    it('should log security events for 401 responses', async () => {
      app.get('/test', (req, res) => res.status(401).json({ error: 'Unauthorized' }));
      
      await request(app).get('/test');
      
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Security Event:'),
        expect.objectContaining({
          statusCode: 401,
          method: 'GET',
          url: '/test'
        })
      );
    });

    it('should log security events for 403 responses', async () => {
      app.get('/test', (req, res) => res.status(403).json({ error: 'Forbidden' }));
      
      await request(app).get('/test');
      
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Security Event:'),
        expect.objectContaining({
          statusCode: 403,
          method: 'GET',
          url: '/test'
        })
      );
    });

    it('should log slow requests', async () => {
      app.get('/test', async (req, res) => {
        await new Promise(resolve => setTimeout(resolve, 3100));
        res.json({ success: true });
      });
      
      await request(app).get('/test');
      
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Slow Request:'),
        expect.objectContaining({
          method: 'GET',
          url: '/test'
        })
      );
    }, 10000); // Increase timeout for slow request test
  });

  describe('CSRF Token Generation', () => {
    it('should generate unique CSRF tokens', () => {
      const token1 = generateCSRFToken();
      const token2 = generateCSRFToken();
      
      expect(token1).not.toBe(token2);
      expect(token1).toHaveLength(64); // 32 bytes in hex
      expect(token2).toHaveLength(64);
    });

    it('should generate valid hex tokens', () => {
      const token = generateCSRFToken();
      const hexRegex = /^[0-9a-f]{64}$/;
      
      expect(hexRegex.test(token)).toBe(true);
    });
  });
});