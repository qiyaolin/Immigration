// Custom Cypress commands for Immigration System E2E tests

// Login command
Cypress.Commands.add('login', (email: string = 'consultant@example.com', password: string = 'password123') => {
  cy.session([email, password], () => {
    cy.visit('/login');
    cy.get('[data-cy=email-input]').type(email);
    cy.get('[data-cy=password-input]').type(password);
    cy.get('[data-cy=login-button]').click();
    cy.url().should('include', '/dashboard');
  });
});

// Create test case command
Cypress.Commands.add('createTestCase', (caseData: any) => {
  cy.request({
    method: 'POST',
    url: `${Cypress.env('apiUrl')}/cases`,
    body: caseData,
    headers: {
      'Authorization': `Bearer ${Cypress.env('authToken')}`
    }
  }).then((response) => {
    expect(response.status).to.eq(201);
    return response.body;
  });
});

// Create test task command
Cypress.Commands.add('createTestTask', (taskData: any) => {
  cy.request({
    method: 'POST',
    url: `${Cypress.env('apiUrl')}/tasks`,
    body: taskData,
    headers: {
      'Authorization': `Bearer ${Cypress.env('authToken')}`
    }
  }).then((response) => {
    expect(response.status).to.eq(201);
    return response.body;
  });
});

// Cleanup test data command
Cypress.Commands.add('cleanupTestData', () => {
  // Clean up test cases
  cy.request({
    method: 'GET',
    url: `${Cypress.env('apiUrl')}/cases?search=test`,
    headers: {
      'Authorization': `Bearer ${Cypress.env('authToken')}`
    },
    failOnStatusCode: false
  }).then((response) => {
    if (response.body && response.body.cases) {
      response.body.cases.forEach((testCase: any) => {
        cy.request({
          method: 'DELETE',
          url: `${Cypress.env('apiUrl')}/cases/${testCase.id}`,
          headers: {
            'Authorization': `Bearer ${Cypress.env('authToken')}`
          },
          failOnStatusCode: false
        });
      });
    }
  });

  // Clean up test tasks
  cy.request({
    method: 'GET',
    url: `${Cypress.env('apiUrl')}/tasks?search=test`,
    headers: {
      'Authorization': `Bearer ${Cypress.env('authToken')}`
    },
    failOnStatusCode: false
  }).then((response) => {
    if (response.body && Array.isArray(response.body)) {
      response.body.forEach((testTask: any) => {
        cy.request({
          method: 'DELETE',
          url: `${Cypress.env('apiUrl')}/tasks/${testTask.id}`,
          headers: {
            'Authorization': `Bearer ${Cypress.env('authToken')}`
          },
          failOnStatusCode: false
        });
      });
    }
  });
});

// Wait for API response command
Cypress.Commands.add('waitForApi', (alias: string, timeout: number = 10000) => {
  cy.wait(alias, { timeout });
});

// Check accessibility command
Cypress.Commands.add('checkA11y', (selector?: string, options?: any) => {
  cy.injectAxe();
  if (selector) {
    cy.checkA11y(selector, options);
  } else {
    cy.checkA11y(undefined, options);
  }
});

// Drag and drop command for task cards
Cypress.Commands.add('dragAndDrop', (sourceSelector: string, targetSelector: string) => {
  cy.get(sourceSelector).then($source => {
    const sourceRect = $source[0].getBoundingClientRect();
    
    cy.get(targetSelector).then($target => {
      const targetRect = $target[0].getBoundingClientRect();
      
      cy.get(sourceSelector)
        .trigger('mousedown', { which: 1, pageX: sourceRect.x, pageY: sourceRect.y })
        .trigger('dragstart')
        .trigger('dragleave');
      
      cy.get(targetSelector)
        .trigger('dragenter')
        .trigger('dragover')
        .trigger('drop')
        .trigger('dragend');
    });
  });
});

// Mock API response command
Cypress.Commands.add('mockApiResponse', (method: string, url: string, response: any, statusCode: number = 200) => {
  cy.intercept(method, url, {
    statusCode,
    body: response
  });
});

