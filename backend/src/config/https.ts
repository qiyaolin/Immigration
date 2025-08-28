import fs from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';
import { Express } from 'express';

/**
 * HTTPS Configuration for production environment
 * Handles SSL/TLS setup and HTTP to HTTPS redirection
 */

export interface SSLConfig {
  enabled: boolean;
  key?: string;
  cert?: string;
  ca?: string;
  dhparam?: string;
  passphrase?: string;
  requestCert?: boolean;
  rejectUnauthorized?: boolean;
  secureProtocol?: string;
  ciphers?: string;
}

/**
 * Get SSL configuration based on environment
 */
export const getSSLConfig = (): SSLConfig => {
  const env = process.env.NODE_ENV || 'development';

  // Development environment - no SSL
  if (env === 'development') {
    return {
      enabled: false
    };
  }

  // Test environment - self-signed certificates
  if (env === 'test') {
    return {
      enabled: true,
      key: process.env.SSL_KEY_PATH || path.join(__dirname, '../../certs/test-key.pem'),
      cert: process.env.SSL_CERT_PATH || path.join(__dirname, '../../certs/test-cert.pem'),
      requestCert: false,
      rejectUnauthorized: false
    };
  }

  // Production environment - real certificates
  return {
    enabled: true,
    key: process.env.SSL_KEY_PATH || '/etc/ssl/private/server.key',
    cert: process.env.SSL_CERT_PATH || '/etc/ssl/certs/server.crt',
    ca: process.env.SSL_CA_PATH || '/etc/ssl/certs/ca-bundle.crt',
    dhparam: process.env.SSL_DHPARAM_PATH,
    passphrase: process.env.SSL_PASSPHRASE,
    requestCert: process.env.SSL_REQUEST_CERT === 'true',
    rejectUnauthorized: process.env.SSL_REJECT_UNAUTHORIZED !== 'false',
    secureProtocol: 'TLSv1_2_method',
    ciphers: [
      'ECDHE-RSA-AES128-GCM-SHA256',
      'ECDHE-RSA-AES256-GCM-SHA384',
      'ECDHE-RSA-AES128-SHA256',
      'ECDHE-RSA-AES256-SHA384',
      'ECDHE-RSA-AES128-SHA',
      'ECDHE-RSA-AES256-SHA',
      'AES128-GCM-SHA256',
      'AES256-GCM-SHA384',
      'AES128-SHA256',
      'AES256-SHA256',
      'AES128-SHA',
      'AES256-SHA'
    ].join(':')
  };
};

/**
 * Create HTTPS server options
 */
export const createHTTPSOptions = (config: SSLConfig): https.ServerOptions | null => {
  if (!config.enabled) {
    return null;
  }

  const options: https.ServerOptions = {};

  // Load SSL certificate and key
  if (config.key && config.cert) {
    try {
      options.key = fs.readFileSync(config.key);
      options.cert = fs.readFileSync(config.cert);

      // Load CA certificate if provided
      if (config.ca) {
        options.ca = fs.readFileSync(config.ca);
      }

      // Load DH parameters if provided
      if (config.dhparam) {
        (options as any).dhparam = fs.readFileSync(config.dhparam);
      }

      // Set passphrase if provided
      if (config.passphrase) {
        options.passphrase = config.passphrase;
      }

      // Set client certificate options
      if (config.requestCert !== undefined) {
        options.requestCert = config.requestCert;
      }

      if (config.rejectUnauthorized !== undefined) {
        options.rejectUnauthorized = config.rejectUnauthorized;
      }

      // Set secure protocol
      if (config.secureProtocol) {
        options.secureProtocol = config.secureProtocol;
      }

      // Set ciphers
      if (config.ciphers) {
        options.ciphers = config.ciphers;
      }

      // Additional security options
      options.honorCipherOrder = true;

      console.log('✅ SSL certificates loaded successfully');
    } catch (error) {
      console.error('❌ Failed to load SSL certificates:', error);
      throw error;
    }
  } else {
    console.warn('⚠️ SSL enabled but no certificates provided');
    return null;
  }

  return options;
};

/**
 * Create HTTP to HTTPS redirect server
 */
export const createRedirectServer = (httpsPort: number = 443) => {
  const redirectApp = http.createServer((req, res) => {
    const host = req.headers.host?.split(':')[0] || 'localhost';
    const redirectUrl = `https://${host}:${httpsPort}${req.url}`;
    
    res.writeHead(301, {
      'Location': redirectUrl,
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload'
    });
    res.end();
  });

  return redirectApp;
};

