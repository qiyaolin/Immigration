import * as crypto from 'crypto';
import { AuditService } from './audit.service';
import { logger } from '../config/logging';

export interface SignatureRequest {
  documentHash: string;
  signerId: string;
  signerRole: 'applicant' | 'representative' | 'official';
  signerName: string;
  signerEmail: string;
  timestamp: Date;
}

export interface SignatureResult {
  success: boolean;
  signatureId?: string;
  signatureHash?: string;
  certificateInfo?: CertificateInfo;
  timestamp: Date;
  errors?: string[];
}

export interface CertificateInfo {
  issuer: string;
  subject: string;
  validFrom: Date;
  validTo: Date;
  serialNumber: string;
  fingerprint: string;
}

export interface SignatureValidation {
  isValid: boolean;
  signatureId: string;
  validationTimestamp: Date;
  certificateStatus: 'valid' | 'expired' | 'revoked' | 'unknown';
  trustLevel: 'high' | 'medium' | 'low';
  errors: string[];
  warnings: string[];
}

export class DigitalSignatureService {
  private static instance: DigitalSignatureService;
  private auditService: AuditService;

  constructor() {
    this.auditService = new AuditService();
  }

  public static getInstance(): DigitalSignatureService {
    if (!DigitalSignatureService.instance) {
      DigitalSignatureService.instance = new DigitalSignatureService();
    }
    return DigitalSignatureService.instance;
  }

  /**
   * Create a digital signature for a document
   */
  async createSignature(request: SignatureRequest): Promise<SignatureResult> {
    try {
      // Validate signing request
      const validation = this.validateSigningRequest(request);
      if (!validation.isValid) {
        return {
          success: false,
          timestamp: new Date(),
          errors: validation.errors
        };
      }

      // Generate signature ID
      const signatureId = this.generateSignatureId(request);

      // Create signature hash
      const signatureHash = this.createSignatureHash(request, signatureId);

      // Generate mock certificate info for development
      // In production, this would integrate with a real PKI system
      const certificateInfo: CertificateInfo = {
        issuer: 'CN=Immigration Services CA, O=Government of Canada, C=CA',
        subject: `CN=${request.signerName}, E=${request.signerEmail}, O=Immigration Services`,
        validFrom: new Date(),
        validTo: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // Valid for 1 year
        serialNumber: this.generateSerialNumber(),
        fingerprint: this.generateFingerprint(signatureId)
      };

      // Create audit log
      await AuditService.logAction(
        request.signerId,
        'system',
        'digital_signature_created',
        'document',
        null as any,
        {
          resourceId: request.documentHash.slice(0, 8),
          details: {
            operation: 'create_digital_signature',
            signatureId,
            signerRole: request.signerRole,
            certificateSerialNumber: certificateInfo.serialNumber,
            signerId: request.signerId,
            documentHash: request.documentHash,
            timestamp: request.timestamp
          }
        }
      );

      logger.info('Digital signature created successfully', {
        signatureId,
        signerId: request.signerId,
        signerRole: request.signerRole,
        documentHash: request.documentHash.slice(0, 16)
      });

      return {
        success: true,
        signatureId,
        signatureHash,
        certificateInfo,
        timestamp: new Date()
      };

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown signature error';
      
      logger.error('Failed to create digital signature', {
        error: errorMessage,
        signerId: request.signerId,
        documentHash: request.documentHash.slice(0, 16)
      });

      return {
        success: false,
        timestamp: new Date(),
        errors: [errorMessage]
      };
    }
  }

  /**
   * Validate a digital signature
   */
  async validateSignature(
    signatureId: string,
    documentHash: string,
    signatureHash: string
  ): Promise<SignatureValidation> {
    try {
      // In production, this would verify against a PKI system
      // For development, we simulate signature validation

      const errors: string[] = [];
      const warnings: string[] = [];

      // Basic validation checks
      if (!signatureId || signatureId.length < 10) {
        errors.push('Invalid signature ID format');
      }

      if (!documentHash || documentHash.length !== 64) {
        errors.push('Invalid document hash format');
      }

      if (!signatureHash || signatureHash.length < 32) {
        errors.push('Invalid signature hash format');
      }

      // Simulate certificate validation
      const certificateStatus: 'valid' | 'expired' | 'revoked' | 'unknown' = 'valid';
      const trustLevel: 'high' | 'medium' | 'low' = 'high';

      // Check signature timestamp (simulate)
      const signatureAge = Date.now() - parseInt(signatureId.slice(-13), 16);
      if (signatureAge > 24 * 60 * 60 * 1000) { // Older than 24 hours
        warnings.push('Signature is older than 24 hours');
      }

      const isValid = errors.length === 0 && certificateStatus === 'valid';

      logger.info('Digital signature validation completed', {
        signatureId,
        isValid,
        certificateStatus,
        trustLevel,
        errorCount: errors.length,
        warningCount: warnings.length
      });

      return {
        isValid,
        signatureId,
        validationTimestamp: new Date(),
        certificateStatus,
        trustLevel,
        errors,
        warnings
      };

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown validation error';
      
      logger.error('Signature validation failed', {
        error: errorMessage,
        signatureId,
        documentHash: documentHash.slice(0, 16)
      });

      return {
        isValid: false,
        signatureId,
        validationTimestamp: new Date(),
        certificateStatus: 'unknown',
        trustLevel: 'low',
        errors: [errorMessage],
        warnings: []
      };
    }
  }

