import argon2 from 'argon2';
import crypto from 'crypto';
import type { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { pool } from '../../config/db';
import { env } from '../../config/env';
import { AppError } from '../../middleware/errorhandler';
import { getUserRestaurantSummary } from '../../middleware/auth';
import { getAccessibleBranches, permissionsByRole } from '../organization/branch-access';
import { sendMail } from '../../utils/mailer';
import {
  randomToken,
  sha256,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../../utils/tokens';
import {
  generateTotpSetup,
  verifyTotpToken,
  encryptTotpSecret,
  decryptTotpSecret,
} from '../../utils/totp';

interface UserRow extends RowDataPacket {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: string;
  is_active: number;
  totp_secret_encrypted?: string | null;
  totp_enabled?: number | boolean;
}

interface RefreshTokenRow extends RowDataPacket {
  id: string;
  user_id: string;
  expires_at: Date;
  revoked_at: Date | null;
}

const RESET_MINUTES = 30;

const toPublic = (u: { id: string; name: string; email: string; role: string; totp_enabled?: number | boolean }) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  totpEnabled: Boolean(u.totp_enabled),
});

const revokeAllSessions = async (userId: string) => {
  await pool.query(
    'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL',
    [userId],
  );
};

async function issueSession(user: { id: string; name: string; email: string; role: string }) {
  const jti = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + env.REFRESH_DAYS * 864e5);

  await pool.query(
    'INSERT INTO refresh_tokens (id, user_id, expires_at) VALUES (?, ?, ?)',
    [jti, user.id, expiresAt],
  );

  return {
    accessToken: signAccessToken({ sub: user.id, email: user.email, role: user.role }),
    refreshToken: signRefreshToken({ sub: user.id, jti }),
    user: toPublic(user),
  };
}

export async function signup(input: { name: string; email: string; password: string }) {
  const [existing] = await pool.query<UserRow[]>('SELECT id FROM users WHERE email = ?', [input.email]);
  if (existing.length > 0) throw new AppError(409, 'This email is already registered');

  const userId = crypto.randomUUID();
  const passwordHash = await argon2.hash(input.password);

  await pool.query(
    'INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)',
    [userId, input.name, input.email, passwordHash],
  );

  return issueSession({ id: userId, name: input.name, email: input.email, role: 'USER' });
}

const OTP_EXPIRY_SECONDS = 600;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_SECONDS = 30;

interface EmailOtpRow extends RowDataPacket {
  id: string;
  user_id: string;
  email: string;
  purpose: string;
  otp_hash: string;
  attempts: number;
  expires_at: Date;
  used_at: Date | null;
  created_at: Date;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(local.length - visible.length, 3))}@${domain}`;
}

export async function createAndSendEmailOtp(
  user: { id: string; name: string; email: string; role: string },
  purpose: 'LOGIN' | 'REGISTER',
) {
  const otp = crypto.randomInt(100000, 1000000).toString();
  const otpId = crypto.randomUUID();
  const otpHash = sha256(otp);

  await pool.query(
    `INSERT INTO email_otps (id, user_id, email, purpose, otp_hash, expires_at)
     VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
    [otpId, user.id, user.email, purpose, otpHash, OTP_EXPIRY_SECONDS],
  );

  const actionLabel = purpose === 'REGISTER' ? 'complete your restaurant registration' : 'sign in to your account';
  const subject = 'Emily Cafe — Your 6-Digit Verification Code';
  const text = [
    `Hello ${user.name},`,
    '',
    `Use the following 6-digit OTP to ${actionLabel}:`,
    '',
    `OTP Code: ${otp}`,
    '',
    `This code expires in 10 minutes. Do not share it with anyone.`,
  ].join('\n');

  await Promise.race([
    sendMail(user.email, subject, text).catch((err) => {
      console.error('[OTP Email Error]', err);
    }),
    new Promise<void>((resolve) => setTimeout(resolve, 4000)),
  ]);

  const otpToken = signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    isOtpPending: true,
    otpPurpose: purpose,
  });

  return {
    otpRequired: true as const,
    otpToken,
    maskedEmail: maskEmail(user.email),
    expiresInSeconds: OTP_EXPIRY_SECONDS,
  };
}

