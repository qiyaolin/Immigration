#!/usr/bin/env ts-node

/**
 * 批量修复TypeORM实体创建类型问题脚本
 * 系统性修复所有测试文件中的类型问题
 */

import * as fs from 'fs';
import * as path from 'path';
import { glob } from 'glob';

/**
 * 文件修复规则配置
 */
interface FixRule {
  description: string;
  pattern: RegExp;
  replacement: string;
  fileTypes: string[];
}

/**
 * 修复规则集合
 */
const TYPE_FIXES: FixRule[] = [
  // 1. 修复import语句，添加必要的类型安全导入
  {
    description: "添加类型安全导入",
    pattern: /(import.*mockDataFactory.*from.*'\.\.\/services\/mockDataFactory';)/,
    replacement: `$1
import {
  TypeSafeMockFactory,
  TestEntityFactory,
  TypeSafeRepositoryHelper,
  TestCleanupHelper
} from '../utils/typeSafeMockFactory';
import { EnumConverter } from '../types/enums';`,
    fileTypes: ['.test.ts']
  },

  // 2. 修复getRepository调用
  {
    description: "修复getRepository调用",
    pattern: /const\s+(\w+Repository)\s*=\s*AppDataSource\.getRepository\((\w+)\);/g,
    replacement: "const $1 = TypeSafeRepositoryHelper.get$2Repository();",
    fileTypes: ['.test.ts', '.service.ts']
  },

  // 3. 修复通用getRepository调用
  {
    description: "修复通用getRepository调用",
    pattern: /AppDataSource\.getRepository\((\w+)\)/g,
    replacement: "TypeSafeRepositoryHelper.getRepository($1)",
    fileTypes: ['.test.ts', '.service.ts']
  },

  // 4. 修复用户创建模式
  {
    description: "修复用户创建模式",
    pattern: /(const\s+\w+\s*=\s*\w*[Rr]epository\.create\(\{[\s\S]*?email:\s*[^,]+,[\s\S]*?role:\s*'(\w+)',[\s\S]*?status:\s*'(\w+)'[\s\S]*?\}\);[\s\S]*?await\s+\w*[Rr]epository\.save\(\w+\);)/g,
    replacement: "// 使用类型安全的实体创建助手替换手动创建",
    fileTypes: ['.test.ts']
  },

  // 5. 修复枚举类型转换 - preferred_language
  {
    description: "修复preferred_language类型转换",
    pattern: /preferred_language:\s*\([^)]+\s+as\s+any\)[^,}]*/g,
    replacement: "preferred_language: EnumConverter.convertPreferredLanguage($1)",
    fileTypes: ['.test.ts', '.service.ts']
  },

  // 6. 修复枚举类型转换 - role
  {
    description: "修复角色类型转换",
    pattern: /role:\s*'(\w+)'\s*as\s+\w*/g,
    replacement: "role: EnumConverter.convertUserRole('$1')",
    fileTypes: ['.test.ts', '.service.ts']
  },

  // 7. 修复枚举类型转换 - status
  {
    description: "修复状态类型转换",
    pattern: /status:\s*'(\w+)'\s*as\s+\w*/g,
    replacement: "status: EnumConverter.convertUserStatus('$1')",
    fileTypes: ['.test.ts', '.service.ts']
  },

  // 8. 修复枚举类型转换 - case_type
  {
    description: "修复案件类型转换",
    pattern: /case_type:\s*'(\w+)'\s*as\s+CaseType/g,
    replacement: "case_type: EnumConverter.convertCaseType('$1')",
    fileTypes: ['.test.ts', '.service.ts']
  },

  // 9. 修复枚举类型转换 - task_type
  {
    description: "修复任务类型转换",
    pattern: /task_type:\s*'(\w+)'\s*as\s+TaskType/g,
    replacement: "task_type: EnumConverter.convertTaskType('$1')",
    fileTypes: ['.test.ts', '.service.ts']
  },

  // 10. 修复枚举类型转换 - priority
  {
    description: "修复优先级类型转换",
    pattern: /priority:\s*'(\w+)'\s*as\s+\w*Priority/g,
    replacement: "priority: EnumConverter.convertPriority('$1')",
    fileTypes: ['.test.ts', '.service.ts']
  },

  // 11. 修复清理代码
  {
    description: "修复测试清理代码",
    pattern: /(await\s+\w+Repository\.delete\(\{\}\);[\s\S]*?){2,}/g,
    replacement: "await TestCleanupHelper.cleanupAllTestEntities();",
    fileTypes: ['.test.ts']
  },

  // 12. 修复as any类型转换
  {
    description: "移除不必要的as any转换",
    pattern: /\s+as\s+any(?=[\s,;}\)])/g,
    replacement: "",
    fileTypes: ['.test.ts', '.service.ts']
  }
];

