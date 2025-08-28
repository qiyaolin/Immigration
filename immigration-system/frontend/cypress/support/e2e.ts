// Import commands.js using ES2015 syntax:
import './commands';

// Import cypress-axe for accessibility testing
import 'cypress-axe';

// Import code coverage
import '@cypress/code-coverage/support';

// Global configuration and setup for E2E tests

// Before each test suite
beforeEach(() => {
  // Inject axe for accessibility testing
  cy.injectAxe();
  
  // Set up API interceptors for better error handling
  cy.intercept('GET', '/api/v1/**', (req) => {
    req.headers['x-test-request'] = 'true';
  });
  
  cy.intercept('POST', '/api/v1/**', (req) => {
    req.headers['x-test-request'] = 'true';
  });
  
  cy.intercept('PUT', '/api/v1/**', (req) => {
    req.headers['x-test-request'] = 'true';
  });
  
  cy.intercept('DELETE', '/api/v1/**', (req) => {
    req.headers['x-test-request'] = 'true';
  });
});

// Global error handling
Cypress.on('uncaught:exception', (err, runnable) => {
  // Don't fail the test on unhandled promise rejections and network errors
  if (err.message.includes('Network Error') || 
      err.message.includes('Failed to fetch') ||
      err.message.includes('ERR_NETWORK') ||
      err.name === 'ChunkLoadError') {
    return false;
  }
  
  // Don't fail on React development warnings
  if (err.message.includes('Warning:') || err.message.includes('ReactDOM.render')) {
    return false;
  }
  
  return true;
});

// Configure viewport for consistent testing
Cypress.config('viewportWidth', 1280);
Cypress.config('viewportHeight', 720);

// Add custom commands for IRCC form testing
declare global {
  namespace Cypress {
    interface Chainable {
      tab(): Chainable<Element>;
    }
  }
}

// Add tab command for keyboard navigation testing
Cypress.Commands.add('tab', { prevSubject: 'element' }, (subject) => {
  cy.wrap(subject).trigger('keydown', { keyCode: 9, which: 9 });
  return cy.focused();
});