export type LoginResult =
  | {
      require2fa: true;
      tempToken: string;
      user: { id: string; name: string; email: string; role: string; totpEnabled: boolean };
    }
  | {
      require2fa?: false;
      otpRequired: true;
      otpToken: string;
      maskedEmail: string;
      expiresInSeconds: number;
    };

export async function login(email: string, password: string, totpCode?: string): Promise<LoginResult> {
  const invalid = new AppError(401, 'Invalid email or password');
  const [rows] = await pool.query<UserRow[]>('SELECT * FROM users WHERE email = ?', [email]);
  const user = rows[0];

  if (!user) {
    await argon2.hash(password);
    throw invalid;
  }
  if (!user.is_active) throw invalid;
  if (!(await argon2.verify(user.password_hash, password))) throw invalid;

  // Check if 2FA is enabled on this account
  if (user.totp_enabled) {
    if (!totpCode) {
      const tempToken = signAccessToken({
        sub: user.id,
        email: user.email,
        role: user.role,
        is2faPending: true,
      });
      return {
        require2fa: true,
        tempToken,
        user: { id: user.id, name: user.name, email: user.email, role: user.role, totpEnabled: true },
      };
    }

    if (!user.totp_secret_encrypted) {
      throw new AppError(500, '2FA configuration error: secret missing');
    }

    const secret = decryptTotpSecret(user.totp_secret_encrypted);
    const valid = verifyTotpToken(secret, totpCode);
    if (!valid) {
      throw new AppError(401, 'Invalid 6-digit authentication code');
    }
  }

  return createAndSendEmailOtp(
    { id: user.id, name: user.name, email: user.email, role: user.role },
    'LOGIN',
  );
}

export async function verify2faLogin(tempToken: string, totpCode: string) {
  if (!tempToken || !totpCode) throw new AppError(400, 'tempToken and totpCode are required');

  let payload: any;
  try {
    payload = verifyAccessToken(tempToken);
  } catch {
    throw new AppError(401, 'Invalid or expired 2FA session. Please log in again.');
  }

  if (!payload.is2faPending || !payload.sub) {
    throw new AppError(401, 'Invalid 2FA session token');
  }

  const [rows] = await pool.query<UserRow[]>('SELECT * FROM users WHERE id = ?', [payload.sub]);
  const user = rows[0];
  if (!user || !user.is_active || !user.totp_enabled || !user.totp_secret_encrypted) {
    throw new AppError(401, 'User account or 2FA is not active');
  }

  const secret = decryptTotpSecret(user.totp_secret_encrypted);
  const valid = verifyTotpToken(secret, totpCode);
  if (!valid) {
    throw new AppError(401, 'Invalid 6-digit authentication code');
  }

  return createAndSendEmailOtp(
    { id: user.id, name: user.name, email: user.email, role: user.role },
    'LOGIN',
  );
}

