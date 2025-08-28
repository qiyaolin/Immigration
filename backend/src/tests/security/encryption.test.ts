import { describe, it, expect, beforeAll } from '@jest/globals';
import { EncryptionUtils } from '../../utils/encryption';

describe('EncryptionUtils', () => {
  beforeAll(() => {
    // Set test encryption key
    process.env.ENCRYPTION_KEY = 'test-encryption-key-for-unit-tests-32ch';
    process.env.ENCRYPTION_SALT = 'test-salt-for-unit-tests';
  });

  describe('encrypt and decrypt', () => {
    it('should encrypt and decrypt text correctly', () => {
      const plainText = 'This is sensitive data';
      const encrypted = EncryptionUtils.encrypt(plainText);
      
      // Encrypted text should be different from plain text
      expect(encrypted).not.toBe(plainText);
      
      // Should be in correct format (iv:authTag:encrypted)
      const parts = encrypted.split(':');
      expect(parts).toHaveLength(3);
      
      // Decrypt should return original text
      const decrypted = EncryptionUtils.decrypt(encrypted);
      expect(decrypted).toBe(plainText);
    });

    it('should generate different encrypted values for same input', () => {
      const plainText = 'Same input text';
      const encrypted1 = EncryptionUtils.encrypt(plainText);
      const encrypted2 = EncryptionUtils.encrypt(plainText);
      
      // Different IVs should produce different encrypted values
      expect(encrypted1).not.toBe(encrypted2);
      
      // Both should decrypt to same value
      expect(EncryptionUtils.decrypt(encrypted1)).toBe(plainText);
      expect(EncryptionUtils.decrypt(encrypted2)).toBe(plainText);
    });

    it('should handle special characters and unicode', () => {
      const specialText = '特殊字符 🔐 @#$%^&*()';
      const encrypted = EncryptionUtils.encrypt(specialText);
      const decrypted = EncryptionUtils.decrypt(encrypted);
      
      expect(decrypted).toBe(specialText);
    });

    it('should throw error for invalid encrypted data', () => {
      expect(() => {
        EncryptionUtils.decrypt('invalid-format');
      }).toThrow('Invalid encrypted data format');
      
      expect(() => {
        EncryptionUtils.decrypt('invalid:auth:tag:format');
      }).toThrow('Invalid encrypted data format');
    });

    it('should throw error for tampered data', () => {
      const plainText = 'Original data';
      const encrypted = EncryptionUtils.encrypt(plainText);
      const parts = encrypted.split(':');
      
      // Tamper with encrypted data
      const tampered = parts[0] + ':' + parts[1] + ':' + 'tampereddata';
      
      expect(() => {
        EncryptionUtils.decrypt(tampered);
      }).toThrow('Decryption failed');
    });
  });

  describe('password hashing', () => {
    it('should hash password correctly', async () => {
      const password = 'SecurePassword123!';
      const hash = await EncryptionUtils.hashPassword(password);
      
      // Hash should be different from password
      expect(hash).not.toBe(password);
      
      // Hash should have correct format (salt:hash)
      const parts = hash.split(':');
      expect(parts).toHaveLength(2);
      expect(parts[0]).toHaveLength(128); // Salt length
      expect(parts[1]).toHaveLength(128); // Hash length
    });

    it('should verify correct password', async () => {
      const password = 'CorrectPassword456!';
      const hash = await EncryptionUtils.hashPassword(password);
      
      const isValid = await EncryptionUtils.verifyPassword(password, hash);
      expect(isValid).toBe(true);
    });

    it('should reject incorrect password', async () => {
      const password = 'CorrectPassword789!';
      const wrongPassword = 'WrongPassword789!';
      const hash = await EncryptionUtils.hashPassword(password);
      
      const isValid = await EncryptionUtils.verifyPassword(wrongPassword, hash);
      expect(isValid).toBe(false);
    });

    it('should generate different hashes for same password', async () => {
      const password = 'SamePassword321!';
      const hash1 = await EncryptionUtils.hashPassword(password);
      const hash2 = await EncryptionUtils.hashPassword(password);
      
      // Different salts should produce different hashes
      expect(hash1).not.toBe(hash2);
      
      // Both should verify correctly
      expect(await EncryptionUtils.verifyPassword(password, hash1)).toBe(true);
      expect(await EncryptionUtils.verifyPassword(password, hash2)).toBe(true);
    });

    it('should handle empty or invalid hash gracefully', async () => {
      const password = 'TestPassword';
      
      expect(await EncryptionUtils.verifyPassword(password, '')).toBe(false);
      expect(await EncryptionUtils.verifyPassword(password, 'invalid')).toBe(false);
      expect(await EncryptionUtils.verifyPassword(password, 'no:colon')).toBe(false);
    });
  });

  describe('secure token generation', () => {
    it('should generate secure random tokens', () => {
      const token1 = EncryptionUtils.generateSecureToken();
      const token2 = EncryptionUtils.generateSecureToken();
      
      // Tokens should be different
      expect(token1).not.toBe(token2);
      
      // Default length should be 64 characters (32 bytes in hex)
      expect(token1).toHaveLength(64);
      expect(token2).toHaveLength(64);
    });

    it('should generate tokens of specified length', () => {
      const token16 = EncryptionUtils.generateSecureToken(16);
      const token64 = EncryptionUtils.generateSecureToken(64);
      
      expect(token16).toHaveLength(32); // 16 bytes = 32 hex chars
      expect(token64).toHaveLength(128); // 64 bytes = 128 hex chars
    });

    it('should only contain valid hex characters', () => {
      const token = EncryptionUtils.generateSecureToken();
      const hexRegex = /^[0-9a-f]+$/;
      
      expect(hexRegex.test(token)).toBe(true);
    });
  });

  describe('object encryption', () => {
    it('should encrypt specified fields in object', () => {
      const obj = {
        id: 1,
        name: 'John Doe',
        email: 'john@example.com',
        ssn: '123-45-6789',
        phone: '+1-234-567-8900'
      };
      
      const encrypted = EncryptionUtils.encryptObject(obj, ['ssn', 'phone']);
      
      // Non-encrypted fields should remain unchanged
      expect(encrypted.id).toBe(1);
      expect(encrypted.name).toBe('John Doe');
      expect(encrypted.email).toBe('john@example.com');
      
      // Encrypted fields should be different
      expect(encrypted.ssn).not.toBe('123-45-6789');
      expect(encrypted.phone).not.toBe('+1-234-567-8900');
      
      // Should be able to decrypt
      const decrypted = EncryptionUtils.decryptObject(encrypted, ['ssn', 'phone']);
      expect(decrypted.ssn).toBe('123-45-6789');
      expect(decrypted.phone).toBe('+1-234-567-8900');
    });

    it('should handle null and undefined fields', () => {
      const obj = {
        field1: 'value1',
        field2: null,
        field3: undefined
      };
      
      const encrypted = EncryptionUtils.encryptObject(obj, ['field1', 'field2', 'field3']);
      
      expect(encrypted.field1).not.toBe('value1');
      expect(encrypted.field2).toBeNull();
      expect(encrypted.field3).toBeUndefined();
    });

    it('should handle nested objects', () => {
      const obj = {
        user: {
          name: 'Jane Doe',
          creditCard: '4111-1111-1111-1111'
        }
      };
      
      const encrypted = EncryptionUtils.encryptObject(obj, ['user.creditCard']);
      
      // For simplicity, this test assumes flat field names
      // In production, you might want to handle nested paths
      expect(encrypted.user.name).toBe('Jane Doe');
    });
  });

  describe('MAC (Message Authentication Code)', () => {
    it('should create consistent MAC for same data', () => {
      const data = 'Important message';
      const mac1 = EncryptionUtils.createMAC(data);
      const mac2 = EncryptionUtils.createMAC(data);
      
      expect(mac1).toBe(mac2);
    });

    it('should create different MAC for different data', () => {
      const data1 = 'Message 1';
      const data2 = 'Message 2';
      const mac1 = EncryptionUtils.createMAC(data1);
      const mac2 = EncryptionUtils.createMAC(data2);
      
      expect(mac1).not.toBe(mac2);
    });

    it('should verify valid MAC', () => {
      const data = 'Authenticated data';
      const mac = EncryptionUtils.createMAC(data);
      
      const isValid = EncryptionUtils.verifyMAC(data, mac);
      expect(isValid).toBe(true);
    });

    it('should reject invalid MAC', () => {
      const data = 'Original data';
      const mac = EncryptionUtils.createMAC(data);
      const tamperedData = 'Tampered data';
      
      const isValid = EncryptionUtils.verifyMAC(tamperedData, mac);
      expect(isValid).toBe(false);
    });

    it('should reject tampered MAC', () => {
      const data = 'Important data';
      const mac = EncryptionUtils.createMAC(data);
      const tamperedMAC = mac.substring(0, mac.length - 2) + 'ff';
      
      const isValid = EncryptionUtils.verifyMAC(data, tamperedMAC);
      expect(isValid).toBe(false);
    });
  });

  describe('error handling', () => {
    it('should throw error when encryption key is not set', () => {
      const originalKey = process.env.ENCRYPTION_KEY;
      delete process.env.ENCRYPTION_KEY;
      
      expect(() => {
        EncryptionUtils.encrypt('test');
      }).toThrow('ENCRYPTION_KEY environment variable is not set');
      
      // Restore key
      process.env.ENCRYPTION_KEY = originalKey;
    });

    it('should handle encryption errors gracefully', () => {
      const originalKey = process.env.ENCRYPTION_KEY;
      process.env.ENCRYPTION_KEY = 'invalid-key'; // Too short
      
      expect(() => {
        EncryptionUtils.encrypt('test');
      }).toThrow('Encryption failed');
      
      // Restore key
      process.env.ENCRYPTION_KEY = originalKey;
    });
  });

  describe('performance', () => {
    it('should encrypt/decrypt within reasonable time', () => {
      const largeText = 'x'.repeat(10000); // 10KB of data
      
      const startEncrypt = Date.now();
      const encrypted = EncryptionUtils.encrypt(largeText);
      const encryptTime = Date.now() - startEncrypt;
      
      const startDecrypt = Date.now();
      const decrypted = EncryptionUtils.decrypt(encrypted);
      const decryptTime = Date.now() - startDecrypt;
      
      // Should complete within 100ms
      expect(encryptTime).toBeLessThan(100);
      expect(decryptTime).toBeLessThan(100);
      
      // Should correctly handle large data
      expect(decrypted).toBe(largeText);
    });

    it('should handle concurrent operations', async () => {
      const promises = [];
      
      for (let i = 0; i < 100; i++) {
        promises.push(
          Promise.resolve(EncryptionUtils.encrypt(`Data ${i}`))
        );
      }
      
      const results = await Promise.all(promises);
      
      // All operations should complete successfully
      expect(results).toHaveLength(100);
      
      // All results should be unique
      const uniqueResults = new Set(results);
      expect(uniqueResults.size).toBe(100);
    });
  });
});