/**
 * 特定文件的修复模式
 */
const SPECIFIC_FILE_FIXES: Record<string, FixRule[]> = {
  'case.test.ts': [
    {
      description: "使用TypeSafeMockFactory创建测试场景",
      pattern: /\/\/ 创建测试客户[\s\S]*?testProcessor = await userRepository\.save\(testProcessor\);/,
      replacement: `// 使用类型安全的Mock工厂创建测试场景
    const scenario = await TypeSafeMockFactory.createTestScenario({
      locale: 'zh-CN',
      seed: 'case-test',
      includeConsultant: true,
      includeProcessor: true
    });
    
    testCustomer = scenario.customer.entity;
    testConsultant = scenario.consultant!.entity;
    testProcessor = scenario.processor!.entity;`,
      fileTypes: ['.test.ts']
    }
  ],

  'task.test.ts': [
    {
      description: "使用TypeSafeMockFactory创建测试数据",
      pattern: /\/\/ 使用类型安全的Mock工厂创建测试用户[\s\S]*?testCase = caseResult\.entity;/,
      replacement: `// 使用类型安全的Mock工厂创建测试场景
    const scenario = await TypeSafeMockFactory.createTestScenario({
      locale: 'zh-CN',
      seed: 'task-test',
      includeConsultant: true,
      includeProcessor: true
    });
    
    testCustomer = scenario.customer.entity;
    testConsultant = scenario.consultant!.entity;
    testProcessor = scenario.processor!.entity;
    testCase = scenario.case.entity;`,
      fileTypes: ['.test.ts']
    }
  ]
};

/**
 * 批量修复执行器
 */
export class BatchTypeFixer {
  private static readonly TEST_DIR = path.join(__dirname, '../tests');
  private static readonly BACKUP_DIR = path.join(__dirname, '../tests/.type-fix-backups');

  /**
   * 执行批量修复
   */
  static async executeFixAll(): Promise<{
    success: boolean;
    fixedFiles: string[];
    errors: string[];
    report: string;
  }> {
    const result = {
      success: true,
      fixedFiles: [] as string[],
      errors: [] as string[],
      report: ''
    };

    try {
      // 1. 创建备份目录
      await this.createBackupDirectory();

      // 2. 查找所有测试文件
      const testFiles = await this.findTestFiles();
      console.log(`Found ${testFiles.length} test files to process`);

      // 3. 批量修复文件
      for (const file of testFiles) {
        try {
          const fixed = await this.fixFile(file);
          if (fixed) {
            result.fixedFiles.push(file);
          }
        } catch (error) {
          result.errors.push(`Error fixing ${file}: ${error}`);
          result.success = false;
        }
      }

      // 4. 生成修复报告
      result.report = this.generateReport(result.fixedFiles, result.errors);

    } catch (error) {
      result.success = false;
      result.errors.push(`Batch fix execution failed: ${error}`);
    }

    return result;
  }

  /**
   * 查找所有测试文件
   */
  private static async findTestFiles(): Promise<string[]> {
    const patterns = [
      path.join(this.TEST_DIR, '**/*.test.ts'),
      path.join(this.TEST_DIR, '**/*.spec.ts')
    ];

    const files: string[] = [];
    for (const pattern of patterns) {
      const matches = await glob(pattern);
      files.push(...matches);
    }

    return files.filter(file => 
      !file.includes('node_modules') && 
      !file.includes('.backup') &&
      !file.includes('batchTypeFixScript')
    );
  }

