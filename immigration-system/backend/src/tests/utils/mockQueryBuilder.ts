import { SelectQueryBuilder, ObjectLiteral } from 'typeorm';

/**
 * Enhanced TypeScript Mock Query Builder System
 * Completely rewritten to resolve all generic constraint compilation errors
 * Provides type-safe mocking for TypeORM repositories and query builders
 */

/**
 * Base entity constraint that satisfies TypeORM's ObjectLiteral requirement
 */
export type MockableEntity = Record<string, any> & ObjectLiteral;

/**
 * Mock Query Builder interface that perfectly matches SelectQueryBuilder
 */
export interface MockedSelectQueryBuilder<Entity extends MockableEntity> extends Omit<SelectQueryBuilder<Entity>, 'connection' | 'expressionMap'> {
  // Core selection methods
  select: jest.MockedFunction<SelectQueryBuilder<Entity>['select']>;
  addSelect: jest.MockedFunction<SelectQueryBuilder<Entity>['addSelect']>;
  distinctOn: jest.MockedFunction<SelectQueryBuilder<Entity>['distinctOn']>;
  
  // Join methods
  innerJoin: jest.MockedFunction<SelectQueryBuilder<Entity>['innerJoin']>;
  innerJoinAndSelect: jest.MockedFunction<SelectQueryBuilder<Entity>['innerJoinAndSelect']>;
  leftJoin: jest.MockedFunction<SelectQueryBuilder<Entity>['leftJoin']>;
  leftJoinAndSelect: jest.MockedFunction<SelectQueryBuilder<Entity>['leftJoinAndSelect']>;
  // rightJoin: jest.MockedFunction<SelectQueryBuilder<Entity>['rightJoin']>;
  // rightJoinAndSelect: jest.MockedFunction<SelectQueryBuilder<Entity>['rightJoinAndSelect']>;
  
  // Where methods
  where: jest.MockedFunction<SelectQueryBuilder<Entity>['where']>;
  andWhere: jest.MockedFunction<SelectQueryBuilder<Entity>['andWhere']>;
  orWhere: jest.MockedFunction<SelectQueryBuilder<Entity>['orWhere']>;
  whereInIds: jest.MockedFunction<SelectQueryBuilder<Entity>['whereInIds']>;
  
  // Group/Order methods
  groupBy: jest.MockedFunction<SelectQueryBuilder<Entity>['groupBy']>;
  addGroupBy: jest.MockedFunction<SelectQueryBuilder<Entity>['addGroupBy']>;
  orderBy: jest.MockedFunction<SelectQueryBuilder<Entity>['orderBy']>;
  addOrderBy: jest.MockedFunction<SelectQueryBuilder<Entity>['addOrderBy']>;
  
  // Pagination
  skip: jest.MockedFunction<SelectQueryBuilder<Entity>['skip']>;
  take: jest.MockedFunction<SelectQueryBuilder<Entity>['take']>;
  offset: jest.MockedFunction<SelectQueryBuilder<Entity>['offset']>;
  limit: jest.MockedFunction<SelectQueryBuilder<Entity>['limit']>;
  
  // Execution methods
  getOne: jest.MockedFunction<SelectQueryBuilder<Entity>['getOne']>;
  getMany: jest.MockedFunction<SelectQueryBuilder<Entity>['getMany']>;
  getRawOne: jest.MockedFunction<SelectQueryBuilder<Entity>['getRawOne']>;
  getRawMany: jest.MockedFunction<SelectQueryBuilder<Entity>['getRawMany']>;
  getCount: jest.MockedFunction<SelectQueryBuilder<Entity>['getCount']>;
  getManyAndCount: jest.MockedFunction<SelectQueryBuilder<Entity>['getManyAndCount']>;
  getRawAndEntities: jest.MockedFunction<SelectQueryBuilder<Entity>['getRawAndEntities']>;
  
  // Parameter binding
  setParameter: jest.MockedFunction<SelectQueryBuilder<Entity>['setParameter']>;
  setParameters: jest.MockedFunction<SelectQueryBuilder<Entity>['setParameters']>;
  
  // Update/Delete methods
  update: jest.MockedFunction<SelectQueryBuilder<Entity>['update']>;
  delete: jest.MockedFunction<SelectQueryBuilder<Entity>['delete']>;
  execute: jest.MockedFunction<SelectQueryBuilder<Entity>['execute']>;
  // set: jest.MockedFunction<SelectQueryBuilder<Entity>['set']>;
  
