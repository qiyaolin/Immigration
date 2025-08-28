import { DataSource } from 'typeorm';
import { Form, FormStatus } from '../models/Form';
import { User } from '../models/User';
import { Case } from '../models/Case';
import { FormWorkflowService } from '../services/formWorkflow.service';
import { testDb } from './testDatabase';
import { mockDataFactory } from '../services/mockDataFactory';

describe('FormWorkflowService - State Transitions', () => {
  let dataSource: DataSource;
  let formWorkflowService: FormWorkflowService;
  let testUser: User;
  let testReviewer: User;
  let testCustomer: User;
  let testCase: Case;
  let testForm: Form;

  beforeAll(async () => {
    await testDb.initialize();
    await testDb.setupSchema();
    dataSource = testDb.getDataSource()!;
    formWorkflowService = new FormWorkflowService(dataSource);
  });

  beforeEach(async () => {
    // 清理测试数据
    await dataSource.query('DELETE FROM forms WHERE case_id::text LIKE $1', ['%test-workflow%']);
    await dataSource.query('DELETE FROM cases WHERE id::text LIKE $1', ['%test-workflow%']);
    await dataSource.query('DELETE FROM users WHERE email LIKE $1', ['%workflow-test%']);

    // 生成测试数据 - 使用时间戳确保唯一性
    const timestamp = Date.now();
    const mockUserData = mockDataFactory.generateUserData({ 
      locale: 'en-US', 
      seed: `workflow-test-consultant-${timestamp}`
    });
    
    const mockReviewerData = mockDataFactory.generateUserData({ 
      locale: 'en-US', 
      seed: `workflow-test-reviewer-${timestamp}`
    });

    const mockCustomerData = mockDataFactory.generateCustomerData({ 
      locale: 'en-US', 
      seed: `workflow-test-customer-${timestamp}`
    });

    const mockCaseData = mockDataFactory.generateCaseData({ 
      locale: 'en-US', 
      seed: `workflow-test-case-${timestamp}`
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

    testCustomer = await dataSource.getRepository(User).save({
      email: mockCustomerData.email,
      password_hash: 'test-hash',
      role: 'customer',
      status: 'active'
    });

    // 创建测试案例
    testCase = await dataSource.getRepository(Case).save({
      case_number: `${mockCaseData.case_number}-${timestamp}`,
      customer_id: testCustomer.id,
      case_type: 'work_permit',
      status: 'consultation',
      assigned_consultant: testUser.id,
      priority: 'normal',
      title: 'Test Workflow Case',
      description: mockCaseData.description
    });

    // 创建测试表格
    testForm = await dataSource.getRepository(Form).save({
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
      ai_suggestions: {}
    });
  });

  afterAll(async () => {
    // 清理所有测试数据
    await dataSource.query('DELETE FROM forms WHERE case_id::text LIKE $1', ['%test-workflow%']);
    await dataSource.query('DELETE FROM cases WHERE id::text LIKE $1', ['%test-workflow%']);
    await dataSource.query('DELETE FROM users WHERE email LIKE $1', ['%workflow-test%']);
    await testDb.cleanup();
  });

  describe('Basic Workflow Transitions', () => {
    it('should transition from draft to in_progress when form_started trigger is fired', async () => {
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
      await dataSource.getRepository(Form).update(testForm.id, {
        status: 'pending_validation',
        validation_status: 'invalid'
      });

      // 更新validation_errors使用原生SQL
      await dataSource.query(
        `UPDATE forms SET validation_errors = $1 WHERE id = $2`,
        [JSON.stringify([
          {
            field: 'applicant_name_en',
            message: 'Name is required',
            severity: 'error',
            code: 'REQUIRED_FIELD_MISSING'
          }
        ]), testForm.id]
      );

      const result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'validation_completed',
        testReviewer.id
      );

      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('validation_failed');
    });

    it('should transition to validated when validation status is valid', async () => {
      // 确保表格状态正确设置
      await dataSource.query(`
        UPDATE forms 
        SET status = $1, validation_status = $2, completion_percentage = $3, 
            required_fields_filled = $4, validation_errors = $5 
        WHERE id = $6`,
        ['pending_validation', 'valid', 100, 2, JSON.stringify([]), testForm.id]
      );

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

    it('should return transitions for in_progress status when conditions are met', async () => {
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
      await dataSource.getRepository(Form).update(testForm.id, {
        status: 'validated',
        completion_percentage: 100,
        required_fields_filled: 2,
        validation_status: 'valid'
      });

      const status = await formWorkflowService.checkWorkflowStatus(testForm.id);

      expect(status.canProgress).toBe(true);
      expect(status.blockingIssues).toHaveLength(0);
    });
  });

  describe('forceStatusTransition', () => {
    it('should allow force status transition with reason', async () => {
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

  describe('error handling', () => {
    it('should handle non-existent form gracefully', async () => {
      await expect(
        formWorkflowService.triggerWorkflow(
          '00000000-0000-0000-0000-000000000000',
          'form_started',
          testUser.id
        )
      ).rejects.toThrow('Form with ID 00000000-0000-0000-0000-000000000000 not found');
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

  describe('workflow completion sequence', () => {
    it('should handle complete workflow sequence: draft → in_progress → pending_validation → validated', async () => {
      // 1. Draft → In Progress
      let result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'form_started',
        testUser.id
      );
      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('in_progress');

      // 2. 设置表格完成度满足条件
      await dataSource.getRepository(Form).update(testForm.id, {
        completion_percentage: 100,
        required_fields_filled: 2
      });

      // 3. In Progress → Pending Validation
      result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'form_completed',
        testUser.id
      );
      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('pending_validation');

      // 4. 设置验证通过
      await dataSource.query(`
        UPDATE forms 
        SET validation_status = $1, validation_errors = $2 
        WHERE id = $3`,
        ['valid', JSON.stringify([]), testForm.id]
      );

      // 5. Pending Validation → Validated
      result = await formWorkflowService.triggerWorkflow(
        testForm.id,
        'validation_completed',
        testReviewer.id
      );
      expect(result.success).toBe(true);
      expect(result.newStatus).toBe('validated');

      // 验证最终状态
      const finalForm = await dataSource.getRepository(Form).findOneOrFail({
        where: { id: testForm.id }
      });

      expect(finalForm.status).toBe('validated');
      expect(finalForm.version).toBe(4); // 经过3次状态转换
      expect(finalForm.revision_history).toHaveLength(3);
    });

    it('should handle validation failure and correction workflow', async () => {
      // 设置表格为 pending_validation 状态
      await dataSource.getRepository(Form).update(testForm.id, {
        status: 'pending_validation',
        completion_percentage: 100,
        validation_status: 'invalid'
      });

      // 更新validation_errors
      await dataSource.query(
        `UPDATE forms SET validation_errors = $1 WHERE id = $2`,
        [JSON.stringify([{
          field: 'date_of_birth',
          message: 'Invalid date format',
          severity: 'error',
          code: 'INVALID_FORMAT'
        }]), testForm.id]
      );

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

      // 验证修订历史记录
      const updatedForm = await dataSource.getRepository(Form).findOneOrFail({
        where: { id: testForm.id }
      });

      expect(updatedForm.revision_history).toHaveLength(2);
    });
  });
});