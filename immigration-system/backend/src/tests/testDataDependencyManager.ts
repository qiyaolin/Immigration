/**
 * Test Data Dependency Management System
 * Manages complex test data relationships and dependencies
 * Ensures consistent test data setup and teardown
 */

import { DataSource, Repository } from 'typeorm';
import { User } from '../models/User';
import { CustomerProfile } from '../models/CustomerProfile';
import { Case } from '../models/Case';
import { Task } from '../models/Task';
import { Document } from '../models/Document';
import { ReviewTask } from '../models/ReviewTask';
import { Annotation } from '../models/Annotation';
import { mockDataFactory, MockDataConfig } from '../services/mockDataFactory';

export interface TestDataDependency {
  id: string;
  type: 'user' | 'customer' | 'case' | 'task' | 'document' | 'review' | 'annotation';
  dependencies: string[];
  data: any;
  entityId?: string | number;
  cleanupOrder: number;
}

export interface TestSession {
  sessionId: string;
  dependencies: Map<string, TestDataDependency>;
  createdEntities: Map<string, { type: string; id: string | number }>;
  config: MockDataConfig;
  startTime: Date;
}

export class TestDataDependencyManager {
  private dataSource: DataSource;
  private sessions: Map<string, TestSession> = new Map();
  private repositories: Map<string, Repository<any>> = new Map();
  private entityClassMap: Map<string, any> = new Map();

  constructor(dataSource: DataSource) {
    this.dataSource = dataSource;
    this.initializeRepositories();
  }

  private initializeRepositories() {
    // Initialize repositories
    this.repositories.set('user', this.dataSource.getRepository(User));
    this.repositories.set('customer', this.dataSource.getRepository(CustomerProfile));
    this.repositories.set('case', this.dataSource.getRepository(Case));
    this.repositories.set('task', this.dataSource.getRepository(Task));
    this.repositories.set('document', this.dataSource.getRepository(Document));
    this.repositories.set('review', this.dataSource.getRepository(ReviewTask));
    this.repositories.set('annotation', this.dataSource.getRepository(Annotation));
    
    // Initialize entity class mapping for transaction manager
    this.entityClassMap.set('user', User);
    this.entityClassMap.set('customer', CustomerProfile);
    this.entityClassMap.set('case', Case);
    this.entityClassMap.set('task', Task);
    this.entityClassMap.set('document', Document);
    this.entityClassMap.set('review', ReviewTask);
    this.entityClassMap.set('annotation', Annotation);
  }

  /**
   * Get entity class for transaction manager
   */
  private getEntityClass(type: string): any {
    const entityClass = this.entityClassMap.get(type);
    if (!entityClass) {
      throw new Error(`Entity class not found for type: ${type}`);
    }
    return entityClass;
  }

  /**
   * Create a new test session with dependency tracking and enhanced duplicate handling
   */
  async createTestSession(sessionId: string, config: MockDataConfig = {}): Promise<TestSession> {
    // If session already exists, clean it up first
    if (this.sessions.has(sessionId)) {
      console.warn(`Test session ${sessionId} already exists, cleaning up existing session`);
      await this.cleanupTestSession(sessionId);
    }

    const session: TestSession = {
      sessionId,
      dependencies: new Map(),
      createdEntities: new Map(),
      config: {
        locale: 'en-US',
        seed: sessionId,
        ...config
      },
      startTime: new Date()
    };

    this.sessions.set(sessionId, session);
    return session;
  }

