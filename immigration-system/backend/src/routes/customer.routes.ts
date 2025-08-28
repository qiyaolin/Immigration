import { Router } from 'express';
import { CustomerController } from '../controllers/customer.controller';
import { authenticateToken, requirePermission, requireAnyPermission } from '../middlewares/auth';
import { PERMISSIONS } from '../config/permissions';

const router = Router();
const customerController = new CustomerController();

// 客户档案管理路由
router.post('/profile', 
  authenticateToken, 
  requireAnyPermission(PERMISSIONS.CASE_CREATE, PERMISSIONS.USER_CREATE),
  customerController.createProfile.bind(customerController)
);

router.get('/profile/:userId?', 
  authenticateToken,
  requireAnyPermission(PERMISSIONS.CASE_READ, PERMISSIONS.USER_READ),
  customerController.getProfile.bind(customerController)
);

router.put('/profile/:userId?', 
  authenticateToken,
  requireAnyPermission(PERMISSIONS.CASE_UPDATE, PERMISSIONS.USER_UPDATE),
  customerController.updateProfile.bind(customerController)
);

router.delete('/profile/:userId', 
  authenticateToken,
  requirePermission(PERMISSIONS.USER_DELETE),
  customerController.deleteProfile.bind(customerController)
);

// 客户搜索和管理（仅限员工）
router.get('/search', 
  authenticateToken,
  requirePermission(PERMISSIONS.USER_READ),
  customerController.searchCustomers.bind(customerController)
);

// 客户统计（仅限管理层）
router.get('/statistics', 
  authenticateToken,
  requirePermission(PERMISSIONS.ANALYTICS_VIEW),
  customerController.getStatistics.bind(customerController)
);

// 客户建议（用于自动完成）
router.get('/suggestions', 
  authenticateToken,
  customerController.getCustomerSuggestions.bind(customerController)
);

export { router as customerRoutes };