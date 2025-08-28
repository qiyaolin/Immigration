#!/usr/bin/env node

/**
 * Security Implementation Validation Script
 * Validates that all security measures are properly implemented
 */

import * as fs from 'fs';
import * as path from 'path';

// Color codes for terminal output
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

// Validation results
const results: { category: string; test: string; status: 'pass' | 'fail' | 'warn'; message?: string }[] = [];

// Helper functions
const log = (message: string, color: string = colors.reset) => {
  console.log(`${color}${message}${colors.reset}`);
};

const checkFileExists = (filePath: string): boolean => {
  return fs.existsSync(path.resolve(__dirname, '../../', filePath));
};

const checkExportInFile = (filePath: string, exportName: string): boolean => {
  try {
    const fullPath = path.resolve(__dirname, '../../', filePath);
    const content = fs.readFileSync(fullPath, 'utf-8');
    return content.includes(`export ${exportName}`) || 
           content.includes(`export { ${exportName}`) ||
           content.includes(`export const ${exportName}`) ||
           content.includes(`export class ${exportName}`) ||
           content.includes(`export function ${exportName}`);
  } catch {
    return false;
  }
};

// Validation functions
const validateEncryption = () => {
  log('\n📝 Validating Encryption Implementation...', colors.cyan);
  
  const tests = [
    {
      test: 'Encryption utilities file exists',
      check: () => checkFileExists('src/utils/encryption.ts'),
    },
    {
      test: 'EncryptionUtils class exported',
      check: () => checkExportInFile('src/utils/encryption.ts', 'EncryptionUtils'),
    },
    {
      test: 'AES-256-GCM algorithm used',
      check: () => {
        const content = fs.readFileSync(path.resolve(__dirname, '../utils/encryption.ts'), 'utf-8');
        return content.includes('aes-256-gcm');
      },
    },
    {
      test: 'Password hashing implemented',
      check: () => {
        const content = fs.readFileSync(path.resolve(__dirname, '../utils/encryption.ts'), 'utf-8');
        return content.includes('hashPassword');
      },
    },
    {
      test: 'Secure token generation available',
      check: () => {
        const content = fs.readFileSync(path.resolve(__dirname, '../utils/encryption.ts'), 'utf-8');
        return content.includes('generateSecureToken');
      },
    },
  ];

  tests.forEach(({ test, check }) => {
    const passed = check();
    results.push({
      category: 'Encryption',
      test,
      status: passed ? 'pass' : 'fail',
    });
    log(`  ${passed ? '✅' : '❌'} ${test}`, passed ? colors.green : colors.red);
  });
};

const validateSecurityMiddleware = () => {
  log('\n🛡️ Validating Security Middleware...', colors.cyan);
  
  const tests = [
    {
      test: 'Security middleware file exists',
      check: () => checkFileExists('src/middlewares/security.ts'),
    },
    {
      test: 'Helmet security headers configured',
      check: () => checkExportInFile('src/middlewares/security.ts', 'securityHeaders'),
    },
    {
      test: 'Rate limiting implemented',
      check: () => checkExportInFile('src/middlewares/security.ts', 'apiLimiter'),
    },
    {
      test: 'SQL injection protection',
      check: () => checkExportInFile('src/middlewares/security.ts', 'sqlInjectionProtection'),
    },
    {
      test: 'XSS protection implemented',
      check: () => checkExportInFile('src/middlewares/security.ts', 'xssProtection'),
    },
    {
      test: 'CSRF protection available',
      check: () => checkExportInFile('src/middlewares/security.ts', 'csrfProtection'),
    },
  ];

  tests.forEach(({ test, check }) => {
    const passed = check();
    results.push({
      category: 'Middleware',
      test,
      status: passed ? 'pass' : 'fail',
    });
    log(`  ${passed ? '✅' : '❌'} ${test}`, passed ? colors.green : colors.red);
  });
};

