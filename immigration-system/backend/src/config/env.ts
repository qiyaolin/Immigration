interface DatabaseConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
  ssl?: boolean;
  logging?: boolean;
  synchronize?: boolean;
  dropSchema?: boolean;
  extra?: Record<string, unknown>;
}

interface RedisConfig {
  host: string;
  port: number;
  password?: string;
  retryDelayOnFailover?: number;
  maxRetriesPerRequest?: number;
  tls?: Record<string, unknown>;
}

interface StorageConfig {
  type?: string;
  provider: string;
  endpoint?: string;
  port?: number;
  accessKey?: string;
  secretKey?: string;
  bucket?: string;
  projectId?: string;
  ssl?: boolean;
}

interface SecurityConfig {
  cors: {
    origin: string | string[];
    credentials?: boolean;
  };
  rateLimiting: boolean;
}

interface JWTConfig {
  secret: string;
  expiresIn: string;
}

interface EnvironmentConfig {
  port: number;
  database: DatabaseConfig;
  redis: RedisConfig;
  storage: StorageConfig;
  security: SecurityConfig;
  jwt: JWTConfig;
}

export const config: Record<string, EnvironmentConfig> = {
  development: {
    port: parseInt(process.env.PORT || '3001'),
    database: {
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432'),
      username: process.env.DB_USER || 'dev_user',
      password: process.env.DB_PASSWORD || 'dev_password',
      database: process.env.DB_NAME || 'immigration_dev',
      logging: process.env.DB_LOGGING === 'true' || true,
      synchronize: process.env.DB_SYNC === 'true' || true,
      ssl: process.env.DB_SSL === 'true' || false
    },
    redis: {
      host: 'localhost',
      port: 6379,
      retryDelayOnFailover: 100,
      maxRetriesPerRequest: 3
    },
    storage: {
      provider: 'minio',
      endpoint: 'localhost',
      port: 9000,
      accessKey: 'dev_admin',
      secretKey: 'dev_password',
      ssl: false
    },
    security: {
      cors: { origin: '*' },
      rateLimiting: false
    },
    jwt: {
      secret: process.env.JWT_SECRET || 'dev_jwt_secret_key',
      expiresIn: process.env.JWT_EXPIRES_IN || '7d'
    }
  },
  
  test: {
    port: parseInt(process.env.PORT || '3001'),
    database: {
      // Environment variables take absolute priority in test environment
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5433'), // Default to Docker exposed port for tests
      username: process.env.DB_USER || 'test_user',
      password: process.env.DB_PASSWORD || 'test_password',
      database: process.env.DB_NAME || 'immigration_test',
      logging: false,
      synchronize: true,
      ssl: false,
      dropSchema: true
    },
    redis: {
      // Smart Docker environment detection for Redis
      host: (() => {
        if (process.env.DOCKER_ENV === 'true' || process.env.CONTAINER_ENV === 'true') {
          return process.env.REDIS_HOST || 'redis-test';
        }
        if (process.env.REDIS_HOST && ['redis-test'].includes(process.env.REDIS_HOST)) {
          return 'localhost';
        }
        return process.env.REDIS_HOST || 'localhost';
      })(),
      port: (() => {
        const defaultPort = (process.env.REDIS_HOST && ['redis-test'].includes(process.env.REDIS_HOST) && 
                           process.env.DOCKER_ENV !== 'true' && process.env.CONTAINER_ENV !== 'true') ? '6380' : '6379';
        return parseInt(process.env.REDIS_PORT || defaultPort);
      })(),
      retryDelayOnFailover: 50,
      maxRetriesPerRequest: 1
    },
    storage: {
      provider: 'minio',
      // Smart Docker environment detection for MinIO
      endpoint: (() => {
        if (process.env.DOCKER_ENV === 'true' || process.env.CONTAINER_ENV === 'true') {
          return process.env.MINIO_ENDPOINT || 'minio-test';
        }
        if (process.env.MINIO_ENDPOINT && ['minio-test'].includes(process.env.MINIO_ENDPOINT)) {
          return 'localhost';
        }
        return process.env.MINIO_ENDPOINT || 'localhost';
      })(),
      port: parseInt(process.env.MINIO_PORT || '9003'),
      accessKey: process.env.MINIO_ACCESS_KEY || 'test_admin',
      secretKey: process.env.MINIO_SECRET_KEY || 'test_password',
      ssl: false
    },
    security: {
      cors: { origin: 'http://localhost:8080' },
      rateLimiting: false
    },
    jwt: {
      secret: process.env.JWT_SECRET || 'test_jwt_secret_key',
      expiresIn: process.env.JWT_EXPIRES_IN || '1h'
    }
  },
  
  production: {
    port: parseInt(process.env.PORT || '8080'),
    database: {
      host: process.env.DB_HOST!,
      port: parseInt(process.env.DB_PORT || '5432'),
      username: process.env.DB_USER!,
      password: process.env.DB_PASSWORD!,
      database: process.env.DB_NAME!,
      ssl: true,
      logging: false,
      synchronize: false,
      extra: {
        ssl: { rejectUnauthorized: false }
      }
    },
    redis: {
      host: process.env.REDIS_HOST!,
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
      retryDelayOnFailover: 500,
      maxRetriesPerRequest: 5,
      tls: {}
    },
    storage: {
      type: 'gcs',
      provider: 'gcs',
      bucket: process.env.GCS_BUCKET!,
      projectId: process.env.GCP_PROJECT_ID!
    },
    security: {
      cors: { 
        origin: process.env.FRONTEND_URL!,
        credentials: true 
      },
      rateLimiting: true
    },
    jwt: {
      secret: process.env.JWT_SECRET!,
      expiresIn: '24h'
    }
  }
};

export const getCurrentConfig = (): EnvironmentConfig => {
  const env = process.env.NODE_ENV || 'development';
  const envConfig = config[env];
  
  if (!envConfig) {
    throw new Error(`Invalid NODE_ENV: ${env}. Valid values: ${Object.keys(config).join(', ')}`);
  }
  
  return envConfig;
};