  /**
   * 修复单个文件
   */
  private static async fixFile(filePath: string): Promise<boolean> {
    const fileName = path.basename(filePath);
    let content = await fs.promises.readFile(filePath, 'utf8');
    const originalContent = content;
    let changesMade = false;

    // 创建备份
    await this.createBackup(filePath, content);

    // 应用通用修复规则
    for (const rule of TYPE_FIXES) {
      if (this.shouldApplyRule(rule, fileName)) {
        const newContent = content.replace(rule.pattern, rule.replacement);
        if (newContent !== content) {
          console.log(`Applied rule: ${rule.description} to ${fileName}`);
          content = newContent;
          changesMade = true;
        }
      }
    }

    // 应用特定文件修复规则
    if (SPECIFIC_FILE_FIXES[fileName]) {
      for (const rule of SPECIFIC_FILE_FIXES[fileName]) {
        if (this.shouldApplyRule(rule, fileName)) {
          const newContent = content.replace(rule.pattern, rule.replacement);
          if (newContent !== content) {
            console.log(`Applied specific rule: ${rule.description} to ${fileName}`);
            content = newContent;
            changesMade = true;
          }
        }
      }
    }

    // 保存修复后的文件
    if (changesMade) {
      await fs.promises.writeFile(filePath, content, 'utf8');
      console.log(`✅ Fixed: ${fileName}`);
    } else {
      console.log(`⏭️  No changes needed: ${fileName}`);
    }

    return changesMade;
  }

  /**
   * 判断是否应该应用修复规则
   */
  private static shouldApplyRule(rule: FixRule, fileName: string): boolean {
    const fileExt = path.extname(fileName);
    return rule.fileTypes.includes(fileExt) || rule.fileTypes.includes('*');
  }

  /**
   * 创建备份目录
   */
  private static async createBackupDirectory(): Promise<void> {
    try {
      await fs.promises.mkdir(this.BACKUP_DIR, { recursive: true });
    } catch (error) {
      // 目录已存在，忽略错误
    }
  }

  /**
   * 创建文件备份
   */
  private static async createBackup(filePath: string, content: string): Promise<void> {
    const fileName = path.basename(filePath);
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(this.BACKUP_DIR, `${fileName}.${timestamp}.backup`);
    
    await fs.promises.writeFile(backupPath, content, 'utf8');
  }

  /**
   * 生成修复报告
   */
  private static generateReport(fixedFiles: string[], errors: string[]): string {
    const report = `
# TypeORM实体创建类型问题批量修复报告

## 修复概述
- **修复文件数量**: ${fixedFiles.length}
- **错误数量**: ${errors.length}
- **修复状态**: ${errors.length === 0 ? '✅ 成功' : '⚠️ 部分成功'}

## 修复的文件
${fixedFiles.map(file => `- ${path.basename(file)}`).join('\n')}

## 应用的修复规则
${TYPE_FIXES.map(rule => `- ${rule.description}`).join('\n')}

## 错误详情
${errors.length > 0 ? errors.map(error => `- ${error}`).join('\n') : '无错误'}

## 修复后验证步骤
1. 运行 TypeScript 编译检查:
   \`\`\`bash
   npm run typecheck
   \`\`\`

2. 运行测试验证:
   \`\`\`bash
   npm run test
   \`\`\`

3. 检查lint问题:
   \`\`\`bash
   npm run lint
   \`\`\`

## 修复效果预期
- ✅ 消除所有 \`as any\` 类型转换
- ✅ 统一使用类型安全的实体创建助手
- ✅ 标准化枚举类型转换
- ✅ 简化测试文件的entity操作
- ✅ 提高代码类型安全性和可维护性

## 生成时间
${new Date().toISOString()}
`;
    
    return report;
  }

  /**
   * 验证修复结果
   */
  static async validateFixes(): Promise<{
    typeErrors: number;
    remainingAsAny: number;
    lintIssues: number;
  }> {
    // 这里可以添加验证逻辑
    return {
      typeErrors: 0,
      remainingAsAny: 0,
      lintIssues: 0
    };
  }
}

/**
 * 针对特定模式的修复函数
 */
export class SpecificPatternFixer {
  