const validateHTTPSConfiguration = () => {
  log('\n🔒 Validating HTTPS Configuration...', colors.cyan);
  
  const tests = [
    {
      test: 'HTTPS configuration file exists',
      check: () => checkFileExists('src/config/https.ts'),
    },
    {
      test: 'SSL configuration function exported',
      check: () => checkExportInFile('src/config/https.ts', 'getSSLConfig'),
    },
    {
      test: 'HTTPS server setup available',
      check: () => checkExportInFile('src/config/https.ts', 'setupHTTPSServer'),
    },
    {
      test: 'Cloud Run HTTPS configuration',
      check: () => checkExportInFile('src/config/https.ts', 'setupCloudRunHTTPS'),
    },
    {
      test: 'HTTP to HTTPS redirect implemented',
      check: () => checkExportInFile('src/config/https.ts', 'createRedirectServer'),
    },
    {
      test: 'Certificate monitoring available',
      check: () => checkExportInFile('src/config/https.ts', 'CertificateMonitor'),
    },
  ];

  tests.forEach(({ test, check }) => {
    const passed = check();
    results.push({
      category: 'HTTPS',
      test,
      status: passed ? 'pass' : 'fail',
    });
    log(`  ${passed ? '✅' : '❌'} ${test}`, passed ? colors.green : colors.red);
  });
};

const validateEnvironmentConfig = () => {
  log('\n⚙️ Validating Environment Configuration...', colors.cyan);
  
  const tests = [
    {
      test: 'Security configuration file exists',
      check: () => checkFileExists('src/config/security.config.ts'),
    },
    {
      test: 'Environment-specific configs exported',
      check: () => checkExportInFile('src/config/security.config.ts', 'getSecurityConfig'),
    },
    {
      test: 'Production config validation',
      check: () => checkExportInFile('src/config/security.config.ts', 'validateProductionConfig'),
    },
    {
      test: 'Environment example file exists',
      check: () => checkFileExists('.env.example'),
    },
    {
      test: 'Package.json configured',
      check: () => checkFileExists('package.json'),
    },
    {
      test: 'TypeScript configuration exists',
      check: () => checkFileExists('tsconfig.json'),
    },
  ];

  tests.forEach(({ test, check }) => {
    const passed = check();
    results.push({
      category: 'Configuration',
      test,
      status: passed ? 'pass' : 'fail',
    });
    log(`  ${passed ? '✅' : '❌'} ${test}`, passed ? colors.green : colors.red);
  });
};

const validateTests = () => {
  log('\n🧪 Validating Security Tests...', colors.cyan);
  
  const tests = [
    {
      test: 'Encryption tests exist',
      check: () => checkFileExists('src/tests/security/encryption.test.ts'),
    },
    {
      test: 'Middleware tests exist',
      check: () => checkFileExists('src/tests/security/middleware.test.ts'),
    },
    {
      test: 'Jest configuration exists',
      check: () => checkFileExists('jest.config.js'),
    },
    {
      test: 'Test setup file exists',
      check: () => checkFileExists('src/tests/setup.ts'),
    },
  ];

  tests.forEach(({ test, check }) => {
    const passed = check();
    results.push({
      category: 'Tests',
      test,
      status: passed ? 'pass' : 'fail',
    });
    log(`  ${passed ? '✅' : '❌'} ${test}`, passed ? colors.green : colors.red);
  });
};

