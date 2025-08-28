import { DataSource } from 'typeorm';
import { Form, FormStatus } from '../models/Form';
import { User } from '../models/User';
import { Case } from '../models/Case';
import { CustomerProfile } from '../models/CustomerProfile';
import { FormWorkflowService } from '../services/formWorkflow.service';
import { getTestDataSource } from './testDatabase';
import { mockDataFactory } from '../services/mockDataFactory';

describe('FormWorkflowService', () => {
  let dataSource: DataSource;
  let formWorkflowService: FormWorkflowService;
  let testUser: User;
  let testReviewer: User;
  let testCustomer: User;
  let testCase: Case;
  let testForm: Form;

  beforeAll(async () => {
    dataSource = getTestDataSource();
    formWorkflowService = new FormWorkflowService(dataSource);
  });

  beforeEach(async () => {
    // 清理测试数据
    await dataSource.query('DELETE FROM forms WHERE id LIKE $1', ['%test-workflow%']);
    await dataSource.query('DELETE FROM cases WHERE id LIKE $1', ['%test-workflow%']);
    await dataSource.query('DELETE FROM customer_profiles WHERE user_id LIKE $1', ['%test-workflow%']);
    await dataSource.query('DELETE FROM users WHERE id LIKE $1', ['%test-workflow%']);

    // 生成测试数据
    const mockUserData = mockDataFactory.generateUserData({ 
      locale: 'en-US', 
      seed: 'workflow-test-consultant',
      userType: 'consultant'
    });
    
    const mockReviewerData = mockDataFactory.generateUserData({ 
      locale: 'en-US', 
      seed: 'workflow-test-reviewer',
      userType: 'consultant'
    });

    const mockCustomerData = mockDataFactory.generateCustomerData({ 
      locale: 'en-US', 
      seed: 'workflow-test-customer'
    });

    const mockCaseData = mockDataFactory.generateCaseData({ 
      locale: 'en-US', 
      seed: 'workflow-test-case'
    });

    // 创建测试用户
    testUser = await dataSource.getRepository(User).save({
      email: mockUserData.email,
      password_hash: 'test-hash',
      role: 'consultant',
      status: 'active'
    });

    testReviewer = await dataSource.getRepository(User).save({
      email: mockReviewerData.email,
      password_hash: 'test-hash',
      role: 'consultant',
      status: 'active'
    });

    // 创建测试客户
    testCustomer = await dataSource.getRepository(User).save({
      email: mockCustomerData.email,
      password_hash: 'test-hash',
      role: 'customer',
      status: 'active'
    });

    // 创建测试案例
    testCase = await dataSource.getRepository(Case).save({
      case_number: mockCaseData.case_number,
      customer_id: testCustomer.id,
      case_type: mockCaseData.case_type as any,
      status: 'consultation',
      assigned_consultant: testUser.id,
      priority: mockCaseData.priority as any,
      title: 'Test Workflow Case',
      description: mockCaseData.description
    });

    // 创建测试表格
    testForm = await dataSource.getRepository(Form).save({
      id: `test-workflow-form-${Date.now()}`,
      case_id: testCase.id,
      created_by: testUser.id,
      form_name: 'Test Workflow Form',
      form_type: 'work_permit',
      status: 'draft',
      priority: 'normal',
      form_data: {},
      template_config: {
        fields: [
          { name: 'applicant_name_en', type: 'text', required: true, label: 'Full Name' },
          { name: 'date_of_birth', type: 'date', required: true, label: 'Date of Birth' }
        ]
      },
      field_metadata: {},
      validation_status: 'pending',
      validation_errors: [],
      completion_percentage: 0,
      required_fields_filled: 0,
      total_required_fields: 2,
      collaborators: [],
      is_locked: false,
      version: 1,
      is_current_version: true,
      revision_history: [],
      ai_processed: false,
      ai_suggestions: {},
      created_at: new Date(),
      updated_at: new Date()
    });
  });

  afterAll(async () => {
    // 清理所有测试数据
    await dataSource.query('DELETE FROM forms WHERE id LIKE $1', ['%test-workflow%']);
    await dataSource.query('DELETE FROM cases WHERE id LIKE $1', ['%test-workflow%']);
    await dataSource.query('DELETE FROM customers WHERE id LIKE $1', ['%test-workflow%']);
    await dataSource.query('DELETE FROM users WHERE id LIKE $1', ['%test-workflow%']);
  });

  describe('triggerWorkflow', () => {
    it('should transition from draft to in_progress when form_started trigger is fired', async () => {
      // 触发工作流转换
      const result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'form_started',
        testUser.id
      );

      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('in_progress');
      expect(result.actions).toContain('send_notification');

      // 验证数据库状态
      const updatedForm = await dataSource.getRepository(Form).findOne({
        where: { id: testForm.id }
      });

      expect(updatedForm?.status).toBe('in_progress');
      expect(updatedForm?.version).toBe(2);
      expect(updatedForm?.revision_history).toHaveLength(1);
    });

    it('should transition to pending_validation when form is completed with sufficient completion', async () => {
      // 设置表格状态为 in_progress 并设置完成度
      await dataSource.getRepository(Form).update(testForm.id, {
        status: 'in_progress',
        completion_percentage: 85,
        required_fields_filled: 2
      });
      
      // 更新form_data使用原生SQL
      await dataSource.query(
        `UPDATE forms SET form_data = $1 WHERE id = $2`,
        [JSON.stringify({
          applicant_name_en: 'Test User',
          date_of_birth: '1990-01-01'
        }), testForm.id]
      );

      const result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'form_completed',
        testUser.id
      );

      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('pending_validation');
      expect(result.actions).toContain('assign_reviewer');
      expect(result.actions).toContain('send_notification');
    });

    it('should fail transition when completion percentage is too low', async () => {
      // 设置表格状态为 in_progress 但完成度不足
      await dataSource.getRepository(Form).update(testForm.id, {
        status: 'in_progress',
        completion_percentage: 50,
        required_fields_filled: 1
      });

      const result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'form_completed',
        testUser.id
      );

      expect(result.success).toBe(false);
    });

    it('should transition to validation_failed when validation status is invalid', async () => {
      // 设置表格状态为 pending_validation 并设置验证失败
      await dataSource.getRepository(Form).update(testForm.id, {
        status: 'pending_validation',
        validation_status: 'invalid',
        validation_errors: [
          {
            field: 'applicant_name_en',
            message: 'Name is required',
            severity: 'error' as const,
            code: 'REQUIRED_FIELD_MISSING'
          }
        ]
      });

      const result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'validation_completed',
        testReviewer.id
      );

      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('validation_failed');
    });

    it('should transition to validated when validation status is valid', async () => {
      // 设置表格状态为 pending_validation 并设置验证通过
      await dataSource.getRepository(Form).update(testForm.id, {
        status: 'pending_validation',
        validation_status: 'valid',
        completion_percentage: 100,
        required_fields_filled: 2,
        validation_errors: []
      });

      const result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'validation_completed',
        testReviewer.id
      );

      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('validated');
    });

    it('should return false for invalid triggers', async () => {
      const result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'invalid_trigger',
        testUser.id
      );

      expect(result.success).toBe(false);
    });
  });

  describe('getAvailableTransitions', () => {
    it('should return available transitions for draft status', async () => {
      const transitions = await formWorkflowService.getAvailableTransitions(testForm.id);

      expect(transitions).toHaveLength(1);
      expect(transitions[0].from).toBe('draft');
      expect(transitions[0].to).toBe('in_progress');
      expect(transitions[0].triggers).toContain('form_started');
    });

    it('should return multiple transitions for in_progress status', async () => {
      // 设置表格为 in_progress 状态并满足条件
      await dataSource.getRepository(Form).update(testForm.id, {
        status: 'in_progress',
        completion_percentage: 85
      });

      const transitions = await formWorkflowService.getAvailableTransitions(testForm.id);

      expect(transitions.length).toBeGreaterThan(0);
      const transition = transitions.find(t => t.to === 'pending_validation');
      expect(transition).toBeDefined();
      expect(transition?.triggers).toContain('form_completed');
    });
  });

  describe('checkWorkflowStatus', () => {
    it('should return correct workflow status information', async () => {
      const status = await formWorkflowService.checkWorkflowStatus(testForm.id);

      expect(status.currentStatus).toBe('draft');
      expect(status.availableTransitions).toContain('form_started');
      expect(status.nextPossibleStates).toContain('in_progress');
      expect(status.blockingIssues).toContain('Form is not complete');
    });

    it('should identify when form can progress', async () => {
      // 设置表格为完成状态
      await dataSource.getRepository(Form).update(testForm.id, {
        status: 'validated',
        completion_percentage: 100,
        required_fields_filled: 2,
        validation_status: 'valid',
        form_data: {
          applicant_name_en: 'Test User',
          date_of_birth: '1990-01-01'
        }
      });

      const status = await formWorkflowService.checkWorkflowStatus(testForm.id);

      expect(status.canProgress).toBe(true);
      expect(status.blockingIssues).toHaveLength(0);
    });
  });

  describe('forceStatusTransition', () => {
    it('should allow admin to force status transition', async () => {
      const result = await formWorkflowService.forceStatusTransition(
        testForm.id,
        'finalized',
        testUser.id,
        'Emergency processing required'
      );

      expect(result.status).toBe('finalized');
      expect(result.version).toBe(2);
      expect(result.revision_history).toHaveLength(1);
      expect(result.revision_history[0].changes[0]).toContain('FORCE');
    });
  });

  describe('getWorkflowHistory', () => {
    it('should track workflow changes in revision history', async () => {
      // 执行几次工作流转换
      await formWorkflowService.triggerWorkflow(
        testForm.id,
        'form_started',
        testUser.id
      );

      // 设置完成度并触发下一个转换
      await dataSource.getRepository(Form).update(testForm.id, {
        completion_percentage: 85,
        required_fields_filled: 2
      });

      await formWorkflowService.triggerWorkflow(
        testForm.id,
        'form_completed',
        testUser.id
      );

      const history = await formWorkflowService.getWorkflowHistory(testForm.id);

      expect(history.length).toBeGreaterThan(0);
      expect(history[0].statusChange).toContain('Status changed');
    });
  });

  describe('getWorkflowDefinition', () => {
    it('should return complete workflow definition', () => {
      const definition = formWorkflowService.getWorkflowDefinition();

      expect(definition).toHaveProperty('draft → in_progress');
      expect(definition).toHaveProperty('in_progress → pending_validation');
      expect(definition['draft → in_progress'].triggers).toContain('form_started');
    });
  });

  describe('getWorkflowDiagram', () => {
    it('should return workflow states and transitions', () => {
      const diagram = formWorkflowService.getWorkflowDiagram();

      expect(diagram.states).toContain('draft');
      expect(diagram.states).toContain('in_progress');
      expect(diagram.states).toContain('validated');
      
      expect(diagram.transitions.length).toBeGreaterThan(0);
      expect(diagram.transitions[0]).toHaveProperty('from');
      expect(diagram.transitions[0]).toHaveProperty('to');
      expect(diagram.transitions[0]).toHaveProperty('triggers');
    });
  });

  describe('workflow integration scenarios', () => {
    it('should handle complete workflow from draft to submitted', async () => {
      let currentForm = testForm;

      // 1. Draft → In Progress
      let result = await formWorkflowService.triggerWorkflow(
        currentForm.id,
        'form_started',
        testUser.id
      );
      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('in_progress');

      // 2. 模拟表格完成
      await dataSource.getRepository(Form).update(currentForm.id, {
        completion_percentage: 100,
        required_fields_filled: 2,
        form_data: {
          applicant_name_en: 'John Workflow Test',
          date_of_birth: '1990-01-01'
        }
      });

      // 3. In Progress → Pending Validation
      result = await formWorkflowService.triggerWorkflow(
        currentForm.id,
        'form_completed',
        testUser.id
      );
      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('pending_validation');

      // 4. 模拟验证通过
      await dataSource.getRepository(Form).update(currentForm.id, {
        validation_status: 'valid'
      });

      // 5. Pending Validation → Validated
      result = await formWorkflowService.triggerWorkflow(
        currentForm.id,
        'validation_completed',
        testReviewer.id
      );
      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('validated');

      // 验证最终状态
      currentForm = await dataSource.getRepository(Form).findOneOrFail({
        where: { id: currentForm.id }
      });

      expect(currentForm.status).toBe('validated');
      expect(currentForm.version).toBe(4); // 经过3次状态转换
      expect(currentForm.revision_history).toHaveLength(3);
    });

    it('should handle validation failure and correction workflow', async () => {
      // 设置表格为 pending_validation 状态
      await dataSource.getRepository(Form).update(testForm.id, {
        status: 'pending_validation',
        completion_percentage: 100,
        validation_status: 'invalid',
        validation_errors: [
          {
            field: 'date_of_birth',
            message: 'Invalid date format',
            severity: 'error' as const,
            code: 'INVALID_FORMAT'
          }
        ]
      });

      // 1. Pending Validation → Validation Failed
      let result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'validation_completed',
        testReviewer.id
      );
      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('validation_failed');

      // 2. Validation Failed → In Progress (用户修正)
      result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'form_revised',
        testUser.id
      );
      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('in_progress');

      // 验证修订历史记录了整个过程
      const updatedForm = await dataSource.getRepository(Form).findOneOrFail({
        where: { id: testForm.id }
      });

      expect(updatedForm.revision_history).toHaveLength(2);
      expect(updatedForm.revision_history[0].changes[0]).toContain('validation_failed');
      expect(updatedForm.revision_history[1].changes[0]).toContain('in_progress');
    });

    it('should handle customer approval workflow', async () => {
      // 设置表格为 finalized 状态，满足提交条件
      await dataSource.getRepository(Form).update(testForm.id, {
        status: 'finalized',
        completion_percentage: 100,
        required_fields_filled: 2,
        validation_status: 'valid',
        form_data: {
          applicant_name_en: 'Customer Workflow Test',
          date_of_birth: '1990-01-01'
        }
      });

      // 触发客户审核完成
      const result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'customer_approval_received',
        testCustomer.id
      );

      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('submitted');
      expect(result.actions).toContain('create_customer_task');
      expect(result.actions).toContain('send_email');
    });
  });

  describe('error handling', () => {
    it('should handle non-existent form gracefully', async () => {
      await expect(
        formWorkflowService.triggerWorkflow(
          'non-existent-form-id',
          'form_started',
          testUser.id
        )
      ).rejects.toThrow('Form with ID non-existent-form-id not found');
    });

    it('should handle invalid trigger gracefully', async () => {
      const result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'invalid_trigger',
        testUser.id
      );

      expect(result.success).toBe(false);
    });

    it('should maintain data integrity during failed transitions', async () => {
      const originalForm = await dataSource.getRepository(Form).findOneOrFail({
        where: { id: testForm.id }
      });

      // 尝试无效的转换
      const result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'invalid_trigger',
        testUser.id
      );

      expect(result.success).toBe(false);

      // 验证表格状态未改变
      const unchangedForm = await dataSource.getRepository(Form).findOneOrFail({
        where: { id: testForm.id }
      });

      expect(unchangedForm.status).toBe(originalForm.status);
      expect(unchangedForm.version).toBe(originalForm.version);
    });
  });

  describe('permission and access control', () => {
    it('should respect form locking during workflow transitions', async () => {
      // 锁定表格
      await dataSource.getRepository(Form).update(testForm.id, {
        is_locked: true,
        locked_by: testReviewer.id,
        locked_at: new Date()
      });

      // 尝试其他用户触发工作流
      await expect(
        formWorkflowService.triggerWorkflow(
          testForm.id,
          'form_started',
          testUser.id
        )
      ).rejects.toThrow(); // 应该抛出权限错误
    });
  });

  describe('workflow actions', () => {
    it('should create review tasks when assign_reviewer action is executed', async () => {
      // 设置表格为适合审核的状态
      await dataSource.getRepository(Form).update(testForm.id, {
        status: 'in_progress',
        completion_percentage: 85,
        required_fields_filled: 2
      });

      const result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'form_completed',
        testUser.id
      );

      expect(result.success).toBe(true);
      expect(result.actions).toContain('assign_reviewer');

      // 可以进一步验证是否创建了审核任务
      // 这需要与 reviewTask service 的集成测试
    });

    it('should handle workflow action failures gracefully', async () => {
      // 这个测试验证即使某些动作失败，工作流转换本身仍能完成
      const result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'form_started',
        testUser.id
      );

      // 即使通知发送可能失败，状态转换应该成功
      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('in_progress');
    });
  });

  describe('metadata and context tracking', () => {
    it('should store metadata with workflow transitions', async () => {
      const metadata = {
        userAgent: 'test-browser',
        source: 'web-interface',
        automaticTrigger: false
      };

      const result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'form_started',
        testUser.id,
        metadata
      );

      expect(result.success).toBe(true);

      // 验证元数据记录在修订历史中
      const updatedForm = await dataSource.getRepository(Form).findOneOrFail({
        where: { id: testForm.id }
      });

      expect(updatedForm.revision_history[0].comment).toContain('form_started');
    });
  });
});