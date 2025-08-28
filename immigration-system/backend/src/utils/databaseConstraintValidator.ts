import { DataSource } from 'typeorm';

/**
 * 数据库约束验证结果接口
 */
export interface DatabaseConstraintValidationResult {
  isValid: boolean;
  errors: string[];
  constraintViolations: ConstraintViolation[];
  foreignKeyViolations: ForeignKeyViolation[];
}

/**
 * 约束违反详情接口
 */
export interface ConstraintViolation {
  tableName: string;
  columnName: string;
  constraintType: 'NOT_NULL' | 'UNIQUE' | 'CHECK' | 'FOREIGN_KEY';
  violationType: string;
  currentValue: any;
  expectedPattern?: string;
}

/**
 * 外键违反详情接口
 */
export interface ForeignKeyViolation {
  sourceTable: string;
  sourceColumn: string;
  targetTable: string;
  targetColumn: string;
  violatedValue: any;
  reason: 'REFERENCE_NOT_EXISTS' | 'CIRCULAR_REFERENCE' | 'INVALID_STATUS';
}

/**
 * 数据库约束验证器
 * 提供测试数据的数据库级别约束验证和外键引用完整性检查
 */
export class DatabaseConstraintValidator {
  private dataSource: DataSource;
  private constraintCache: Map<string, any[]> = new Map();
  private foreignKeyCache: Map<string, any[]> = new Map();

  constructor(dataSource: DataSource) {
    this.dataSource = dataSource;
  }