  // Utility methods
  clone: jest.MockedFunction<SelectQueryBuilder<Entity>['clone']>;
  getSql: jest.MockedFunction<SelectQueryBuilder<Entity>['getSql']>;
  
  // Mock-specific properties
  connection: any;
  expressionMap: any;
}

/**
 * Type-safe mock repository that satisfies all Repository<Entity> requirements
 */
export interface MockedRepository<Entity extends MockableEntity> {
  createQueryBuilder: jest.MockedFunction<() => MockedSelectQueryBuilder<Entity>>;
  [K: string]: any; // Allow any additional repository methods
}

/**
 * Creates a fully typed mock query builder with proper method chaining
 */
export function createMockQueryBuilder<Entity extends MockableEntity>(
  mockData: Entity[] = [],
  mockSingleData: Entity | null = null,
  mockCount: number = 0
): MockedSelectQueryBuilder<Entity> {
  
  const mockBuilder = {} as MockedSelectQueryBuilder<Entity>;
  
  // Helper function to create chain-returning mock
  const createChainMock = () => jest.fn().mockReturnValue(mockBuilder);
  
  // Selection methods
  mockBuilder.select = createChainMock();
  mockBuilder.addSelect = createChainMock();
  mockBuilder.distinctOn = createChainMock();
  
  // Join methods
  mockBuilder.innerJoin = createChainMock();
  mockBuilder.innerJoinAndSelect = createChainMock();
  mockBuilder.leftJoin = createChainMock();
  mockBuilder.leftJoinAndSelect = createChainMock();
  // mockBuilder.rightJoin = createChainMock();
  // mockBuilder.rightJoinAndSelect = createChainMock();
  
  // Where methods
  mockBuilder.where = createChainMock();
  mockBuilder.andWhere = createChainMock();
  mockBuilder.orWhere = createChainMock();
  mockBuilder.whereInIds = createChainMock();
  
  // Group/Order methods
  mockBuilder.groupBy = createChainMock();
  mockBuilder.addGroupBy = createChainMock();
  mockBuilder.orderBy = createChainMock();
  mockBuilder.addOrderBy = createChainMock();
  
  // Pagination
  mockBuilder.skip = createChainMock();
  mockBuilder.take = createChainMock();
  mockBuilder.offset = createChainMock();
  mockBuilder.limit = createChainMock();
  
  // Execution methods with proper return values
  mockBuilder.getOne = jest.fn().mockResolvedValue(mockSingleData);
  mockBuilder.getMany = jest.fn().mockResolvedValue(mockData);
  mockBuilder.getRawOne = jest.fn().mockResolvedValue(mockSingleData);
  mockBuilder.getRawMany = jest.fn().mockResolvedValue(mockData);
  mockBuilder.getCount = jest.fn().mockResolvedValue(mockCount);
  mockBuilder.getManyAndCount = jest.fn().mockResolvedValue([mockData, mockCount]);
  mockBuilder.getRawAndEntities = jest.fn().mockResolvedValue({ 
    entities: mockData, 
    raw: mockData 
  });
  
  // Parameter binding
  mockBuilder.setParameter = createChainMock();
  mockBuilder.setParameters = createChainMock();
  
  // Update/Delete methods
  mockBuilder.update = createChainMock();
  mockBuilder.delete = createChainMock();
  mockBuilder.execute = jest.fn().mockResolvedValue({ affected: 0 });
  // mockBuilder.set = createChainMock();
  
  // Utility methods
  mockBuilder.clone = jest.fn().mockReturnValue(mockBuilder);
  mockBuilder.getSql = jest.fn().mockReturnValue('SELECT * FROM table');
  
  // Mock-specific properties
  mockBuilder.connection = {};
  mockBuilder.expressionMap = {};
  
  return mockBuilder;
}

/**
 * Creates a type-safe mock repository with complete Repository interface implementation
 */