// Upload file command
Cypress.Commands.add('uploadFile', (selector: string, fileName: string, fileType: string = '') => {
  cy.fixture(fileName).then(fileContent => {
    cy.get(selector).selectFile({
      contents: fileContent,
      fileName,
      mimeType: fileType
    });
  });
});

// Take screenshot with timestamp command
Cypress.Commands.add('takeTimestampedScreenshot', (name: string) => {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  cy.screenshot(`${name}_${timestamp}`);
});

// Verify notification command
Cypress.Commands.add('verifyNotification', (type: 'success' | 'error' | 'warning' | 'info', message?: string) => {
  cy.get(`.ant-notification-notice-${type}`).should('be.visible');
  if (message) {
    cy.get(`.ant-notification-notice-${type} .ant-notification-notice-message`).should('contain', message);
  }
});

// Simulate network conditions
Cypress.Commands.add('simulateSlowNetwork', () => {
  cy.intercept('**', (req) => {
    req.reply((res) => {
      return new Promise((resolve) => {
        setTimeout(() => resolve(res), 2000); // 2 second delay
      });
    });
  });
});

// IRCC Form workflow commands
Cypress.Commands.add('createIRCCForm', (caseId: string, formType: string = 'IMM1294', formName?: string) => {
  cy.request({
    method: 'POST',
    url: '/api/v1/forms/generate',
    headers: {
      'Authorization': `Bearer ${Cypress.env('authToken')}`
    },
    body: {
      case_id: caseId,
      form_name: formName || `${formType} E2E Test Form`,
      form_type: formType,
      priority: 'normal'
    }
  }).then((response) => {
    expect(response.status).to.eq(201);
    return response.body.data;
  });
});

// Fill IRCC form with valid test data
Cypress.Commands.add('fillIRCCForm', (formData: Record<string, any>) => {
  Object.keys(formData).forEach(fieldName => {
    const fieldValue = formData[fieldName];
    if (fieldValue !== null && fieldValue !== undefined && fieldValue !== '') {
      const fieldSelector = `[data-cy=field-${fieldName}]`;
      
      cy.get(fieldSelector).then($field => {
        if ($field.hasClass('ant-select-selector') || $field.find('.ant-select-selector').length > 0) {
          // Select dropdown
          cy.get(fieldSelector).click();
          cy.contains(fieldValue).click();
        } else if ($field.hasClass('ant-picker') || $field.find('.ant-picker').length > 0) {
          // Date picker
          cy.get(fieldSelector).click();
          // Handle date selection based on format
          if (typeof fieldValue === 'string' && fieldValue.match(/^\d{4}-\d{2}-\d{2}$/)) {
            cy.get('.ant-picker-input input').clear().type(fieldValue);
            cy.get('.ant-picker-input input').blur();
          }
        } else {
          // Regular input
          cy.get(fieldSelector).clear().type(fieldValue);
        }
      });
    }
  });
});

// Add annotation to form field
Cypress.Commands.add('addFormAnnotation', (fieldId: string, content: string, type: 'note' | 'warning' | 'suggestion' | 'validation' = 'note') => {
  cy.get(`[data-cy=field-${fieldId}]`).rightclick();
  cy.get('[data-cy=add-annotation-menu]').click();
  
  cy.get('[data-cy=annotation-modal]').within(() => {
    cy.get('[data-cy=annotation-type-select]').click();
    cy.contains(type === 'note' ? '备注' : type === 'warning' ? '警告' : type === 'suggestion' ? '建议' : '验证错误').click();
    
    cy.get('[data-cy=annotation-content-textarea]').type(content);
    cy.get('[data-cy=save-annotation-button]').click();
  });
  
  // Verify annotation added
  cy.get(`[data-cy=field-${fieldId}-annotations]`).should('be.visible');
});

// Validate form and check results
Cypress.Commands.add('validateIRCCForm', (expectedResult: { isValid: boolean, errorCount?: number }) => {
  cy.get('[data-cy=validate-form-button]').click();
  cy.get('[data-cy=validation-loading]').should('be.visible');
  cy.get('[data-cy=validation-result]', { timeout: 15000 }).should('be.visible');
  
  if (expectedResult.isValid) {
    cy.get('[data-cy=validation-status]').should('contain', '验证通过');
    cy.get('[data-cy=completion-percentage]').should('contain', '100%');
  } else {
    cy.get('[data-cy=validation-status]').should('contain', '验证失败');
    if (expectedResult.errorCount) {
      cy.get('[data-cy=validation-error]').should('have.length', expectedResult.errorCount);
    }
  }
});

