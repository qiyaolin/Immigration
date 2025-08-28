import 'reflect-metadata';
import * as dotenv from 'dotenv';
dotenv.config();
import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { getCurrentConfig } from './config/env';
import { initializeDatabase, AppDataSource } from './config/database';
import { initializeRedis } from './config/redis';
import { initializeMinio } from './config/minio';
import { securityHeaders, apiLimiter } from './middlewares/security';
import { authRoutes } from './routes/auth.routes';
import { userRoutes } from './routes/user.routes';
import { customerRoutes } from './routes/customer.routes';
import { caseRoutes } from './routes/case.routes';
import { taskRoutes } from './routes/task.routes';
import { documentRoutes } from './routes/document.routes';
import { reviewTaskRoutes } from './routes/reviewTask.routes';
import { reviewStatusRoutes } from './routes/reviewStatus.routes';
import { annotationRoutes } from './routes/annotation.routes';
import { createCollaborationRoutes } from './routes/collaboration.routes';
import { createFormRoutes } from './routes/form.routes';
import aiRoutes from './routes/ai.routes';
import auditRoutes from './routes/audit.routes';
import healthRoutes from './routes/health.routes';
import { SocketServer } from './websocket/socketServer';
import { annotationNotificationService } from './services/annotationNotification.service';
import { globalErrorHandler, notFoundHandler, requestIdMiddleware, errorMonitoringMiddleware } from './middlewares/errorHandler';

const app = express();
const httpServer = createServer(app);

// Configuration validation and logging
try {
  const config = getCurrentConfig();
  console.log(`🔧 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`📊 DB Config: ${config.database.username}@${config.database.host}:${config.database.port}/${config.database.database}`);
  console.log(`🔌 Redis: ${config.redis.host}:${config.redis.port}`);
} catch (error: any) {
  console.error('❌ Configuration Error:', error.message);
  process.exit(1);
}

const config = getCurrentConfig();

// Initialize WebSocket server
let socketServer: SocketServer | null = null;

// Add request ID middleware first
// app.use(requestIdMiddleware);
app.use(cors(config.security.cors));
// app.use(securityHeaders);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// if (config.security.rateLimiting) {
//   app.use('/api', apiLimiter);
// }

// app.use('/api/auth', authRoutes);
app.use('/api/v1', healthRoutes);
// app.use('/api/users', userRoutes);
// app.use('/api/customers', customerRoutes);
// app.use('/api/v1/cases', caseRoutes);
// app.use('/api/v1/tasks', taskRoutes);
// app.use('/api/v1/documents', documentRoutes);
// app.use('/api/v1/annotations', annotationRoutes);
// app.use('/api/v1/review', reviewTaskRoutes);
// app.use('/api/v1/review-status', reviewStatusRoutes);
// app.use('/api/v1/ai', aiRoutes);
// app.use('/api/v1/audit', auditRoutes);

app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Global error handling middleware - must be after all routes
app.use(notFoundHandler);
app.use(globalErrorHandler);

const startServer = async () => {
  try {
    await initializeDatabase();
    console.log('✅ Database initialized');
    
    await initializeRedis();
    console.log('✅ Redis initialized');
    
    await initializeMinio();
    console.log('✅ MinIO initialized');
    
    // Initialize WebSocket server
    socketServer = new SocketServer(httpServer);
    console.log('✅ WebSocket server initialized');
    
    // Initialize notification services with WebSocket server
    annotationNotificationService.setSocketServer(socketServer);
    console.log('✅ Annotation notification service initialized');
    
    // Initialize collaboration routes with WebSocket server
    // const collaborationRoutes = createCollaborationRoutes(socketServer);
    // app.use('/api/v1/collaboration', collaborationRoutes);
    // console.log('✅ Collaboration API routes initialized');
    
    // Initialize form routes
    // await initializeDatabase();
    // const formRoutes = createFormRoutes(AppDataSource.dataSource);
    // app.use('/api/v1/forms', formRoutes);
    // console.log('✅ Form Management API routes initialized');
    
    // Re-add error handling middleware after dynamic routes
    // Remove previous error handlers first to avoid duplicates
    const middlewareStack = app._router.stack;
    app._router.stack = middlewareStack.filter((layer: any) => {
      return layer.handle !== notFoundHandler && layer.handle !== globalErrorHandler;
    });
    
    // Add error handling middleware after all routes (including dynamic ones)
    app.use(notFoundHandler);
    app.use(errorMonitoringMiddleware);
    app.use(globalErrorHandler);
    console.log('✅ Global error handling middleware integrated');
    
    httpServer.listen(config.port, () => {
      console.log(`🚀 Server running on port ${config.port}`);
      console.log(`🔌 WebSocket server ready for connections`);
      console.log(`📝 Environment: ${process.env.NODE_ENV || 'development'}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
}

// Export socket server instance getter for use in other modules
export const getSocketServer = (): SocketServer | null => socketServer;

export default app;