  /**
   * Add a dependency to the test session
   */
  addDependency(
    sessionId: string,
    dependencyId: string,
    type: TestDataDependency['type'],
    dependencies: string[] = [],
    cleanupOrder: number = 0
  ): void {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Test session ${sessionId} not found`);
    }

    // Generate data based on type and dependencies
    const data = this.generateDataForType(type, session.config, dependencies, session);

    const dependency: TestDataDependency = {
      id: dependencyId,
      type,
      dependencies,
      data,
      cleanupOrder
    };

    session.dependencies.set(dependencyId, dependency);
  }

  /**
   * Create test data entities using transaction management for foreign key consistency
   */
  async createTestData(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Test session ${sessionId} not found`);
    }

    // Sort dependencies by their dependency chain
    const sortedDependencies = this.topologicalSort(session.dependencies);

    // 🏗️ ARCHITECTURE FIX: Use single transaction to ensure foreign key consistency
    await this.dataSource.transaction(async (manager) => {
      console.debug(`Creating ${sortedDependencies.length} entities in transaction for session ${sessionId}`);
      
      for (const dependency of sortedDependencies) {
        try {
          // Resolve dependency references within transaction context
          const resolvedData = this.resolveDependencyReferences(dependency, session);
          
          // Get repository through transaction manager
          const entityClass = this.getEntityClass(dependency.type);
          const repository = manager.getRepository(entityClass);
          
          // Create and save entity within transaction
          const entity = repository.create(resolvedData);
          const savedEntity = await repository.save(entity);
          
          // Handle TypeORM save return type (single entity or array)
          const entityId = Array.isArray(savedEntity) ? savedEntity[0]?.id : (savedEntity as any).id;
          if (!entityId) {
            throw new Error(`Failed to get entity ID after save for ${dependency.type}`);
          }
          
          // Update session tracking
          session.createdEntities.set(dependency.id, {
            type: dependency.type,
            id: entityId
          });
          dependency.entityId = entityId;
          
          console.debug(`✅ Created ${dependency.type} entity ${entityId} for dependency ${dependency.id}`);
          
        } catch (error: any) {
          console.error(`❌ Failed to create ${dependency.type} entity for dependency ${dependency.id}:`, {
            message: error.message,
            code: error.code,
            constraint: error.constraint
          });
          throw new Error(`Entity creation failed for ${dependency.type} (${dependency.id}): ${error.message}`);
        }
      }
      
      console.debug(`🎯 Transaction completed successfully for session ${sessionId}`);
    });
  }

  /**
   * Generate complex test scenarios with multiple related entities
   */
  async createTestScenario(
    sessionId: string,
    scenarioType: 'case_workflow' | 'document_review' | 'task_assignment' | 'collaboration',
    config: MockDataConfig & { entityCount?: number } = {}
  ): Promise<{
    users: User[];
    customers: CustomerProfile[];
    cases: Case[];
    tasks: Task[];
    documents: Document[];
    reviews: ReviewTask[];
    annotations: Annotation[];
  }> {
    const session = await this.createTestSession(sessionId, config);
    const { entityCount = 3 } = config;

    const scenario = {
      users: [] as User[],
      customers: [] as CustomerProfile[],
      cases: [] as Case[],
      tasks: [] as Task[],
      documents: [] as Document[],
      reviews: [] as ReviewTask[],
      annotations: [] as Annotation[]
    };

    switch (scenarioType) {
      case 'case_workflow':
        await this.createCaseWorkflowScenario(session, scenario, entityCount);
        break;

      case 'document_review':
        await this.createDocumentReviewScenario(session, scenario, entityCount);
        break;

      case 'task_assignment':
        await this.createTaskAssignmentScenario(session, scenario, entityCount);
        break;

      case 'collaboration':
        await this.createCollaborationScenario(session, scenario, entityCount);
        break;

      default:
        throw new Error(`Unknown scenario type: ${scenarioType}`);
    }

    await this.createTestData(sessionId);
    
    // Fill scenario with created entities
    for (const [depId, entityInfo] of session.createdEntities.entries()) {
      const repository = this.repositories.get(entityInfo.type);
      if (repository) {
        const entity = await repository.findOne({ where: { id: entityInfo.id } } as any);
        if (entity) {
          switch (entityInfo.type) {
            case 'user':
              scenario.users.push(entity);
              break;
            case 'customer':
              scenario.customers.push(entity);
              break;
            case 'case':
              scenario.cases.push(entity);
              break;
            case 'task':
              scenario.tasks.push(entity);
              break;
            case 'document':
              scenario.documents.push(entity);
              break;
            case 'review':
              scenario.reviews.push(entity);
              break;
            case 'annotation':
              scenario.annotations.push(entity);
              break;
          }
        }
      }
    }
    
    return scenario;
  }

  /**
   * Case workflow scenario: customers → cases → tasks → documents
   */
  private async createCaseWorkflowScenario(
    session: TestSession,
    scenario: any,
    entityCount: number
  ): Promise<void> {
    // Create users (consultants, processors)
    this.addDependency(session.sessionId, 'consultant', 'user', [], 4);
    this.addDependency(session.sessionId, 'processor', 'user', [], 4);
    this.addDependency(session.sessionId, 'manager', 'user', [], 4);

    // Create customers with proper user associations
    for (let i = 0; i < entityCount; i++) {
      this.addDependency(session.sessionId, `customer_user_${i}`, 'user', [], 5);
      this.addDependency(session.sessionId, `customer_${i}`, 'customer', [`customer_user_${i}`], 3);
    }

    // Create cases with user (not customer) dependencies
    for (let i = 0; i < entityCount; i++) {
      this.addDependency(
        session.sessionId,
        `case_${i}`,
        'case',
        [`customer_user_${i}`, 'consultant'], // Use the user, not the customer profile
        2
      );
    }

    // Create tasks with case dependencies and proper user assignments
    for (let i = 0; i < entityCount; i++) {
      for (let j = 0; j < 2; j++) {
        this.addDependency(
          session.sessionId,
          `task_${i}_${j}`,
          'task',
          [`case_${i}`, 'processor', 'manager'], // Include manager as assigner
          1
        );
      }
    }

    // Create documents with case dependencies and uploader
    for (let i = 0; i < entityCount; i++) {
      this.addDependency(
        session.sessionId,
        `document_${i}`,
        'document',
        [`case_${i}`, 'consultant'], // consultant will be the uploader
        1
      );
    }
  }

  /**
   * Document review scenario: documents → reviews → annotations
   */
  private async createDocumentReviewScenario(
    session: TestSession,
    scenario: any,
    entityCount: number
  ): Promise<void> {
    // Create reviewers
    this.addDependency(session.sessionId, 'reviewer_1', 'user', [], 5);
    this.addDependency(session.sessionId, 'reviewer_2', 'user', [], 5);

    // Create customer with proper user association
    this.addDependency(session.sessionId, 'customer_user', 'user', [], 6);
    this.addDependency(session.sessionId, 'customer', 'customer', ['customer_user'], 4);
    this.addDependency(session.sessionId, 'case', 'case', ['customer_user'], 3); // Use user, not customer profile

    // Create documents
    for (let i = 0; i < entityCount; i++) {
      this.addDependency(
        session.sessionId,
        `document_${i}`,
        'document',
        ['case', 'reviewer_1'],
        2
      );
    }

    // Create review tasks with both document and case dependencies
    for (let i = 0; i < entityCount; i++) {
      this.addDependency(
        session.sessionId,
        `review_${i}`,
        'review',
        [`document_${i}`, 'case', 'reviewer_1', 'reviewer_2'], // Include case dependency
        1
      );
    }

    // Create annotations
    for (let i = 0; i < entityCount; i++) {
      for (let j = 0; j < 2; j++) {
        this.addDependency(
          session.sessionId,
          `annotation_${i}_${j}`,
          'annotation',
          [`document_${i}`, 'reviewer_1'],
          0
        );
      }
    }
  }

  /**
   * Task assignment scenario: complex task hierarchies
   */
  private async createTaskAssignmentScenario(
    session: TestSession,
    scenario: any,
    entityCount: number
  ): Promise<void> {
    // Create team members
    this.addDependency(session.sessionId, 'manager', 'user', [], 5);
    this.addDependency(session.sessionId, 'consultant_1', 'user', [], 5);
    this.addDependency(session.sessionId, 'consultant_2', 'user', [], 5);

    // Create customer and case
    this.addDependency(session.sessionId, 'customer_user', 'user', [], 5);
    this.addDependency(session.sessionId, 'customer', 'customer', ['customer_user'], 4);
    this.addDependency(session.sessionId, 'case', 'case', ['customer_user', 'consultant_1'], 3); // Use user, not customer profile

    // Create hierarchical tasks
    this.addDependency(
      session.sessionId,
      'main_task',
      'task',
      ['case', 'manager'],
      2
    );

    for (let i = 0; i < entityCount; i++) {
      this.addDependency(
        session.sessionId,
        `subtask_${i}`,
        'task',
        ['case', 'consultant_1'],
        1
      );
    }
  }

  /**
   * Collaboration scenario: multi-user document collaboration
   */
  private async createCollaborationScenario(
    session: TestSession,
    scenario: any,
    entityCount: number
  ): Promise<void> {
    // Create collaboration team
    for (let i = 0; i < entityCount; i++) {
      this.addDependency(session.sessionId, `collaborator_${i}`, 'user', [], 5);
    }

    // Create shared resources with proper user-customer association
    this.addDependency(session.sessionId, 'customer_user', 'user', [], 6);
    this.addDependency(session.sessionId, 'customer', 'customer', ['customer_user'], 4);
    this.addDependency(session.sessionId, 'case', 'case', ['customer_user', 'collaborator_0'], 3); // Use user, not customer profile
    this.addDependency(session.sessionId, 'document', 'document', ['case', 'collaborator_0'], 2);

    // Create collaborative review with case dependency
    this.addDependency(
      session.sessionId,
      'collaborative_review',
      'review',
      ['document', 'case', 'collaborator_0', entityCount > 1 ? 'collaborator_1' : 'collaborator_0'], // Include case
      1
    );

    // Create multiple annotations from different users
    for (let i = 0; i < entityCount; i++) {
      this.addDependency(
        session.sessionId,
        `collab_annotation_${i}`,
        'annotation',
        ['document', `collaborator_${i}`],
        0
      );
    }
  }


  /**
   * Generate appropriate data for entity type with enhanced uniqueness
   */
  private generateDataForType(
    type: TestDataDependency['type'],
    config: MockDataConfig,
    dependencies: string[],
    session: TestSession
  ): any {
    // Create highly unique seeds to avoid database constraint violations
    const timestamp = Date.now();
    const randomSuffix = Math.random().toString(36).substring(2, 8);
    const seed = `${config.seed || session.sessionId}_${type}_${dependencies.join('_')}_${timestamp}_${randomSuffix}`;
    const seedConfig = { ...config, seed };

    switch (type) {
      case 'user':
        return mockDataFactory.generateUserData({
          ...seedConfig,
          role: this.inferUserRole(dependencies, session)
        });

      case 'customer':
        return mockDataFactory.generateCustomerData(seedConfig);

      case 'case':
        return mockDataFactory.generateCaseData(seedConfig);

      case 'task':
        const taskData = mockDataFactory.generateTestTask({
          ...seedConfig,
          taskType: this.inferTaskType(dependencies, session)
        });
        return taskData.task; // Extract the task object from the wrapper

      case 'document':
        return this.generateDocumentData(seedConfig, dependencies, session);

      case 'review':
        return this.generateReviewData(seedConfig, dependencies, session);

      case 'annotation':
        return this.generateAnnotationData(seedConfig, dependencies, session);

      default:
        throw new Error(`Unknown entity type: ${type}`);
    }
  }

  /**
   * Infer user role from dependencies and session context
   */
  private inferUserRole(dependencies: string[], session: TestSession): string {
    const dependencyId = dependencies[0] || 'user';
    
    if (dependencyId.includes('consultant')) return 'consultant';
    if (dependencyId.includes('processor')) return 'processor';
    if (dependencyId.includes('manager')) return 'manager';
    if (dependencyId.includes('reviewer')) return 'reviewer';
    if (dependencyId.includes('collaborator')) return 'consultant';
    
    return 'customer';
  }

  /**
   * Infer task type from context
   */
  private inferTaskType(dependencies: string[], session: TestSession): string {
    if (dependencies.some(d => d.includes('main'))) return 'consultation';
    if (dependencies.some(d => d.includes('sub'))) return 'document_review';
    return 'form_preparation';
  }

  /**
   * Generate document test data
   */
  private generateDocumentData(config: MockDataConfig, dependencies: string[], session: TestSession): any {
    const { seed = 'doc' } = config;
    const hashValue = Math.abs(mockDataFactory['hashCode'](seed));
    const categories = ['identity', 'education', 'employment', 'financial', 'medical', 'legal', 'government_form', 'supporting', 'other'];
    
    return {
      document_type: 'test_document',
      document_category: categories[hashValue % categories.length],
      file_name: `test_document_${hashValue % 10000}.pdf`,
      original_file_name: `original_${hashValue % 1000}.pdf`,
      file_size: hashValue % 1000000 + 1000,
      mime_type: 'application/pdf',
      file_path: `/uploads/test/${seed}/document.pdf`,
      file_hash: `${hashValue.toString(16).padStart(16, '0').repeat(4)}`, // Generate a 64-char hex string
      status: 'uploaded'
    };
  }

  /**
   * Generate review task test data
   */
  private generateReviewData(config: MockDataConfig, dependencies: string[], session: TestSession): any {
    const { seed = 'review' } = config;
    const reviewTypes = ['initial_review', 'quality_check', 'final_approval', 'revision_review'];
    const hashValue = Math.abs(mockDataFactory['hashCode'](seed));
    
    return {
      task_type: reviewTypes[hashValue % reviewTypes.length],
      status: 'pending',
      priority: 'normal',
      due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days from now
      instructions: `Comprehensive review required for document validation and compliance verification. Please ensure all requirements are met according to immigration standards and regulations. Reference: ${seed}`,
      review_notes: `Initial assessment notes for review task. Generated for testing purposes with reference ID: ${seed}`
    };
  }

  /**
   * Generate annotation test data
   */
  private generateAnnotationData(config: MockDataConfig, dependencies: string[], session: TestSession): any {
    const { seed = 'annotation' } = config;
    const annotationTypes = ['required', 'suggestion', 'question', 'resolved', 'info']; // Valid enum values
    const severities = ['low', 'medium', 'high', 'critical'];
    const hashValue = Math.abs(mockDataFactory['hashCode'](seed));
    
    return {
      annotation_type: annotationTypes[hashValue % annotationTypes.length],
      severity: severities[hashValue % severities.length],
      content: `Review annotation generated for testing purposes. Reference ID: ${seed}. This annotation provides feedback on the document content and suggests improvements where necessary.`,
      position_x: hashValue % 800 + 50,
      position_y: hashValue % 600 + 50,
      page_number: (hashValue % 10) + 1
    };
  }

  /**
   * Topologically sort dependencies
   */
  private topologicalSort(dependencies: Map<string, TestDataDependency>): TestDataDependency[] {
    const visited = new Set<string>();
    const visiting = new Set<string>();
    const result: TestDataDependency[] = [];

    const visit = (depId: string): void => {
      if (visiting.has(depId)) {
        throw new Error(`Circular dependency detected involving ${depId}`);
      }
      if (visited.has(depId)) {
        return;
      }

      visiting.add(depId);
      const dep = dependencies.get(depId);
      
      if (dep) {
        for (const prereq of dep.dependencies) {
          if (dependencies.has(prereq)) {
            visit(prereq);
          }
        }
        visiting.delete(depId);
        visited.add(depId);
        result.push(dep);
      }
    };

    for (const depId of dependencies.keys()) {
      if (!visited.has(depId)) {
        visit(depId);
      }
    }

    return result;
  }

  /**
   * Legacy method kept for backward compatibility - now delegates to transaction-managed creation
   * @deprecated Use createTestData instead for proper transaction management
   */
  private async createEntity(dependency: TestDataDependency, session: TestSession): Promise<any> {
    console.warn(`⚠️ createEntity called directly - consider using transaction-managed createTestData instead`);
    
    return await this.dataSource.transaction(async (manager) => {
      const resolvedData = this.resolveDependencyReferences(dependency, session);
      const entityClass = this.getEntityClass(dependency.type);
      const repository = manager.getRepository(entityClass);
      
      const entity = repository.create(resolvedData);
      return await repository.save(entity);
    });
  }

  /**
   * Resolve references to other entities with transaction-aware dependency mapping
   */
  private resolveDependencyReferences(dependency: TestDataDependency, session: TestSession): any {
    const data = { ...dependency.data };

    // 🏗️ ARCHITECTURE FIX: Enhanced dependency resolution with validation
    for (const depId of dependency.dependencies) {
      const createdEntity = session.createdEntities.get(depId);
      console.debug(`Resolving dependency ${depId} for ${dependency.type}: ${createdEntity ? `Found ${createdEntity.type}:${createdEntity.id}` : 'NOT FOUND'}`);
      
      if (createdEntity) {
        // 🔍 Validate entity ID exists before mapping
        if (!createdEntity.id) {
          throw new Error(`Invalid entity ID for dependency ${depId}: entity created but no ID available`);
        }
        // 🏗️ Enhanced dependency mapping with strict validation
        if (createdEntity.type === 'user' && dependency.type === 'case') {
          // Cases always reference Users directly, not CustomerProfile
          data.customer_id = createdEntity.id;
          console.debug(`✅ Mapped User ${createdEntity.id} as customer_id for Case ${dependency.id}`);
        } else if (createdEntity.type === 'customer' && dependency.type === 'case') {
          // CustomerProfile is not directly referenced by Case, skip this mapping
          console.debug(`⚠️ Skipping CustomerProfile -> Case mapping for ${depId} (Cases reference Users, not CustomerProfiles)`);
        } else if (createdEntity.type === 'user') {
          // Map user dependencies based on entity type first, then role context
          if (dependency.type === 'customer') {
            data.user_id = createdEntity.id; // CustomerProfile requires user_id
          } else if (dependency.type === 'document') {
            // Documents need uploaded_by - set for any user dependency
            data.uploaded_by = createdEntity.id;
          } else if (dependency.type === 'annotation') {
            // Annotations need created_by - set for any user dependency
            data.created_by = createdEntity.id;
          } else if (dependency.type === 'task') {
            // Tasks need both assigned_to and assigned_by
            if (depId.includes('manager') || depId.includes('assigner')) {
              data.assigned_by = createdEntity.id;
            } else if (depId.includes('processor') || depId.includes('consultant')) {
              data.assigned_to = createdEntity.id;
              // If no assigned_by is set, use this user as both assigner and assignee
              if (!data.assigned_by) data.assigned_by = createdEntity.id;
            } else {
              // Default assignment
              if (!data.assigned_to) data.assigned_to = createdEntity.id;
              if (!data.assigned_by) data.assigned_by = createdEntity.id;
            }
          } else if (dependency.type === 'review') {
            // Reviews need assigned_to and assigned_by
            if (depId.includes('reviewer_1') || depId.includes('collaborator')) {
              data.assigned_to = createdEntity.id;
            } else if (depId.includes('reviewer_2') || depId.includes('manager')) {
              if (!data.assigned_by) data.assigned_by = createdEntity.id;
            } else {
              // Default assignment
              if (!data.assigned_to) data.assigned_to = createdEntity.id;
            }
          }
          
          // Additional role-based mapping for case fields
          if (depId.includes('consultant') || depId.includes('assigned')) {
            if (dependency.type === 'case') data.assigned_consultant = createdEntity.id;
          } else if (depId.includes('processor')) {
            if (dependency.type === 'case') data.assigned_processor = createdEntity.id;
          } else if (depId.includes('reviewer')) {
            if (dependency.type === 'case') data.assigned_reviewer = createdEntity.id;
          }
        } else if (createdEntity.type === 'case' && ['task', 'document'].includes(dependency.type)) {
          data.case_id = createdEntity.id;
        } else if (createdEntity.type === 'document' && ['review', 'annotation'].includes(dependency.type)) {
          data.document_id = createdEntity.id;
        } else if (createdEntity.type === 'case' && dependency.type === 'review') {
          data.case_id = createdEntity.id;
        }
      } else {
        // 🚫 CRITICAL: Missing dependency should fail fast
        throw new Error(`Critical dependency missing: ${depId} not found in session entities for ${dependency.type} creation`);
      }
    }

    // 🔍 ENHANCED: Validate required foreign key fields with detailed logging
    const validation = this.validateRequiredForeignKeys(dependency.type, data, dependency.id);
    if (!validation.isValid) {
      console.error(`❌ Foreign key validation failed for ${dependency.type} ${dependency.id}:`, {
        missingFields: validation.missingFields,
        providedData: Object.keys(data),
        dependencies: dependency.dependencies
      });
      throw new Error(`Foreign key validation failed for ${dependency.type} (${dependency.id}): ${validation.missingFields.join(', ')}`);
    }

    console.debug(`✅ Foreign key validation passed for ${dependency.type} ${dependency.id}`);
    return data;
  }

  /**
   * 📄 Legacy delete method - now handled by transaction-managed cleanup
   * @deprecated Use cleanupTestSession instead for proper transaction management
   */
  private async deleteEntity(type: string, id: string | number): Promise<void> {
    console.warn(`⚠️ deleteEntity called directly - consider using transaction-managed cleanup instead`);
    
    const repository = this.repositories.get(type);
    if (!repository) {
      console.warn(`Repository not found for type: ${type}`);
      return;
    }
    
    try {
      await repository.delete(id);
      console.debug(`Deleted ${type} entity ${id}`);
    } catch (error: any) {
      console.warn(`Failed to delete ${type} entity ${id}:`, error.message);
    }
  }

  /**
   * Get session statistics
   */
  getSessionStats(sessionId: string): {
    sessionId: string;
    dependencyCount: number;
    entityCount: number;
    duration: number;
    types: Record<string, number>;
  } | null {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return null;
    }

    const types: Record<string, number> = {};
    for (const dep of session.dependencies.values()) {
      types[dep.type] = (types[dep.type] || 0) + 1;
    }

    return {
      sessionId,
      dependencyCount: session.dependencies.size,
      entityCount: session.createdEntities.size,
      duration: Date.now() - session.startTime.getTime(),
      types
    };
  }

  /**
   * Validate all test data in session
   */
  async validateSessionData(sessionId: string): Promise<{
    isValid: boolean;
    errors: string[];
    warnings: string[];
  }> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return {
        isValid: false,
        errors: [`Session ${sessionId} not found`],
        warnings: []
      };
    }

    const errors: string[] = [];
    const warnings: string[] = [];

    // Validate each dependency
    for (const [depId, dependency] of session.dependencies.entries()) {
      // Check for hardcoded data
      if (!mockDataFactory.validateNoHardcodedData(dependency.data)) {
        errors.push(`Hardcoded data detected in dependency ${depId}`);
      }

      // Validate data structure
      const validation = this.validateDataStructure(dependency.type, dependency.data);
      if (!validation.isValid) {
        errors.push(`Invalid data structure for ${depId}: ${validation.errors.join(', ')}`);
      }

      // Check dependency resolution
      for (const prereqId of dependency.dependencies) {
        if (!session.dependencies.has(prereqId)) {
          errors.push(`Unresolved dependency ${prereqId} for ${depId}`);
        }
      }
    }

    // Check for circular dependencies
    try {
      this.topologicalSort(session.dependencies);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`Dependency cycle detected: ${errorMessage}`);
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate data structure for specific entity type
   */
  private validateDataStructure(type: string, data: any): { isValid: boolean; errors: string[] } {
    const errors: string[] = [];

    switch (type) {
      case 'user':
        if (!data.email || !data.first_name || !data.last_name) {
          errors.push('User data missing required fields');
        }
        break;

      case 'customer':
        if (!data.first_name || !data.last_name || !data.email) {
          errors.push('Customer data missing required fields');
        }
        if (data.description && data.description.length < 50) {
          errors.push('Customer description too short (minimum 50 characters)');
        }
        break;

      case 'case':
        if (!data.case_type || !data.priority) {
          errors.push('Case data missing required fields (case_type, priority)');
        }
        if (data.description && data.description.length < 50) {
          errors.push('Case description too short (minimum 50 characters)');
        }
        break;

      case 'task':
        if (!data.task_type || !data.title) {
          errors.push('Task data missing required fields');
        }
        if (data.description && data.description.length < 50) {
          errors.push('Task description too short (minimum 50 characters)');
        }
        break;

      case 'document':
        if (!data.file_name || !data.file_size || !data.document_type || !data.document_category) {
          errors.push('Document data missing required fields (file_name, file_size, document_type, document_category)');
        }
        break;

      case 'review':
        if (!data.task_type || !data.status) {
          errors.push('Review data missing required fields (task_type, status)');
        }
        break;

      case 'annotation':
        if (!data.annotation_type || !data.content) {
          errors.push('Annotation data missing required fields');
        }
        break;
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * 🔍 Validate required foreign key fields for entity type
   */
  private validateRequiredForeignKeys(
    entityType: string, 
    data: any, 
    dependencyId: string
  ): { isValid: boolean; missingFields: string[] } {
    const missingFields: string[] = [];

    switch (entityType) {
      case 'customer':
        if (!data.user_id) missingFields.push('user_id');
        break;
        
      case 'case':
        if (!data.customer_id) missingFields.push('customer_id');
        break;
        
      case 'task':
        if (!data.case_id) missingFields.push('case_id');
        if (!data.assigned_by) missingFields.push('assigned_by');
        break;
        
      case 'document':
        if (!data.case_id) missingFields.push('case_id');
        if (!data.uploaded_by) missingFields.push('uploaded_by');
        break;
        
      case 'review':
        if (!data.document_id) missingFields.push('document_id');
        if (!data.case_id) missingFields.push('case_id');
        if (!data.assigned_to) missingFields.push('assigned_to');
        break;
        
      case 'annotation':
        if (!data.document_id) missingFields.push('document_id');
        if (!data.created_by) missingFields.push('created_by');
        break;
    }

    return {
      isValid: missingFields.length === 0,
      missingFields
    };
  }

  /**
   * 🚫 Clean up test session with enhanced transaction management
   */
  async cleanupTestSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return; // Session doesn't exist, nothing to clean up
    }

    try {
      // 🏗️ ARCHITECTURE FIX: Use transaction for cleanup consistency
      await this.dataSource.transaction(async (manager) => {
        // Sort dependencies by cleanup order (higher numbers first)
        const sortedForCleanup = Array.from(session.dependencies.values())
          .sort((a, b) => b.cleanupOrder - a.cleanupOrder);

        console.debug(`Cleaning up ${sortedForCleanup.length} entities in transaction for session ${sessionId}`);
        
        // Delete entities in reverse dependency order
        for (const dependency of sortedForCleanup) {
          const entity = session.createdEntities.get(dependency.id);
          if (entity) {
            try {
              const entityClass = this.getEntityClass(entity.type);
              const repository = manager.getRepository(entityClass);
              
              // Check if entity exists before attempting delete
              const exists = await repository.findOne({ where: { id: entity.id } } as any);
              if (exists) {
                await repository.delete(entity.id);
                console.debug(`✅ Deleted ${entity.type} entity ${entity.id}`);
              } else {
                console.debug(`ℹ️ Entity ${entity.type}:${entity.id} does not exist, skipping delete`);
              }
            } catch (error: any) {
              console.warn(`⚠️ Failed to delete ${entity.type} entity ${entity.id}:`, error.message);
            }
          }
        }
        
        console.debug(`🧙 Cleanup transaction completed for session ${sessionId}`);
      });
      
    } catch (error) {
      console.error(`❌ Error during session cleanup for ${sessionId}:`, error);
    } finally {
      // Always remove session, even if cleanup fails
      this.sessions.delete(sessionId);
      console.debug(`🗑️ Session ${sessionId} removed from memory`);
    }
  }
}

export default TestDataDependencyManager;