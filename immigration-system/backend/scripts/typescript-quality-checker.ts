#!/usr/bin/env ts-node

/**
 * TypeScript质量检查器
 * 
 * 自动化的TypeScript代码质量检查和报告工具
 * 集成ESLint、TypeScript编译器和测试覆盖率检查
 */

import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

interface QualityMetrics {
  readonly timestamp: Date;
  readonly typeScriptErrors: number;
  readonly eslintErrors: number;
  readonly eslintWarnings: number;
  readonly testCoverage: number;
  readonly buildTime: number;
  readonly anyTypeCount: number;
  readonly technicalDebtScore: number;
}

interface QualityReport {
  readonly metrics: QualityMetrics;
  readonly status: 'pass' | 'warning' | 'fail';
  readonly recommendations: string[];
  readonly blockers: string[];
}

export class TypeScriptQualityChecker {
  private readonly srcPath = path.join(process.cwd(), 'src');
  private readonly reportPath = path.join(process.cwd(), 'quality-reports');

  constructor() {
    // 确保报告目录存在
    if (!fs.existsSync(this.reportPath)) {
      fs.mkdirSync(this.reportPath, { recursive: true });
    }
  }

  // 🔍 主要质量检查入口
  async runQualityCheck(): Promise<QualityReport> {
    console.log('🔍 Starting TypeScript quality check...');
    
    const metrics = await this.collectMetrics();
    const report = this.generateReport(metrics);
    
    await this.saveReport(report);
    this.printSummary(report);
    
    return report;
  }

  // 📊 收集质量指标
  private async collectMetrics(): Promise<QualityMetrics> {
    const startTime = Date.now();
    
    const [
      typeScriptErrors,
      { errors: eslintErrors, warnings: eslintWarnings },
      testCoverage,
      anyTypeCount
    ] = await Promise.all([
      this.checkTypeScriptErrors(),
      this.checkESLintIssues(),
      this.getTestCoverage(),
      this.countAnyUsage()
    ]);
    
    const buildTime = Date.now() - startTime;
    const technicalDebtScore = this.calculateTechnicalDebtScore({
      typeScriptErrors,
      eslintErrors,
      eslintWarnings,
      testCoverage,
      anyTypeCount
    });

    return {
      timestamp: new Date(),
      typeScriptErrors,
      eslintErrors,
      eslintWarnings,
      testCoverage,
      buildTime,
      anyTypeCount,
      technicalDebtScore
    };
  }

  // 🔧 TypeScript类型检查
  private async checkTypeScriptErrors(): Promise<number> {
    try {
      execSync('npm run typecheck', { stdio: 'pipe' });
      return 0;
    } catch (error: unknown) {
      if (error instanceof Error && 'stdout' in error) {
        const output = (error as any).stdout?.toString() || '';
        const errorMatches = output.match(/error TS\d+/g);
        return errorMatches?.length || 0;
      }
      return 1;
    }
  }