export function createTypedMockRepository<Entity extends MockableEntity>(options: {
  mockData?: {
    entities?: Entity[];
    single?: Entity | null;
    count?: number;
  };
  customMocks?: Record<string, any>;
} = {}): MockedRepository<Entity> {
  
  const { mockData = {}, customMocks = {} } = options;
  const entities = mockData.entities || [];
  const single = mockData.single || null;
  const count = mockData.count || 0;
  
  // Create query builder
  const queryBuilder = createMockQueryBuilder<Entity>(entities, single, count);
  
  // Create complete repository mock with simplified structure
  const repository: any = {
    // Entity manipulation methods
    create: jest.fn().mockImplementation((entity: any) => entity),
    save: jest.fn().mockResolvedValue(single || {}),
    remove: jest.fn().mockResolvedValue({}),
    softRemove: jest.fn().mockResolvedValue({}),
    recover: jest.fn().mockResolvedValue({}),
    
    // Find methods
    findOne: jest.fn().mockResolvedValue(single),
    find: jest.fn().mockResolvedValue(entities),
    findAndCount: jest.fn().mockResolvedValue([entities, count]),
    findBy: jest.fn().mockResolvedValue(entities),
    findOneBy: jest.fn().mockResolvedValue(single),
    findOneOrFail: jest.fn().mockResolvedValue(single || {}),
    findOneByOrFail: jest.fn().mockResolvedValue(single || {}),
    findByIds: jest.fn().mockResolvedValue(entities),
    
    // Count methods
    count: jest.fn().mockResolvedValue(count),
    countBy: jest.fn().mockResolvedValue(count),
    
    // Existence methods
    exist: jest.fn().mockResolvedValue(Boolean(single)),
    existsBy: jest.fn().mockResolvedValue(Boolean(single)),
    
    // Update/Delete methods
    update: jest.fn().mockResolvedValue({}),
    delete: jest.fn().mockResolvedValue({}),
    softDelete: jest.fn().mockResolvedValue({}),
    restore: jest.fn().mockResolvedValue({}),
    insert: jest.fn().mockResolvedValue({}),
    upsert: jest.fn().mockResolvedValue({}),
    
    // Aggregation methods
    sum: jest.fn().mockResolvedValue(0),
    average: jest.fn().mockResolvedValue(0),
    minimum: jest.fn().mockResolvedValue(0),
    maximum: jest.fn().mockResolvedValue(0),
    
    // Utility methods
    preload: jest.fn().mockResolvedValue(single),
    merge: jest.fn().mockImplementation((target: any, ...sources: any[]) => 
      Object.assign(target, ...sources)
    ),
    getId: jest.fn().mockReturnValue('mock-id'),
    hasId: jest.fn().mockReturnValue(true),
    increment: jest.fn().mockResolvedValue({}),
    decrement: jest.fn().mockResolvedValue({}),
    clear: jest.fn().mockResolvedValue(undefined),
    
    // Query builder
    createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    
    // Repository metadata
    target: {},
    manager: {},
    queryRunner: undefined,
    metadata: {},
    
    // Additional properties for completeness
    extend: jest.fn(),
    findAndCountBy: jest.fn().mockResolvedValue([entities, count]),
  };
  
  // Apply any custom mocks if provided
  Object.keys(customMocks || {}).forEach(key => {
    if (customMocks && customMocks[key]) {
      repository[key] = customMocks[key];
    }
  });
  
  return repository;
}

/**
 * Unified Test Mock Factory - provides consistent interface for all mock creation
 */
export interface TestMockFactory {
  createRepository<Entity extends MockableEntity>(): MockedRepository<Entity>;
  createService<Service extends Record<string, any>>(): jest.Mocked<Service>;
  createQueryBuilder<Entity extends MockableEntity>(): MockedSelectQueryBuilder<Entity>;
}

/**
 * Implementation of unified mock factory
 */
export const testMockFactory: TestMockFactory = {
  createRepository<Entity extends MockableEntity>(): MockedRepository<Entity> {
    return createTypedMockRepository<Entity>();
  },
  
  createService<Service extends Record<string, any>>(): jest.Mocked<Service> {
    return {} as jest.Mocked<Service>;
  },
  
  createQueryBuilder<Entity extends MockableEntity>(): MockedSelectQueryBuilder<Entity> {
    return createMockQueryBuilder<Entity>();
  }
};

/**
 * Enhanced Mock Factory with utility methods
 */
export class MockFactory {
  /**
   * Creates a fully typed mock repository for entity with data
   */
  static repository<T extends MockableEntity>(
    entityConstructor?: new () => T,
    data?: {
      findResult?: T[];
      findOneResult?: T | null;
      createResult?: T;
      saveResult?: T;
      countResult?: number;
    }
  ): MockedRepository<T> {
    return createTypedMockRepository<T>({
      mockData: {
        entities: data?.findResult,
        single: data?.findOneResult || data?.createResult || data?.saveResult,
        count: data?.countResult
      }
    });
  }

