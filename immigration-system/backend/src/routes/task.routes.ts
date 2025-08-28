import { Router } from 'express';
import { authenticateToken } from '../middlewares/auth';
import {
  createTask,
  getTasks,
  getTaskById,
  updateTask,
  assignTask,
  updateTaskStatus,
  completeTask,
  getMyTasks,
  getWorkload,
  getTaskStatistics,
  autoAssignTask,
  getOverdueTasks
} from '../controllers/task.controller';

const router = Router();

// 所有路由都需要认证
router.use(authenticateToken);

// 任务管理路由
router.post('/', createTask);                          // POST /api/v1/tasks - 创建任务
router.get('/', getTasks);                             // GET /api/v1/tasks - 获取任务列表
router.get('/statistics', getTaskStatistics);         // GET /api/v1/tasks/statistics - 获取任务统计
router.get('/my', getMyTasks);                         // GET /api/v1/tasks/my - 获取我的任务
router.get('/overdue', getOverdueTasks);               // GET /api/v1/tasks/overdue - 获取逾期任务
router.post('/auto-assign', autoAssignTask);           // POST /api/v1/tasks/auto-assign - 自动分配任务
router.get('/workload/:userId', getWorkload);          // GET /api/v1/tasks/workload/:userId - 获取工作负载
router.get('/:id', getTaskById);                       // GET /api/v1/tasks/:id - 获取任务详情
router.put('/:id', updateTask);                        // PUT /api/v1/tasks/:id - 更新任务
router.put('/:id/assign', assignTask);                 // PUT /api/v1/tasks/:id/assign - 分配任务
router.put('/:id/status', updateTaskStatus);           // PUT /api/v1/tasks/:id/status - 更新任务状态
router.put('/:id/complete', completeTask);             // PUT /api/v1/tasks/:id/complete - 完成任务

export { router as taskRoutes };