  /**
   * 验证单个实体的数据库约束
   */
  async validateEntityConstraints(
    tableName: string,
    data: Record<string, any>,
    options: {
      skipForeignKeyCheck?: boolean;
      strictMode?: boolean;
      checkCircularReferences?: boolean;
    } = {}
  ): Promise<DatabaseConstraintValidationResult> {
    const { skipForeignKeyCheck = false, strictMode = true, checkCircularReferences = true } = options;
    
    const result: DatabaseConstraintValidationResult = {
      isValid: true,
      errors: [],
      constraintViolations: [],
      foreignKeyViolations: []
    };

    try {
      // 1. 验证NOT NULL约束
      const notNullViolations = await this.checkNotNullConstraints(tableName, data);
      result.constraintViolations.push(...notNullViolations);

      // 2. 验证UNIQUE约束
      const uniqueViolations = await this.checkUniqueConstraints(tableName, data, strictMode);
      result.constraintViolations.push(...uniqueViolations);

      // 3. 验证CHECK约束
      const checkViolations = await this.checkConstraints(tableName, data);
      result.constraintViolations.push(...checkViolations);

      // 4. 验证外键约束
      if (!skipForeignKeyCheck) {
        const foreignKeyViolations = await this.checkForeignKeyIntegrity(
          tableName, 
          data, 
          checkCircularReferences
        );
        result.foreignKeyViolations.push(...foreignKeyViolations);
      }

      // 5. 汇总错误信息
      result.constraintViolations.forEach(violation => {
        result.errors.push(
          `${violation.constraintType} constraint violation in ${violation.tableName}.${violation.columnName}: ${violation.violationType}`
        );
      });

      result.foreignKeyViolations.forEach(violation => {
        result.errors.push(
          `Foreign key violation: ${violation.sourceTable}.${violation.sourceColumn} -> ${violation.targetTable}.${violation.targetColumn} (${violation.reason})`
        );
      });

      result.isValid = result.errors.length === 0;

    } catch (error) {
      result.isValid = false;
      result.errors.push(`Database constraint validation failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }

    return result;
  }

  /**
   * 验证批量数据的数据库约束
   */
  async validateBatchConstraints(
    tableName: string,
    dataArray: Record<string, any>[],
    options: {
      stopOnFirstError?: boolean;
      checkCrossReferences?: boolean;
      strictMode?: boolean;
    } = {}
  ): Promise<{
    isValid: boolean;
    results: DatabaseConstraintValidationResult[];
    summary: {
      total: number;
      valid: number;
      invalid: number;
      totalErrors: string[];
    };
  }> {
    const { stopOnFirstError = false, checkCrossReferences = true } = options;
    const results: DatabaseConstraintValidationResult[] = [];

    for (let i = 0; i < dataArray.length; i++) {
      const data = dataArray[i];
      
      // 验证单个实体
      const result = await this.validateEntityConstraints(tableName, data, {
        strictMode: options.strictMode,
        checkCircularReferences: checkCrossReferences
      });

      // 检查批量数据内部的唯一性冲突
      if (checkCrossReferences) {
        const crossReferenceViolations = this.checkBatchUniqueConstraints(
          tableName, dataArray, i
        );
        result.constraintViolations.push(...crossReferenceViolations);
        result.errors.push(...crossReferenceViolations.map(v => 
          `Batch unique constraint violation: ${v.tableName}.${v.columnName} value '${v.currentValue}' appears multiple times`
        ));
      }

      result.isValid = result.errors.length === 0;
      results.push(result);

      if (stopOnFirstError && !result.isValid) {
        break;
      }
    }

    const validCount = results.filter(r => r.isValid).length;
    const allErrors = results.flatMap(r => r.errors);

    return {
      isValid: results.every(r => r.isValid),
      results,
      summary: {
        total: dataArray.length,
        valid: validCount,
        invalid: dataArray.length - validCount,
        totalErrors: allErrors
      }
    };
  }

  /**
   * 检查NOT NULL约束
   */
  private async checkNotNullConstraints(
    tableName: string, 
    data: Record<string, any>
  ): Promise<ConstraintViolation[]> {
    const violations: ConstraintViolation[] = [];
    
    try {
      const notNullColumns = await this.getNotNullColumns(tableName);
      
      for (const column of notNullColumns) {
        const value = data[column.column_name];
        
        if (value === null || value === undefined || value === '') {
          violations.push({
            tableName,
            columnName: column.column_name,
            constraintType: 'NOT_NULL',
            violationType: 'NULL_VALUE_NOT_ALLOWED',
            currentValue: value
          });
        }
      }
    } catch (error) {
      console.error(`Error checking NOT NULL constraints for ${tableName}:`, error);
    }

    return violations;
  }

  /**
   * 检查UNIQUE约束
   */
  private async checkUniqueConstraints(
    tableName: string, 
    data: Record<string, any>,
    strictMode: boolean = true
  ): Promise<ConstraintViolation[]> {
    const violations: ConstraintViolation[] = [];
    
    try {
      const uniqueConstraints = await this.getUniqueConstraints(tableName);
      
      for (const constraint of uniqueConstraints) {
        const columns = constraint.column_names;
        
        // 构建查询条件
        const whereConditions: string[] = [];
        const queryParams: any[] = [];
        
        columns.forEach((column: string, index: number) => {
          const value = data[column];
          if (value !== undefined && value !== null) {
            whereConditions.push(`${column} = $${index + 1}`);
            queryParams.push(value);
          }
        });

        if (whereConditions.length === columns.length) {
          const query = `SELECT id FROM ${tableName} WHERE ${whereConditions.join(' AND ')} LIMIT 1`;
          const existing = await this.dataSource.query(query, queryParams);

          if (existing.length > 0) {
            violations.push({
              tableName,
              columnName: columns.join(', '),
              constraintType: 'UNIQUE',
              violationType: 'DUPLICATE_VALUE',
              currentValue: columns.map((col: string) => data[col]).join(', ')
            });
          }
        }
      }
    } catch (error) {
      if (strictMode) {
        console.error(`Error checking UNIQUE constraints for ${tableName}:`, error);
      }
    }

    return violations;
  }

  /**
   * 检查CHECK约束
   */
  private async checkConstraints(
    tableName: string, 
    data: Record<string, any>
  ): Promise<ConstraintViolation[]> {
    const violations: ConstraintViolation[] = [];
    
    try {
      const checkConstraints = await this.getCheckConstraints(tableName);
      
      for (const constraint of checkConstraints) {
        const isValid = this.evaluateCheckConstraint(constraint, data);
        
        if (!isValid) {
          violations.push({
            tableName,
            columnName: constraint.column_name || 'multiple',
            constraintType: 'CHECK',
            violationType: 'CHECK_CONSTRAINT_FAILED',
            currentValue: data[constraint.column_name || ''],
            expectedPattern: constraint.check_clause
          });
        }
      }
    } catch (error) {
      console.error(`Error checking CHECK constraints for ${tableName}:`, error);
    }

    return violations;
  }

  /**
   * 检查外键完整性
   */
  async checkForeignKeyIntegrity(
    tableName: string,
    data: Record<string, any>,
    checkCircular: boolean = true
  ): Promise<ForeignKeyViolation[]> {
    const violations: ForeignKeyViolation[] = [];

    try {
      const foreignKeys = await this.getForeignKeyConstraints(tableName);

      for (const fk of foreignKeys) {
        const sourceValue = data[fk.source_column];
        
        if (sourceValue !== null && sourceValue !== undefined) {
          // 检查引用的记录是否存在
          const referenceExists = await this.checkReferenceExists(
            fk.target_table,
            fk.target_column,
            sourceValue
          );

          if (!referenceExists) {
            violations.push({
              sourceTable: tableName,
              sourceColumn: fk.source_column,
              targetTable: fk.target_table,
              targetColumn: fk.target_column,
              violatedValue: sourceValue,
              reason: 'REFERENCE_NOT_EXISTS'
            });
          } else if (checkCircular) {
            // 检查循环引用
            const hasCircularRef = await this.checkCircularReference(
              tableName,
              fk.target_table,
              data.id || data[fk.source_column],
              sourceValue
            );

            if (hasCircularRef) {
              violations.push({
                sourceTable: tableName,
                sourceColumn: fk.source_column,
                targetTable: fk.target_table,
                targetColumn: fk.target_column,
                violatedValue: sourceValue,
                reason: 'CIRCULAR_REFERENCE'
              });
            }
          }

          // 检查引用记录的状态是否有效
          if (fk.target_table === 'users') {
            const isValidStatus = await this.checkUserStatusValidity(sourceValue);
            if (!isValidStatus) {
              violations.push({
                sourceTable: tableName,
                sourceColumn: fk.source_column,
                targetTable: fk.target_table,
                targetColumn: fk.target_column,
                violatedValue: sourceValue,
                reason: 'INVALID_STATUS'
              });
            }
          }
        }
      }
    } catch (error) {
      console.error(`Error checking foreign key integrity for ${tableName}:`, error);
    }

    return violations;
  }

  /**
   * 验证测试数据依赖关系
   */
  async validateTestDataDependencies(
    testDataSet: {
      tableName: string;
      data: Record<string, any>[];
    }[]
  ): Promise<{
    isValid: boolean;
    violations: ForeignKeyViolation[];
    dependencyOrder: string[];
    suggestions: string[];
  }> {
    const violations: ForeignKeyViolation[] = [];
    const suggestions: string[] = [];
    
    // 分析数据依赖关系
    const dependencyGraph = await this.buildDependencyGraph(testDataSet);
    const dependencyOrder = this.topologicalSort(dependencyGraph);
    
    // 验证依赖顺序
    for (const { tableName, data } of testDataSet) {
      for (const record of data) {
        const fkViolations = await this.checkForeignKeyIntegrity(tableName, record, false);
        violations.push(...fkViolations);
      }
    }

    // 生成修复建议
    if (violations.length > 0) {
      suggestions.push('建议按以下顺序创建测试数据以避免外键约束违反:');
      suggestions.push(`推荐顺序: ${dependencyOrder.join(' -> ')}`);
      
      const missingReferences = violations
        .filter(v => v.reason === 'REFERENCE_NOT_EXISTS')
        .map(v => `${v.targetTable}.${v.targetColumn} = '${v.violatedValue}'`);
      
      if (missingReferences.length > 0) {
        suggestions.push('缺失的引用记录:');
        suggestions.push(...missingReferences);
      }
    }

    return {
      isValid: violations.length === 0,
      violations,
      dependencyOrder,
      suggestions
    };
  }

  /**
   * 获取表的NOT NULL列信息
   */
  private async getNotNullColumns(tableName: string): Promise<any[]> {
    const cacheKey = `not_null_${tableName}`;
    
    if (this.constraintCache.has(cacheKey)) {
      return this.constraintCache.get(cacheKey)!;
    }

    const query = `
      SELECT column_name, is_nullable, data_type, column_default
      FROM information_schema.columns 
      WHERE table_name = $1 
        AND table_schema = 'public' 
        AND is_nullable = 'NO'
        AND column_default IS NULL
    `;

    const result = await this.dataSource.query(query, [tableName]);
    this.constraintCache.set(cacheKey, result);
    
    return result;
  }

  /**
   * 获取表的UNIQUE约束信息
   */
  private async getUniqueConstraints(tableName: string): Promise<any[]> {
    const cacheKey = `unique_${tableName}`;
    
    if (this.constraintCache.has(cacheKey)) {
      return this.constraintCache.get(cacheKey)!;
    }

    const query = `
      SELECT 
        tc.constraint_name,
        array_agg(kcu.column_name ORDER BY kcu.ordinal_position) as column_names
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu 
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      WHERE tc.constraint_type = 'UNIQUE' 
        AND tc.table_name = $1 
        AND tc.table_schema = 'public'
      GROUP BY tc.constraint_name
    `;

    const result = await this.dataSource.query(query, [tableName]);
    this.constraintCache.set(cacheKey, result);
    
    return result;
  }

  /**
   * 获取表的CHECK约束信息
   */
  private async getCheckConstraints(tableName: string): Promise<any[]> {
    const cacheKey = `check_${tableName}`;
    
    if (this.constraintCache.has(cacheKey)) {
      return this.constraintCache.get(cacheKey)!;
    }

    const query = `
      SELECT 
        cc.constraint_name,
        cc.check_clause,
        col.column_name
      FROM information_schema.check_constraints cc
      LEFT JOIN information_schema.constraint_column_usage col 
        ON cc.constraint_name = col.constraint_name
      WHERE cc.constraint_name IN (
        SELECT constraint_name 
        FROM information_schema.table_constraints 
        WHERE table_name = $1 AND table_schema = 'public'
      )
    `;

    const result = await this.dataSource.query(query, [tableName]);
    this.constraintCache.set(cacheKey, result);
    
    return result;
  }

  /**
   * 获取表的外键约束信息
   */
  private async getForeignKeyConstraints(tableName: string): Promise<any[]> {
    const cacheKey = `fk_${tableName}`;
    
    if (this.foreignKeyCache.has(cacheKey)) {
      return this.foreignKeyCache.get(cacheKey)!;
    }

    const query = `
      SELECT 
        kcu.column_name as source_column,
        ccu.table_name as target_table,
        ccu.column_name as target_column,
        rc.constraint_name,
        rc.update_rule,
        rc.delete_rule
      FROM information_schema.key_column_usage kcu
      JOIN information_schema.referential_constraints rc 
        ON kcu.constraint_name = rc.constraint_name
      JOIN information_schema.constraint_column_usage ccu 
        ON rc.unique_constraint_name = ccu.constraint_name
      WHERE kcu.table_name = $1 
        AND kcu.table_schema = 'public'
    `;

    const result = await this.dataSource.query(query, [tableName]);
    this.foreignKeyCache.set(cacheKey, result);
    
    return result;
  }

  /**
   * 检查引用记录是否存在
   */
  private async checkReferenceExists(
    targetTable: string,
    targetColumn: string,
    value: any
  ): Promise<boolean> {
    try {
      const query = `SELECT 1 FROM ${targetTable} WHERE ${targetColumn} = $1 LIMIT 1`;
      const result = await this.dataSource.query(query, [value]);
      return result.length > 0;
    } catch (error) {
      console.error(`Error checking reference existence in ${targetTable}.${targetColumn}:`, error);
      return false;
    }
  }

  /**
   * 检查循环引用
   */
  private async checkCircularReference(
    sourceTable: string,
    targetTable: string,
    sourceId: any,
    targetId: any
  ): Promise<boolean> {
    // 简化的循环引用检查 - 检查直接的双向引用
    if (sourceTable === targetTable && sourceId === targetId) {
      return true;
    }

    // 可以扩展为更复杂的图遍历算法来检测深层循环
    return false;
  }

  /**
   * 检查用户状态有效性
   */
  private async checkUserStatusValidity(userId: any): Promise<boolean> {
    try {
      const query = `SELECT status FROM users WHERE id = $1`;
      const result = await this.dataSource.query(query, [userId]);
      
      if (result.length === 0) {
        return false;
      }
      
      return result[0].status === 'active';
    } catch (error) {
      console.error(`Error checking user status for ${userId}:`, error);
      return false;
    }
  }

  /**
   * 评估CHECK约束
   */
  private evaluateCheckConstraint(
    constraint: any, 
    data: Record<string, any>
  ): boolean {
    const checkClause = constraint.check_clause;
    const columnName = constraint.column_name;
    
    if (!columnName || !checkClause) {
      return true; // 无法验证则认为通过
    }

    const value = data[columnName];
    
    // 基本的CHECK约束验证
    // 这里可以根据具体的CHECK约束模式来实现
    if (checkClause.includes('IN (') && typeof value === 'string') {
      const allowedValues = this.extractAllowedValues(checkClause);
      return allowedValues.includes(value);
    }

    return true; // 默认通过，复杂约束需要扩展
  }

  /**
   * 从CHECK约束中提取允许的值
   */
  private extractAllowedValues(checkClause: string): string[] {
    const match = checkClause.match(/IN\s*\(([^)]+)\)/i);
    if (!match) return [];
    
    return match[1]
      .split(',')
      .map(val => val.trim().replace(/['"`]/g, ''));
  }

  /**
   * 检查批量数据内部的唯一性冲突
   */
  private checkBatchUniqueConstraints(
    tableName: string,
    dataArray: Record<string, any>[],
    currentIndex: number
  ): ConstraintViolation[] {
    const violations: ConstraintViolation[] = [];
    const currentData = dataArray[currentIndex];

    // 检查与之前的记录是否有唯一性冲突
    for (let i = 0; i < currentIndex; i++) {
      const previousData = dataArray[i];
      
      // 检查常见的唯一字段
      const uniqueFields = ['email', 'case_number', 'passport_number'];
      
      uniqueFields.forEach(field => {
        if (currentData[field] && previousData[field] && 
            currentData[field] === previousData[field]) {
          violations.push({
            tableName,
            columnName: field,
            constraintType: 'UNIQUE',
            violationType: 'BATCH_DUPLICATE_VALUE',
            currentValue: currentData[field]
          });
        }
      });
    }

    return violations;
  }

  /**
   * 构建测试数据依赖图
   */
  private async buildDependencyGraph(
    testDataSet: { tableName: string; data: Record<string, any>[] }[]
  ): Promise<Map<string, string[]>> {
    const graph = new Map<string, string[]>();
    
    for (const { tableName } of testDataSet) {
      const dependencies: string[] = [];
      const foreignKeys = await this.getForeignKeyConstraints(tableName);
      
      foreignKeys.forEach(fk => {
        if (!dependencies.includes(fk.target_table)) {
          dependencies.push(fk.target_table);
        }
      });
      
      graph.set(tableName, dependencies);
    }
    
    return graph;
  }

  /**
   * 拓扑排序获取依赖顺序
   */
  private topologicalSort(graph: Map<string, string[]>): string[] {
    const visited = new Set<string>();
    const result: string[] = [];
    
    const visit = (node: string) => {
      if (visited.has(node)) return;
      visited.add(node);
      
      const dependencies = graph.get(node) || [];
      dependencies.forEach(dep => {
        if (graph.has(dep)) {
          visit(dep);
        }
      });
      
      result.push(node);
    };
    
    Array.from(graph.keys()).forEach(node => visit(node));
    
    return result;
  }

  /**
   * 验证实体级联删除安全性
   */
  async validateCascadeDeletionSafety(
    tableName: string,
    recordId: any
  ): Promise<{
    isSafe: boolean;
    affectedTables: string[];
    warnings: string[];
  }> {
    const affectedTables: string[] = [];
    const warnings: string[] = [];

    try {
      // 查找所有引用此记录的外键
      const dependentTables = await this.getDependentTables(tableName);
      
      for (const depTable of dependentTables) {
        const count = await this.dataSource.query(
          `SELECT COUNT(*) as count FROM ${depTable.table_name} WHERE ${depTable.foreign_key_column} = $1`,
          [recordId]
        );
        
        if (count[0].count > 0) {
          affectedTables.push(depTable.table_name);
          warnings.push(
            `Deleting this ${tableName} record will affect ${count[0].count} records in ${depTable.table_name}`
          );
        }
      }

      return {
        isSafe: affectedTables.length === 0,
        affectedTables,
        warnings
      };
    } catch (error) {
      return {
        isSafe: false,
        affectedTables: [],
        warnings: [`Error checking cascade deletion safety: ${error instanceof Error ? error.message : 'Unknown error'}`]
      };
    }
  }

  /**
   * 获取依赖此表的其他表
   */
  private async getDependentTables(tableName: string): Promise<any[]> {
    const query = `
      SELECT DISTINCT
        kcu.table_name,
        kcu.column_name as foreign_key_column,
        ccu.table_name as referenced_table,
        ccu.column_name as referenced_column
      FROM information_schema.key_column_usage kcu
      JOIN information_schema.referential_constraints rc 
        ON kcu.constraint_name = rc.constraint_name
      JOIN information_schema.constraint_column_usage ccu 
        ON rc.unique_constraint_name = ccu.constraint_name
      WHERE ccu.table_name = $1 
        AND kcu.table_schema = 'public'
    `;

    return await this.dataSource.query(query, [tableName]);
  }

  /**
   * 清理缓存
   */
  clearCache(): void {
    this.constraintCache.clear();
    this.foreignKeyCache.clear();
  }

  /**
   * 获取缓存统计信息
   */
  getCacheStats(): {
    constraintCacheSize: number;
    foreignKeyCacheSize: number;
    totalCacheEntries: number;
  } {
    return {
      constraintCacheSize: this.constraintCache.size,
      foreignKeyCacheSize: this.foreignKeyCache.size,
      totalCacheEntries: this.constraintCache.size + this.foreignKeyCache.size
    };
  }
}

