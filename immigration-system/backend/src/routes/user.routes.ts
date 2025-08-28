import { Router } from 'express';
import { UserController } from '../controllers/user.controller';
import { authenticateToken, requirePermission } from '../middlewares/auth';
import { PERMISSIONS } from '../config/permissions';

const router = Router();
const userController = new UserController();

router.get('/me', 
  authenticateToken, 
  userController.getCurrentUser.bind(userController)
);

router.get('/me/permissions', 
  authenticateToken, 
  userController.getUserPermissions.bind(userController)
);

router.get('/me/permissions/:permission', 
  authenticateToken, 
  userController.checkPermission.bind(userController)
);

router.get('/', 
  authenticateToken, 
  requirePermission(PERMISSIONS.USER_READ), 
  userController.getUsers.bind(userController)
);

router.get('/:id', 
  authenticateToken, 
  requirePermission(PERMISSIONS.USER_READ), 
  userController.getUserById.bind(userController)
);

router.post('/', 
  authenticateToken, 
  requirePermission(PERMISSIONS.USER_CREATE), 
  userController.createUser.bind(userController)
);

router.put('/:id', 
  authenticateToken, 
  requirePermission(PERMISSIONS.USER_UPDATE), 
  userController.updateUser.bind(userController)
);

router.delete('/:id', 
  authenticateToken, 
  requirePermission(PERMISSIONS.USER_DELETE), 
  userController.deleteUser.bind(userController)
);

router.get('/suggestions', 
  authenticateToken,
  userController.getUserSuggestions.bind(userController)
);

export { router as userRoutes };