/**
 * Setup HTTPS server with automatic HTTP redirect
 */
export const setupHTTPSServer = (app: Express) => {
  const sslConfig = getSSLConfig();
  const httpsPort = parseInt(process.env.HTTPS_PORT || '443');
  const httpPort = parseInt(process.env.HTTP_PORT || '80');

  if (!sslConfig.enabled) {
    console.log('ℹ️ SSL is disabled, running HTTP server only');
    const server = http.createServer(app);
    return { server, port: httpPort };
  }

  const httpsOptions = createHTTPSOptions(sslConfig);

  if (!httpsOptions) {
    console.warn('⚠️ Failed to create HTTPS options, falling back to HTTP');
    const server = http.createServer(app);
    return { server, port: httpPort };
  }

  // Create HTTPS server
  const httpsServer = https.createServer(httpsOptions, app);

  // Create HTTP redirect server
  const httpServer = createRedirectServer(httpsPort);

  // Start both servers
  httpServer.listen(httpPort, () => {
    console.log(`🔄 HTTP redirect server listening on port ${httpPort}`);
  });

  httpsServer.listen(httpsPort, () => {
    console.log(`🔒 HTTPS server listening on port ${httpsPort}`);
  });

  return { 
    server: httpsServer, 
    redirectServer: httpServer,
    port: httpsPort 
  };
};

/**
 * Google Cloud Run HTTPS configuration
 * Cloud Run handles SSL termination, so we only need to configure for the service
 */
export const setupCloudRunHTTPS = (app: Express) => {
  // Cloud Run provides the PORT environment variable
  const port = parseInt(process.env.PORT || '8080');
  
  // Trust proxy for Cloud Run
  app.set('trust proxy', true);

  // Force HTTPS redirect middleware for Cloud Run
  app.use((req, res, next) => {
    // Cloud Run forwards the original protocol in x-forwarded-proto header
    if (process.env.NODE_ENV === 'production' && 
        req.headers['x-forwarded-proto'] !== 'https') {
      return res.redirect(301, `https://${req.headers.host}${req.url}`);
    }
    next();
  });

  // Add HSTS header for production
  if (process.env.NODE_ENV === 'production') {
    app.use((req, res, next) => {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains; preload'
      );
      next();
    });
  }

  const server = http.createServer(app);
  
  return { server, port };
};

/**
 * Certificate monitoring and renewal reminder
 */
export class CertificateMonitor {
  private certPath: string;
  private checkInterval: number;
  private intervalId?: NodeJS.Timeout;

  constructor(certPath: string, checkInterval: number = 24 * 60 * 60 * 1000) {
    this.certPath = certPath;
    this.checkInterval = checkInterval;
  }

  start() {
    this.check();
    this.intervalId = setInterval(() => this.check(), this.checkInterval);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
  }

  private check() {
    try {
      const cert = fs.readFileSync(this.certPath, 'utf8');
      const certInfo = this.parseCertificate(cert);
      
      if (certInfo.daysUntilExpiry < 30) {
        console.warn(`⚠️ SSL certificate expires in ${certInfo.daysUntilExpiry} days!`);
        
        if (certInfo.daysUntilExpiry < 7) {
          console.error('🚨 URGENT: SSL certificate expires in less than 7 days!');
        }
      }
    } catch (error) {
      console.error('Failed to check certificate:', error);
    }
  }

  private parseCertificate(cert: string) {
    // Simple certificate parsing (in production, use proper X.509 parser)
    const matches = cert.match(/Not After\s*:\s*(.+)/);
    const expiryDate = matches ? new Date(matches[1]) : new Date();
    const now = new Date();
    const daysUntilExpiry = Math.floor((expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    
    return {
      expiryDate,
      daysUntilExpiry
    };
  }
}

/**
 * TLS session configuration for better performance
 */
export const configureTLSSession = (server: https.Server) => {
  // Session timeout (5 minutes)
  (server as any).sessionTimeout = 5 * 60;
  
  // Session ID context
  (server as any).sessionIdContext = crypto.randomBytes(16).toString('hex');
  
  console.log('✅ TLS session caching configured');
};

// Export default configuration
export default {
  getSSLConfig,
  createHTTPSOptions,
  createRedirectServer,
  setupHTTPSServer,
  setupCloudRunHTTPS,
  CertificateMonitor,
  configureTLSSession
};