/**
 * 测试数据验证增强器
 * 专门用于测试环境的数据验证增强
 */
export class TestDataValidationEnforcer {
  private constraintValidator: DatabaseConstraintValidator;
  private dataSource: DataSource;

  constructor(dataSource: DataSource) {
    this.dataSource = dataSource;
    this.constraintValidator = new DatabaseConstraintValidator(dataSource);
  }

  /**
   * 验证测试数据集合的完整性
   */
  async validateTestDataSet(
    testDataSet: {
      tableName: string;
      data: Record<string, any>[];
      insertOrder?: number;
    }[]
  ): Promise<{
    isValid: boolean;
    validationResults: Map<string, DatabaseConstraintValidationResult>;
    dependencyAnalysis: any;
    recommendations: string[];
  }> {
    const validationResults = new Map<string, DatabaseConstraintValidationResult>();
    const recommendations: string[] = [];

    // 按依赖顺序排序
    const sortedDataSet = await this.sortByDependencies(testDataSet);
    
    // 验证每个表的数据
    for (const { tableName, data } of sortedDataSet) {
      const batchResult = await this.constraintValidator.validateBatchConstraints(
        tableName,
        data,
        {
          stopOnFirstError: false,
          checkCrossReferences: true,
          strictMode: true
        }
      );

      validationResults.set(tableName, {
        isValid: batchResult.isValid,
        errors: batchResult.summary.totalErrors,
        constraintViolations: batchResult.results.flatMap(r => r.constraintViolations),
        foreignKeyViolations: batchResult.results.flatMap(r => r.foreignKeyViolations)
      });

      if (!batchResult.isValid) {
        recommendations.push(`Table ${tableName}: ${batchResult.summary.invalid}/${batchResult.summary.total} records have validation errors`);
      }
    }

    // 跨表依赖验证
    const dependencyAnalysis = await this.constraintValidator.validateTestDataDependencies(
      sortedDataSet.map(({ tableName, data }) => ({ tableName, data }))
    );

    if (!dependencyAnalysis.isValid) {
      recommendations.push(...dependencyAnalysis.suggestions);
    }

    const allValid = Array.from(validationResults.values()).every(r => r.isValid) && 
                     dependencyAnalysis.isValid;

    return {
      isValid: allValid,
      validationResults,
      dependencyAnalysis,
      recommendations
    };
  }