  /**
   * Creates properly typed Jest mock functions with return values
   */
  static mockFunction<T extends (...args: any[]) => any>(
    returnValue?: ReturnType<T> | Promise<ReturnType<T>>,
    isAsync: boolean = false
  ): jest.MockedFunction<T> {
    const mockFn = jest.fn();
    if (isAsync && returnValue !== undefined) {
      mockFn.mockResolvedValue(returnValue);
    } else if (returnValue !== undefined) {
      mockFn.mockReturnValue(returnValue);
    }
    return mockFn as any;
  }

  /**
   * Creates a mock implementation with proper type inference
   */
  static mockImplementation<T extends (...args: any[]) => any>(
    implementation: T
  ): jest.MockedFunction<T> {
    return jest.fn().mockImplementation(implementation) as any;
  }
}

/**
 * Type-safe mock service factory that handles service dependency injection
 */
export function createMockService<T extends Record<string, any>>(
  ServiceClass: new (...args: any[]) => T,
  mockMethods: Partial<{
    [K in keyof T]: T[K] extends (...args: any[]) => any 
      ? jest.MockedFunction<T[K]> | ReturnType<T[K]> | Promise<ReturnType<T[K]>>
      : T[K];
  }> = {}
): jest.Mocked<T> {
  const mock = {} as jest.Mocked<T>;
  
  // Get all method names from the class prototype
  const prototype = ServiceClass.prototype;
  const methodNames = Object.getOwnPropertyNames(prototype).filter(
    name => name !== 'constructor' && typeof prototype[name] === 'function'
  );

  // Create mocks for all methods
  methodNames.forEach(methodName => {
    const key = methodName as keyof T;
    if (mockMethods[key]) {
      const mockValue = mockMethods[key];
      if (typeof mockValue === 'function' && 'mockImplementation' in mockValue) {
        // It's already a Jest mock
        (mock as any)[key] = mockValue;
      } else {
        // Create a mock that returns the provided value
        if (mockValue instanceof Promise) {
          (mock as any)[key] = jest.fn().mockResolvedValue(mockValue);
        } else {
          (mock as any)[key] = jest.fn().mockReturnValue(mockValue);
        }
      }
    } else {
      // Create a default mock
      (mock as any)[key] = jest.fn();
    }
  });

  return mock;
}

/**
 * Backward compatibility function for the old createMockRepository signature
 * Handles the legacy parameter structure used by existing tests
 */
export function createMockRepository<Entity = any>(mockData: {
  findOne?: Entity | null;
  find?: Entity[];
  create?: Entity;
  save?: Entity;
  remove?: Entity;
  count?: number;
  queryBuilderData?: Entity[];
  queryBuilderSingle?: Entity | null;
  queryBuilderCount?: number;
  updateAffected?: number;
}): any {
  // Convert old parameters to new structure
  const newMockData = {
    entities: mockData.queryBuilderData || mockData.find || [],
    single: mockData.queryBuilderSingle || mockData.findOne || mockData.create || mockData.save || null,
    count: mockData.queryBuilderCount || mockData.count || 0
  };

  // Create the new-style repository mock
  const repository = createTypedMockRepository<any>({
    mockData: newMockData
  });

  // Override specific methods if provided in old format
  if (mockData.findOne !== undefined) {
    repository.findOne.mockResolvedValue(mockData.findOne);
  }
  if (mockData.find !== undefined) {
    repository.find.mockResolvedValue(mockData.find);
  }
  if (mockData.create !== undefined) {
    repository.create.mockReturnValue(mockData.create);
  }
  if (mockData.save !== undefined) {
    repository.save.mockResolvedValue(mockData.save);
  }
  if (mockData.remove !== undefined) {
    repository.remove.mockResolvedValue(mockData.remove);
  }
  if (mockData.count !== undefined) {
    repository.count.mockResolvedValue(mockData.count);
  }

  // Handle update affected count
  if (mockData.updateAffected !== undefined) {
    const queryBuilder = repository.createQueryBuilder();
    queryBuilder.execute.mockResolvedValue({ affected: mockData.updateAffected });
  }

  return repository;
}

/**
 * Export the original functions for backward compatibility
 */
export {
  createMockQueryBuilder as createTypedMockQueryBuilder
};