export async function verifyEmailOtp(otpToken: string, otp: string) {
  let payload: any;
  try {
    payload = verifyAccessToken(otpToken);
  } catch {
    throw new AppError(401, 'OTP session expired. Please sign in again.');
  }

  if (!payload?.isOtpPending || !payload?.sub) {
    throw new AppError(401, 'Invalid OTP challenge token');
  }

  const purpose: 'LOGIN' | 'REGISTER' = payload.otpPurpose === 'REGISTER' ? 'REGISTER' : 'LOGIN';

  const [userRows] = await pool.query<UserRow[]>('SELECT * FROM users WHERE id = ?', [payload.sub]);
  const user = userRows[0];
  if (!user || !user.is_active) {
    throw new AppError(401, 'Account is not available');
  }

  const [otpRows] = await pool.query<Array<EmailOtpRow & { isExpired: number }>>(
    `SELECT *, (expires_at < NOW()) AS isExpired
       FROM email_otps
      WHERE user_id = ? AND purpose = ? AND used_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1`,
    [user.id, purpose],
  );
  const record = otpRows[0];
  if (!record) {
    throw new AppError(400, 'No active verification code found. Please request a new OTP.');
  }
  if (Number(record.isExpired) === 1) {
    throw new AppError(400, 'Verification code has expired. Please request a new OTP.');
  }
  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    throw new AppError(429, 'Too many invalid OTP attempts. Please request a new OTP.');
  }

  if (sha256(otp) !== record.otp_hash) {
    await pool.query('UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?', [record.id]);
    const remaining = Math.max(0, OTP_MAX_ATTEMPTS - (record.attempts + 1));
    throw new AppError(401, `Invalid 6-digit OTP code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`);
  }

  await pool.query('UPDATE email_otps SET used_at = NOW() WHERE id = ?', [record.id]);

  const session = await issueSession({ id: user.id, name: user.name, email: user.email, role: user.role });
  const profile = await me(user.id);

  return {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    user: profile,
  };
}

export async function resendEmailOtp(otpToken: string) {
  let payload: any;
  try {
    payload = verifyAccessToken(otpToken);
  } catch {
    throw new AppError(401, 'OTP session expired. Please sign in again.');
  }

  if (!payload?.isOtpPending || !payload?.sub) {
    throw new AppError(401, 'Invalid OTP challenge token');
  }

  const purpose: 'LOGIN' | 'REGISTER' = payload.otpPurpose === 'REGISTER' ? 'REGISTER' : 'LOGIN';

  const [userRows] = await pool.query<UserRow[]>('SELECT * FROM users WHERE id = ?', [payload.sub]);
  const user = userRows[0];
  if (!user || !user.is_active) {
    throw new AppError(401, 'Account is not available');
  }

  const [recentRows] = await pool.query<Array<RowDataPacket & { secondsAgo: number }>>(
    `SELECT TIMESTAMPDIFF(SECOND, created_at, NOW()) AS secondsAgo
       FROM email_otps
      WHERE user_id = ? AND purpose = ?
      ORDER BY created_at DESC
      LIMIT 1`,
    [user.id, purpose],
  );

  if (recentRows[0] && Number(recentRows[0].secondsAgo) < OTP_RESEND_COOLDOWN_SECONDS) {
    const wait = OTP_RESEND_COOLDOWN_SECONDS - Number(recentRows[0].secondsAgo);
    throw new AppError(429, `Please wait ${wait}s before requesting another OTP.`);
  }

  // Invalidate any previous unused OTPs for this user & purpose
  await pool.query(
    'UPDATE email_otps SET used_at = NOW() WHERE user_id = ? AND purpose = ? AND used_at IS NULL',
    [user.id, purpose],
  );

  return createAndSendEmailOtp(
    { id: user.id, name: user.name, email: user.email, role: user.role },
    purpose,
  );
}

export async function refresh(token: string | undefined) {
  if (!token) throw new AppError(401, 'No refresh token');

  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    throw new AppError(401, 'Invalid or expired refresh token');
  }

  const [rows] = await pool.query<RefreshTokenRow[]>('SELECT * FROM refresh_tokens WHERE id = ?', [payload.jti]);
  const row = rows[0];

  if (!row || row.user_id !== payload.sub) throw new AppError(401, 'Invalid refresh token');
  if (new Date(row.expires_at) < new Date()) throw new AppError(401, 'Session expired. Please log in again.');

  const [result] = await pool.query<ResultSetHeader>(
    'UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = ? AND revoked_at IS NULL',
    [row.id],
  );

  if (result.affectedRows === 0) {
    await revokeAllSessions(row.user_id);
    throw new AppError(401, 'Session is no longer valid. Please log in again.');
  }

  const [userRows] = await pool.query<UserRow[]>('SELECT * FROM users WHERE id = ?', [row.user_id]);
  const user = userRows[0];
  if (!user || !user.is_active) throw new AppError(401, 'Account is not available');

  return issueSession({ id: user.id, name: user.name, email: user.email, role: user.role });
}