  /**
   * 生成约束兼容的测试数据
   */
  async generateConstraintCompatibleTestData(
    tableName: string,
    templateData: Record<string, any>,
    count: number = 1
  ): Promise<Record<string, any>[]> {
    const results: Record<string, any>[] = [];
    
    for (let i = 0; i < count; i++) {
      const data = { ...templateData };
      
      // 确保唯一性
      await this.ensureUniqueConstraintCompliance(tableName, data, i);
      
      // 确保外键引用存在
      await this.ensureForeignKeyReferences(tableName, data);
      
      // 验证生成的数据
      const validation = await this.constraintValidator.validateEntityConstraints(tableName, data);
      
      if (validation.isValid) {
        results.push(data);
      } else {
        console.warn(`Generated test data for ${tableName} failed validation:`, validation.errors);
        // 可以添加重试逻辑或修复机制
      }
    }
    
    return results;
  }

  /**
   * 确保唯一约束合规性
   */
  private async ensureUniqueConstraintCompliance(
    tableName: string,
    data: Record<string, any>,
    index: number
  ): Promise<void> {
    const uniqueConstraints = await this.constraintValidator['getUniqueConstraints'](tableName);
    
    for (const constraint of uniqueConstraints) {
      for (const columnName of constraint.column_names) {
        if (data[columnName]) {
          // 为唯一字段添加后缀以确保唯一性
          if (typeof data[columnName] === 'string') {
            if (columnName === 'email' && data[columnName].includes('@')) {
              const [local, domain] = data[columnName].split('@');
              data[columnName] = `${local}_${index}@${domain}`;
            } else {
              data[columnName] = `${data[columnName]}_${index}`;
            }
          }
        }
      }
    }
  }