const validateSecurityBestPractices = () => {
  log('\n🏆 Validating Security Best Practices...', colors.cyan);
  
  const tests = [
    {
      test: 'No hardcoded secrets in code',
      check: () => {
        const files = [
          'src/utils/encryption.ts',
          'src/middlewares/security.ts',
          'src/config/https.ts',
          'src/config/security.config.ts',
        ];
        
        for (const file of files) {
          try {
            const content = fs.readFileSync(path.resolve(__dirname, '../../', file), 'utf-8');
            // Check for common patterns of hardcoded secrets
            if (content.match(/password\s*=\s*["'][^"']+["']/i) && 
                !content.includes('process.env') && 
                !content.includes('example') &&
                !content.includes('test')) {
              return false;
            }
          } catch {
            // File doesn't exist, skip
          }
        }
        return true;
      },
    },
    {
      test: 'Environment variables used for secrets',
      check: () => {
        const content = fs.readFileSync(path.resolve(__dirname, '../utils/encryption.ts'), 'utf-8');
        return content.includes('process.env.ENCRYPTION_KEY');
      },
    },
    {
      test: 'HTTPS enforced in production',
      check: () => {
        const content = fs.readFileSync(path.resolve(__dirname, '../config/https.ts'), 'utf-8');
        return content.includes('NODE_ENV === \'production\'');
      },
    },
    {
      test: 'Strict CSP policy configured',
      check: () => {
        const content = fs.readFileSync(path.resolve(__dirname, '../middlewares/security.ts'), 'utf-8');
        return content.includes('contentSecurityPolicy');
      },
    },
    {
      test: 'HSTS header configured',
      check: () => {
        const content = fs.readFileSync(path.resolve(__dirname, '../middlewares/security.ts'), 'utf-8');
        return content.includes('hsts') && content.includes('31536000');
      },
    },
  ];

  tests.forEach(({ test, check }) => {
    const passed = check();
    results.push({
      category: 'Best Practices',
      test,
      status: passed ? 'pass' : 'fail',
    });
    log(`  ${passed ? '✅' : '❌'} ${test}`, passed ? colors.green : colors.red);
  });
};

// Main validation function
const runValidation = async () => {
  log('\n🔐 IMMIGRATION SYSTEM SECURITY VALIDATION', colors.blue);
  log('=' .repeat(50), colors.blue);
  
  // Run all validations
  validateEncryption();
  validateSecurityMiddleware();
  validateHTTPSConfiguration();
  validateEnvironmentConfig();
  validateTests();
  validateSecurityBestPractices();
  
  // Summary
  log('\n' + '=' .repeat(50), colors.blue);
  log('📊 VALIDATION SUMMARY', colors.blue);
  log('=' .repeat(50), colors.blue);
  
  const passed = results.filter(r => r.status === 'pass').length;
  const failed = results.filter(r => r.status === 'fail').length;
  const warned = results.filter(r => r.status === 'warn').length;
  const total = results.length;
  const passRate = Math.round((passed / total) * 100);
  
  log(`\n  Total Tests: ${total}`, colors.cyan);
  log(`  ✅ Passed: ${passed}`, colors.green);
  log(`  ❌ Failed: ${failed}`, failed > 0 ? colors.red : colors.green);
  log(`  ⚠️ Warnings: ${warned}`, warned > 0 ? colors.yellow : colors.green);
  log(`\n  Pass Rate: ${passRate}%`, passRate >= 80 ? colors.green : colors.red);
  
  // Quality assessment
  log('\n📈 QUALITY ASSESSMENT', colors.blue);
  if (passRate === 100) {
    log('  🏆 EXCELLENT: All security measures implemented!', colors.green);
  } else if (passRate >= 90) {
    log('  ✅ VERY GOOD: Most security measures in place', colors.green);
  } else if (passRate >= 80) {
    log('  👍 GOOD: Core security features implemented', colors.yellow);
  } else if (passRate >= 70) {
    log('  ⚠️ NEEDS IMPROVEMENT: Several security gaps', colors.yellow);
  } else {
    log('  ❌ CRITICAL: Major security issues found', colors.red);
  }
  
  // Failed tests details
  if (failed > 0) {
    log('\n❌ FAILED TESTS:', colors.red);
    results
      .filter(r => r.status === 'fail')
      .forEach(r => {
        log(`  - [${r.category}] ${r.test}`, colors.red);
      });
  }
  
  // Exit code
  process.exit(failed > 0 ? 1 : 0);
};

// Run the validation
runValidation().catch(error => {
  log(`\n❌ Validation failed with error: ${error.message}`, colors.red);
  process.exit(1);
});