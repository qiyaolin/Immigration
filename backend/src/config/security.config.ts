import { CorsOptions } from 'cors';

/**
 * Environment-specific security configurations
 * Provides different security settings for development, test, and production
 */

export interface SecurityConfig {
  cors: CorsOptions;
  jwt: {
    secret: string;
    expiresIn: string;
    refreshExpiresIn: string;
    algorithm: string;
    issuer: string;
    audience: string;
  };
  encryption: {
    key: string;
    salt: string;
    algorithm: string;
  };
  session: {
    secret: string;
    name: string;
    resave: boolean;
    saveUninitialized: boolean;
    cookie: {
      secure: boolean;
      httpOnly: boolean;
      maxAge: number;
      sameSite: boolean | 'lax' | 'strict' | 'none';
      domain?: string;
    };
  };
  rateLimiting: {
    enabled: boolean;
    windowMs: number;
    maxRequests: number;
    trustProxy: boolean;
  };
  headers: {
    hsts: {
      enabled: boolean;
      maxAge: number;
      includeSubDomains: boolean;
      preload: boolean;
    };
    contentSecurityPolicy: {
      enabled: boolean;
      reportOnly: boolean;
      reportUri?: string;
    };
    referrerPolicy: string;
    xFrameOptions: string;
  };
  uploads: {
    maxFileSize: number;
    allowedMimeTypes: string[];
    scanForViruses: boolean;
    storageEncryption: boolean;
  };
  authentication: {
    maxLoginAttempts: number;
    lockoutDuration: number; // in minutes
    passwordPolicy: {
      minLength: number;
      requireUppercase: boolean;
      requireLowercase: boolean;
      requireNumbers: boolean;
      requireSpecialChars: boolean;
      preventReuse: number; // number of previous passwords to check
      maxAge: number; // days before password expires
    };
    twoFactorAuth: {
      enabled: boolean;
      issuer: string;
      window: number;
    };
  };
  audit: {
    enabled: boolean;
    logLevel: 'error' | 'warn' | 'info' | 'debug';
    retentionDays: number;
    sensitiveDataMasking: boolean;
  };
}

/**
 * Development environment security configuration
 * Relaxed security for ease of development
 */
const developmentConfig: SecurityConfig = {
  cors: {
    origin: '*', // Allow all origins in development
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
    exposedHeaders: ['X-Total-Count', 'X-Page-Count'],
    maxAge: 86400
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'dev-secret-change-in-production',
    expiresIn: '7d',
    refreshExpiresIn: '30d',
    algorithm: 'HS256',
    issuer: 'immigration-system-dev',
    audience: 'immigration-system-client-dev'
  },
  encryption: {
    key: process.env.ENCRYPTION_KEY || 'dev-encryption-key-32-characters',
    salt: process.env.ENCRYPTION_SALT || 'dev-salt-change-in-production',
    algorithm: 'aes-256-gcm'
  },
  session: {
    secret: process.env.SESSION_SECRET || 'dev-session-secret',
    name: 'immigration.sid.dev',
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: false, // No HTTPS in development
      httpOnly: true,
      maxAge: 24 * 60 * 60 * 1000, // 24 hours
      sameSite: 'lax'
    }
  },
  rateLimiting: {
    enabled: false, // Disabled in development
    windowMs: 15 * 60 * 1000,
    maxRequests: 1000,
    trustProxy: false
  },
  headers: {
    hsts: {
      enabled: false,
      maxAge: 0,
      includeSubDomains: false,
      preload: false
    },
    contentSecurityPolicy: {
      enabled: false,
      reportOnly: true
    },
    referrerPolicy: 'no-referrer-when-downgrade',
    xFrameOptions: 'SAMEORIGIN'
  },
  uploads: {
    maxFileSize: 50 * 1024 * 1024, // 50MB
    allowedMimeTypes: ['*'], // Allow all in development
    scanForViruses: false,
    storageEncryption: false
  },
  authentication: {
    maxLoginAttempts: 100, // High limit for development
    lockoutDuration: 1,
    passwordPolicy: {
      minLength: 6,
      requireUppercase: false,
      requireLowercase: false,
      requireNumbers: false,
      requireSpecialChars: false,
      preventReuse: 0,
      maxAge: 0 // No expiry
    },
    twoFactorAuth: {
      enabled: false,
      issuer: 'Immigration Dev',
      window: 2
    }
  },
  audit: {
    enabled: true,
    logLevel: 'debug',
    retentionDays: 7,
    sensitiveDataMasking: false
  }
};

/**
 * Test environment security configuration
 * Balanced security for testing
 */
