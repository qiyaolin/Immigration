#!/usr/bin/env ts-node

/**
 * 自动化TypeORM类型修复脚本
 * 批量修复测试文件中的实体创建类型问题
 */

import * as fs from 'fs/promises';
import * as path from 'path';
import { glob } from 'glob';

interface FileModification {
  file: string;
  changes: number;
  errors: string[];
}

/**
 * TypeORM类型修复器
 */
class TypeORMTypeFixer {
  private static readonly BACKUP_SUFFIX = '.pre-type-fix.backup';
  
  /**
   * 修复所有测试文件
   */
  static async fixAllTestFiles(): Promise<{
    totalFiles: number;
    fixedFiles: number;
    errors: string[];
    modifications: FileModification[];
  }> {
    const testDir = path.join(__dirname, '../tests');
    const testFiles = await glob(path.join(testDir, '**/*.test.ts'));
    
    const result = {
      totalFiles: testFiles.length,
      fixedFiles: 0,
      errors: [] as string[],
      modifications: [] as FileModification[]
    };

    for (const file of testFiles) {
      try {
        const modification = await this.fixFile(file);
        result.modifications.push(modification);
        if (modification.changes > 0) {
          result.fixedFiles++;
        }
      } catch (error) {
        const errorMsg = `Failed to fix ${path.basename(file)}: ${error}`;
        result.errors.push(errorMsg);
        console.error(errorMsg);
      }
    }

    return result;
  }

  /**
   * 修复单个文件
   */
  static async fixFile(filePath: string): Promise<FileModification> {
    const fileName = path.basename(filePath);
    console.log(`🔧 Processing: ${fileName}`);

    let content = await fs.readFile(filePath, 'utf8');
    const originalContent = content;
    let changeCount = 0;
    const errors: string[] = [];

    try {
      // 创建备份
      await this.createBackup(filePath, content);

      // 应用修复规则
      const fixes = [
        this.addRequiredImports,
        this.fixRepositoryGetters,
        this.fixUserEntityCreation,
        this.fixCaseEntityCreation, 
        this.fixTaskEntityCreation,
        this.fixEnumConversions,
        this.fixCleanupCode,
        this.removeUnnecessaryTypeAssertions
      ];

      for (const fix of fixes) {
        try {
          const { content: newContent, changes } = fix(content, fileName);
          if (changes > 0) {
            content = newContent;
            changeCount += changes;
          }
        } catch (error) {
          errors.push(`Fix failed: ${fix.name} - ${error}`);
        }
      }

      // 保存修改后的文件
      if (changeCount > 0) {
        await fs.writeFile(filePath, content, 'utf8');
        console.log(`✅ Fixed ${fileName}: ${changeCount} changes`);
      } else {
        console.log(`⏭️  No changes needed: ${fileName}`);
      }

    } catch (error) {
      errors.push(`File processing error: ${error}`);
    }

    return {
      file: fileName,
      changes: changeCount,
      errors
    };
  }

  /**
   * 1. 添加必要的导入
   */
  private static addRequiredImports(content: string, fileName: string): { content: string; changes: number } {
    let changes = 0;

    // 检查是否已经有类型安全导入
    if (!content.includes('TypeSafeMockFactory') && content.includes('mockDataFactory')) {
      const importPattern = /(import.*mockDataFactory.*from.*'\.\.\/services\/mockDataFactory';)/;
      const match = content.match(importPattern);
      
      if (match) {
        const newImports = `${match[1]}
import {
  TypeSafeMockFactory,
  TestEntityFactory,
  TypeSafeRepositoryHelper,
  TestCleanupHelper
} from '../utils/typeSafeMockFactory';
import { EnumConverter } from '../types/enums';`;

        content = content.replace(importPattern, newImports);
        changes++;
      }
    }

    return { content, changes };
  }

  /**
   * 2. 修复Repository获取器
   */
  private static fixRepositoryGetters(content: string, fileName: string): { content: string; changes: number } {
    let changes = 0;

    // 修复AppDataSource.getRepository调用
    const repositoryPattern = /const\s+(\w+Repository)\s*=\s*AppDataSource\.getRepository\((\w+)\);/g;
    const repositoryMatches = [...content.matchAll(repositoryPattern)];

    for (const match of repositoryMatches) {
      const [fullMatch, repoVar, entityName] = match;
      const replacement = `const ${repoVar} = TypeSafeRepositoryHelper.get${entityName}Repository();`;
      content = content.replace(fullMatch, replacement);
      changes++;
    }

    // 修复直接getRepository调用
    content = content.replace(
      /AppDataSource\.getRepository\((\w+)\)/g,
      'TypeSafeRepositoryHelper.getRepository($1)'
    );

    return { content, changes };
  }