  /**
   * 确保外键引用存在
   */
  private async ensureForeignKeyReferences(
    tableName: string,
    data: Record<string, any>
  ): Promise<void> {
    const foreignKeys = await this.constraintValidator['getForeignKeyConstraints'](tableName);
    
    for (const fk of foreignKeys) {
      const sourceValue = data[fk.source_column];
      
      if (sourceValue) {
        const exists = await this.constraintValidator['checkReferenceExists'](
          fk.target_table,
          fk.target_column,
          sourceValue
        );
        
        if (!exists) {
          // 尝试查找替代的有效引用
          const validRef = await this.findValidReference(fk.target_table, fk.target_column);
          if (validRef) {
            data[fk.source_column] = validRef;
          } else {
            console.warn(`Warning: No valid reference found for ${tableName}.${fk.source_column} -> ${fk.target_table}.${fk.target_column}`);
          }
        }
      }
    }
  }

  /**
   * 查找有效的引用值
   */
  private async findValidReference(
    targetTable: string,
    targetColumn: string
  ): Promise<any | null> {
    try {
      const query = `SELECT ${targetColumn} FROM ${targetTable} WHERE status = 'active' LIMIT 1`;
      const result = await this.dataSource.query(query);
      
      return result.length > 0 ? result[0][targetColumn] : null;
    } catch (error) {
      // 如果没有status字段，尝试获取任何记录
      try {
        const query = `SELECT ${targetColumn} FROM ${targetTable} LIMIT 1`;
        const result = await this.dataSource.query(query);
        return result.length > 0 ? result[0][targetColumn] : null;
      } catch {
        return null;
      }
    }
  }

