import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { getCurrentConfig } from '../config/env';

// Import all routes for testing
import { authRoutes } from '../routes/auth.routes';
import { userRoutes } from '../routes/user.routes';
import { customerRoutes } from '../routes/customer.routes';
import { caseRoutes } from '../routes/case.routes';
import { taskRoutes } from '../routes/task.routes';
import { documentRoutes } from '../routes/document.routes';
import { annotationRoutes } from '../routes/annotation.routes';
import { createCollaborationRoutes } from '../routes/collaboration.routes';
import { reviewTaskRoutes } from '../routes/reviewTask.routes';
import { reviewStatusRoutes } from '../routes/reviewStatus.routes';
import { SocketServer } from '../websocket/socketServer';

/**
 * Test Application Setup
 * 
 * A complete Express app setup for testing that includes all routes
 * but excludes background services and monitoring:
 * - Background interval timers
 * - File upload progress monitoring
 * - Rate limiting cleanup intervals
 * - Deadline monitoring services
 */

const config = getCurrentConfig();
const testApp = express();

// Basic middleware
testApp.use(helmet());
testApp.use(cors(config.security.cors));
testApp.use(express.json({ limit: '10mb' }));
testApp.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Create a mock SocketServer for testing
const mockSocketServer = {
  emitToUser: () => {},
  emitToRoom: () => {},
  joinRoom: () => {},
  leaveRoom: () => {},
  broadcastUpdate: () => {}
} as unknown as SocketServer;

// All API routes for comprehensive testing
testApp.use('/api/auth', authRoutes);
testApp.use('/api/users', userRoutes);
testApp.use('/api/customers', customerRoutes);
testApp.use('/api/cases', caseRoutes);
testApp.use('/api/tasks', taskRoutes);
testApp.use('/api/documents', documentRoutes);
testApp.use('/api/annotations', annotationRoutes);
testApp.use('/api/collaboration', createCollaborationRoutes(mockSocketServer));
testApp.use('/api/review-tasks', reviewTaskRoutes);
testApp.use('/api/review-status', reviewStatusRoutes);

// Error handling middleware
testApp.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Test app error:', err);
  res.status(500).json({
    success: false,
    message: 'Internal server error',
    ...(process.env.NODE_ENV === 'test' && { error: err.message, stack: err.stack })
  });
});

export default testApp;