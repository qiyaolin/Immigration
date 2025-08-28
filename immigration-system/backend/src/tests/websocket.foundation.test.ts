/**
 * WebSocket Foundation Test - Basic Functionality Validation
 * Tests the core WebSocket real-time communication foundation
 */

import { describe, test, expect } from '@jest/globals';
import { createServer } from 'http';

// Mock the logger to avoid winston dependency issues
jest.mock('../config/logging', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn()
  }
}));

// Mock database and other dependencies
jest.mock('../config/database', () => ({
  AppDataSource: {
    getRepository: jest.fn().mockReturnValue({
      findOne: jest.fn().mockResolvedValue({
        id: 'test-case-id',
        assigned_processor: 'test-user-id',
        reviewer_processor: 'test-reviewer-id'
      })
    })
  }
}));

import { SocketServer } from '../websocket/socketServer';
import { SocketEvents } from '../types/socket';

describe('WebSocket Foundation - Core Functionality', () => {
  let httpServer: any;
  let socketServer: SocketServer;

  test('should create SocketServer instance', () => {
    httpServer = createServer();
    socketServer = new SocketServer(httpServer);

    expect(socketServer).toBeInstanceOf(SocketServer);
    expect(socketServer.getActiveSessionsCount()).toBe(0);
  });

  test('should have required public methods', () => {
    httpServer = createServer();
    socketServer = new SocketServer(httpServer);

    expect(typeof socketServer.getActiveSessionsCount).toBe('function');
    expect(typeof socketServer.getSessionInfo).toBe('function');
    expect(typeof socketServer.notifyUser).toBe('function');
    expect(typeof socketServer.broadcastToCase).toBe('function');
  });

  test('should start with no active sessions', () => {
    httpServer = createServer();
    socketServer = new SocketServer(httpServer);

    expect(socketServer.getActiveSessionsCount()).toBe(0);
  });

  test('should return undefined for non-existent session', () => {
    httpServer = createServer();
    socketServer = new SocketServer(httpServer);

    const sessionInfo = socketServer.getSessionInfo('non-existent-case-id');
    expect(sessionInfo).toBeUndefined();
  });

  test('should handle server startup gracefully', async () => {
    httpServer = createServer();
    socketServer = new SocketServer(httpServer);

    // Start server on random port
    const port = await new Promise<number>((resolve, reject) => {
      const server = httpServer.listen(0, () => {
        const address = server.address();
        if (address && typeof address !== 'string') {
          resolve(address.port);
        } else {
          reject(new Error('Failed to get server port'));
        }
      });
    });

    expect(port).toBeGreaterThan(0);
    httpServer.close();
  });

  afterEach(() => {
    if (httpServer && httpServer.listening) {
      httpServer.close();
    }
  });
});

describe('WebSocket Types and Events', () => {
  test('should export all required socket events', () => {
    // Core connection events
    expect(SocketEvents.CONNECT).toBe('connect');
    expect(SocketEvents.DISCONNECT).toBe('disconnect');
    expect(SocketEvents.JOIN_REVIEW).toBe('join-review');
    expect(SocketEvents.LEAVE_REVIEW).toBe('leave-review');

    // Field management events
    expect(SocketEvents.FIELD_LOCK).toBe('field-lock');
    expect(SocketEvents.FIELD_UNLOCK).toBe('field-unlock');
    expect(SocketEvents.FIELD_UPDATE).toBe('field-update');
    expect(SocketEvents.FIELD_LOCKED).toBe('field-locked');
    expect(SocketEvents.FIELD_UNLOCKED).toBe('field-unlocked');
    expect(SocketEvents.FIELD_UPDATED).toBe('field-updated');

    // Participant events
    expect(SocketEvents.PARTICIPANT_JOINED).toBe('participant-joined');
    expect(SocketEvents.PARTICIPANT_LEFT).toBe('participant-left');
    expect(SocketEvents.PARTICIPANT_DISCONNECTED).toBe('participant-disconnected');

    // Session events
    expect(SocketEvents.REVIEW_SESSION_JOINED).toBe('review-session-joined');
    expect(SocketEvents.SYNC_REQUEST).toBe('sync-request');
    expect(SocketEvents.SYNC_RESPONSE).toBe('sync-response');

    // Heartbeat events
    expect(SocketEvents.HEARTBEAT).toBe('heartbeat');
    expect(SocketEvents.HEARTBEAT_ACK).toBe('heartbeat-ack');
    expect(SocketEvents.PING).toBe('ping');
    expect(SocketEvents.PONG).toBe('pong');
  });
});

describe('SocketServer Configuration', () => {
  test('should accept HTTP server instance', () => {
    const httpServer = createServer();
    const socketServer = new SocketServer(httpServer);

    expect(socketServer).toBeDefined();
    httpServer.close();
  });

  test('should handle CORS configuration', () => {
    const httpServer = createServer();
    
    // Mock environment variable
    const originalEnv = process.env.FRONTEND_URL;
    process.env.FRONTEND_URL = 'http://test.local:3000';

    const socketServer = new SocketServer(httpServer);
    expect(socketServer).toBeDefined();

    // Restore environment
    process.env.FRONTEND_URL = originalEnv;
    httpServer.close();
  });
});

describe('Session Management', () => {
  let httpServer: any;
  let socketServer: SocketServer;

  beforeEach(() => {
    httpServer = createServer();
    socketServer = new SocketServer(httpServer);
  });

  afterEach(() => {
    if (httpServer && httpServer.listening) {
      httpServer.close();
    }
  });

  test('should track active sessions count', () => {
    expect(socketServer.getActiveSessionsCount()).toBe(0);
  });

  test('should provide session information interface', () => {
    const sessionInfo = socketServer.getSessionInfo('test-case-id');
    expect(sessionInfo).toBeUndefined(); // No session exists yet
  });
});

describe('Notification System', () => {
  let httpServer: any;
  let socketServer: SocketServer;

  beforeEach(() => {
    httpServer = createServer();
    socketServer = new SocketServer(httpServer);
  });

  afterEach(() => {
    if (httpServer && httpServer.listening) {
      httpServer.close();
    }
  });

  test('should provide user notification method', () => {
    // Should not throw error even with no connected users
    expect(() => {
      socketServer.notifyUser('test-user-id', 'test-event', { message: 'test' });
    }).not.toThrow();
  });

  test('should provide case broadcast method', () => {
    // Should not throw error even with no active sessions
    expect(() => {
      socketServer.broadcastToCase('test-case-id', 'test-event', { message: 'test' });
    }).not.toThrow();
  });
});

describe('Integration with Express App', () => {
  test('should integrate with HTTP server', async () => {
    const httpServer = createServer();
    const _socketServer = new SocketServer(httpServer);

    // Test that server can start
    const port = await new Promise<number>((resolve, reject) => {
      const server = httpServer.listen(0, () => {
        const address = server.address();
        if (address && typeof address !== 'string') {
          resolve(address.port);
        } else {
          reject(new Error('Failed to get server port'));
        }
      });
      
      // Add timeout
      setTimeout(() => {
        reject(new Error('Server startup timeout'));
      }, 5000);
    });

    expect(port).toBeGreaterThan(0);
    
    // Cleanup
    httpServer.close();
  });
});