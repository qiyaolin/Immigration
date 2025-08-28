/**
 * 安全配置检查工具
 * 用于验证系统安全配置的完整性
 */

import { SecurityEnhancer, SQLInjectionProtector, XSSProtector } from './validation';

export interface SecurityCheckResult {
  passed: boolean;
  score: number;
  issues: string[];
  recommendations: string[];
}

export class SecurityChecker {
  
  /**
   * 执行完整的安全检查
   */
  static performSecurityCheck(): SecurityCheckResult {
    const result: SecurityCheckResult = {
      passed: true,
      score: 100,
      issues: [],
      recommendations: []
    };
    
    // 检查环境变量安全配置
    this.checkEnvironmentSecurity(result);
    
    // 检查验证组件功能
    this.checkValidationComponents(result);
    
    // 检查安全增强功能
    this.checkSecurityEnhancements(result);
    
    // 计算最终分数
    result.score = Math.max(0, 100 - (result.issues.length * 10));
    result.passed = result.score >= 80;
    
    return result;
  }
  
  /**
   * 检查环境变量安全配置
   */
  private static checkEnvironmentSecurity(result: SecurityCheckResult): void {
    const requiredSecurityEnvs = [
      'JWT_SECRET',
      'ENCRYPTION_KEY',
      'DB_PASSWORD',
      'REDIS_PASSWORD'
    ];
    
    for (const envVar of requiredSecurityEnvs) {
      if (!process.env[envVar] || process.env[envVar] === 'dev-' + envVar.toLowerCase()) {
        result.issues.push(`Missing or insecure ${envVar}`);
        result.recommendations.push(`Set secure ${envVar} in environment variables`);
      }
    }
    
    // 检查生产环境安全设置
    if (process.env.NODE_ENV === 'production') {
      if (process.env.RATE_LIMIT_ENABLED !== 'true') {
        result.issues.push('Rate limiting disabled in production');
        result.recommendations.push('Enable rate limiting for production environment');
      }
      
      if (process.env.VIRUS_SCAN_ENABLED !== 'true') {
        result.recommendations.push('Consider enabling virus scanning for production');
      }
    }
  }
  
  /**
   * 检查验证组件功能
   */
  private static checkValidationComponents(result: SecurityCheckResult): void {
    // 测试SQL注入检测
    const sqlTestCases = [
      "'; DROP TABLE users; --",
      "' OR '1'='1",
      "UNION SELECT * FROM passwords"
    ];
    
    for (const testCase of sqlTestCases) {
      if (!SQLInjectionProtector.detectSQLInjection(testCase)) {
        result.issues.push(`SQL injection detection failed for: ${testCase.substring(0, 20)}...`);
        result.recommendations.push('Review and strengthen SQL injection detection patterns');
      }
    }
    
    // 测试XSS检测
    const xssTestCases = [
      "<script>alert('xss')</script>",
      "javascript:alert('xss')",
      "<img onerror='alert(1)' src='x'>"
    ];
    
    for (const testCase of xssTestCases) {
      if (!XSSProtector.detectXSS(testCase)) {
        result.issues.push(`XSS detection failed for: ${testCase.substring(0, 20)}...`);
        result.recommendations.push('Review and strengthen XSS detection patterns');
      }
    }
  }
  
  /**
   * 检查安全增强功能
   */
  private static checkSecurityEnhancements(result: SecurityCheckResult): void {
    // 测试可疑User-Agent检测
    const suspiciousAgents = [
      'curl/7.68.0',
      'wget',
      '<script>alert(1)</script>',
      ''
    ];
    
    for (const agent of suspiciousAgents) {
      if (!SecurityEnhancer.isSuspiciousUserAgent(agent)) {
        result.issues.push(`Suspicious user agent not detected: ${agent || 'empty'}`);
        result.recommendations.push('Review user agent detection patterns');
      }
    }
    
    // 测试IP验证功能
    const testIP = '192.168.1.1';
    const allowedIPs = ['192.168.1.0/24'];
    
    if (!SecurityEnhancer.isAllowedIP(testIP, allowedIPs)) {
      result.issues.push('IP CIDR validation not working correctly');
      result.recommendations.push('Review IP validation logic');
    }
  }
  
  /**
   * 生成安全报告
   */
  static generateSecurityReport(): string {
    const checkResult = this.performSecurityCheck();
    
    let report = '\n=== 系统安全检查报告 ===\n\n';
    report += `总体安全评分: ${checkResult.score}/100\n`;
    report += `安全状态: ${checkResult.passed ? '✅ 通过' : '❌ 需要改进'}\n\n`;
    
    if (checkResult.issues.length > 0) {
      report += '🚨 发现的安全问题:\n';
      checkResult.issues.forEach((issue, index) => {
        report += `  ${index + 1}. ${issue}\n`;
      });
      report += '\n';
    }
    
    if (checkResult.recommendations.length > 0) {
      report += '💡 安全建议:\n';
      checkResult.recommendations.forEach((rec, index) => {
        report += `  ${index + 1}. ${rec}\n`;
      });
      report += '\n';
    }
    
    report += '=== 报告结束 ===\n';
    
    return report;
  }
}

// 如果直接运行此文件，执行安全检查
if (require.main === module) {
  console.log(SecurityChecker.generateSecurityReport());
}