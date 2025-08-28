import { Request, Response } from 'express';
import { CustomerService, CreateCustomerProfileDto, UpdateCustomerProfileDto, CustomerSearchFilters } from '../services/customer.service';
import { AuthRequest } from '../middlewares/auth';
import { AppDataSource } from '../config/database';

export class CustomerController {
  private customerService: CustomerService;

  constructor() {
    this.customerService = new CustomerService(AppDataSource.dataSource);
  }

  /**
   * GET /api/v1/customers/suggestions - 获取客户建议（用于自动完成）
   */
  async getCustomerSuggestions(req: Request, res: Response) {
    try {
      const query = req.query.q as string;
      
      if (!query || query.trim().length < 2) {
        return res.json({
          success: true,
          customers: []
        });
      }

      const customers = await this.customerService.searchCustomerSuggestions(query);
      
      res.json({
        success: true,
        customers: customers
      });
    } catch (error: any) {
      console.error('获取客户建议失败:', error);
      res.status(500).json({
        success: false,
        error: error.message || '获取客户建议失败'
      });
    }
  }

  async createProfile(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ message: 'Authentication required' });
      }

      const profileData: CreateCustomerProfileDto = {
        user_id: userId,
        ...req.body
      };

      const profile = await this.customerService.createCustomerProfile(profileData);
      
      res.status(201).json({
        success: true,
        data: profile,
        message: 'Customer profile created successfully'
      });
    } catch (error: any) {
      if (error.message === 'User not found') {
        return res.status(404).json({ message: error.message });
      }
      if (error.message === 'Customer profile already exists for this user') {
        return res.status(409).json({ message: error.message });
      }
      res.status(500).json({ message: 'Server error creating customer profile' });
    }
  }

  async getProfile(req: AuthRequest, res: Response) {
    try {
      const userId = req.params.userId || req.user?.id;
      if (!userId) {
        return res.status(400).json({ message: 'User ID required' });
      }

      const profile = await this.customerService.getCustomerProfile(userId);
      if (!profile) {
        return res.status(404).json({ message: 'Customer profile not found' });
      }

      res.json({
        success: true,
        data: profile
      });
    } catch (error) {
      res.status(500).json({ message: 'Server error retrieving customer profile' });
    }
  }

  async updateProfile(req: AuthRequest, res: Response) {
    try {
      const userId = req.params.userId || req.user?.id;
      if (!userId) {
        return res.status(400).json({ message: 'User ID required' });
      }

      const updateData: UpdateCustomerProfileDto = req.body;
      const profile = await this.customerService.updateCustomerProfile(userId, updateData);

      res.json({
        success: true,
        data: profile,
        message: 'Customer profile updated successfully'
      });
    } catch (error: any) {
      if (error.message === 'Customer profile not found') {
        return res.status(404).json({ message: error.message });
      }
      res.status(500).json({ message: 'Server error updating customer profile' });
    }
  }

  async searchCustomers(req: Request, res: Response) {
    try {
      const filters: CustomerSearchFilters = {
        search: req.query.search as string,
        preferred_language: req.query.preferred_language as string,
        source_channel: req.query.source_channel as string,
        page: parseInt(req.query.page as string) || 1,
        limit: parseInt(req.query.limit as string) || 20
      };

      const result = await this.customerService.searchCustomers(filters);

      res.json({
        success: true,
        data: result
      });
    } catch (error) {
      res.status(500).json({ message: 'Server error searching customers' });
    }
  }

  async deleteProfile(req: AuthRequest, res: Response) {
    try {
      const userId = req.params.userId;
      if (!userId) {
        return res.status(400).json({ message: 'User ID required' });
      }

      await this.customerService.deleteCustomerProfile(userId);

      res.json({
        success: true,
        message: 'Customer profile deleted successfully'
      });
    } catch (error: any) {
      if (error.message === 'Customer profile not found') {
        return res.status(404).json({ message: error.message });
      }
      res.status(500).json({ message: 'Server error deleting customer profile' });
    }
  }

  async getStatistics(req: Request, res: Response) {
    try {
      const stats = await this.customerService.getCustomerStatistics();

      res.json({
        success: true,
        data: stats
      });
    } catch (error) {
      res.status(500).json({ message: 'Server error retrieving customer statistics' });
    }
  }
}