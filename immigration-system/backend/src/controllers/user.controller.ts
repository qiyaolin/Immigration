import { Response } from 'express';
import { UserService, CreateUserDto, UpdateUserDto, UserFiltersDto } from '../services/user.service';
import { UserRole } from '../models/User';
import { AuthRequest } from '../middlewares/auth';
import { PermissionService } from '../services/permission.service';
import * as Joi from 'joi';

export class UserController {
  private userService = new UserService();

  /**
   * GET /api/v1/users/suggestions - 获取用户建议（用于自动完成）
   */
  async getUserSuggestions(req: AuthRequest, res: Response) {
    try {
      const role = req.query.role as string;
      
      if (!role || !['consultant', 'processor', 'document_processor'].includes(role)) {
        return res.status(400).json({
          success: false,
          error: '需要指定有效的角色参数 (consultant, processor, document_processor)'
        });
      }

      const users = await this.userService.getUsersByRole(role === 'processor' ? 'document_processor' : role as UserRole);
      
      const suggestions = users.map(user => ({
        id: user.id,
        name: user.customerProfile ? 
          `${user.customerProfile.first_name || ''} ${user.customerProfile.last_name || ''}`.trim() || user.email :
          user.email,
        email: user.email
      }));
      
      res.json({
        success: true,
        users: suggestions
      });
    } catch (error: any) {
      console.error('获取用户建议失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '获取用户建议失败'
      });
    }
  }

  async createUser(req: AuthRequest, res: Response) {
    try {
      const schema = Joi.object({
        email: Joi.string().email().required(),
        password: Joi.string().min(8).required(),
        role: Joi.string().valid('customer', 'consultant', 'document_processor', 'manager', 'admin').required(),
        first_name: Joi.string().optional(),
        last_name: Joi.string().optional(),
        phone: Joi.string().optional()
      });

      const { error, value } = schema.validate(req.body);
      if (error) {
        return res.status(400).json({ 
          message: 'Validation error', 
          details: error.details.map(d => d.message) 
        });
      }

      const user = await this.userService.createUser(value as CreateUserDto);
      
      res.status(201).json({
        message: 'User created successfully',
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          status: user.status,
          created_at: user.created_at
        }
      });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const errorCode = (error as { code?: string })?.code;
      if (errorCode === '23505') {
        return res.status(409).json({ message: 'User with this email already exists' });
      }
      res.status(500).json({ message: 'Server error', error: errorMessage });
    }
  }

  async getUserById(req: AuthRequest, res: Response) {
    try {
      const { id } = req.params;
      
      if (!id) {
        return res.status(400).json({ message: 'User ID is required' });
      }

      const user = await this.userService.getUserById(id);
      
      if (!user) {
        return res.status(404).json({ message: 'User not found' });
      }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { password_hash, ...userData } = user;
      res.json({ user: userData });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ message: 'Server error', error: errorMessage });
    }
  }

  async updateUser(req: AuthRequest, res: Response) {
    try {
      const { id } = req.params;
      
      if (!id) {
        return res.status(400).json({ message: 'User ID is required' });
      }

      const schema = Joi.object({
        email: Joi.string().email().optional(),
        role: Joi.string().valid('customer', 'consultant', 'document_processor', 'manager', 'admin').optional(),
        status: Joi.string().valid('active', 'inactive', 'pending').optional()
      });

      const { error, value } = schema.validate(req.body);
      if (error) {
        return res.status(400).json({ 
          message: 'Validation error', 
          details: error.details.map(d => d.message) 
        });
      }

      const user = await this.userService.updateUser(id, value as UpdateUserDto);
      
      if (!user) {
        return res.status(404).json({ message: 'User not found' });
      }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { password_hash, ...userData } = user;
      res.json({
        message: 'User updated successfully',
        user: userData
      });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const errorCode = (error as { code?: string })?.code;
      if (errorCode === '23505') {
        return res.status(409).json({ message: 'Email already exists' });
      }
      res.status(500).json({ message: 'Server error', error: errorMessage });
    }
  }

  async deleteUser(req: AuthRequest, res: Response) {
    try {
      const { id } = req.params;
      
      if (!id) {
        return res.status(400).json({ message: 'User ID is required' });
      }

      const existingUser = await this.userService.getUserById(id);
      if (!existingUser) {
        return res.status(404).json({ message: 'User not found' });
      }

      await this.userService.deleteUser(id);
      
      res.json({ message: 'User deleted successfully' });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ message: 'Server error', error: errorMessage });
    }
  }

  async getUsers(req: AuthRequest, res: Response) {
    try {
      const schema = Joi.object({
        role: Joi.string().valid('customer', 'consultant', 'document_processor', 'manager', 'admin').optional(),
        status: Joi.string().valid('active', 'inactive', 'pending').optional(),
        email: Joi.string().optional(),
        page: Joi.number().integer().min(1).default(1),
        limit: Joi.number().integer().min(1).max(100).default(20)
      });

      const { error, value } = schema.validate(req.query);
      if (error) {
        return res.status(400).json({ 
          message: 'Validation error', 
          details: error.details.map(d => d.message) 
        });
      }

      const { page, limit, ...filters } = value;
      const users = await this.userService.getUsers(filters as UserFiltersDto);
      
      const startIndex = (page - 1) * limit;
      const endIndex = startIndex + limit;
      const paginatedUsers = users.slice(startIndex, endIndex);
      
      const usersWithoutPassword = paginatedUsers.map(user => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { password_hash, ...userData } = user;
        return userData;
      });

      res.json({
        users: usersWithoutPassword,
        pagination: {
          page,
          limit,
          total: users.length,
          totalPages: Math.ceil(users.length / limit)
        }
      });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ message: 'Server error', error: errorMessage });
    }
  }

  async getCurrentUser(req: AuthRequest, res: Response) {
    try {
      if (!req.user?.id) {
        return res.status(401).json({ message: 'User not authenticated' });
      }

      const user = await this.userService.getUserById(req.user.id);
      
      if (!user) {
        return res.status(404).json({ message: 'User not found' });
      }

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { password_hash, ...userData } = user;
      res.json({ user: userData });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ message: 'Server error', error: errorMessage });
    }
  }

  async getUserPermissions(req: AuthRequest, res: Response) {
    try {
      if (!req.user?.role) {
        return res.status(401).json({ message: 'User not authenticated' });
      }

      const permissions = PermissionService.getUserPermissions(req.user.role);
      const report = PermissionService.generatePermissionReport(req.user.role);
      
      res.json({
        permissions,
        report,
        accessibleResources: PermissionService.getAccessibleResources(req.user.role)
      });
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ message: 'Server error', error: errorMessage });
    }
  }

  async checkPermission(req: AuthRequest, res: Response) {
    try {
      if (!req.user?.role) {
        return res.status(401).json({ message: 'User not authenticated' });
      }

      const { permission } = req.params;
      if (!permission) {
        return res.status(400).json({ message: 'Permission parameter is required' });
      }

      const result = PermissionService.checkPermission(req.user.role, permission);
      res.json(result);
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ message: 'Server error', error: errorMessage });
    }
  }
}