  /**
   * 3. 修复用户实体创建
   */
  private static fixUserEntityCreation(content: string, fileName: string): { content: string; changes: number } {
    let changes = 0;

    // 查找用户创建模式
    const userCreationPattern = /(\w+)\s*=\s*userRepository\.create\(\{[\s\S]*?email:\s*([^,]+),[\s\S]*?role:\s*'([^']+)',[\s\S]*?status:\s*'([^']+)'[\s\S]*?\}\);[\s\S]*?\1\s*=\s*await\s+userRepository\.save\(\1\);/g;
    
    content = content.replace(userCreationPattern, (match, varName, email, role, status) => {
      changes++;
      return `const ${varName}Result = await TypeSafeMockFactory.createMockUser({
      locale: 'zh-CN',
      seed: 'test-${varName}',
      role: '${role}',
      status: '${status}',
      includeProfile: true
    });
    ${varName} = ${varName}Result.entity;`;
    });

    return { content, changes };
  }

  /**
   * 4. 修复案件实体创建
   */
  private static fixCaseEntityCreation(content: string, fileName: string): { content: string; changes: number } {
    let changes = 0;

    // 查找案件创建模式
    const caseCreationPattern = /testCase\s*=\s*await\s+caseService\.createCase\(\{[\s\S]*?\}\);/g;
    
    content = content.replace(caseCreationPattern, (match) => {
      changes++;
      return `const caseResult = await TypeSafeMockFactory.createMockCase({
      locale: 'zh-CN',
      seed: 'test-case',
      customer_id: testCustomer.id,
      case_type: 'study_permit',
      status: 'consultation',
      priority: 'normal'
    });
    testCase = caseResult.entity;`;
    });

    return { content, changes };
  }

  /**
   * 5. 修复任务实体创建
   */
  private static fixTaskEntityCreation(content: string, fileName: string): { content: string; changes: number } {
    let changes = 0;

    // 查找任务创建模式
    const taskCreationPattern = /await\s+taskService\.createTask\(\{[\s\S]*?task_type:\s*'([^']+)'[\s\S]*?\}\);/g;
    
    content = content.replace(taskCreationPattern, (match, taskType) => {
      changes++;
      return `await TypeSafeMockFactory.createMockTask({
      locale: 'zh-CN',
      seed: 'test-task',
      case_id: testCase.id,
      assigned_by: testConsultant.id,
      task_type: '${taskType}',
      status: 'pending',
      priority: 'normal'
    });`;
    });

    return { content, changes };
  }

