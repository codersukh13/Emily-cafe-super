import fs from 'fs';
import path from 'path';
import type { RowDataPacket } from 'mysql2/promise';
import { generateSync } from 'otplib';
import { pool } from '../config/db';
import { runSubscriptionExpiryCheck } from '../jobs/subscriptionExpiryJob';
import { runDatabaseBackup } from '../jobs/backupJob';
import {
  setup2fa,
  verifyEnable2fa,
  disable2fa,
  get2faStatus,
  login,
  verify2faLogin,
} from '../modules/auth/auth.service';
import { sendMultiChannelNotification } from '../utils/mailer';

async function main() {
  console.log('=== STARTING AUTOMATION, BACKUP & 2FA VERIFICATION ===\n');

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition: boolean, testName: string) {
    totalTests++;
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passedTests++;
    } else {
      console.error(`  [FAIL] ${testName}`);
      throw new Error(`Test failed: ${testName}`);
    }
  }

  // 1. MULTI-CHANNEL NOTIFICATIONS TEST
  console.log('--- TEST 1: Multi-Channel Notifications (Email/SMS/WhatsApp) ---');
  try {
    await sendMultiChannelNotification({
      email: {
        to: 'owner@emilycafe.com',
        subject: 'Test Multi-Channel Notification',
        text: 'Emily Cafe Automated Alert: System online and verified.',
      },
      sms: {
        to: '+1234567890',
        message: 'Emily Cafe SMS: Verification successful.',
      },
      whatsApp: {
        to: '+1234567890',
        message: 'Emily Cafe WhatsApp: System alert ready.',
      },
    });
    assert(true, 'Multi-channel notifications dispatched and logged cleanly');
  } catch (err: any) {
    console.error('Multi-channel error:', err.message);
    assert(false, 'Multi-channel notifications dispatched cleanly');
  }

  // 2. SUBSCRIPTION EXPIRY AUTOMATION TEST
  console.log('\n--- TEST 2: Subscription Expiry Automation ---');
  try {
    const expiryResult = await runSubscriptionExpiryCheck();
    console.log('  Expiry check result:', expiryResult);
    assert(typeof expiryResult.checkedCount === 'number', 'Expiry check returned numeric checkedCount');
    assert(typeof expiryResult.remindersSent === 'object', 'Expiry check returned remindersSent breakdown object');
    assert(typeof expiryResult.suspendedCount === 'number', 'Expiry check returned numeric suspendedCount');

    const [reminderRows] = await pool.query<RowDataPacket[]>('SELECT COUNT(*) AS count FROM subscription_reminder_logs');
    assert(typeof reminderRows[0]?.count === 'number', 'subscription_reminder_logs table is queryable');
  } catch (err: any) {
    console.error('Subscription expiry error:', err.message);
    assert(false, 'Subscription expiry run completed without errors');
  }

  // 3. DATABASE BACKUP AUTOMATION TEST
  console.log('\n--- TEST 3: Database Backup & Logs ---');
  try {
    const backupResult = await runDatabaseBackup();
    console.log('  Backup result:', backupResult);
    assert(backupResult.status === 'COMPLETED', 'Backup status is COMPLETED');
    assert(backupResult.fileSizeBytes > 0, `Backup file size is > 0 bytes (${backupResult.fileSizeBytes} B)`);

    const backupFilePath = path.join(process.cwd(), 'backups', backupResult.filename);
    assert(fs.existsSync(backupFilePath), `Backup file exists on disk: ${backupResult.filename}`);

    const [logRows] = await pool.query<RowDataPacket[]>(
      'SELECT * FROM backup_logs WHERE id = ?',
      [backupResult.id]
    );
    assert(logRows.length === 1, 'Backup record exists in backup_logs table');
    assert(logRows[0].status === 'COMPLETED', 'Backup log status recorded as COMPLETED');
  } catch (err: any) {
    console.error('Backup error:', err.message);
    assert(false, 'Backup run completed successfully');
  }

  // 4. SUPER ADMIN TOTP 2FA SECURITY TEST
  console.log('\n--- TEST 4: Super Admin 2FA Security Lifecycle ---');
  try {
    // Find a Super Admin user
    const [superAdminRows] = await pool.query<RowDataPacket[]>(
      "SELECT id, email FROM users WHERE role = 'SUPER_ADMIN' LIMIT 1"
    );
    if (!superAdminRows || superAdminRows.length === 0) {
      throw new Error('No SUPER_ADMIN user found in database');
    }
    const admin = superAdminRows[0];
    console.log(`  Testing with Super Admin: ${admin.email} (id: ${admin.id})`);

    // Ensure 2FA is clean/disabled initially
    await pool.query('UPDATE users SET totp_enabled = FALSE, totp_secret_encrypted = NULL WHERE id = ?', [admin.id]);
    let status = await get2faStatus(admin.id);
    assert(status.enabled === false, 'Initial 2FA status is disabled');

    // Setup 2FA
    const setup = await setup2fa(admin.id);
    assert(typeof setup.secret === 'string' && setup.secret.length > 10, 'Generated valid TOTP secret');
    assert(setup.otpauthUrl.startsWith('otpauth://totp/'), 'Generated standard otpauth:// URI');

    // Generate valid TOTP token for this secret
    const validCode = generateSync({ secret: setup.secret });
    console.log(`  Generated OTP code for verification: ${validCode}`);

    // Verify & enable 2FA
    const enableResult = await verifyEnable2fa(admin.id, validCode);
    assert(enableResult.success === true, 'verifyEnable2fa succeeded');

    // Check status is now enabled
    status = await get2faStatus(admin.id);
    assert(status.enabled === true, '2FA status is now enabled');

    // Test Login behavior:
    // With password 'SuperAdmin@123' (standard seeded password)
    let loginResult = await login(admin.email, 'SuperAdmin@123');
    assert(loginResult.require2fa === true, 'Login without OTP returns require2fa: true');
    assert(typeof (loginResult as any).tempToken === 'string', 'Login returns temporary 2FA token');

    const tempToken = (loginResult as any).tempToken;

    // Test verify2faLogin with invalid code
    let failedVerification = false;
    try {
      await verify2faLogin(tempToken, '000000');
    } catch {
      failedVerification = true;
    }
    assert(failedVerification === true, 'verify2faLogin correctly rejects invalid OTP');

    // Test verify2faLogin with fresh valid code
    const freshCode = generateSync({ secret: setup.secret });
    const fullLogin = await verify2faLogin(tempToken, freshCode);
    assert(fullLogin.require2fa === false, 'verify2faLogin completes login session');
    assert(typeof (fullLogin as any).accessToken === 'string', 'Returns access token');
    assert(typeof (fullLogin as any).refreshToken === 'string', 'Returns refresh token');

    // Clean up: Disable 2FA using account password
    const disableResult = await disable2fa(admin.id, 'SuperAdmin@123');
    assert(disableResult.success === true, 'disable2fa succeeded');

    status = await get2faStatus(admin.id);
    assert(status.enabled === false, '2FA is cleanly disabled back to original state');
  } catch (err: any) {
    console.error('2FA error:', err.message);
    assert(false, '2FA security lifecycle completed without errors');
  }

  console.log(`\n=== VERIFICATION COMPLETE: ${passedTests}/${totalTests} TESTS PASSED ===\n`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});