  /**
   * Verify signature chain for multiple signatures
   */
  async verifySignatureChain(signatures: Array<{
    signatureId: string;
    documentHash: string;
    signatureHash: string;
  }>): Promise<{
    isValid: boolean;
    validSignatures: number;
    totalSignatures: number;
    invalidSignatures: string[];
    chainTrustLevel: 'high' | 'medium' | 'low';
  }> {
    const validations = await Promise.all(
      signatures.map(sig => 
        this.validateSignature(sig.signatureId, sig.documentHash, sig.signatureHash)
      )
    );

    const validSignatures = validations.filter(v => v.isValid);
    const invalidSignatures = validations
      .filter(v => !v.isValid)
      .map(v => v.signatureId);

    // Determine overall chain trust level
    const highTrustCount = validations.filter(v => v.trustLevel === 'high').length;
    const totalValidCount = validSignatures.length;
    
    let chainTrustLevel: 'high' | 'medium' | 'low';
    if (highTrustCount === signatures.length) {
      chainTrustLevel = 'high';
    } else if (totalValidCount >= signatures.length * 0.8) {
      chainTrustLevel = 'medium';
    } else {
      chainTrustLevel = 'low';
    }

    return {
      isValid: validSignatures.length === signatures.length,
      validSignatures: validSignatures.length,
      totalSignatures: signatures.length,
      invalidSignatures,
      chainTrustLevel
    };
  }

  /**
   * Generate signature metadata for PDF embedding
   */
  generateSignatureMetadata(signatures: SignatureResult[]): Record<string, any> {
    return {
      signatureCount: signatures.filter(s => s.success).length,
      signatureIds: signatures.filter(s => s.success).map(s => s.signatureId),
      certificateInfo: signatures
        .filter(s => s.success && s.certificateInfo)
        .map(s => ({
          serialNumber: s.certificateInfo!.serialNumber,
          issuer: s.certificateInfo!.issuer,
          validTo: s.certificateInfo!.validTo
        })),
      signedAt: new Date(),
      signatureAlgorithm: 'SHA-256 with RSA',
      signatureStandard: 'IRCC Digital Signature v1.0'
    };
  }

  // Private helper methods

  private validateSigningRequest(request: SignatureRequest): {
    isValid: boolean;
    errors: string[];
  } {
    const errors: string[] = [];

    if (!request.documentHash || request.documentHash.length !== 64) {
      errors.push('Valid document hash is required');
    }

    if (!request.signerId || !this.isValidUUID(request.signerId)) {
      errors.push('Valid signer ID is required');
    }

    if (!['applicant', 'representative', 'official'].includes(request.signerRole)) {
      errors.push('Valid signer role is required');
    }

    if (!request.signerName || request.signerName.trim().length < 2) {
      errors.push('Valid signer name is required');
    }

    if (!request.signerEmail || !this.isValidEmail(request.signerEmail)) {
      errors.push('Valid signer email is required');
    }

    if (!request.timestamp || request.timestamp > new Date()) {
      errors.push('Valid signature timestamp is required');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  private generateSignatureId(request: SignatureRequest): string {
    const data = `${request.signerId}:${request.documentHash}:${request.timestamp.getTime()}`;
    const hash = crypto.createHash('sha256').update(data).digest('hex');
    return `sig_${hash.slice(0, 32)}`;
  }

  private createSignatureHash(request: SignatureRequest, signatureId: string): string {
    const signatureData = {
      signatureId,
      documentHash: request.documentHash,
      signerId: request.signerId,
      signerRole: request.signerRole,
      timestamp: request.timestamp.toISOString()
    };

    return crypto
      .createHash('sha256')
      .update(JSON.stringify(signatureData))
      .digest('hex');
  }

  private generateSerialNumber(): string {
    return crypto.randomBytes(16).toString('hex').toUpperCase();
  }

  private generateFingerprint(signatureId: string): string {
    return crypto
      .createHash('sha1')
      .update(signatureId)
      .digest('hex')
      .toUpperCase()
      .match(/.{2}/g)!
      .join(':');
  }

  private isValidUUID(uuid: string): boolean {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }
}

export const digitalSignatureService = DigitalSignatureService.getInstance();