import { Response } from 'express';
import { DataSource } from 'typeorm';
import { AuthRequest } from '../middlewares/auth';
import { FormWorkflowService } from '../services/formWorkflow.service';
import { logger } from '../config/logging';

export class FormWorkflowController {
  private formWorkflowService: FormWorkflowService;

  constructor(dataSource: DataSource) {
    this.formWorkflowService = new FormWorkflowService(dataSource);
  }

  /**
   * 触发工作流转换
   */
  async triggerTransition(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { formId } = req.params;
      const { trigger, metadata } = req.body;
      const triggeredBy = req.user?.id;

      if (!triggeredBy) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      if (!trigger) {
        res.status(400).json({ error: 'Trigger is required' });
        return;
      }

      const result = await this.formWorkflowService.triggerWorkflow(
        formId,
        trigger,
        triggeredBy,
        metadata
      );

      if (result.success) {
        res.status(200).json({
          success: true,
          message: 'Workflow transition completed',
          newStatus: result.newStatus,
          executedActions: result.actions
        });
      } else {
        res.status(400).json({
          success: false,
          message: 'Workflow transition failed - no matching transition or conditions not met'
        });
      }

    } catch (error) {
      logger.error('Error in workflow transition endpoint', { error, formId: req.params.formId });
      res.status(500).json({ 
        error: 'Internal server error during workflow transition',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * 获取可用的工作流转换
   */
  async getAvailableTransitions(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { formId } = req.params;

      const transitions = await this.formWorkflowService.getAvailableTransitions(formId);

      res.status(200).json({
        formId,
        availableTransitions: transitions.map(t => ({
          from: t.from,
          to: t.to,
          triggers: t.triggers,
          actions: t.actions
        }))
      });

    } catch (error) {
      logger.error('Error getting available transitions', { error, formId: req.params.formId });
      res.status(500).json({ 
        error: 'Internal server error getting available transitions',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * 获取工作流历史
   */
  async getWorkflowHistory(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { formId } = req.params;

      const history = await this.formWorkflowService.getWorkflowHistory(formId);

      res.status(200).json({
        formId,
        workflowHistory: history
      });

    } catch (error) {
      logger.error('Error getting workflow history', { error, formId: req.params.formId });
      res.status(500).json({ 
        error: 'Internal server error getting workflow history',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * 检查工作流状态
   */
  async checkWorkflowStatus(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { formId } = req.params;

      const status = await this.formWorkflowService.checkWorkflowStatus(formId);

      res.status(200).json({
        formId,
        workflow: status
      });

    } catch (error) {
      logger.error('Error checking workflow status', { error, formId: req.params.formId });
      res.status(500).json({ 
        error: 'Internal server error checking workflow status',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * 强制状态转换（管理员功能）
   */
  async forceTransition(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { formId } = req.params;
      const { newStatus, reason } = req.body as { newStatus: string; reason: string };
      const triggeredBy = req.user?.id;

      if (!triggeredBy) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      // 检查管理员权限
      if (req.user?.role !== 'admin' && req.user?.role !== 'manager') {
        res.status(403).json({ error: 'Admin or manager role required for force transitions' });
        return;
      }

      if (!newStatus) {
        res.status(400).json({ error: 'New status is required' });
        return;
      }

      if (!reason) {
        res.status(400).json({ error: 'Reason is required for force transitions' });
        return;
      }

      const form = await this.formWorkflowService.forceStatusTransition(
        formId,
        newStatus as any,
        triggeredBy,
        reason
      );

      res.status(200).json({
        success: true,
        message: 'Force transition completed',
        form: {
          id: form.id,
          status: form.status,
          version: form.version
        }
      });

    } catch (error) {
      logger.error('Error in force transition endpoint', { error, formId: req.params.formId });
      res.status(500).json({ 
        error: 'Internal server error during force transition',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * 获取工作流定义
   */
  async getWorkflowDefinition(req: AuthRequest, res: Response): Promise<void> {
    try {
      const definition = this.formWorkflowService.getWorkflowDefinition();
      const diagram = this.formWorkflowService.getWorkflowDiagram();

      res.status(200).json({
        definition,
        diagram
      });

    } catch (error) {
      logger.error('Error getting workflow definition', { error });
      res.status(500).json({ 
        error: 'Internal server error getting workflow definition',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
}

// FormWorkflowController instances should be created with DataSource parameter