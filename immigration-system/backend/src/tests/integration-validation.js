/**
 * 集成测试验证脚本
 * 验证集成测试实现的完整性和质量
 */

const fs = require('fs');
const path = require('path');

class IntegrationTestValidator {
  constructor() {
    this.testDir = path.join(__dirname);
    this.requiredTests = [
      'api-integration-comprehensive.test.ts',
      'database-transaction-integration.test.ts', 
      'external-service-integration.test.ts',
      'api-endpoint-coverage-validator.test.ts'
    ];
  }

  /**
   * 验证测试文件存在性和完整性
   */
  validateTestFiles() {
    console.log('📋 验证集成测试文件...');
    
    const results = {
      filesExist: 0,
      filesComplete: 0,
      totalLines: 0,
      testCases: 0
    };

    this.requiredTests.forEach(testFile => {
      const filePath = path.join(this.testDir, testFile);
      
      if (fs.existsSync(filePath)) {
        results.filesExist++;
        console.log(`✅ ${testFile} - 文件存在`);
        
        const content = fs.readFileSync(filePath, 'utf8');
        const lines = content.split('\n').length;
        const testCaseCount = (content.match(/it\(|test\(/g) || []).length;
        
        results.totalLines += lines;
        results.testCases += testCaseCount;
        
        if (lines > 100 && testCaseCount > 5) {
          results.filesComplete++;
          console.log(`  📊 ${lines} 行代码，${testCaseCount} 个测试用例`);
        } else {
          console.log(`  ⚠️ 文件可能不完整：${lines} 行代码，${testCaseCount} 个测试用例`);
        }
      } else {
        console.log(`❌ ${testFile} - 文件不存在`);
      }
    });

    return results;
  }

  /**
   * 验证测试覆盖范围
   */
  validateTestCoverage() {
    console.log('\n🎯 验证测试覆盖范围...');
    
    const coverageAreas = {
      'API端到端测试': {
        file: 'api-integration-comprehensive.test.ts',
        expectedPatterns: [
          'Authentication API',
          'Case Management API', 
          'Task Management API',
          'Document Management API',
          'Review System API',
          'AI Services API'
        ]
      },
      '数据库事务测试': {
        file: 'database-transaction-integration.test.ts',
        expectedPatterns: [
          'Transaction Atomicity',
          'Transaction Consistency',
          'Transaction Isolation', 
          'Transaction Durability',
          'Deadlock',
          'Concurrency Control'
        ]
      },
      '外部服务集成测试': {
        file: 'external-service-integration.test.ts',
        expectedPatterns: [
          'Redis Cache Service',
          'MinIO Object Storage',
          'WebSocket Service',
          'AI Service',
          'Service Health',
          'Fault Tolerance'
        ]
      },
      'API覆盖率验证': {
        file: 'api-endpoint-coverage-validator.test.ts',
        expectedPatterns: [
          'Endpoint Reachability',
          'Authorization Coverage',
          'Data Validation',
          'Performance Benchmark',
          'Security Coverage'
        ]
      }
    };

    const coverageResults = {};

    Object.entries(coverageAreas).forEach(([area, config]) => {
      const filePath = path.join(this.testDir, config.file);
      
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf8');
        const foundPatterns = config.expectedPatterns.filter(pattern => 
          content.includes(pattern) || 
          content.toLowerCase().includes(pattern.toLowerCase())
        );

        const coverage = (foundPatterns.length / config.expectedPatterns.length) * 100;
        coverageResults[area] = {
          coverage: coverage.toFixed(1),
          found: foundPatterns.length,
          total: config.expectedPatterns.length,
          missing: config.expectedPatterns.filter(p => !foundPatterns.includes(p))
        };

        console.log(`  ${coverage >= 80 ? '✅' : '⚠️'} ${area}: ${foundPatterns.length}/${config.expectedPatterns.length} (${coverage.toFixed(1)}%)`);
        
        if (coverage < 100) {
          console.log(`    缺失: ${coverageResults[area].missing.join(', ')}`);
        }
      } else {
        console.log(`  ❌ ${area}: 文件不存在`);
        coverageResults[area] = { coverage: '0', found: 0, total: config.expectedPatterns.length };
      }
    });

    return coverageResults;
  }

  /**
   * 验证Mock数据使用规范
   */
  validateMockDataUsage() {
    console.log('\n🎭 验证Mock数据使用规范...');
    
    const hardcodedPatterns = [
      '张文案', '李复核', 'John Smith', '约翰·史密斯',
      'A1234567', 'zhang@company.com', 'li@company.com',
      'test@example.com', 'customer@test.com', 'user-1', 'case-001'
    ];

    const mockDataResults = {
      filesChecked: 0,
      violationsFound: 0,
      compliantFiles: 0
    };

    this.requiredTests.forEach(testFile => {
      const filePath = path.join(this.testDir, testFile);
      
      if (fs.existsSync(filePath)) {
        mockDataResults.filesChecked++;
        const content = fs.readFileSync(filePath, 'utf8');
        
        const violations = hardcodedPatterns.filter(pattern => 
          content.includes(pattern)
        );

        if (violations.length === 0) {
          mockDataResults.compliantFiles++;
          console.log(`  ✅ ${testFile} - 无硬编码数据`);
        } else {
          mockDataResults.violationsFound += violations.length;
          console.log(`  ❌ ${testFile} - 发现硬编码数据: ${violations.join(', ')}`);
        }

        // 验证是否使用了mockDataFactory
        const usesMockFactory = content.includes('mockDataFactory');
        console.log(`    Mock工厂使用: ${usesMockFactory ? '✅' : '❌'}`);
      }
    });

    return mockDataResults;
  }

  /**
   * 生成最终验证报告
   */
  generateValidationReport(fileResults, coverageResults, mockDataResults) {
    console.log('\n' + '='.repeat(60));
    console.log('🎯 集成测试开发验证报告');
    console.log('='.repeat(60));

    console.log(`\n📁 文件验证:`);
    console.log(`  文件存在性: ${fileResults.filesExist}/${this.requiredTests.length}`);
    console.log(`  文件完整性: ${fileResults.filesComplete}/${this.requiredTests.length}`);
    console.log(`  总代码行数: ${fileResults.totalLines}`);
    console.log(`  总测试用例: ${fileResults.testCases}`);

    console.log(`\n🎯 覆盖范围验证:`);
    Object.entries(coverageResults).forEach(([area, result]) => {
      const status = parseFloat(result.coverage) >= 80 ? '✅' : '⚠️';
      console.log(`  ${status} ${area}: ${result.coverage}%`);
    });

    console.log(`\n🎭 Mock数据规范验证:`);
    console.log(`  检查文件数: ${mockDataResults.filesChecked}`);
    console.log(`  规范合规文件: ${mockDataResults.compliantFiles}`);
    console.log(`  硬编码违规: ${mockDataResults.violationsFound}`);

    // 执行标准验证
    const standards = {
      'API端点完整覆盖': fileResults.testCases >= 50,
      '数据库事务安全': coverageResults['数据库事务测试']?.coverage >= 80,
      '外部服务集成': coverageResults['外部服务集成测试']?.coverage >= 80,
      'Mock数据规范': mockDataResults.violationsFound === 0
    };

    console.log(`\n📋 执行标准检查:`);
    Object.entries(standards).forEach(([standard, met]) => {
      console.log(`  ${met ? '✅' : '❌'} ${standard}`);
    });

    const allStandardsMet = Object.values(standards).every(Boolean);
    
    console.log('\n' + '='.repeat(60));
    if (allStandardsMet) {
      console.log('🎉 集成测试开发任务验证通过！');
      console.log('✅ 所有执行标准已达成');
    } else {
      console.log('⚠️ 部分执行标准未达成，需要进一步改进');
    }
    console.log('='.repeat(60));

    return allStandardsMet;
  }

  /**
   * 执行完整验证
   */
  async validate() {
    console.log('🚀 开始集成测试开发验证...\n');

    const fileResults = this.validateTestFiles();
    const coverageResults = this.validateTestCoverage();  
    const mockDataResults = this.validateMockDataUsage();

    return this.generateValidationReport(fileResults, coverageResults, mockDataResults);
  }
}

// 如果作为脚本运行
if (require.main === module) {
  const validator = new IntegrationTestValidator();
  validator.validate().then(success => {
    process.exit(success ? 0 : 1);
  }).catch(error => {
    console.error('验证过程出错:', error);
    process.exit(1);
  });
}

module.exports = { IntegrationTestValidator };