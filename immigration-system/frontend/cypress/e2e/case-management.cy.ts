describe('Case Management E2E Tests', () => {
  beforeEach(() => {
    // Login as consultant
    cy.visit('/login');
    cy.get('[data-cy=email-input]').type('consultant@example.com');
    cy.get('[data-cy=password-input]').type('password123');
    cy.get('[data-cy=login-button]').click();
    
    // Wait for navigation to dashboard
    cy.url().should('include', '/dashboard');
  });

  describe('Case List Management', () => {
    beforeEach(() => {
      cy.visit('/cases');
    });

    it('should display case list with correct columns and data', () => {
      // Check if page loads correctly
      cy.contains('案件管理').should('be.visible');
      
      // Check table headers
      cy.get('[data-cy=case-table]').within(() => {
        cy.contains('案件编号').should('be.visible');
        cy.contains('客户姓名').should('be.visible');
        cy.contains('案件类型').should('be.visible');
        cy.contains('状态').should('be.visible');
        cy.contains('优先级').should('be.visible');
        cy.contains('创建时间').should('be.visible');
        cy.contains('负责顾问').should('be.visible');
        cy.contains('操作').should('be.visible');
      });
      
      // Check if cases are loaded
      cy.get('[data-cy=case-row]').should('have.length.greaterThan', 0);
    });

    it('should filter cases by status', () => {
      // Open status filter dropdown
      cy.get('[data-cy=status-filter]').click();
      
      // Select consultation status
      cy.contains('咨询中').click();
      
      // Verify filter is applied
      cy.get('[data-cy=case-row]').each(($row) => {
        cy.wrap($row).find('[data-cy=status-badge]').should('contain', '咨询中');
      });
    });

    it('should filter cases by type', () => {
      // Open case type filter dropdown
      cy.get('[data-cy=case-type-filter]').click();
      
      // Select study permit
      cy.contains('学习许可').click();
      
      // Verify filter is applied
      cy.get('[data-cy=case-row]').each(($row) => {
        cy.wrap($row).find('[data-cy=case-type]').should('contain', '学习许可');
      });
    });

    it('should search cases by case number', () => {
      // Type in search box
      cy.get('[data-cy=search-input]').type('SP2024');
      cy.get('[data-cy=search-button]').click();
      
      // Verify search results
      cy.get('[data-cy=case-row]').each(($row) => {
        cy.wrap($row).find('[data-cy=case-number]').should('contain', 'SP2024');
      });
    });

    it('should navigate to case details when clicking case number', () => {
      // Click on first case number
      cy.get('[data-cy=case-number]').first().click();
      
      // Verify navigation to case detail page
      cy.url().should('include', '/cases/');
      cy.contains('案件详情').should('be.visible');
    });

    it('should handle pagination correctly', () => {
      // Check if pagination exists (if there are many cases)
      cy.get('body').then(($body) => {
        if ($body.find('[data-cy=pagination]').length > 0) {
          // Go to next page
          cy.get('[data-cy=pagination] .ant-pagination-next').click();
          
          // Verify page change
          cy.get('[data-cy=pagination] .ant-pagination-item-active').should('contain', '2');
          
          // Verify cases loaded for page 2
          cy.get('[data-cy=case-row]').should('have.length.greaterThan', 0);
        }
      });
    });
  });

  describe('Case Creation', () => {
    it('should create a new study permit case successfully', () => {
      cy.visit('/cases');
      
      // Click create new case button
      cy.get('[data-cy=create-case-button]').click();
      
      // Fill in case form
      cy.get('[data-cy=customer-select]').click();
      cy.contains('John Doe').click();
      
      cy.get('[data-cy=case-type-select]').click();
      cy.contains('学习许可').click();
      
      cy.get('[data-cy=consultant-select]').click();
      cy.contains('Consultant Name').click();
      
      cy.get('[data-cy=priority-select]').click();
      cy.contains('普通').click();
      
      cy.get('[data-cy=notes-textarea]').type('Test case creation via E2E');
      
      // Submit form
      cy.get('[data-cy=submit-case-button]').click();
      
      // Verify success message
      cy.contains('案件创建成功').should('be.visible');
      
      // Verify navigation back to case list
      cy.url().should('include', '/cases');
      
      // Verify new case appears in list
      cy.contains('Test case creation via E2E').should('be.visible');
    });

    it('should validate required fields when creating case', () => {
      cy.visit('/cases/new');
      
      // Try to submit without required fields
      cy.get('[data-cy=submit-case-button]').click();
      
      // Verify validation messages
      cy.contains('请选择客户').should('be.visible');
      cy.contains('请选择案件类型').should('be.visible');
    });
  });

  describe('Case Status Updates', () => {
    it('should update case status through workflow', () => {
      cy.visit('/cases');
      
      // Click on first case to view details
      cy.get('[data-cy=case-number]').first().click();
      
      // Update status to document_preparation
      cy.get('[data-cy=status-update-button]').click();
      cy.get('[data-cy=new-status-select]').click();
      cy.contains('准备文档').click();
      
      cy.get('[data-cy=status-reason-input]').type('Ready for document collection');
      cy.get('[data-cy=confirm-status-button]').click();
      
      // Verify status update
      cy.contains('状态更新成功').should('be.visible');
      cy.get('[data-cy=current-status]').should('contain', '准备文档');
    });

    it('should prevent invalid status transitions', () => {
      cy.visit('/cases');
      
      // Find a case in 'approved' status
      cy.get('[data-cy=case-row]').contains('已批准').parents('[data-cy=case-row]').within(() => {
        cy.get('[data-cy=case-number]').click();
      });
      
      // Try to update to consultation status
      cy.get('[data-cy=status-update-button]').click();
      cy.get('[data-cy=new-status-select]').click();
      
      // Consultation option should not be available
      cy.get('.ant-select-dropdown').should('not.contain', '咨询中');
    });
  });

  describe('Case Deletion', () => {
    it('should delete case in consultation status', () => {
      cy.visit('/cases');
      
      // Find a case in consultation status
      cy.get('[data-cy=case-row]').contains('咨询中').parents('[data-cy=case-row]').within(() => {
        cy.get('[data-cy=delete-case-button]').click();
      });
      
      // Confirm deletion
      cy.contains('确认删除').should('be.visible');
      cy.get('[data-cy=confirm-delete-button]').click();
      
      // Verify deletion success
      cy.contains('案件删除成功').should('be.visible');
    });

    it('should prevent deletion of non-consultation cases', () => {
      cy.visit('/cases');
      
      // Find a case not in consultation status
      cy.get('[data-cy=case-row]').contains('准备文档').parents('[data-cy=case-row]').within(() => {
        cy.get('[data-cy=delete-case-button]').should('be.disabled');
      });
    });
  });

  describe('Case Details View', () => {
    it('should display comprehensive case information', () => {
      cy.visit('/cases');
      
      // Click on first case
      cy.get('[data-cy=case-number]').first().click();
      
      // Verify case details sections
      cy.contains('案件详情').should('be.visible');
      cy.contains('基本信息').should('be.visible');
      cy.contains('客户信息').should('be.visible');
      cy.contains('案件进度').should('be.visible');
      cy.contains('相关任务').should('be.visible');
      cy.contains('文档管理').should('be.visible');
      
      // Verify case information display
      cy.get('[data-cy=case-number-display]').should('be.visible');
      cy.get('[data-cy=case-type-display]').should('be.visible');
      cy.get('[data-cy=case-status-display]').should('be.visible');
      cy.get('[data-cy=customer-info]').should('be.visible');
    });

    it('should display case timeline with history', () => {
      cy.visit('/cases');
      cy.get('[data-cy=case-number]').first().click();
      
      // Switch to timeline tab
      cy.get('[data-cy=timeline-tab]').click();
      
      // Verify timeline items
      cy.get('[data-cy=timeline-item]').should('have.length.greaterThan', 0);
      
      // Verify timeline content
      cy.get('[data-cy=timeline-item]').first().within(() => {
        cy.get('[data-cy=timeline-date]').should('be.visible');
        cy.get('[data-cy=timeline-action]').should('be.visible');
        cy.get('[data-cy=timeline-user]').should('be.visible');
      });
    });
  });

  describe('Bulk Operations', () => {
    it('should select multiple cases and perform bulk export', () => {
      cy.visit('/cases');
      
      // Select multiple cases using checkboxes
      cy.get('[data-cy=case-checkbox]').first().check();
      cy.get('[data-cy=case-checkbox]').eq(1).check();
      
      // Verify bulk action bar appears
      cy.get('[data-cy=bulk-action-bar]').should('be.visible');
      cy.contains('已选择 2 个案件').should('be.visible');
      
      // Perform bulk export
      cy.get('[data-cy=bulk-export-button]').click();
      
      // Verify export options
      cy.contains('导出Excel').should('be.visible');
      cy.contains('导出PDF').should('be.visible');
    });

    it('should clear selection when clicking clear all', () => {
      cy.visit('/cases');
      
      // Select cases
      cy.get('[data-cy=case-checkbox]').first().check();
      cy.get('[data-cy=case-checkbox]').eq(1).check();
      
      // Clear selection
      cy.get('[data-cy=clear-selection-button]').click();
      
      // Verify selection cleared
      cy.get('[data-cy=bulk-action-bar]').should('not.exist');
      cy.get('[data-cy=case-checkbox]:checked').should('have.length', 0);
    });
  });

  describe('Performance and Error Handling', () => {
    it('should handle large case lists with virtual scrolling', () => {
      cy.visit('/cases');
      
      // Load many cases (this would require test data setup)
      cy.get('[data-cy=case-table]').should('be.visible');
      
      // Scroll through large list
      cy.get('[data-cy=case-table] .ant-table-tbody').scrollTo('bottom');
      
      // Verify virtual scrolling working
      cy.get('[data-cy=case-row]').should('have.length.lessThan', 100); // Virtual scrolling should limit rendered rows
    });

    it('should display error message when case loading fails', () => {
      // Intercept API call and return error
      cy.intercept('GET', '/api/v1/cases*', { statusCode: 500 }).as('getCasesError');
      
      cy.visit('/cases');
      
      // Wait for error response
      cy.wait('@getCasesError');
      
      // Verify error message displayed
      cy.contains('获取案件列表失败').should('be.visible');
      cy.get('[data-cy=retry-button]').should('be.visible');
    });

    it('should retry failed operations', () => {
      // Intercept API call to fail first time, succeed second time
      let callCount = 0;
      cy.intercept('GET', '/api/v1/cases*', (req) => {
        callCount++;
        if (callCount === 1) {
          req.reply({ statusCode: 500 });
        } else {
          req.reply({ fixture: 'cases.json' });
        }
      }).as('getCasesRetry');
      
      cy.visit('/cases');
      
      // Wait for initial error
      cy.wait('@getCasesRetry');
      cy.contains('获取案件列表失败').should('be.visible');
      
      // Click retry button
      cy.get('[data-cy=retry-button]').click();
      
      // Wait for successful retry
      cy.wait('@getCasesRetry');
      cy.get('[data-cy=case-table]').should('be.visible');
    });
  });

  describe('Responsive Design', () => {
    it('should adapt to mobile viewport', () => {
      cy.viewport('iphone-6');
      cy.visit('/cases');
      
      // Verify mobile layout
      cy.get('[data-cy=mobile-case-card]').should('be.visible');
      cy.get('[data-cy=desktop-case-table]').should('not.be.visible');
      
      // Test mobile interactions
      cy.get('[data-cy=mobile-case-card]').first().click();
      cy.contains('案件详情').should('be.visible');
    });

    it('should adapt to tablet viewport', () => {
      cy.viewport('ipad-2');
      cy.visit('/cases');
      
      // Verify tablet layout adjustments
      cy.get('[data-cy=case-table]').should('be.visible');
      
      // Check if certain columns are hidden on tablet
      cy.get('[data-cy=case-table] th').should('have.length.lessThan', 8); // Some columns hidden
    });
  });
});