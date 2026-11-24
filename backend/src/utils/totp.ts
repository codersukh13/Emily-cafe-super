import crypto from 'crypto';
import { generateSecret, generateURI, verifySync } from 'otplib';
import { env } from '../config/env';

const ALGORITHM = 'aes-256-gcm';

/**
 * Derives a 32-byte key from JWT_ACCESS_SECRET.
 */
function getEncryptionKey(): Buffer {
  return crypto.createHash('sha256').update(env.JWT_ACCESS_SECRET).digest();
}

/**
 * Encrypts a raw TOTP secret using AES-256-GCM.
 * Output format: {iv_hex}:{authTag_hex}:{ciphertext_hex}
 */
export function encryptTotpSecret(plainSecret: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, getEncryptionKey(), iv);
  let encrypted = cipher.update(plainSecret, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}

/**
 * Decrypts a stored encrypted TOTP secret.
 */
export function decryptTotpSecret(encryptedPayload: string): string {
  const [ivHex, authTagHex, encryptedHex] = encryptedPayload.split(':');
  if (!ivHex || !authTagHex || !encryptedHex) {
    throw new Error('Invalid encrypted TOTP secret format');
  }
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const decipher = crypto.createDecipheriv(ALGORITHM, getEncryptionKey(), iv);
  decipher.setAuthTag(authTag);
  let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

/**
 * Generates a new TOTP secret and standard otpauth URL.
 */
export function generateTotpSetup(email: string): { secret: string; uri: string } {
  const secret = generateSecret();
  const uri = generateURI({
    secret,
    label: email,
    issuer: 'Emily Cafe',
  });
  return { secret, uri };
}

/**
 * Validates a 6-digit TOTP code against a decrypted secret.
 */
export function verifyTotpToken(secret: string, token: string): boolean {
  try {
    const cleaned = token.replace(/\s+/g, '');
    const result = verifySync({ token: cleaned, secret });
    return result.valid === true;
  } catch (err) {
    return false;
  }
}