  /**
   * 按依赖关系排序测试数据
   */
  private async sortByDependencies(
    testDataSet: {
      tableName: string;
      data: Record<string, any>[];
      insertOrder?: number;
    }[]
  ): Promise<{ tableName: string; data: Record<string, any>[] }[]> {
    // 如果有显式的插入顺序，使用它
    const withExplicitOrder = testDataSet.filter(item => item.insertOrder !== undefined);
    const withoutOrder = testDataSet.filter(item => item.insertOrder === undefined);
    
    if (withExplicitOrder.length > 0) {
      const sorted = [...withExplicitOrder].sort((a, b) => (a.insertOrder || 0) - (b.insertOrder || 0));
      return [...sorted, ...withoutOrder].map(({ tableName, data }) => ({ tableName, data }));
    }

    // 否则根据外键依赖关系自动排序
    const dependencyAnalysis = await this.constraintValidator.validateTestDataDependencies(
      testDataSet.map(({ tableName, data }) => ({ tableName, data }))
    );
    
    const orderedTables = dependencyAnalysis.dependencyOrder;
    const result: { tableName: string; data: Record<string, any>[] }[] = [];
    
    // 按依赖顺序重新组织数据
    orderedTables.forEach(tableName => {
      const dataSet = testDataSet.find(item => item.tableName === tableName);
      if (dataSet) {
        result.push({ tableName: dataSet.tableName, data: dataSet.data });
      }
    });
    
    return result;
  }