// Finalize form with confirmation
Cypress.Commands.add('finalizeIRCCForm', () => {
  cy.get('[data-cy=finalize-form-button]').click();
  
  cy.get('[data-cy=finalize-confirmation-modal]').within(() => {
    cy.contains('确认最终确定表单').should('be.visible');
    cy.get('[data-cy=confirm-finalize-button]').click();
  });
  
  // Verify finalization success
  cy.verifyNotification('success', '表单最终确定成功');
  cy.get('[data-cy=form-status]').should('contain', '已最终确定');
  cy.get('[data-cy=form-locked-indicator]').should('be.visible');
});

// Generate and verify PDF
Cypress.Commands.add('generateIRCCFormPDF', (options?: { format?: 'A4' | 'Letter', watermark?: string }) => {
  cy.get('[data-cy=generate-pdf-button]').click();
  
  if (options?.format) {
    cy.get('[data-cy=pdf-format-select]').click();
    cy.contains(options.format).click();
  }
  
  if (options?.watermark) {
    cy.get('[data-cy=include-watermark-switch]').click();
    cy.get('[data-cy=watermark-text-input]').type(options.watermark);
  }
  
  cy.get('[data-cy=generate-pdf-confirm]').click();
  
  // Verify PDF generation
  cy.get('[data-cy=pdf-generation-status]').should('contain', '生成成功');
  cy.get('[data-cy=download-pdf-link]').should('be.visible');
});

// Enhanced cleanup for IRCC forms
Cypress.Commands.add('cleanupIRCCTestData', () => {
  // Clean up forms first, then cases
  cy.request({
    method: 'GET',
    url: '/api/v1/forms?search=E2E',
    headers: {
      'Authorization': `Bearer ${Cypress.env('authToken')}`
    },
    failOnStatusCode: false
  }).then((response) => {
    if (response.status === 200 && response.body.data) {
      response.body.data.forEach((form: any) => {
        cy.request({
          method: 'DELETE',
          url: `/api/v1/forms/${form.id}`,
          headers: {
            'Authorization': `Bearer ${Cypress.env('authToken')}`
          },
          failOnStatusCode: false
        });
      });
    }
  });
  
  // Clean up test cases
  cy.cleanupTestData();
});

// Custom type definitions
declare global {
  namespace Cypress {
    interface Chainable {
      login(email?: string, password?: string): Chainable<Element>;
      createTestCase(caseData: any): Chainable<any>;
      createTestTask(taskData: any): Chainable<any>;
      cleanupTestData(): Chainable<Element>;
      waitForApi(alias: string, timeout?: number): Chainable<Element>;
      checkA11y(selector?: string, options?: any): Chainable<Element>;
      dragAndDrop(sourceSelector: string, targetSelector: string): Chainable<Element>;
      mockApiResponse(method: string, url: string, response: any, statusCode?: number): Chainable<Element>;
      uploadFile(selector: string, fileName: string, fileType?: string): Chainable<Element>;
      takeTimestampedScreenshot(name: string): Chainable<Element>;
      verifyNotification(type: 'success' | 'error' | 'warning' | 'info', message?: string): Chainable<Element>;
      simulateSlowNetwork(): Chainable<Element>;
      // IRCC Form specific commands
      createIRCCForm(caseId: string, formType?: string, formName?: string): Chainable<any>;
      fillIRCCForm(formData: Record<string, any>): Chainable<Element>;
      addFormAnnotation(fieldId: string, content: string, type?: 'note' | 'warning' | 'suggestion' | 'validation'): Chainable<Element>;
      validateIRCCForm(expectedResult: { isValid: boolean, errorCount?: number }): Chainable<Element>;
      finalizeIRCCForm(): Chainable<Element>;
      generateIRCCFormPDF(options?: { format?: 'A4' | 'Letter', watermark?: string }): Chainable<Element>;
      cleanupIRCCTestData(): Chainable<Element>;
    }
  }
}