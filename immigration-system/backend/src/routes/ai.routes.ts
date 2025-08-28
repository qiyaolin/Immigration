import { Router } from 'express';
import { aiController } from '../controllers/ai.controller';
import { authenticateToken } from '../middlewares/auth';
import { createRateLimit } from '../middlewares/rateLimit';
import AIErrorHandler from '../middlewares/aiErrorHandler';

/**
 * AI Routes for form filling assistance
 * All routes require authentication and rate limiting
 */

const router = Router();

/**
 * @route GET /api/ai/health
 * @desc Check AI service health
 * @access Private
 */
router.get('/health', authenticateToken, aiController.healthCheck.bind(aiController));

/**
 * @route GET /api/ai/models
 * @desc Get available AI models
 * @access Private
 */
router.get('/models', authenticateToken, aiController.getModels.bind(aiController));

/**
 * @route GET /api/ai/status
 * @desc Get AI service status and configuration
 * @access Private
 */
router.get('/status', authenticateToken, aiController.getStatus.bind(aiController));

/**
 * @route POST /api/ai/chat
 * @desc Chat with AI for form filling assistance
 * @access Private
 * @rateLimit 30 requests per minute per user
 */
router.post('/chat', 
  authenticateToken, 
  createRateLimit({
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 30, // 30 requests per minute
    message: 'Too many AI chat requests, please try again later'
  }), 
  aiController.chat.bind(aiController)
);

/**
 * @route POST /api/ai/test
 * @desc Test AI service with predefined scenarios
 * @access Private (Admin only)
 */
router.post('/test', 
  authenticateToken, 
  createRateLimit({
    windowMs: 5 * 60 * 1000, // 5 minutes
    maxRequests: 5, // 5 tests per 5 minutes
    message: 'Too many test requests, please try again later'
  }),
  aiController.testScenarios.bind(aiController)
);

/**
 * @route POST /api/ai/conversations
 * @desc Start a new AI conversation for form filling
 * @access Private
 */
router.post('/conversations', 
  authenticateToken, 
  AIErrorHandler.validateConversationRequest,
  createRateLimit({
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 10, // 10 conversation starts per minute
    message: 'Too many conversation requests, please try again later'
  }), 
  aiController.startConversation.bind(aiController)
);

/**
 * @route POST /api/ai/conversations/:conversationId/messages
 * @desc Process a message in an existing conversation
 * @access Private
 */
router.post('/conversations/:conversationId/messages', 
  authenticateToken, 
  AIErrorHandler.validateMessageRequest,
  createRateLimit({
    windowMs: 60 * 1000, // 1 minute
    maxRequests: 50, // 50 messages per minute
    message: 'Too many message requests, please try again later'
  }), 
  (req, res) => {
    req.body.conversationId = req.params.conversationId;
    aiController.processMessage(req, res);
  }
);

/**
 * @route GET /api/ai/conversations/:conversationId/form-data
 * @desc Get current form data for a conversation
 * @access Private
 */
router.get('/conversations/:conversationId/form-data', 
  authenticateToken, 
  aiController.getFormData.bind(aiController)
);

/**
 * @route GET /api/ai/conversations/:conversationId/history
 * @desc Get conversation message history
 * @access Private
 */
router.get('/conversations/:conversationId/history', 
  authenticateToken, 
  aiController.getConversationHistory.bind(aiController)
);

/**
 * @route GET /api/ai/conversations/:conversationId/stats
 * @desc Get conversation statistics
 * @access Private
 */
router.get('/conversations/:conversationId/stats', 
  authenticateToken, 
  aiController.getConversationStats.bind(aiController)
);

// Add AI error handling middleware
router.use(AIErrorHandler.middleware());

export default router;