import crypto from 'crypto';
import { env } from '../config/env';

// Derive 32-byte key from JWT_ACCESS_SECRET
function getEncryptionKey(): Buffer {
  return crypto.createHash('sha256').update(env.JWT_ACCESS_SECRET).digest();
}

/**
 * Encrypt plain text using AES-256-GCM
 * Output format: ivHex:tagHex:encryptedHex
 */
export function encrypt(text: string): string {
  if (!text) return '';
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted}`;
}

/**
 * Decrypt cipher text using AES-256-GCM
 */
export function decrypt(encryptedText: string): string {
  if (!encryptedText) return '';
  const parts = encryptedText.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted payload format');
  }

  const [ivHex, tagHex, contentHex] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);

  let decrypted = decipher.update(contentHex, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}

/**
 * Safely masks secret credentials for display without exposing plain text
 */
export function maskCredentials(credentials: Record<string, any> | null | undefined): Record<string, any> {
  if (!credentials || typeof credentials !== 'object') return {};
  const masked: Record<string, any> = {};

  for (const [key, val] of Object.entries(credentials)) {
    if (typeof val === 'string') {
      if (val.length <= 4) {
        masked[key] = '****';
      } else {
        const visibleEnd = val.slice(-4);
        masked[key] = `••••••••${visibleEnd}`;
      }
    } else if (typeof val === 'object' && val !== null) {
      masked[key] = maskCredentials(val);
    } else {
      masked[key] = val;
    }
  }

  return masked;
}