export async function logout(token: string | undefined) {
  if (!token) return;
  try {
    const { jti } = verifyRefreshToken(token);
    await pool.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = ? AND revoked_at IS NULL', [jti]);
  } catch {}
}

export const logoutAll = (userId: string) => revokeAllSessions(userId);

function resolveLandingPath(globalRole: string, primaryBranchRole?: string, customRoleCode?: string | null): string {
  if (globalRole === 'SUPER_ADMIN') return '/super-admin';
  const effective = primaryBranchRole || customRoleCode || (globalRole !== 'STAFF' && globalRole !== 'USER' ? globalRole : undefined);
  switch (effective) {
    case 'WAITER':
      return '/dashboard/captain';
    case 'CASHIER':
      return '/dashboard/pos';
    case 'KITCHEN_STAFF':
      return '/dashboard/kitchen';
    case 'BRANCH_MANAGER':
    case 'OWNER':
    default:
      return '/dashboard';
  }
}

export async function me(userId: string) {
  const [rows] = await pool.query<UserRow[]>('SELECT id, name, email, role, is_active, totp_enabled FROM users WHERE id = ?', [userId]);
  const user = rows[0];
  if (!user || !user.is_active) throw new AppError(401, 'Account is not available');

  const rawBranches = await getAccessibleBranches(userId);
  const customRoleIds = [...new Set(rawBranches.map((b) => b.customRoleId).filter((id): id is string => Boolean(id)))];
  const customPermsMap = new Map<string, string[]>();

  if (customRoleIds.length > 0) {
    const placeholders = customRoleIds.map(() => '?').join(',');
    const [permRows] = await pool.query<Array<RowDataPacket & { roleId: string; code: string }>>(
      `SELECT rp.role_id AS roleId, p.code
         FROM role_permissions rp
         JOIN permissions p ON p.id = rp.permission_id
        WHERE rp.role_id IN (${placeholders})`,
      customRoleIds,
    );
    for (const pr of permRows) {
      const list = customPermsMap.get(pr.roleId) ?? [];
      list.push(pr.code);
      customPermsMap.set(pr.roleId, list);
    }
  }

  const branches = rawBranches.map((b) => ({
    ...b,
    permissions:
      b.role === 'OWNER'
        ? permissionsByRole.OWNER
        : b.customRoleId
          ? (customPermsMap.get(b.customRoleId) ?? [])
          : (permissionsByRole[b.role] ?? []),
  }));

  const landingPath = resolveLandingPath(user.role, branches[0]?.role, branches[0]?.customRoleCode);
  const restaurantSummary = user.role === 'SUPER_ADMIN'
    ? { restaurantId: null, restaurantName: null, restaurantStatus: null }
    : await getUserRestaurantSummary(userId, true);

  return {
    ...toPublic(user),
    landingPath,
    restaurantStatus: restaurantSummary.restaurantStatus,
    restaurantName: restaurantSummary.restaurantName,
    branches,
  };
}

export async function setup2fa(userId: string) {
  const [rows] = await pool.query<UserRow[]>('SELECT id, email, is_active FROM users WHERE id = ?', [userId]);
  const user = rows[0];
  if (!user || !user.is_active) throw new AppError(404, 'User not found');

  const { secret, uri } = generateTotpSetup(user.email);
  const encrypted = encryptTotpSecret(secret);

  // Store the secret provisionally (totp_enabled remains false until confirmed)
  await pool.query('UPDATE users SET totp_secret_encrypted = ? WHERE id = ?', [encrypted, userId]);

  return {
    secret,
    otpauthUrl: uri,
  };
}

