describe('Task Management E2E Tests', () => {
  beforeEach(() => {
    // Login as consultant
    cy.visit('/login');
    cy.get('[data-cy=email-input]').type('consultant@example.com');
    cy.get('[data-cy=password-input]').type('password123');
    cy.get('[data-cy=login-button]').click();
    
    // Wait for navigation to dashboard
    cy.url().should('include', '/dashboard');
  });

  describe('Task Board View', () => {
    beforeEach(() => {
      cy.visit('/tasks');
    });

    it('should display task board with correct columns', () => {
      // Check if page loads correctly
      cy.contains('任务看板').should('be.visible');
      
      // Check column headers
      cy.get('[data-cy=kanban-board]').within(() => {
        cy.contains('待处理').should('be.visible');
        cy.contains('进行中').should('be.visible');
        cy.contains('已完成').should('be.visible');
        cy.contains('已取消').should('be.visible');
      });
    });

    it('should display tasks in correct status columns', () => {
      // Check pending column has tasks
      cy.get('[data-cy=pending-column]').within(() => {
        cy.get('[data-cy=task-card]').should('have.length.greaterThan', 0);
      });
      
      // Check in-progress column has tasks
      cy.get('[data-cy=in-progress-column]').within(() => {
        cy.get('[data-cy=task-card]').should('exist');
      });
      
      // Check completed column has tasks
      cy.get('[data-cy=completed-column]').within(() => {
        cy.get('[data-cy=task-card]').should('exist');
      });
    });

    it('should show task card information correctly', () => {
      // Check first task card content
      cy.get('[data-cy=task-card]').first().within(() => {
        cy.get('[data-cy=task-title]').should('be.visible');
        cy.get('[data-cy=case-number]').should('be.visible');
        cy.get('[data-cy=task-priority]').should('be.visible');
        cy.get('[data-cy=task-assignee]').should('be.visible');
        cy.get('[data-cy=due-date]').should('be.visible');
      });
    });

    it('should highlight overdue tasks', () => {
      // Find overdue tasks (past due date)
      cy.get('[data-cy=task-card]').each(($card) => {
        cy.wrap($card).within(() => {
          cy.get('[data-cy=due-date]').then(($date) => {
            const dueDate = new Date($date.text());
            const today = new Date();
            
            if (dueDate < today) {
              cy.wrap($card).should('have.class', 'overdue');
              cy.get('[data-cy=overdue-indicator]').should('be.visible');
            }
          });
        });
      });
    });

    it('should show task counts in column headers', () => {
      cy.get('[data-cy=pending-column]').within(() => {
        cy.get('[data-cy=column-header]').should('match', /待处理 \(\d+\)/);
      });
      
      cy.get('[data-cy=in-progress-column]').within(() => {
        cy.get('[data-cy=column-header]').should('match', /进行中 \(\d+\)/);
      });
      
      cy.get('[data-cy=completed-column]').within(() => {
        cy.get('[data-cy=column-header]').should('match', /已完成 \(\d+\)/);
      });
    });
  });

  describe('Task Filtering', () => {
    beforeEach(() => {
      cy.visit('/tasks');
    });

    it('should filter tasks by assignee', () => {
      // Open assignee filter
      cy.get('[data-cy=assignee-filter]').click();
      
      // Select specific assignee
      cy.contains('John Consultant').click();
      
      // Verify all visible tasks are assigned to selected user
      cy.get('[data-cy=task-card]').each(($card) => {
        cy.wrap($card).find('[data-cy=task-assignee]').should('contain', 'John Consultant');
      });
    });

    it('should filter tasks by priority', () => {
      // Open priority filter
      cy.get('[data-cy=priority-filter]').click();
      
      // Select high priority
      cy.contains('高').click();
      
      // Verify all visible tasks are high priority
      cy.get('[data-cy=task-card]').each(($card) => {
        cy.wrap($card).find('[data-cy=task-priority]').should('contain', '高');
      });
    });

    it('should filter tasks by case type', () => {
      // Open case type filter
      cy.get('[data-cy=case-type-filter]').click();
      
      // Select study permit
      cy.contains('学习许可').click();
      
      // Verify all visible tasks are for study permit cases
      cy.get('[data-cy=task-card]').each(($card) => {
        // This would check the case type associated with the task
        cy.wrap($card).find('[data-cy=case-info]').should('contain', '学习许可');
      });
    });

    it('should search tasks by title and description', () => {
      // Type in search box
      cy.get('[data-cy=search-input]').type('consultation');
      cy.get('[data-cy=search-button]').click();
      
      // Verify search results contain the search term
      cy.get('[data-cy=task-card]').each(($card) => {
        cy.wrap($card).should('contain.text', 'consultation');
      });
    });

    it('should clear all filters', () => {
      // Apply multiple filters
      cy.get('[data-cy=assignee-filter]').click();
      cy.contains('John Consultant').click();
      
      cy.get('[data-cy=priority-filter]').click();
      cy.contains('高').click();
      
      // Clear all filters
      cy.get('[data-cy=clear-filters-button]').click();
      
      // Verify filters are cleared and all tasks are visible again
      cy.get('[data-cy=task-card]').should('have.length.greaterThan', 3);
    });
  });

  describe('Task Creation', () => {
    it('should create a new task successfully', () => {
      cy.visit('/tasks');
      
      // Click create new task button
      cy.get('[data-cy=create-task-button]').click();
      
      // Fill in task creation form
      cy.get('[data-cy=task-title-input]').type('New Test Task');
      cy.get('[data-cy=task-description-input]').type('This is a test task created via E2E');
      
      // Select case
      cy.get('[data-cy=case-select]').click();
      cy.contains('SP2024000001').click();
      
      // Select task type
      cy.get('[data-cy=task-type-select]').click();
      cy.contains('咨询沟通').click();
      
      // Select assignee
      cy.get('[data-cy=assignee-select]').click();
      cy.contains('John Consultant').click();
      
      // Set priority
      cy.get('[data-cy=priority-select]').click();
      cy.contains('普通').click();
      
      // Set due date
      cy.get('[data-cy=due-date-picker]').click();
      cy.get('.ant-picker-today-btn').click();
      
      // Set estimated hours
      cy.get('[data-cy=estimated-hours-input]').type('3');
      
      // Submit form
      cy.get('[data-cy=create-task-submit]').click();
      
      // Verify success message
      cy.contains('任务创建成功').should('be.visible');
      
      // Verify new task appears in pending column
      cy.get('[data-cy=pending-column]').within(() => {
        cy.contains('New Test Task').should('be.visible');
      });
    });

    it('should validate required fields in task creation', () => {
      cy.visit('/tasks');
      
      // Click create new task button
      cy.get('[data-cy=create-task-button]').click();
      
      // Try to submit without required fields
      cy.get('[data-cy=create-task-submit]').click();
      
      // Verify validation messages
      cy.contains('请输入任务标题').should('be.visible');
      cy.contains('请选择关联案件').should('be.visible');
      cy.contains('请选择任务类型').should('be.visible');
    });
  });

  describe('Task Status Updates', () => {
    it('should update task status via drag and drop', () => {
      cy.visit('/tasks');
      
      // Get a task from pending column
      cy.get('[data-cy=pending-column]').within(() => {
        cy.get('[data-cy=task-card]').first().as('taskCard');
      });
      
      // Drag task to in-progress column
      cy.get('@taskCard').trigger('dragstart');
      cy.get('[data-cy=in-progress-column]').trigger('dragover');
      cy.get('[data-cy=in-progress-column]').trigger('drop');
      
      // Verify task moved to in-progress column
      cy.get('[data-cy=in-progress-column]').within(() => {
        cy.get('@taskCard').should('exist');
      });
      
      // Verify success notification
      cy.contains('任务状态更新成功').should('be.visible');
    });

    it('should update task status via task detail modal', () => {
      cy.visit('/tasks');
      
      // Click on a task card to open detail modal
      cy.get('[data-cy=task-card]').first().click();
      
      // Verify task detail modal is open
      cy.get('[data-cy=task-detail-modal]').should('be.visible');
      
      // Change status
      cy.get('[data-cy=task-status-select]').click();
      cy.contains('进行中').click();
      
      // Save changes
      cy.get('[data-cy=save-task-button]').click();
      
      // Verify success message
      cy.contains('任务更新成功').should('be.visible');
      
      // Verify modal closes
      cy.get('[data-cy=task-detail-modal]').should('not.exist');
    });

    it('should complete task with completion details', () => {
      cy.visit('/tasks');
      
      // Find an in-progress task
      cy.get('[data-cy=in-progress-column]').within(() => {
        cy.get('[data-cy=task-card]').first().click();
      });
      
      // Open task detail modal
      cy.get('[data-cy=task-detail-modal]').should('be.visible');
      
      // Change status to completed
      cy.get('[data-cy=task-status-select]').click();
      cy.contains('已完成').click();
      
      // Fill completion details
      cy.get('[data-cy=actual-hours-input]').type('2.5');
      cy.get('[data-cy=completion-notes-textarea]').type('Task completed successfully with all requirements met');
      
      // Save changes
      cy.get('[data-cy=save-task-button]').click();
      
      // Verify task moved to completed column
      cy.get('[data-cy=completed-column]').within(() => {
        cy.contains('Task completed successfully').should('be.visible');
      });
    });
  });

  describe('Task Assignment', () => {
    it('should reassign task to different user', () => {
      cy.visit('/tasks');
      
      // Click on a task card
      cy.get('[data-cy=task-card]').first().click();
      
      // Open task detail modal
      cy.get('[data-cy=task-detail-modal]').should('be.visible');
      
      // Change assignee
      cy.get('[data-cy=assignee-select]').click();
      cy.contains('Jane Processor').click();
      
      // Save changes
      cy.get('[data-cy=save-task-button]').click();
      
      // Verify assignment change
      cy.contains('任务分配成功').should('be.visible');
      
      // Verify assignee updated in task card
      cy.get('[data-cy=task-card]').first().within(() => {
        cy.get('[data-cy=task-assignee]').should('contain', 'Jane Processor');
      });
    });

    it('should auto-assign task based on task type', () => {
      cy.visit('/tasks');
      
      // Create new task
      cy.get('[data-cy=create-task-button]').click();
      
      // Fill required fields but leave assignee empty
      cy.get('[data-cy=task-title-input]').type('Auto Assignment Test');
      
      cy.get('[data-cy=case-select]').click();
      cy.contains('SP2024000001').click();
      
      // Select document review task type (should auto-assign to processor)
      cy.get('[data-cy=task-type-select]').click();
      cy.contains('文档审核').click();
      
      // Submit without selecting assignee
      cy.get('[data-cy=create-task-submit]').click();
      
      // Verify task was auto-assigned
      cy.contains('任务创建成功').should('be.visible');
      
      // Find the new task and verify it's assigned to a processor
      cy.contains('Auto Assignment Test').parents('[data-cy=task-card]').within(() => {
        cy.get('[data-cy=task-assignee]').should('contain', 'Processor');
      });
    });
  });

  describe('Task Context Menu Actions', () => {
    it('should show context menu on right click', () => {
      cy.visit('/tasks');
      
      // Right click on a task card
      cy.get('[data-cy=task-card]').first().rightclick();
      
      // Verify context menu appears
      cy.get('[data-cy=task-context-menu]').should('be.visible');
      
      // Verify context menu options
      cy.get('[data-cy=task-context-menu]').within(() => {
        cy.contains('开始任务').should('be.visible');
        cy.contains('编辑任务').should('be.visible');
        cy.contains('删除任务').should('be.visible');
        cy.contains('复制任务').should('be.visible');
      });
    });

    it('should start task via context menu', () => {
      cy.visit('/tasks');
      
      // Right click on pending task
      cy.get('[data-cy=pending-column]').within(() => {
        cy.get('[data-cy=task-card]').first().rightclick();
      });
      
      // Click start task option
      cy.get('[data-cy=task-context-menu]').within(() => {
        cy.contains('开始任务').click();
      });
      
      // Verify task moved to in-progress
      cy.contains('任务已开始').should('be.visible');
    });

    it('should delete task via context menu', () => {
      cy.visit('/tasks');
      
      // Right click on a task
      cy.get('[data-cy=task-card]').first().rightclick();
      
      // Click delete option
      cy.get('[data-cy=task-context-menu]').within(() => {
        cy.contains('删除任务').click();
      });
      
      // Confirm deletion
      cy.get('[data-cy=confirm-delete-modal]').should('be.visible');
      cy.get('[data-cy=confirm-delete-button]').click();
      
      // Verify task deleted
      cy.contains('任务删除成功').should('be.visible');
    });
  });

  describe('Task Performance Metrics', () => {
    it('should display workload statistics', () => {
      cy.visit('/tasks');
      
      // Check if workload panel exists
      cy.get('[data-cy=workload-panel]').should('be.visible');
      
      // Verify workload metrics
      cy.get('[data-cy=workload-panel]').within(() => {
        cy.contains('活跃任务').should('be.visible');
        cy.contains('逾期任务').should('be.visible');
        cy.contains('本月完成').should('be.visible');
        cy.contains('预计工时').should('be.visible');
      });
    });

    it('should show task completion rate chart', () => {
      cy.visit('/tasks');
      
      // Switch to metrics view
      cy.get('[data-cy=metrics-tab]').click();
      
      // Verify completion rate chart
      cy.get('[data-cy=completion-rate-chart]').should('be.visible');
      
      // Verify chart has data
      cy.get('[data-cy=completion-rate-chart] .recharts-wrapper').should('exist');
    });
  });

  describe('Mobile Task Management', () => {
    it('should work properly on mobile devices', () => {
      cy.viewport('iphone-6');
      cy.visit('/tasks');
      
      // Verify mobile task board layout
      cy.get('[data-cy=mobile-task-view]').should('be.visible');
      
      // Test swipe gestures for status change
      cy.get('[data-cy=task-card]').first().as('mobileTask');
      
      // Swipe right to mark as in progress
      cy.get('@mobileTask').trigger('touchstart', { touches: [{ clientX: 100, clientY: 200 }] });
      cy.get('@mobileTask').trigger('touchmove', { touches: [{ clientX: 200, clientY: 200 }] });
      cy.get('@mobileTask').trigger('touchend');
      
      // Verify status change
      cy.contains('任务状态更新成功').should('be.visible');
    });

    it('should show mobile-optimized task creation form', () => {
      cy.viewport('iphone-6');
      cy.visit('/tasks');
      
      // Click mobile create button
      cy.get('[data-cy=mobile-create-task-button]').click();
      
      // Verify mobile form layout
      cy.get('[data-cy=mobile-task-form]').should('be.visible');
      
      // Test form fields
      cy.get('[data-cy=task-title-input]').should('be.visible');
      cy.get('[data-cy=case-select]').should('be.visible');
    });
  });

  describe('Task Error Handling', () => {
    it('should handle task loading errors gracefully', () => {
      // Intercept API call and return error
      cy.intercept('GET', '/api/v1/tasks*', { statusCode: 500 }).as('getTasksError');
      
      cy.visit('/tasks');
      
      // Wait for error response
      cy.wait('@getTasksError');
      
      // Verify error message
      cy.contains('获取任务失败').should('be.visible');
      cy.get('[data-cy=retry-button]').should('be.visible');
    });

    it('should handle task status update failures', () => {
      // Intercept status update API and return error
      cy.intercept('PUT', '/api/v1/tasks/*/status', { statusCode: 400, body: { error: 'Invalid status transition' } }).as('updateStatusError');
      
      cy.visit('/tasks');
      
      // Try to update task status
      cy.get('[data-cy=task-card]').first().click();
      cy.get('[data-cy=task-status-select]').click();
      cy.contains('已完成').click();
      cy.get('[data-cy=save-task-button]').click();
      
      // Wait for error response
      cy.wait('@updateStatusError');
      
      // Verify error message
      cy.contains('状态更新失败').should('be.visible');
      cy.contains('Invalid status transition').should('be.visible');
    });

    it('should recover from network connectivity issues', () => {
      cy.visit('/tasks');
      
      // Simulate network failure
      cy.intercept('GET', '/api/v1/tasks*', { forceNetworkError: true }).as('networkError');
      
      // Refresh page to trigger network error
      cy.reload();
      cy.wait('@networkError');
      
      // Verify offline message
      cy.contains('网络连接失败').should('be.visible');
      
      // Restore network and retry
      cy.intercept('GET', '/api/v1/tasks*', { fixture: 'tasks.json' }).as('networkRestore');
      
      cy.get('[data-cy=retry-button]').click();
      cy.wait('@networkRestore');
      
      // Verify tasks loaded
      cy.get('[data-cy=task-card]').should('have.length.greaterThan', 0);
    });
  });
});