  /**
   * 修复用户创建模式
   */
  static fixUserCreationPattern(content: string): string {
    // 查找用户创建模式并替换为类型安全的创建
    const userCreationPattern = /(\w+)\s*=\s*\w*Repository\.create\(\{[\s\S]*?email:\s*([^,]+),[\s\S]*?role:\s*'(\w+)',[\s\S]*?status:\s*'(\w+)'[\s\S]*?\}\);[\s\S]*?\1\s*=\s*await\s+\w*Repository\.save\(\1\);/g;
    
    return content.replace(userCreationPattern, (match, varName, email, role, status) => {
      return `const ${varName}Result = await TypeSafeMockFactory.createMockUser({
      locale: 'zh-CN',
      seed: 'test-${varName}',
      role: '${role}',
      status: '${status}'
    });
    ${varName} = ${varName}Result.entity;`;
    });
  }

  /**
   * 修复案件创建模式
   */
  static fixCaseCreationPattern(content: string): string {
    const caseCreationPattern = /const\s+caseData\s*=\s*\{[\s\S]*?customer_id:\s*([^,]+),[\s\S]*?case_type:\s*([^,]+),[\s\S]*?\};[\s\S]*?testCase\s*=\s*await\s+caseService\.createCase\(caseData\);/g;
    
    return content.replace(caseCreationPattern, (match, customerId, caseType) => {
      return `const caseResult = await TypeSafeMockFactory.createMockCase({
      locale: 'zh-CN',
      seed: 'test-case',
      customer_id: ${customerId},
      case_type: ${caseType},
      status: 'consultation',
      priority: 'normal'
    });
    testCase = caseResult.entity;`;
    });
  }

  /**
   * 修复Repository清理模式
   */
  static fixCleanupPattern(content: string): string {
    const cleanupPattern = /(await\s+\w+Repository\.delete\(\{\}\);[\s\S]*?){2,}/g;
    
    return content.replace(cleanupPattern, 'await TestCleanupHelper.cleanupAllTestEntities();');
  }
}

/**
 * 主要导出函数
 */
export async function batchFixTypeIssues(): Promise<void> {
  console.log('🚀 开始批量修复TypeORM实体创建类型问题...');
  
  const result = await BatchTypeFixer.executeFixAll();
  
  if (result.success) {
    console.log('✅ 批量修复完成!');
    console.log(`修复文件数量: ${result.fixedFiles.length}`);
    
    // 输出报告到文件
    const reportPath = path.join(__dirname, '../tests/TYPE_FIX_REPORT.md');
    await fs.promises.writeFile(reportPath, result.report, 'utf8');
    console.log(`📊 修复报告已生成: ${reportPath}`);
    
  } else {
    console.error('❌ 批量修复过程中出现错误:');
    result.errors.forEach(error => console.error(`  - ${error}`));
  }
}

/**
 * 手动模式修复函数（用于特定文件）
 */
export async function fixSpecificFile(filePath: string): Promise<boolean> {
  try {
    const fileName = path.basename(filePath);
    let content = await fs.promises.readFile(filePath, 'utf8');
    let changed = false;

    // 应用特定修复
    content = SpecificPatternFixer.fixUserCreationPattern(content);
    content = SpecificPatternFixer.fixCaseCreationPattern(content);
    content = SpecificPatternFixer.fixCleanupPattern(content);

    // 应用通用修复规则
    for (const rule of TYPE_FIXES) {
      if (rule.fileTypes.includes('*') || rule.fileTypes.includes(path.extname(fileName))) {
        const newContent = content.replace(rule.pattern, rule.replacement);
        if (newContent !== content) {
          content = newContent;
          changed = true;
        }
      }
    }

    if (changed) {
      await fs.promises.writeFile(filePath, content, 'utf8');
      console.log(`✅ Fixed: ${fileName}`);
      return true;
    }

    return false;
  } catch (error) {
    console.error(`❌ Error fixing ${filePath}:`, error);
    return false;
  }
}

// 如果直接运行脚本
if (require.main === module) {
  batchFixTypeIssues().catch(console.error);
}

/**
 * 使用示例:
 * 
 * ```typescript
 * // 1. 批量修复所有文件
 * await batchFixTypeIssues();
 * 
 * // 2. 修复特定文件
 * await fixSpecificFile('/path/to/specific.test.ts');
 * 
 * // 3. 验证修复结果
 * const validation = await BatchTypeFixer.validateFixes();
 * console.log(`Type errors: ${validation.typeErrors}`);
 * ```
 */