export async function verifyEnable2fa(userId: string, code: string) {
  const [rows] = await pool.query<UserRow[]>('SELECT id, totp_secret_encrypted, is_active FROM users WHERE id = ?', [userId]);
  const user = rows[0];
  if (!user || !user.is_active) throw new AppError(404, 'User not found');
  if (!user.totp_secret_encrypted) throw new AppError(400, '2FA setup was not initiated. Please request setup first.');

  const secret = decryptTotpSecret(user.totp_secret_encrypted);
  const isValid = verifyTotpToken(secret, code);
  if (!isValid) {
    throw new AppError(400, 'Invalid 6-digit verification code. Please check your authenticator app.');
  }

  await pool.query('UPDATE users SET totp_enabled = TRUE WHERE id = ?', [userId]);
  return { success: true, message: 'Two-factor authentication successfully enabled!' };
}

export async function disable2fa(userId: string, passwordOrCode: string) {
  const [rows] = await pool.query<UserRow[]>('SELECT * FROM users WHERE id = ?', [userId]);
  const user = rows[0];
  if (!user || !user.is_active) throw new AppError(404, 'User not found');

  let verified = false;

  // Try verifying with account password first
  if (await argon2.verify(user.password_hash, passwordOrCode)) {
    verified = true;
  } else if (user.totp_secret_encrypted) {
    // Alternatively verify with current 6-digit TOTP code
    const secret = decryptTotpSecret(user.totp_secret_encrypted);
    if (verifyTotpToken(secret, passwordOrCode)) {
      verified = true;
    }
  }

  if (!verified) {
    throw new AppError(401, 'Invalid password or verification code');
  }

  await pool.query('UPDATE users SET totp_enabled = FALSE, totp_secret_encrypted = NULL WHERE id = ?', [userId]);
  return { success: true, message: 'Two-factor authentication has been disabled.' };
}

export async function get2faStatus(userId: string) {
  const [rows] = await pool.query<UserRow[]>('SELECT totp_enabled FROM users WHERE id = ?', [userId]);
  const user = rows[0];
  if (!user) throw new AppError(404, 'User not found');
  return { enabled: Boolean(user.totp_enabled) };
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const [rows] = await pool.query<UserRow[]>('SELECT * FROM users WHERE id = ?', [userId]);
  const user = rows[0];
  if (!user) throw new AppError(404, 'User not found');

  if (!(await argon2.verify(user.password_hash, currentPassword))) {
    throw new AppError(400, 'Current password is incorrect');
  }
  if (currentPassword === newPassword) {
    throw new AppError(400, 'New password must be different from current');
  }

  const newHash = await argon2.hash(newPassword);
  await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, userId]);
  await revokeAllSessions(userId);

  return issueSession({ id: user.id, name: user.name, email: user.email, role: user.role });
}

export async function forgotPassword(email: string) {
  const [rows] = await pool.query<UserRow[]>('SELECT * FROM users WHERE email = ?', [email]);
  const user = rows[0];
  if (!user || !user.is_active) return;

  await pool.query('UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [user.id]);

  const token = randomToken();
  const resetId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + RESET_MINUTES * 60_000);

  await pool.query(
    'INSERT INTO password_resets (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)',
    [resetId, user.id, sha256(token), expiresAt],
  );

  await sendMail(
    user.email,
    'Reset your password',
    `Hello ${user.name},\n\nSet a new password here (valid for ${RESET_MINUTES} minutes):\n${env.CLIENT_URL}/reset-password?token=${token}`,
  );
}

export async function resetPassword(token: string, newPassword: string) {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT * FROM password_resets WHERE token_hash = ?', [sha256(token)]);
  const row = rows[0];

  if (!row || row.used_at || new Date(row.expires_at) < new Date()) {
    throw new AppError(400, 'This reset link is invalid or has expired');
  }

  const passwordHash = await argon2.hash(newPassword);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, row.user_id]);
    await connection.query('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [row.id]);
    await connection.query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL', [row.user_id]);
    await connection.commit();
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}