  /**
   * 生成约束验证报告
   */
  async generateConstraintValidationReport(
    tableName: string,
    data: Record<string, any>[]
  ): Promise<{
    summary: {
      tableName: string;
      totalRecords: number;
      validRecords: number;
      invalidRecords: number;
      constraintViolationCount: number;
      foreignKeyViolationCount: number;
    };
    details: {
      constraintViolations: ConstraintViolation[];
      foreignKeyViolations: ForeignKeyViolation[];
      recommendations: string[];
    };
  }> {
    const batchResult = await this.constraintValidator.validateBatchConstraints(
      tableName,
      data,
      { strictMode: true, checkCrossReferences: true }
    );

    const allConstraintViolations = batchResult.results.flatMap(r => r.constraintViolations);
    const allForeignKeyViolations = batchResult.results.flatMap(r => r.foreignKeyViolations);
    
    const recommendations: string[] = [];
    
    if (allConstraintViolations.length > 0) {
      const violationTypes = new Set(allConstraintViolations.map(v => v.constraintType));
      recommendations.push(`检测到约束违反类型: ${Array.from(violationTypes).join(', ')}`);
    }
    
    if (allForeignKeyViolations.length > 0) {
      const missingRefs = allForeignKeyViolations.filter(v => v.reason === 'REFERENCE_NOT_EXISTS');
      if (missingRefs.length > 0) {
        recommendations.push(`需要先创建被引用的记录: ${missingRefs.map(v => `${v.targetTable}.${v.targetColumn}`).join(', ')}`);
      }
    }

    return {
      summary: {
        tableName,
        totalRecords: data.length,
        validRecords: batchResult.summary.valid,
        invalidRecords: batchResult.summary.invalid,
        constraintViolationCount: allConstraintViolations.length,
        foreignKeyViolationCount: allForeignKeyViolations.length
      },
      details: {
        constraintViolations: allConstraintViolations,
        foreignKeyViolations: allForeignKeyViolations,
        recommendations
      }
    };
  }
}