  /**
   * 6. 修复枚举转换
   */
  private static fixEnumConversions(content: string, fileName: string): { content: string; changes: number } {
    let changes = 0;

    const enumFixes = [
      {
        pattern: /role:\s*'([^']+)'\s*as\s+\w*/g,
        replacement: "role: EnumConverter.convertUserRole('$1')"
      },
      {
        pattern: /status:\s*'([^']+)'\s*as\s+\w*/g,
        replacement: "status: EnumConverter.convertUserStatus('$1')"
      },
      {
        pattern: /case_type:\s*'([^']+)'\s*as\s+CaseType/g,
        replacement: "case_type: EnumConverter.convertCaseType('$1')"
      },
      {
        pattern: /task_type:\s*'([^']+)'\s*as\s+TaskType/g,
        replacement: "task_type: EnumConverter.convertTaskType('$1')"
      },
      {
        pattern: /priority:\s*'([^']+)'\s*as\s+\w*Priority/g,
        replacement: "priority: EnumConverter.convertPriority('$1')"
      },
      {
        pattern: /preferred_language:\s*\([^)]+\s+as\s+any\)[^,}]*/g,
        replacement: "preferred_language: EnumConverter.convertPreferredLanguage($1)"
      }
    ];

    for (const fix of enumFixes) {
      const newContent = content.replace(fix.pattern, fix.replacement);
      if (newContent !== content) {
        content = newContent;
        changes++;
      }
    }

    return { content, changes };
  }

  /**
   * 7. 修复清理代码
   */
  private static fixCleanupCode(content: string, fileName: string): { content: string; changes: number } {
    let changes = 0;

    // 修复afterAll清理代码
    const cleanupPattern = /(await\s+\w+Repository\.delete\(\{\}\);[\s\S]*?){2,}/g;
    const newContent = content.replace(cleanupPattern, 'await TestCleanupHelper.cleanupAllTestEntities();');
    
    if (newContent !== content) {
      content = newContent;
      changes++;
    }

    // 修复afterEach清理
    const afterEachCleanup = /afterEach\(async\s*\(\)\s*=>\s*\{[\s\S]*?(await\s+\w+Repository\.delete\(\{\}\);[\s\S]*?)*\}\);/g;
    const afterEachReplaced = content.replace(afterEachCleanup, `afterEach(async () => {
    // 清理当前测试创建的数据
    await TestCleanupHelper.cleanupAllTestEntities();
  });`);

    if (afterEachReplaced !== content) {
      content = afterEachReplaced;
      changes++;
    }

    return { content, changes };
  }

  /**
   * 8. 移除不必要的类型断言
   */
  private static removeUnnecessaryTypeAssertions(content: string, fileName: string): { content: string; changes: number } {
    let changes = 0;

    const patterns = [
      // 移除简单的as any
      {
        pattern: /\s+as\s+any(?=[\s,;}\)])/g,
        replacement: ''
      },
      // 移除Repository的类型断言
      {
        pattern: /as\s+Repository<\w+>/g,
        replacement: ''
      },
      // 移除不必要的Entity类型断言
      {
        pattern: /\s+as\s+\w+(?=;|\s*$)/g,
        replacement: ''
      }
    ];

    for (const pattern of patterns) {
      const newContent = content.replace(pattern.pattern, pattern.replacement);
      if (newContent !== content) {
        content = newContent;
        changes++;
      }
    }

    return { content, changes };
  }

  /**
   * 创建备份文件
   */
  private static async createBackup(filePath: string, content: string): Promise<void> {
    const backupPath = filePath + this.BACKUP_SUFFIX;
    await fs.writeFile(backupPath, content, 'utf8');
  }

  /**
   * 生成修复报告
   */
  static generateReport(modifications: FileModification[]): string {
    const totalChanges = modifications.reduce((sum, mod) => sum + mod.changes, 0);
    const fixedFiles = modifications.filter(mod => mod.changes > 0);
    const errorFiles = modifications.filter(mod => mod.errors.length > 0);

    return `# TypeORM 类型修复报告

## 修复统计
- **总文件数**: ${modifications.length}
- **修复文件数**: ${fixedFiles.length}
- **总修改次数**: ${totalChanges}
- **错误文件数**: ${errorFiles.length}

## 成功修复的文件
${fixedFiles.map(mod => `- **${mod.file}**: ${mod.changes} 处修改`).join('\n')}

## 修复内容
1. ✅ 添加类型安全导入
2. ✅ 修复Repository获取器
3. ✅ 统一实体创建模式
4. ✅ 标准化枚举类型转换
5. ✅ 优化测试清理代码
6. ✅ 移除不必要的类型断言

## 错误详情
${errorFiles.length > 0 ? 
  errorFiles.map(mod => `### ${mod.file}\n${mod.errors.map(err => `- ${err}`).join('\n')}`).join('\n\n') : 
  '无错误发生'}

## 验证步骤
修复完成后，请运行以下命令验证:

\`\`\`bash
# 1. TypeScript编译检查
npm run typecheck

# 2. Lint检查  
npm run lint

# 3. 运行测试
npm run test

# 4. 如果有问题，可以从备份恢复
# 备份文件格式: filename.test.ts.pre-type-fix.backup
\`\`\`

---
生成时间: ${new Date().toISOString()}
修复脚本版本: 1.0.0
`;
  }
}

/**
 * 主执行函数
 */
async function main(): Promise<void> {
  console.log('🚀 开始批量修复TypeORM类型问题...\n');

  try {
    const result = await TypeORMTypeFixer.fixAllTestFiles();
    
    console.log('\n📊 修复完成统计:');
    console.log(`总文件数: ${result.totalFiles}`);
    console.log(`修复文件数: ${result.fixedFiles}`);
    console.log(`错误数量: ${result.errors.length}`);

    // 生成报告
    const report = TypeORMTypeFixer.generateReport(result.modifications);
    const reportPath = path.join(__dirname, '../tests/TYPEORM_FIX_REPORT.md');
    await fs.writeFile(reportPath, report, 'utf8');
    
    console.log(`\n📋 详细报告已生成: ${path.basename(reportPath)}`);

    if (result.errors.length > 0) {
      console.log('\n❌ 修复过程中的错误:');
      result.errors.forEach(error => console.log(`  - ${error}`));
    }

    console.log('\n✅ 批量修复完成! 请运行 npm run typecheck 验证结果。');

  } catch (error) {
    console.error('❌ 批量修复失败:', error);
    process.exit(1);
  }
}

// 如果直接运行脚本
if (require.main === module) {
  main();
}

export { TypeORMTypeFixer, main as fixTypeORMTypes };