const testConfig: SecurityConfig = {
  cors: {
    origin: ['http://localhost:3000', 'http://localhost:8080'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
    exposedHeaders: ['X-Total-Count'],
    maxAge: 3600
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'test-secret-key-for-testing',
    expiresIn: '1d',
    refreshExpiresIn: '7d',
    algorithm: 'HS256',
    issuer: 'immigration-system-test',
    audience: 'immigration-system-client-test'
  },
  encryption: {
    key: process.env.ENCRYPTION_KEY || 'test-encryption-key-32-character',
    salt: process.env.ENCRYPTION_SALT || 'test-salt-for-testing-purposes',
    algorithm: 'aes-256-gcm'
  },
  session: {
    secret: process.env.SESSION_SECRET || 'test-session-secret',
    name: 'immigration.sid.test',
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: false,
      httpOnly: true,
      maxAge: 12 * 60 * 60 * 1000, // 12 hours
      sameSite: 'strict'
    }
  },
  rateLimiting: {
    enabled: true,
    windowMs: 15 * 60 * 1000,
    maxRequests: 100,
    trustProxy: false
  },
  headers: {
    hsts: {
      enabled: false,
      maxAge: 0,
      includeSubDomains: false,
      preload: false
    },
    contentSecurityPolicy: {
      enabled: true,
      reportOnly: false
    },
    referrerPolicy: 'strict-origin-when-cross-origin',
    xFrameOptions: 'DENY'
  },
  uploads: {
    maxFileSize: 10 * 1024 * 1024, // 10MB
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/gif',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ],
    scanForViruses: false,
    storageEncryption: true
  },
  authentication: {
    maxLoginAttempts: 5,
    lockoutDuration: 5,
    passwordPolicy: {
      minLength: 8,
      requireUppercase: true,
      requireLowercase: true,
      requireNumbers: true,
      requireSpecialChars: false,
      preventReuse: 3,
      maxAge: 0
    },
    twoFactorAuth: {
      enabled: false,
      issuer: 'Immigration Test',
      window: 1
    }
  },
  audit: {
    enabled: true,
    logLevel: 'info',
    retentionDays: 30,
    sensitiveDataMasking: true
  }
};

/**
 * Production environment security configuration
 * Maximum security for production
 */
const productionConfig: SecurityConfig = {
  cors: {
    origin: (origin, callback) => {
      const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || [
        'https://immigration.example.com',
        'https://app.immigration.example.com'
      ];
      
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
    exposedHeaders: ['X-Total-Count'],
    maxAge: 600 // 10 minutes
  },
  jwt: {
    secret: process.env.JWT_SECRET!,
    expiresIn: '15m',
    refreshExpiresIn: '7d',
    algorithm: 'RS256', // Use RSA in production
    issuer: 'immigration-system',
    audience: 'immigration-system-client'
  },
  encryption: {
    key: process.env.ENCRYPTION_KEY!,
    salt: process.env.ENCRYPTION_SALT!,
    algorithm: 'aes-256-gcm'
  },
  session: {
    secret: process.env.SESSION_SECRET!,
    name: 'immigration.sid',
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: true, // HTTPS only
      httpOnly: true,
      maxAge: 2 * 60 * 60 * 1000, // 2 hours
      sameSite: 'strict',
      domain: process.env.COOKIE_DOMAIN
    }
  },
  rateLimiting: {
    enabled: true,
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxRequests: 50,
    trustProxy: true // Behind Cloud Load Balancer
  },
  headers: {
    hsts: {
      enabled: true,
      maxAge: 31536000, // 1 year
      includeSubDomains: true,
      preload: true
    },
    contentSecurityPolicy: {
      enabled: true,
      reportOnly: false,
      reportUri: process.env.CSP_REPORT_URI
    },
    referrerPolicy: 'strict-origin',
    xFrameOptions: 'DENY'
  },
  uploads: {
    maxFileSize: 5 * 1024 * 1024, // 5MB
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ],
    scanForViruses: true,
    storageEncryption: true
  },
  authentication: {
    maxLoginAttempts: 3,
    lockoutDuration: 30, // 30 minutes
    passwordPolicy: {
      minLength: 12,
      requireUppercase: true,
      requireLowercase: true,
      requireNumbers: true,
      requireSpecialChars: true,
      preventReuse: 5,
      maxAge: 90 // 90 days
    },
    twoFactorAuth: {
      enabled: true,
      issuer: 'Immigration System',
      window: 1
    }
  },
  audit: {
    enabled: true,
    logLevel: 'warn',
    retentionDays: 365, // 1 year
    sensitiveDataMasking: true
  }
};

/**
 * Get security configuration based on environment
 */
export const getSecurityConfig = (): SecurityConfig => {
  const env = process.env.NODE_ENV || 'development';
  
  switch (env) {
    case 'production':
      return productionConfig;
    case 'test':
      return testConfig;
    case 'development':
    default:
      return developmentConfig;
  }
};

/**
 * Validate required environment variables for production
 */
export const validateProductionConfig = (): void => {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }

  const requiredVars = [
    'JWT_SECRET',
    'ENCRYPTION_KEY',
    'ENCRYPTION_SALT',
    'SESSION_SECRET',
    'ALLOWED_ORIGINS'
  ];

  const missing = requiredVars.filter(varName => !process.env[varName]);

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables for production: ${missing.join(', ')}`
    );
  }

  // Validate key lengths
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters long');
  }

  if (process.env.ENCRYPTION_KEY && process.env.ENCRYPTION_KEY.length < 32) {
    throw new Error('ENCRYPTION_KEY must be at least 32 characters long');
  }

  console.log('✅ Production security configuration validated');
};

// Export configurations
export default {
  getSecurityConfig,
  validateProductionConfig,
  developmentConfig,
  testConfig,
  productionConfig
};