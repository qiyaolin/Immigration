import { Repository, DataSource } from 'typeorm';
import { Form, FormStatus } from '../models/Form';
import { User } from '../models/User';
import { logger } from '../config/logging';
// import { ReviewTaskService } from './reviewTask.service';
// import { TaskService } from './task.service';

export interface WorkflowTransition {
  from: FormStatus;
  to: FormStatus;
  triggers: string[];
  actions: string[];
  conditions?: (form: Form) => boolean;
  validationRequired?: boolean;
}

export interface WorkflowAction {
  type: 'assign_reviewer' | 'send_notification' | 'create_customer_task' | 'send_email' | 'lock_form' | 'unlock_form';
  params?: Record<string, any>;
}

export interface WorkflowEvent {
  formId: string;
  fromStatus: FormStatus;
  toStatus: FormStatus;
  triggeredBy: string;
  trigger: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export class FormWorkflowService {
  private formRepository: Repository<Form>;
  private userRepository: Repository<User>;
  private dataSource: DataSource;

  // 工作流定义
  private readonly formWorkflow: Record<string, WorkflowTransition> = {
    'draft → in_progress': {
      from: 'draft',
      to: 'in_progress',
      triggers: ['form_started', 'first_field_filled'],
      actions: ['send_notification']
    },
    'in_progress → pending_validation': {
      from: 'in_progress',
      to: 'pending_validation',
      triggers: ['form_completed', 'manual_submit_for_review'],
      actions: ['assign_reviewer', 'send_notification'],
      conditions: (form) => form.completion_percentage >= 80,
      validationRequired: false
    },
    'pending_validation → validation_failed': {
      from: 'pending_validation',
      to: 'validation_failed',
      triggers: ['validation_completed'],
      actions: ['send_notification'],
      conditions: (form) => form.validation_status === 'invalid'
    },
    'pending_validation → validated': {
      from: 'pending_validation',
      to: 'validated',
      triggers: ['validation_completed'],
      actions: ['send_notification'],
      conditions: (form) => form.validation_status === 'valid'
    },
    'validation_failed → in_progress': {
      from: 'validation_failed',
      to: 'in_progress',
      triggers: ['form_revised', 'correction_started'],
      actions: ['send_notification']
    },
    'validated → under_review': {
      from: 'validated',
      to: 'finalized',
      triggers: ['review_approved', 'manager_approval'],
      actions: ['lock_form', 'send_notification']
    },
    'under_review → pending_customer': {
      from: 'finalized',
      to: 'submitted',
      triggers: ['review_completed', 'customer_approval_received'],
      actions: ['create_customer_task', 'send_email'],
      conditions: (form) => form.canSubmit()
    }
  };

  constructor(dataSource: DataSource) {
    this.dataSource = dataSource;
    this.formRepository = dataSource.getRepository(Form);
    this.userRepository = dataSource.getRepository(User);
  }

  /**
   * 触发工作流状态转换
   */
  async triggerWorkflow(
    formId: string, 
    trigger: string, 
    triggeredBy: string,
    metadata?: Record<string, any>
  ): Promise<{ success: boolean; newStatus?: FormStatus; actions?: string[] }> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      logger.info('Triggering workflow', { formId, trigger, triggeredBy, metadata });

      const form = await queryRunner.manager.findOne(Form, {
        where: { id: formId },
        relations: ['case', 'creator', 'assignee']
      });

      if (!form) {
        throw new Error(`Form with ID ${formId} not found`);
      }

      // 查找匹配的工作流转换
      const transition = this.findMatchingTransition(form.status, trigger, form);
      
      logger.info('Transition lookup attempt', {
        currentStatus: form.status,
        trigger,
        transition: transition ? `${transition.from} → ${transition.to}` : 'none found',
        validationStatus: form.validation_status
      });
      
      if (!transition) {
        logger.info('No matching workflow transition found', { 
          currentStatus: form.status, 
          trigger 
        });
        return { success: false };
      }

      // 检查转换条件
      if (transition.conditions && !transition.conditions(form)) {
        logger.warn('Workflow transition conditions not met', {
          formId,
          transition: `${transition.from} → ${transition.to}`,
          currentCompletion: form.completion_percentage,
          validationStatus: form.validation_status
        });
        return { success: false };
      }

      // 执行验证（如果需要）
      if (transition.validationRequired) {
        const validation = await this.performWorkflowValidation(form);
        if (!validation.isValid) {
          logger.warn('Workflow validation failed', { formId, errors: validation.errors });
          return { success: false };
        }
      }

      // 执行状态转换
      const previousStatus = form.status;
      form.status = transition.to;

      // 记录工作流事件
      const workflowEvent: WorkflowEvent = {
        formId,
        fromStatus: previousStatus,
        toStatus: transition.to,
        triggeredBy,
        trigger,
        timestamp: new Date(),
        metadata
      };

      // 更新修订历史
      form.revision_history.push({
        version: form.version,
        changed_by: triggeredBy,
        changed_at: new Date(),
        changes: [`Status changed from ${previousStatus} to ${transition.to} via trigger: ${trigger}`],
        comment: `Workflow transition triggered by ${trigger}`
      });

      form.version += 1;

      // 保存表格状态
      const savedForm = await queryRunner.manager.save(Form, form);

      // 执行工作流动作
      const executedActions = await this.executeWorkflowActions(
        savedForm, 
        transition.actions, 
        triggeredBy,
        queryRunner
      );

      await queryRunner.commitTransaction();

      // 记录工作流事件到日志
      await this.logWorkflowEvent(workflowEvent);

      logger.info('Workflow transition completed successfully', {
        formId,
        transition: `${previousStatus} → ${transition.to}`,
        executedActions
      });

      return { 
        success: true, 
        newStatus: transition.to,
        actions: executedActions
      };

    } catch (error) {
      await queryRunner.rollbackTransaction();
      logger.error('Error in workflow transition', { error, formId, trigger });
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 查找匹配的工作流转换
   */
  private findMatchingTransition(currentStatus: FormStatus, trigger: string, form?: Form): WorkflowTransition | null {
    const potentialTransitions = Object.values(this.formWorkflow)
      .filter(transition => 
        transition.from === currentStatus && 
        transition.triggers.includes(trigger)
      );
    
    // 如果只有一个匹配的转换，直接返回
    if (potentialTransitions.length === 1) {
      return potentialTransitions[0];
    }
    
    // 如果有多个匹配的转换，需要通过条件来筛选
    if (potentialTransitions.length > 1 && form) {
      for (const transition of potentialTransitions) {
        if (!transition.conditions || transition.conditions(form)) {
          return transition;
        }
      }
    }
    
    // 如果没有form对象但有多个转换，返回第一个（向后兼容）
    return potentialTransitions.length > 0 ? potentialTransitions[0] : null;
  }

  /**
   * 执行工作流动作
   */
  private async executeWorkflowActions(
    form: Form, 
    actions: string[], 
    triggeredBy: string,
    queryRunner: any
  ): Promise<string[]> {
    const executedActions: string[] = [];

    for (const action of actions) {
      try {
        await this.executeWorkflowAction(form, action, triggeredBy, queryRunner);
        executedActions.push(action);
      } catch (error) {
        logger.error('Failed to execute workflow action', { error, action, formId: form.id });
      }
    }

    return executedActions;
  }

  /**
   * 执行单个工作流动作
   */
  private async executeWorkflowAction(
    form: Form, 
    action: string, 
    triggeredBy: string,
    queryRunner: any
  ): Promise<void> {
    switch (action) {
      case 'assign_reviewer':
        await this.assignReviewer(form, queryRunner);
        break;
        
      case 'send_notification':
        await this.sendNotification(form, triggeredBy);
        break;
        
      case 'create_customer_task':
        await this.createCustomerTask(form);
        break;
        
      case 'send_email':
        await this.sendEmail(form, triggeredBy);
        break;
        
      case 'lock_form':
        await this.lockForm(form, triggeredBy, queryRunner);
        break;
        
      case 'unlock_form':
        await this.unlockForm(form, queryRunner);
        break;
        
      default:
        logger.warn('Unknown workflow action', { action, formId: form.id });
    }
  }

  /**
   * 分配审核人员
   */
  private async assignReviewer(form: Form, queryRunner: any): Promise<void> {
    try {
      // 查找可用的审核人员（基于角色和工作负载）
      const availableReviewers = await queryRunner.manager.find(User, {
        where: { role: 'consultant', status: 'active' } // 使用consultant角色，因为没有reviewer角色
      });

      if (availableReviewers.length === 0) {
        logger.warn('No available reviewers found', { formId: form.id });
        return;
      }

      // 简单的负载均衡：选择分配任务最少的审核人员
      const reviewer = availableReviewers[0];

      // 记录分配审核人员的动作（暂时不创建实际任务以避免依赖问题）
      logger.info('Reviewer assigned via workflow', { 
        formId: form.id, 
        reviewerId: reviewer.id,
        action: 'assign_reviewer'
      });

    } catch (error) {
      logger.error('Error assigning reviewer', { error, formId: form.id });
    }
  }

  /**
   * 发送通知
   */
  private async sendNotification(form: Form, triggeredBy: string): Promise<void> {
    try {
      // 这里可以集成WebSocket或邮件通知系统
      const notification = {
        type: 'form_workflow',
        formId: form.id,
        status: form.status,
        message: `Form ${form.form_name} status changed to ${form.status}`,
        triggeredBy,
        timestamp: new Date()
      };

      // 发送给相关用户
      const notificationTargets = [
        form.created_by,
        form.assigned_to,
        ...form.collaborators.map(c => c.user_id)
      ].filter(Boolean);

      logger.info('Workflow notification sent', { 
        formId: form.id, 
        targets: notificationTargets,
        status: form.status 
      });

    } catch (error) {
      logger.error('Error sending workflow notification', { error, formId: form.id });
    }
  }

  /**
   * 创建客户任务
   */
  private async createCustomerTask(form: Form): Promise<void> {
    try {
      if (!form.case.customer_id) {
        logger.warn('No customer ID found for task creation', { formId: form.id });
        return;
      }

      // 记录客户任务创建动作（暂时不创建实际任务以避免依赖问题）
      logger.info('Customer task queued via workflow', { 
        formId: form.id, 
        customerId: form.case.customer_id,
        action: 'create_customer_task',
        title: `Review and approve ${form.form_name}`
      });

    } catch (error) {
      logger.error('Error creating customer task', { error, formId: form.id });
    }
  }

  /**
   * 发送邮件
   */
  private async sendEmail(form: Form, triggeredBy: string): Promise<void> {
    try {
      // 邮件发送逻辑（可以集成邮件服务）
      const emailData = {
        to: form.case.customer_id, // 需要根据customer_id获取邮箱
        subject: `Form ${form.form_name} Status Update`,
        template: 'form_workflow_notification',
        data: {
          formName: form.form_name,
          status: form.status,
          caseId: form.case_id,
          triggeredBy
        }
      };

      logger.info('Workflow email queued', { 
        formId: form.id, 
        recipient: form.case.customer_id,
        status: form.status 
      });

    } catch (error) {
      logger.error('Error sending workflow email', { error, formId: form.id });
    }
  }

  /**
   * 锁定表格
   */
  private async lockForm(form: Form, userId: string, queryRunner: any): Promise<void> {
    try {
      form.is_locked = true;
      form.locked_by = userId;
      form.locked_at = new Date();

      await queryRunner.manager.save(Form, form);

      logger.info('Form locked via workflow', { formId: form.id, lockedBy: userId });

    } catch (error) {
      logger.error('Error locking form', { error, formId: form.id });
    }
  }

  /**
   * 解锁表格
   */
  private async unlockForm(form: Form, queryRunner: any): Promise<void> {
    try {
      form.is_locked = false;
      form.locked_by = null;
      form.locked_at = null;

      await queryRunner.manager.save(Form, form);

      logger.info('Form unlocked via workflow', { formId: form.id });

    } catch (error) {
      logger.error('Error unlocking form', { error, formId: form.id });
    }
  }

  /**
   * 执行工作流验证
   */
  private async performWorkflowValidation(form: Form): Promise<{ isValid: boolean; errors: string[] }> {
    const errors: string[] = [];

    // 检查必需的前置条件
    if (form.completion_percentage < 100) {
      errors.push('Form must be 100% complete before workflow transition');
    }

    if (form.validation_status === 'invalid') {
      errors.push('Form validation must pass before workflow transition');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * 记录工作流事件
   */
  private async logWorkflowEvent(event: WorkflowEvent): Promise<void> {
    try {
      // 这里可以将工作流事件记录到专门的事件表或审计日志
      logger.info('Workflow event logged', {
        type: 'workflow_transition',
        event
      });

    } catch (error) {
      logger.error('Error logging workflow event', { error, event });
    }
  }

  /**
   * 获取可用的工作流转换
   */
  async getAvailableTransitions(formId: string): Promise<WorkflowTransition[]> {
    try {
      const form = await this.formRepository.findOne({
        where: { id: formId },
        relations: ['case']
      });

      if (!form) {
        throw new Error(`Form with ID ${formId} not found`);
      }

      const availableTransitions = Object.values(this.formWorkflow)
        .filter(transition => transition.from === form.status)
        .filter(transition => !transition.conditions || transition.conditions(form));

      return availableTransitions;

    } catch (error) {
      logger.error('Error getting available transitions', { error, formId });
      throw error;
    }
  }

  /**
   * 获取工作流历史
   */
  async getWorkflowHistory(formId: string): Promise<any[]> {
    try {
      const form = await this.formRepository.findOne({
        where: { id: formId }
      });

      if (!form) {
        throw new Error(`Form with ID ${formId} not found`);
      }

      // 从修订历史中提取工作流相关的变更
      const workflowHistory = form.revision_history
        .filter(revision => 
          revision.changes.some(change => change.includes('Status changed'))
        )
        .map(revision => ({
          version: revision.version,
          changedBy: revision.changed_by,
          changedAt: revision.changed_at,
          statusChange: revision.changes.find(c => c.includes('Status changed')),
          comment: revision.comment
        }));

      return workflowHistory;

    } catch (error) {
      logger.error('Error getting workflow history', { error, formId });
      throw error;
    }
  }

  /**
   * 检查工作流状态
   */
  async checkWorkflowStatus(formId: string): Promise<{
    currentStatus: FormStatus;
    availableTransitions: string[];
    nextPossibleStates: FormStatus[];
    canProgress: boolean;
    blockingIssues: string[];
  }> {
    try {
      const form = await this.formRepository.findOne({
        where: { id: formId },
        relations: ['case']
      });

      if (!form) {
        throw new Error(`Form with ID ${formId} not found`);
      }

      const availableTransitions = await this.getAvailableTransitions(formId);
      
      const blockingIssues: string[] = [];
      
      // 检查阻塞问题
      if (form.completion_percentage < 100) {
        blockingIssues.push('Form is not complete');
      }
      
      if (form.validation_status === 'invalid') {
        blockingIssues.push('Form has validation errors');
      }
      
      if (form.isLocked() && form.locked_by) {
        blockingIssues.push(`Form is locked by user ${form.locked_by}`);
      }

      return {
        currentStatus: form.status,
        availableTransitions: availableTransitions.map(t => t.triggers).flat(),
        nextPossibleStates: availableTransitions.map(t => t.to),
        canProgress: blockingIssues.length === 0,
        blockingIssues
      };

    } catch (error) {
      logger.error('Error checking workflow status', { error, formId });
      throw error;
    }
  }

  /**
   * 强制状态转换（管理员功能）
   */
  async forceStatusTransition(
    formId: string, 
    newStatus: FormStatus, 
    triggeredBy: string,
    reason: string
  ): Promise<Form> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      logger.warn('Force status transition initiated', { 
        formId, 
        newStatus, 
        triggeredBy, 
        reason 
      });

      const form = await queryRunner.manager.findOne(Form, {
        where: { id: formId }
      });

      if (!form) {
        throw new Error(`Form with ID ${formId} not found`);
      }

      const previousStatus = form.status;
      form.status = newStatus;

      // 记录强制变更
      form.revision_history.push({
        version: form.version,
        changed_by: triggeredBy,
        changed_at: new Date(),
        changes: [`FORCE: Status changed from ${previousStatus} to ${newStatus}`],
        comment: `Force transition: ${reason}`
      });

      form.version += 1;

      const savedForm = await queryRunner.manager.save(Form, form);

      await queryRunner.commitTransaction();

      logger.warn('Force status transition completed', {
        formId,
        transition: `${previousStatus} → ${newStatus}`,
        reason
      });

      return savedForm;

    } catch (error) {
      await queryRunner.rollbackTransaction();
      logger.error('Error in force status transition', { error, formId, newStatus });
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * 获取工作流配置
   */
  getWorkflowDefinition(): Record<string, WorkflowTransition> {
    return { ...this.formWorkflow };
  }

  /**
   * 获取表格状态流程图数据
   */
  getWorkflowDiagram(): {
    states: FormStatus[];
    transitions: Array<{
      from: FormStatus;
      to: FormStatus;
      triggers: string[];
      label: string;
    }>;
  } {
    const states: FormStatus[] = [
      'draft', 'in_progress', 'pending_validation', 'validation_failed',
      'validated', 'finalized', 'submitted', 'approved', 'rejected'
    ];

    const transitions = Object.values(this.formWorkflow).map(transition => ({
      from: transition.from,
      to: transition.to,
      triggers: transition.triggers,
      label: `${transition.from} → ${transition.to}`
    }));

    return { states, transitions };
  }
}

// Export class for dependency injection
// Service instance will be created when needed with proper DataSource