import { defineConfig } from 'cypress';

export default defineConfig({
  e2e: {
    baseUrl: 'http://localhost:3000',
    supportFile: 'cypress/support/e2e.ts',
    specPattern: 'cypress/e2e/**/*.cy.{js,jsx,ts,tsx}',
    viewportWidth: 1280,
    viewportHeight: 720,
    video: true,
    screenshotOnRunFailure: true,
    experimentalStudio: true,
    
    // Test isolation and cleanup
    testIsolation: true,
    
    // Timeouts
    defaultCommandTimeout: 10000,
    requestTimeout: 10000,
    responseTimeout: 10000,
    pageLoadTimeout: 30000,
    
    // Retry configuration
    retries: {
      runMode: 2,
      openMode: 0,
    },
    
    setupNodeEvents(on, config) {
      // Install cypress-axe for accessibility testing
      on('task', {
        log(message) {
          console.log(message);
          return null;
        },
        
        // Custom task for database cleanup
        cleanupDatabase() {
          // This would connect to your test database and clean up test data
          // Implementation depends on your database setup
          console.log('Cleaning up test database...');
          return null;
        },
        
        // Task for seeding test data
        seedTestData() {
          // This would seed your database with test data
          console.log('Seeding test database...');
          return null;
        }
      });
      
      // Code coverage collection
      require('@cypress/code-coverage/task')(on, config);
      
      return config;
    },
    
    env: {
      // Environment-specific configurations
      apiUrl: 'http://localhost:3001/api/v1',
      authToken: '', // Will be set during login
      
      // Feature flags for testing
      enableDragAndDrop: true,
      enableBulkOperations: true,
      
      // Test user credentials
      testUsers: {
        consultant: {
          email: 'consultant@example.com',
          password: 'password123'
        },
        processor: {
          email: 'processor@example.com',
          password: 'password123'
        },
        manager: {
          email: 'manager@example.com',
          password: 'password123'
        },
        customer: {
          email: 'customer@example.com',
          password: 'password123'
        }
      }
    }
  },
  
  component: {
    devServer: {
      framework: 'react',
      bundler: 'vite',
    },
    supportFile: 'cypress/support/component.ts',
    specPattern: 'src/**/*.cy.{js,jsx,ts,tsx}',
    viewportWidth: 1000,
    viewportHeight: 660,
  },
  
  // Global configuration
  watchForFileChanges: true,
  chromeWebSecurity: false,
  modifyObstructiveCode: false,
  
  // Folders
  downloadsFolder: 'cypress/downloads',
  fixturesFolder: 'cypress/fixtures',
  screenshotsFolder: 'cypress/screenshots',
  videosFolder: 'cypress/videos',
  
  // Browser configuration - let Cypress auto-detect browsers
});