import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { loginLimiter } from '../middlewares/security';

const router = Router();
const authController = new AuthController();

router.post('/login', loginLimiter, authController.login);
router.post('/register', authController.register);
router.get('/validate', authController.validateToken);

export { router as authRoutes };