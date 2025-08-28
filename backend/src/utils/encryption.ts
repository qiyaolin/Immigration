import crypto from 'crypto';

/**
 * Encryption utilities for secure data handling
 * Uses AES-256-GCM for authenticated encryption
 */
export class EncryptionUtils {
  private static readonly ALGORITHM = 'aes-256-gcm';
  private static readonly IV_LENGTH = 16;
  private static readonly TAG_LENGTH = 16;
  private static readonly SALT_LENGTH = 64;
  private static readonly ITERATIONS = 100000;
  private static readonly KEY_LENGTH = 32;

  /**
   * Get or generate encryption key from environment
   */
  private static getEncryptionKey(): Buffer {
    const envKey = process.env.ENCRYPTION_KEY;
    
    if (!envKey) {
      throw new Error('ENCRYPTION_KEY environment variable is not set');
    }
    
    // Derive a key from the provided password using PBKDF2
    const salt = process.env.ENCRYPTION_SALT || 'default-salt-change-in-production';
    return crypto.pbkdf2Sync(envKey, salt, this.ITERATIONS, this.KEY_LENGTH, 'sha256');
  }

  /**
   * Encrypt sensitive data using AES-256-GCM
   * @param text Plain text to encrypt
   * @returns Encrypted string in format: iv:authTag:encrypted
   */
  static encrypt(text: string): string {
    try {
      const key = this.getEncryptionKey();
      const iv = crypto.randomBytes(this.IV_LENGTH);
      const cipher = crypto.createCipheriv(this.ALGORITHM, key, iv);
      
      let encrypted = cipher.update(text, 'utf8', 'hex');
      encrypted += cipher.final('hex');
      
      const authTag = cipher.getAuthTag();
      
      // Combine iv, authTag, and encrypted data
      return iv.toString('hex') + ':' + authTag.toString('hex') + ':' + encrypted;
    } catch (error) {
      throw new Error(`Encryption failed: ${error.message}`);
    }
  }

  /**
   * Decrypt data encrypted with AES-256-GCM
   * @param encryptedText Encrypted string
   * @returns Decrypted plain text
   */
  static decrypt(encryptedText: string): string {
    try {
      const parts = encryptedText.split(':');
      
      if (parts.length !== 3) {
        throw new Error('Invalid encrypted data format');
      }
      
      const key = this.getEncryptionKey();
      const iv = Buffer.from(parts[0], 'hex');
      const authTag = Buffer.from(parts[1], 'hex');
      const encrypted = parts[2];
      
      const decipher = crypto.createDecipheriv(this.ALGORITHM, key, iv);
      decipher.setAuthTag(authTag);
      
      let decrypted = decipher.update(encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      
      return decrypted;
    } catch (error) {
      throw new Error(`Decryption failed: ${error.message}`);
    }
  }

  /**
   * Hash passwords using bcrypt-compatible method
   * @param password Plain text password
   * @returns Hashed password
   */
  static hashPassword = async (password: string): Promise<string> => {
    const salt = crypto.randomBytes(this.SALT_LENGTH).toString('hex');
    const hash = crypto.pbkdf2Sync(password, salt, this.ITERATIONS, 64, 'sha512').toString('hex');
    return `${salt}:${hash}`;
  }

  /**
   * Verify password against hash
   * @param password Plain text password
   * @param hashedPassword Stored hash
   * @returns True if password matches
   */
  static async verifyPassword(password: string, hashedPassword: string): Promise<boolean> {
    try {
      const [salt, hash] = hashedPassword.split(':');
      const verifyHash = crypto.pbkdf2Sync(password, salt, this.ITERATIONS, 64, 'sha512').toString('hex');
      return hash === verifyHash;
    } catch (error) {
      return false;
    }
  }

  /**
   * Generate secure random tokens
   * @param length Token length in bytes (default 32)
   * @returns Hex encoded token
   */
  static generateSecureToken = (length: number = 32): string => {
    return crypto.randomBytes(length).toString('hex');
  }

  /**
   * Encrypt sensitive fields in an object
   * @param obj Object with sensitive fields
   * @param fieldsToEncrypt Array of field names to encrypt
   * @returns Object with encrypted fields
   */
  static encryptObject<T extends Record<string, any>>(
    obj: T,
    fieldsToEncrypt: string[]
  ): T {
    const encrypted = { ...obj };
    
    for (const field of fieldsToEncrypt) {
      if (encrypted[field] !== undefined && encrypted[field] !== null) {
        encrypted[field] = this.encrypt(String(encrypted[field]));
      }
    }
    
    return encrypted;
  }

  /**
   * Decrypt sensitive fields in an object
   * @param obj Object with encrypted fields
   * @param fieldsToDecrypt Array of field names to decrypt
   * @returns Object with decrypted fields
   */
  static decryptObject<T extends Record<string, any>>(
    obj: T,
    fieldsToDecrypt: string[]
  ): T {
    const decrypted = { ...obj };
    
    for (const field of fieldsToDecrypt) {
      if (decrypted[field] !== undefined && decrypted[field] !== null) {
        try {
          decrypted[field] = this.decrypt(String(decrypted[field]));
        } catch (error) {
          console.error(`Failed to decrypt field ${field}:`, error.message);
        }
      }
    }
    
    return decrypted;
  }

  /**
   * Create a message authentication code (MAC) for data integrity
   * @param data Data to create MAC for
   * @returns HMAC hex string
   */
  static createMAC(data: string): string {
    const key = this.getEncryptionKey();
    const hmac = crypto.createHmac('sha256', key);
    hmac.update(data);
    return hmac.digest('hex');
  }

  /**
   * Verify MAC for data integrity
   * @param data Original data
   * @param mac MAC to verify
   * @returns True if MAC is valid
   */
  static verifyMAC(data: string, mac: string): boolean {
    const expectedMAC = this.createMAC(data);
    return crypto.timingSafeEqual(
      Buffer.from(mac, 'hex'),
      Buffer.from(expectedMAC, 'hex')
    );
  }
}

// Export singleton instance for convenience
export const encryption = EncryptionUtils;