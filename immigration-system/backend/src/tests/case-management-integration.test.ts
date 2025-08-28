import { DataSource } from 'typeorm';
import { CaseIntegrationService } from '../services/caseIntegration.service';
import { CaseService } from '../services/case.service';
import { FormService } from '../services/form.service';
import { mockDataFactory } from '../services/mockDataFactory';
import { getTestDataSource } from './testDatabase';
import { Case } from '../models/Case';
import { Task } from '../models/Task';
import { Form } from '../models/Form';
import { Document } from '../models/Document';
import { User } from '../models/User';

describe('Case Management Integration Tests', () => {
  let dataSource: DataSource;
  let caseIntegrationService: CaseIntegrationService;
  let caseService: CaseService;
  let formService: FormService;
  
  // Test context data
  let testCase: Case;
  let testConsultant: User;
  let testProcessor: User;
  let testCustomer: User;

  beforeAll(async () => {
    dataSource = await getTestDataSource();
    
    caseIntegrationService = new CaseIntegrationService();
    caseService = new CaseService();
    formService = new FormService(dataSource);

    // Setup test data
    await setupTestData();
  });

  afterAll(async () => {
    await cleanupTestData();
  });

  beforeEach(async () => {
    // Reset case status for each test
    await dataSource.getRepository(Case).update(testCase.id, {
      status: 'consultation'
    });
  });

  async function setupTestData(): Promise<void> {
    // Generate dynamic test users using the correct methods
    const consultantTestData = mockDataFactory.generateTestUser({
      seed: 'integration-consultant',
      role: 'consultant'
    });
    const processorTestData = mockDataFactory.generateTestUser({
      seed: 'integration-processor', 
      role: 'document_processor'
    });
    const customerTestData = mockDataFactory.generateTestUser({
      seed: 'integration-customer',
      role: 'customer'
    });

    // Create test users
    testConsultant = await dataSource.getRepository(User).save({
      ...consultantTestData.user,
      role: 'consultant',
      status: 'active'
    });
    testProcessor = await dataSource.getRepository(User).save({
      ...processorTestData.user,
      role: 'document_processor', 
      status: 'active'
    });
    testCustomer = await dataSource.getRepository(User).save({
      ...customerTestData.user,
      role: 'customer',
      status: 'active'
    });

    // Generate dynamic test case using the correct method
    const caseTestData = mockDataFactory.generateTestCase({
      seed: 'integration-case',
      customerId: testCustomer.id,
      consultantId: testConsultant.id,
      processorId: testProcessor.id
    });

    testCase = await dataSource.getRepository(Case).save({
      ...caseTestData.case,
      customer_id: testCustomer.id,
      assigned_consultant: testConsultant.id,
      assigned_processor: testProcessor.id
    });
  }

  async function cleanupTestData(): Promise<void> {
    if (dataSource && dataSource.isInitialized) {
      // Clean up in correct order due to foreign key constraints
      await dataSource.query('DELETE FROM case_status_history WHERE case_id = $1', [testCase.id]);
      await dataSource.query('DELETE FROM case_sync_settings WHERE case_id = $1', [testCase.id]);
      await dataSource.query('DELETE FROM form_task_associations WHERE case_id = $1', [testCase.id]);
      await dataSource.query('DELETE FROM case_progress_snapshots WHERE case_id = $1', [testCase.id]);
      await dataSource.getRepository(Task).delete({ case_id: testCase.id });
      await dataSource.getRepository(Form).delete({ case_id: testCase.id });
      await dataSource.getRepository(Document).delete({ case_id: testCase.id });
      await dataSource.getRepository(Case).delete({ id: testCase.id });
      await dataSource.getRepository(User).delete([testConsultant.id, testProcessor.id, testCustomer.id]);
    }
  }

  describe('Table and Case Association', () => {
    it('should successfully associate a form with a case', async () => {
      const association = await caseIntegrationService.associateTableWithCase(
        testCase.id,
        'study_permit',
        'form_preparation',
        testConsultant.id
      );

      expect(association).toBeDefined();
      expect(association.form).toBeDefined();
      expect(association.form.case_id).toBe(testCase.id);
      expect(association.form.form_type).toBe('study_permit');
      expect(association.task).toBeDefined();
      expect(association.task?.case_id).toBe(testCase.id);
      expect(association.association_id).toContain(testCase.id);
    });

    it('should associate form without task when task type not specified', async () => {
      const association = await caseIntegrationService.associateTableWithCase(
        testCase.id,
        'work_permit',
        undefined,
        testConsultant.id
      );

      expect(association.form).toBeDefined();
      expect(association.task).toBeUndefined();
      expect(association.form.case_id).toBe(testCase.id);
    });

    it('should throw error when case does not exist', async () => {
      const nonExistentCaseId = 'non-existent-case-id';
      
      await expect(
        caseIntegrationService.associateTableWithCase(
          nonExistentCaseId,
          'study_permit',
          'form_preparation',
          testConsultant.id
        )
      ).rejects.toThrow(`Case ${nonExistentCaseId} not found`);
    });

    it('should get case table associations', async () => {
      // First create some associations
      await caseIntegrationService.associateTableWithCase(
        testCase.id,
        'study_permit',
        'form_preparation',
        testConsultant.id
      );
      
      await caseIntegrationService.associateTableWithCase(
        testCase.id,
        'work_permit',
        undefined,
        testConsultant.id
      );

      const associations = await caseIntegrationService.getCaseTableAssociations(testCase.id);

      expect(associations).toBeDefined();
      expect(associations.forms).toHaveLength(2);
      expect(associations.total_associations).toBe(2);
      expect(associations.active_associations).toBe(2);
      
      const studyPermitForm = associations.forms.find(f => f.form_type === 'study_permit');
      expect(studyPermitForm).toBeDefined();
      expect(studyPermitForm?.associated_task_id).toBeDefined();
      
      const workPermitForm = associations.forms.find(f => f.form_type === 'work_permit');
      expect(workPermitForm).toBeDefined();
      expect(workPermitForm?.associated_task_id).toBeUndefined();
    });
  });

  describe('Status Synchronization Mechanism', () => {
    it('should calculate correct progress summary', async () => {
      // Create test data
      const taskData1 = mockDataFactory.generateTestTask({
        seed: 'sync-task-1',
        caseId: testCase.id,
        assigneeId: testProcessor.id,
        status: 'completed'
      });
      
      const taskData2 = mockDataFactory.generateTestTask({
        seed: 'sync-task-2',
        caseId: testCase.id,
        assigneeId: testProcessor.id,
        status: 'in_progress'
      });

      await dataSource.getRepository(Task).save([taskData1.task, taskData2.task]);

      // Create test form with 50% completion
      const formData = {
        case_id: testCase.id,
        created_by: testConsultant.id,
        assigned_to: testProcessor.id,
        form_name: 'Test Form - Integration',
        form_type: 'study_permit' as any,
        status: 'in_progress' as any,
        completion_percentage: 50,
        required_fields_filled: 5,
        total_required_fields: 10,
        form_data: mockDataFactory.generateIRCCForm('study_permit', { seed: 'sync-form' })
      };
      
      await dataSource.getRepository(Form).save(formData);

      const progressSummary = await caseIntegrationService.getCaseProgressSummary(testCase.id);

      expect(progressSummary).toBeDefined();
      expect(progressSummary.case_id).toBe(testCase.id);
      expect(progressSummary.tasks_progress.total).toBe(2);
      expect(progressSummary.tasks_progress.completed).toBe(1);
      expect(progressSummary.tasks_progress.completion_rate).toBe(50);
      expect(progressSummary.forms_progress.total).toBe(1);
      expect(progressSummary.overall_progress).toBeGreaterThan(0);
    });

    it('should synchronize case status based on progress', async () => {
      // Create completed tasks and forms
      const completedTasks = Array.from({ length: 3 }, (_, i) => 
        mockDataFactory.generateTestTask({
          seed: `sync-completed-task-${i}`,
          caseId: testCase.id,
          assigneeId: testProcessor.id,
          status: 'completed'
        }).task
      );

      await dataSource.getRepository(Task).save(completedTasks);

      // Create completed forms
      const completedForms = Array.from({ length: 2 }, (_, i) => ({
        case_id: testCase.id,
        created_by: testConsultant.id,
        assigned_to: testProcessor.id,
        form_name: `Completed Form ${i + 1}`,
        form_type: i === 0 ? 'study_permit' : 'work_permit' as any,
        status: 'submitted' as any,
        completion_percentage: 100,
        required_fields_filled: 10,
        total_required_fields: 10,
        form_data: mockDataFactory.generateIRCCForm(i === 0 ? 'study_permit' : 'work_permit', { 
          seed: `sync-completed-form-${i}` 
        })
      }));

      await dataSource.getRepository(Form).save(completedForms);

      // Create approved documents
      const approvedDocuments = Array.from({ length: 2 }, (_, i) => ({
        case_id: testCase.id,
        uploaded_by: testCustomer.id,
        document_type: i === 0 ? 'passport' : 'diploma',
        document_category: 'identity' as any,
        file_name: `approved-doc-${i + 1}.pdf`,
        original_file_name: `approved-doc-${i + 1}.pdf`,
        file_path: `/uploads/test/approved-doc-${i + 1}.pdf`,
        file_size: 1024 * (i + 1),
        mime_type: 'application/pdf',
        file_hash: `hash-${i + 1}-approved`,
        status: 'approved' as any,
        version: 1,
        is_current_version: true
      }));

      await dataSource.getRepository(Document).save(approvedDocuments);

      const syncResult = await caseIntegrationService.synchronizeCaseStatus(testCase.id, testConsultant.id);

      expect(syncResult.synchronized).toBe(true);
      expect(syncResult.oldStatus).toBe('consultation');
      expect(syncResult.newStatus).not.toBe('consultation');
      expect(syncResult.reason).toBe('Status synchronized based on progress');

      // Verify status was actually updated in database
      const updatedCase = await dataSource.getRepository(Case).findOne({
        where: { id: testCase.id }
      });
      expect(updatedCase?.status).toBe(syncResult.newStatus);
    });

    it('should not synchronize when status is already correct', async () => {
      // Set up case in correct status for its progress
      await dataSource.getRepository(Case).update(testCase.id, {
        status: 'consultation'
      });

      const syncResult = await caseIntegrationService.synchronizeCaseStatus(testCase.id, testConsultant.id);

      expect(syncResult.synchronized).toBe(false);
      expect(syncResult.reason).toBe('Status already synchronized');
    });

    it('should enable auto status sync for a case', async () => {
      const enabled = await caseIntegrationService.enableAutoStatusSync(testCase.id);
      
      expect(enabled).toBe(true);

      // Verify sync settings were created
      const syncSettings = await dataSource.query(
        'SELECT * FROM case_sync_settings WHERE case_id = $1',
        [testCase.id]
      );

      expect(syncSettings).toHaveLength(1);
      expect(syncSettings[0].auto_sync_enabled).toBe(true);
      expect(syncSettings[0].sync_interval_minutes).toBe(5);
    });
  });

  describe('Progress Tracking Integration', () => {
    it('should calculate overall progress correctly with weighted components', async () => {
      // Create test data with known completion rates
      // 100% tasks completion (weight: 40%)
      const completedTask = mockDataFactory.generateTestTask({
        seed: 'progress-task',
        caseId: testCase.id,
        assigneeId: testProcessor.id,
        status: 'completed'
      });
      await dataSource.getRepository(Task).save(completedTask.task);

      // 50% forms completion (weight: 35%)
      const formData1 = mockDataFactory.generateFormData({
        seed: 'progress-form-1',
        caseId: testCase.id,
        createdBy: testConsultant.id
      });
      formData1.status = 'submitted';

      const formData2 = mockDataFactory.generateFormData({
        seed: 'progress-form-2', 
        caseId: testCase.id,
        createdBy: testConsultant.id
      });
      formData2.status = 'draft';

      await dataSource.getRepository(Form).save([formData1, formData2]);

      // 0% documents approval (weight: 25%)
      const docData = mockDataFactory.generateDocumentData({
        seed: 'progress-doc',
        caseId: testCase.id,
        uploadedBy: testCustomer.id
      });
      docData.status = 'uploaded';
      
      await dataSource.getRepository(Document).save(docData);

      const progressSummary = await caseIntegrationService.getCaseProgressSummary(testCase.id);

      // Expected: (100 * 0.4) + (50 * 0.35) + (0 * 0.25) = 40 + 17.5 + 0 = 57.5 ≈ 58
      expect(progressSummary.overall_progress).toBeCloseTo(58, 1);
      expect(progressSummary.tasks_progress.completion_rate).toBe(100);
      expect(progressSummary.forms_progress.completion_rate).toBe(50);
      expect(progressSummary.documents_progress.approval_rate).toBe(0);
    });

    it('should track progress changes over time', async () => {
      // Create initial progress snapshot
      const initialProgress = await caseIntegrationService.getCaseProgressSummary(testCase.id);

      // Add a completed task
      const taskData = mockDataFactory.generateTestTask({
        seed: 'progress-tracking-task',
        caseId: testCase.id,
        assigneeId: testProcessor.id,
        status: 'completed'
      });
      await dataSource.getRepository(Task).save(taskData.task);

      // Get updated progress
      const updatedProgress = await caseIntegrationService.getCaseProgressSummary(testCase.id);

      expect(updatedProgress.overall_progress).toBeGreaterThan(initialProgress.overall_progress);
      expect(updatedProgress.tasks_progress.completed).toBeGreaterThan(initialProgress.tasks_progress.completed);
    });

    it('should create progress snapshots', async () => {
      const progressSummary = await caseIntegrationService.getCaseProgressSummary(testCase.id);

      // Create progress snapshot
      await dataSource.query(
        `INSERT INTO case_progress_snapshots 
         (case_id, overall_progress, tasks_progress, forms_progress, documents_progress, status_at_snapshot, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          testCase.id,
          progressSummary.overall_progress,
          JSON.stringify(progressSummary.tasks_progress),
          JSON.stringify(progressSummary.forms_progress),
          JSON.stringify(progressSummary.documents_progress),
          progressSummary.status_sync.current_status,
          testConsultant.id
        ]
      );

      // Verify snapshot was created
      const snapshots = await dataSource.query(
        'SELECT * FROM case_progress_snapshots WHERE case_id = $1',
        [testCase.id]
      );

      expect(snapshots).toHaveLength(1);
      expect(snapshots[0].overall_progress).toBe(progressSummary.overall_progress);
      expect(snapshots[0].status_at_snapshot).toBe(progressSummary.status_sync.current_status);
    });
  });

  describe('Batch Update Operations', () => {
    it('should batch update multiple entity types', async () => {
      // Create test entities
      const task1 = mockDataFactory.generateTestTask({
        seed: 'batch-task-1',
        caseId: testCase.id,
        assigneeId: testProcessor.id,
        status: 'pending'
      });
      
      const task2 = mockDataFactory.generateTestTask({
        seed: 'batch-task-2',
        caseId: testCase.id,
        assigneeId: testProcessor.id,
        status: 'pending'
      });

      const [savedTask1, savedTask2] = await dataSource.getRepository(Task).save([task1.task, task2.task]);

      const formData = mockDataFactory.generateFormData({
        seed: 'batch-form',
        caseId: testCase.id,
        createdBy: testConsultant.id
      });
      formData.status = 'draft';
      
      const savedForm = await dataSource.getRepository(Form).save(formData);

      // Perform batch update
      const batchResult = await caseIntegrationService.batchUpdateCaseEntities(
        testCase.id,
        {
          tasks: [{ ids: [savedTask1.id, savedTask2.id], status: 'completed' }],
          forms: [{ ids: [savedForm.id], status: 'submitted' }],
          case_status: 'document_preparation'
        },
        testConsultant.id
      );

      expect(batchResult.updated_tasks).toBe(2);
      expect(batchResult.updated_forms).toBe(1);
      expect(batchResult.case_status_updated).toBe(true);
      expect(batchResult.final_progress).toBeDefined();
      expect(batchResult.final_progress.tasks_progress.completion_rate).toBe(100);

      // Verify database updates
      const updatedTasks = await dataSource.getRepository(Task).find({
        where: { case_id: testCase.id }
      });
      expect(updatedTasks.every(t => t.status === 'completed')).toBe(true);

      const updatedForm = await dataSource.getRepository(Form).findOne({
        where: { id: savedForm.id }
      });
      expect(updatedForm?.status).toBe('submitted');

      const updatedCase = await dataSource.getRepository(Case).findOne({
        where: { id: testCase.id }
      });
      expect(updatedCase?.status).toBe('document_preparation');
    });
  });

  describe('Cross-Module Integration', () => {
    it('should handle complex case workflow with all entity types', async () => {
      // Phase 1: Initial setup with tasks, forms, and documents
      await Promise.all([
        // Create tasks
        dataSource.getRepository(Task).save([
          mockDataFactory.generateTestTask({
            seed: 'workflow-task-1',
            caseId: testCase.id,
            assigneeId: testProcessor.id,
            status: 'pending'
          }).task,
          mockDataFactory.generateTestTask({
            seed: 'workflow-task-2',
            caseId: testCase.id,
            assigneeId: testProcessor.id,
            status: 'pending'
          }).task
        ]),
        
        // Create forms
        dataSource.getRepository(Form).save([
          {
            ...mockDataFactory.generateFormData({
              seed: 'workflow-form-1',
              caseId: testCase.id,
              createdBy: testConsultant.id
            }),
            status: 'draft' as any,
            completion_percentage: 0
          },
          {
            ...mockDataFactory.generateFormData({
              seed: 'workflow-form-2',
              caseId: testCase.id,
              createdBy: testConsultant.id
            }),
            status: 'draft' as any,
            completion_percentage: 0
          }
        ]),
        
        // Create documents
        dataSource.getRepository(Document).save([
          {
            ...mockDataFactory.generateDocumentData({
              seed: 'workflow-doc-1',
              caseId: testCase.id,
              uploadedBy: testCustomer.id
            }),
            status: 'uploaded' as any
          },
          {
            ...mockDataFactory.generateDocumentData({
              seed: 'workflow-doc-2',
              caseId: testCase.id,
              uploadedBy: testCustomer.id
            }),
            status: 'uploaded' as any
          }
        ])
      ]);

      // Phase 2: Progress through workflow
      const phase1Progress = await caseIntegrationService.getCaseProgressSummary(testCase.id);
      expect(phase1Progress.overall_progress).toBe(0); // All entities at starting state

      // Complete some tasks and forms
      await caseIntegrationService.batchUpdateCaseEntities(
        testCase.id,
        {
          tasks: [{ 
            ids: (await dataSource.getRepository(Task).find({ where: { case_id: testCase.id } })).map(t => t.id),
            status: 'completed' 
          }],
          forms: [{ 
            ids: (await dataSource.getRepository(Form).find({ where: { case_id: testCase.id } })).slice(0, 1).map(f => f.id),
            status: 'submitted' 
          }],
          documents: [{ 
            ids: (await dataSource.getRepository(Document).find({ where: { case_id: testCase.id } })).map(d => d.id),
            status: 'approved' 
          }]
        },
        testConsultant.id
      );

      // Phase 3: Check final progress
      const phase3Progress = await caseIntegrationService.getCaseProgressSummary(testCase.id);
      
      expect(phase3Progress.tasks_progress.completion_rate).toBe(100);
      expect(phase3Progress.forms_progress.completion_rate).toBe(50);
      expect(phase3Progress.documents_progress.approval_rate).toBe(100);
      expect(phase3Progress.overall_progress).toBeGreaterThan(phase1Progress.overall_progress);

      // Phase 4: Automatic status sync
      const syncResult = await caseIntegrationService.synchronizeCaseStatus(testCase.id, testConsultant.id);
      expect(syncResult.synchronized).toBe(true);
      expect(syncResult.newStatus).not.toBe('consultation');
    });

    it('should handle status history tracking', async () => {
      // Perform multiple status changes
      const statusChanges = [
        'document_preparation',
        'submitted',
        'processing'
      ] as const;

      for (const status of statusChanges) {
        await caseService.updateCaseStatus(testCase.id, status, testConsultant.id, `Test status change to ${status}`);
      }

      // Check status history
      const history = await dataSource.query(
        'SELECT * FROM case_status_history WHERE case_id = $1 ORDER BY created_at ASC',
        [testCase.id]
      );

      expect(history).toHaveLength(3);
      expect(history[0].old_status).toBe('consultation');
      expect(history[0].new_status).toBe('document_preparation');
      expect(history[1].old_status).toBe('document_preparation');
      expect(history[1].new_status).toBe('submitted');
      expect(history[2].old_status).toBe('submitted');
      expect(history[2].new_status).toBe('processing');
    });

    it('should detect synchronization issues', async () => {
      // Create scenario where case status doesn't match progress
      await dataSource.getRepository(Case).update(testCase.id, {
        status: 'submitted' // Set high status
      });

      // But keep minimal progress
      const taskData = mockDataFactory.generateTestTask({
        seed: 'sync-issue-task',
        caseId: testCase.id,
        assigneeId: testProcessor.id,
        status: 'pending' // Low progress
      });
      await dataSource.getRepository(Task).save(taskData.task);

      const progressSummary = await caseIntegrationService.getCaseProgressSummary(testCase.id);

      expect(progressSummary.status_sync.is_synchronized).toBe(false);
      expect(progressSummary.status_sync.sync_issues.length).toBeGreaterThan(0);
      expect(progressSummary.status_sync.current_status).toBe('submitted');
      expect(progressSummary.status_sync.recommended_status).not.toBe('submitted');
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should handle empty case with no entities', async () => {
      const emptyCase = await dataSource.getRepository(Case).save({
        ...mockDataFactory.generateCaseData({
          seed: 'empty-case',
          customerId: testCustomer.id
        }),
        case_number: 'EMPTY2025001'
      });

      const progressSummary = await caseIntegrationService.getCaseProgressSummary(emptyCase.id);

      expect(progressSummary.tasks_progress.total).toBe(0);
      expect(progressSummary.forms_progress.total).toBe(0);
      expect(progressSummary.documents_progress.total).toBe(0);
      expect(progressSummary.overall_progress).toBe(0);
      expect(progressSummary.status_sync.recommended_status).toBe('consultation');

      // Cleanup
      await dataSource.getRepository(Case).delete(emptyCase.id);
    });

    it('should handle database transaction failures gracefully', async () => {
      // Attempt to associate table with non-existent case
      await expect(
        caseIntegrationService.associateTableWithCase(
          'non-existent-case-id',
          'study_permit',
          'form_preparation',
          testConsultant.id
        )
      ).rejects.toThrow('Case non-existent-case-id not found');
    });

    it('should validate form-task association constraints', async () => {
      const association1 = await caseIntegrationService.associateTableWithCase(
        testCase.id,
        'study_permit',
        'form_preparation',
        testConsultant.id
      );

      expect(association1.form).toBeDefined();
      expect(association1.task).toBeDefined();
      expect(association1.form.case_id).toBe(testCase.id);
      expect(association1.task?.case_id).toBe(testCase.id);

      // Verify association ID format
      expect(association1.association_id).toMatch(/^[a-f0-9-]+_[a-f0-9-]+_[a-f0-9-]+$/);
    });
  });

  describe('Performance and Scalability', () => {
    it('should handle large number of entities efficiently', async () => {
      const startTime = Date.now();

      // Create many entities
      const largeTasks = Array.from({ length: 20 }, (_, i) => 
        mockDataFactory.generateTestTask({
          seed: `perf-task-${i}`,
          caseId: testCase.id,
          assigneeId: testProcessor.id,
          status: i % 2 === 0 ? 'completed' : 'pending'
        }).task
      );

      await dataSource.getRepository(Task).save(largeTasks);

      const largeForms = Array.from({ length: 10 }, (_, i) => {
        const formData = mockDataFactory.generateFormData({
          seed: `perf-form-${i}`,
          caseId: testCase.id,
          createdBy: testConsultant.id
        });
        formData.status = i % 3 === 0 ? 'submitted' : 'draft';
        formData.completion_percentage = i % 3 === 0 ? 100 : Math.floor(Math.random() * 80);
        return formData;
      });

      await dataSource.getRepository(Form).save(largeForms);

      // Test progress calculation performance
      const progressSummary = await caseIntegrationService.getCaseProgressSummary(testCase.id);
      
      const endTime = Date.now();
      const executionTime = endTime - startTime;

      expect(executionTime).toBeLessThan(2000); // Should complete within 2 seconds
      expect(progressSummary.tasks_progress.total).toBe(20);
      expect(progressSummary.forms_progress.total).toBe(10);
      expect(progressSummary.overall_progress).toBeGreaterThanOrEqual(0);
      expect(progressSummary.overall_progress).toBeLessThanOrEqual(100);
    });
  });
});