  // 🎯 ESLint问题检查
  private async checkESLintIssues(): Promise<{ errors: number; warnings: number }> {
    try {
      const output = execSync('npm run lint -- --format json', { 
        stdio: 'pipe',
        encoding: 'utf8'
      });
      
      const results = JSON.parse(output);
      let errors = 0;
      let warnings = 0;

      for (const result of results) {
        errors += result.errorCount || 0;
        warnings += result.warningCount || 0;
      }

      return { errors, warnings };
    } catch (error: unknown) {
      // 如果ESLint失败，尝试解析错误输出
      if (error instanceof Error && 'stderr' in error) {
        const stderr = (error as any).stderr?.toString() || '';
        const errorMatches = stderr.match(/\d+ error/g);
        const warningMatches = stderr.match /\d+ warning/g);
        
        const errors = errorMatches ? parseInt(errorMatches[0], 10) : 0;
        const warnings = warningMatches ? parseInt(warningMatches[0], 10) : 0;
        
        return { errors, warnings };
      }
      return { errors: 0, warnings: 0 };
    }
  }

  // 📈 测试覆盖率检查
  private async getTestCoverage(): Promise<number> {
    try {
      const coverageFile = path.join(process.cwd(), 'coverage', 'coverage-summary.json');
      
      if (fs.existsSync(coverageFile)) {
        const coverage = JSON.parse(fs.readFileSync(coverageFile, 'utf8'));
        return coverage.total?.statements?.pct || 0;
      }
      
      // 如果没有覆盖率文件，运行测试
      execSync('npm test -- --coverage', { stdio: 'inherit' });
      
      if (fs.existsSync(coverageFile)) {
        const coverage = JSON.parse(fs.readFileSync(coverageFile, 'utf8'));
        return coverage.total?.statements?.pct || 0;
      }
      
      return 0;
    } catch {
      return 0;
    }
  }

  // 🔢 统计any类型使用
  private async countAnyUsage(): Promise<number> {
    try {
      const output = execSync(
        `grep -r "\\: any" ${this.srcPath} --include="*.ts" --include="*.tsx"`,
        { encoding: 'utf8', stdio: 'pipe' }
      );
      
      return output.split('\n').filter(line => line.trim()).length;
    } catch {
      return 0;
    }
  }

  // 📊 计算技术债务分数
  private calculateTechnicalDebtScore(metrics: {
    typeScriptErrors: number;
    eslintErrors: number;
    eslintWarnings: number;
    testCoverage: number;
    anyTypeCount: number;
  }): number {
    const weights = {
      typeScriptErrors: 0.3,  // TypeScript错误权重最高
      eslintErrors: 0.25,     // ESLint错误权重
      eslintWarnings: 0.1,    // ESLint警告权重
      testCoverage: 0.2,      // 测试覆盖率权重
      anyTypeCount: 0.15      // any类型使用权重
    };

    const score = Math.min(
      metrics.typeScriptErrors * weights.typeScriptErrors * 2 +
      metrics.eslintErrors * weights.eslintErrors * 0.5 +
      metrics.eslintWarnings * weights.eslintWarnings * 0.1 +
      (100 - metrics.testCoverage) * weights.testCoverage +
      metrics.anyTypeCount * weights.anyTypeCount * 0.5,
      100
    );

    return Math.round(score);
  }

  // 📋 生成质量报告
  private generateReport(metrics: QualityMetrics): QualityReport {
    const blockers: string[] = [];
    const recommendations: string[] = [];
    let status: 'pass' | 'warning' | 'fail' = 'pass';

    // 阻塞性问题检查
    if (metrics.typeScriptErrors > 0) {
      blockers.push(`TypeScript编译错误: ${metrics.typeScriptErrors}个`);
      status = 'fail';
    }

    if (metrics.eslintErrors > 50) {
      blockers.push(`ESLint错误过多: ${metrics.eslintErrors}个 (限制: 50)`);
      status = 'fail';
    }

    if (metrics.testCoverage < 70) {
      blockers.push(`测试覆盖率不足: ${metrics.testCoverage}% (要求: 70%)`);
      status = 'fail';
    }

    // 警告级别问题
    if (metrics.eslintWarnings > 20 && status === 'pass') {
      recommendations.push(`ESLint警告较多: ${metrics.eslintWarnings}个，建议清理`);
      status = 'warning';
    }

    if (metrics.anyTypeCount > 10 && status !== 'fail') {
      recommendations.push(`any类型使用较多: ${metrics.anyTypeCount}个，建议渐进清理`);
      if (status === 'pass') status = 'warning';
    }

    if (metrics.technicalDebtScore > 60 && status !== 'fail') {
      recommendations.push(`技术债务分数较高: ${metrics.technicalDebtScore}/100，建议关注`);
      if (status === 'pass') status = 'warning';
    }

    // 改进建议
    if (metrics.buildTime > 30000) {
      recommendations.push('构建时间较长，考虑优化编译配置');
    }

    if (blockers.length === 0 && recommendations.length === 0) {
      recommendations.push('代码质量良好，继续保持！');
    }

    return {
      metrics,
      status,
      recommendations,
      blockers
    };
  }

  // 💾 保存质量报告
  private async saveReport(report: QualityReport): Promise<void> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const reportFile = path.join(this.reportPath, `quality-report-${timestamp}.json`);
    
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
    
    // 保存最新报告副本
    const latestReportFile = path.join(this.reportPath, 'latest-quality-report.json');
    fs.writeFileSync(latestReportFile, JSON.stringify(report, null, 2));
  }

  // 📄 打印质量摘要
  private printSummary(report: QualityReport): void {
    const { metrics, status, recommendations, blockers } = report;
    
    console.log('\n📊 TypeScript质量检查报告');
    console.log('=' .repeat(50));
    
    console.log(`📅 检查时间: ${metrics.timestamp.toLocaleString('zh-CN')}`);
    console.log(`⏱️  构建耗时: ${metrics.buildTime}ms`);
    console.log(`🎯 整体状态: ${this.getStatusEmoji(status)} ${status.toUpperCase()}`);
    console.log(`📈 技术债务: ${metrics.technicalDebtScore}/100`);
    
    console.log('\n📋 详细指标:');
    console.log(`  TypeScript错误: ${metrics.typeScriptErrors}`);
    console.log(`  ESLint错误: ${metrics.eslintErrors}`);
    console.log(`  ESLint警告: ${metrics.eslintWarnings}`);
    console.log(`  测试覆盖率: ${metrics.testCoverage}%`);
    console.log(`  any类型使用: ${metrics.anyTypeCount}个`);

    if (blockers.length > 0) {
      console.log('\n🚨 阻塞性问题:');
      blockers.forEach(blocker => console.log(`  ❌ ${blocker}`));
    }

    if (recommendations.length > 0) {
      console.log('\n💡 改进建议:');
      recommendations.forEach(rec => console.log(`  🔧 ${rec}`));
    }

    console.log('\n🔗 相关命令:');
    console.log('  npm run typecheck    # TypeScript类型检查');
    console.log('  npm run lint         # ESLint代码检查');
    console.log('  npm run lint:fix     # 自动修复ESLint问题');
    console.log('  npm test -- --coverage # 运行测试并生成覆盖率');
    
    console.log('=' .repeat(50));
  }

  private getStatusEmoji(status: string): string {
    switch (status) {
      case 'pass': return '✅';
      case 'warning': return '⚠️';
      case 'fail': return '❌';
      default: return '❓';
    }
  }
}

// 🚀 命令行执行入口
if (require.main === module) {
  const checker = new TypeScriptQualityChecker();
  
  checker.runQualityCheck()
    .then(report => {
      process.exit(report.status === 'fail' ? 1 : 0);
    })
    .catch(error => {
      console.error('❌ 质量检查执行失败:', error);
      process.exit(1);
    });
}

export { TypeScriptQualityChecker, QualityMetrics, QualityReport };