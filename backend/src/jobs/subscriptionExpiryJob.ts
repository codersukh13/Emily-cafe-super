import crypto from 'crypto';
import cron from 'node-cron';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { sendMail, sendSms, sendWhatsApp } from '../utils/mailer';

interface SubscriptionCheckRow extends RowDataPacket {
  id: string;
  restaurant_id: string;
  plan_id: string;
  starts_at: Date;
  expires_at: Date;
  grace_days: number;
  status: string;
  restaurant_name: string;
  owner_user_id: string;
  owner_name: string;
  owner_email: string;
  owner_mobile?: string | null;
  plan_name: string | null;
}

export interface ExpiryCheckResult {
  checkedCount: number;
  remindersSent: {
    expiry30: number;
    expiry7: number;
    expiry1: number;
    expired: number;
  };
  suspendedCount: number;
  timestamp: string;
}

/**
 * Executes a full scan of subscriptions, sends timely renewal reminders (30, 7, 1 days),
 * and suspends accounts that exceed their grace period.
 */
export async function runSubscriptionExpiryCheck(): Promise<ExpiryCheckResult> {
  console.log('[Subscription Expiry Job] Running subscription expiry & grace period scan...');

  const [subscriptions] = await pool.query<SubscriptionCheckRow[]>(`
    SELECT s.id, s.restaurant_id, s.plan_id, s.starts_at, s.expires_at, s.grace_days, s.status,
           r.name AS restaurant_name, r.owner_user_id,
           u.name AS owner_name, u.email AS owner_email,
           sp.name AS plan_name
      FROM subscriptions s
      JOIN restaurants r ON r.id = s.restaurant_id
      JOIN users u ON u.id = r.owner_user_id
      LEFT JOIN subscription_plans sp ON sp.id = s.plan_id
     WHERE s.status IN ('ACTIVE', 'active', 'in_grace')
  `);

  const results: ExpiryCheckResult = {
    checkedCount: subscriptions.length,
    remindersSent: {
      expiry30: 0,
      expiry7: 0,
      expiry1: 0,
      expired: 0,
    },
    suspendedCount: 0,
    timestamp: new Date().toISOString(),
  };

  const now = new Date();

  for (const sub of subscriptions) {
    const expiresAt = new Date(sub.expires_at);
    const diffMs = expiresAt.getTime() - now.getTime();
    const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    const graceDays = sub.grace_days ?? 3;

    let reminderType: 'EXPIRY_30_DAYS' | 'EXPIRY_7_DAYS' | 'EXPIRY_1_DAY' | 'EXPIRED' | null = null;
    let subject = '';
    let message = '';

    if (daysRemaining <= 30 && daysRemaining > 7) {
      reminderType = 'EXPIRY_30_DAYS';
      subject = `[Emily Cafe] Renewal Notice: Your ${sub.plan_name || 'Restaurant'} Subscription expires in ${daysRemaining} days`;
      message = `Hello ${sub.owner_name},\n\nThis is a friendly reminder that your Emily Cafe SaaS subscription for "${sub.restaurant_name}" will expire on ${expiresAt.toLocaleDateString()}.\n\nPlease renew soon to ensure uninterrupted access to POS, Billing, and Kitchen Display systems.\n\nThank you,\nEmily Cafe Team`;
    } else if (daysRemaining <= 7 && daysRemaining > 1) {
      reminderType = 'EXPIRY_7_DAYS';
      subject = `[Action Required] Your Emily Cafe Subscription expires in ${daysRemaining} days`;
      message = `Hello ${sub.owner_name},\n\nYour subscription for "${sub.restaurant_name}" is expiring soon in ${daysRemaining} days (on ${expiresAt.toLocaleDateString()}).\n\nRenew your plan now to prevent billing and kitchen service disruption.\n\nEmily Cafe Team`;
    } else if (daysRemaining <= 1 && daysRemaining >= 0) {
      reminderType = 'EXPIRY_1_DAY';
      subject = `[URGENT] Final Reminder: Your Emily Cafe Subscription expires tomorrow`;
      message = `Hello ${sub.owner_name},\n\nYour subscription for "${sub.restaurant_name}" expires in less than 24 hours (on ${expiresAt.toLocaleDateString()}).\n\nPlease log in to your Super Admin/Billing panel immediately to renew.\n\nEmily Cafe Team`;
    } else if (daysRemaining < 0) {
      const daysPast = Math.abs(daysRemaining);
      if (daysPast > graceDays) {
        reminderType = 'EXPIRED';
        subject = `[Suspended] Emily Cafe Subscription Expired for ${sub.restaurant_name}`;
        message = `Hello ${sub.owner_name},\n\nYour subscription for "${sub.restaurant_name}" expired on ${expiresAt.toLocaleDateString()} and has exceeded the ${graceDays}-day grace period.\n\nYour store services have been temporarily suspended. Please renew your plan immediately to reactivate full system access.\n\nEmily Cafe Team`;

        // Mark subscription expired and suspend restaurant
        await pool.query('UPDATE subscriptions SET status = "EXPIRED" WHERE id = ?', [sub.id]);
        await pool.query('UPDATE restaurants SET status = "suspended" WHERE id = ?', [sub.restaurant_id]);
        results.suspendedCount++;
        console.log(`[Subscription Expiry] Suspended restaurant "${sub.restaurant_name}" (id: ${sub.restaurant_id}) past grace period (${daysPast} > ${graceDays} days)`);
      }
    }

    if (reminderType) {
      // Check if reminder was already sent
      const [existing] = await pool.query<RowDataPacket[]>(
        'SELECT 1 FROM subscription_reminder_logs WHERE subscription_id = ? AND reminder_type = ? LIMIT 1',
        [sub.id, reminderType]
      );

      if (existing.length === 0) {
        // Record in reminder logs
        await pool.query(
          'INSERT INTO subscription_reminder_logs (id, subscription_id, reminder_type) VALUES (?, ?, ?)',
          [crypto.randomUUID(), sub.id, reminderType]
        );

        // Send Email
        await sendMail(sub.owner_email, subject, message);

        // Record in-app notification
        await pool.query(
          `INSERT INTO notifications (id, restaurant_id, user_id, type, title, message)
           VALUES (?, ?, ?, 'SUBSCRIPTION_EXPIRY', ?, ?)`,
          [crypto.randomUUID(), sub.restaurant_id, sub.owner_user_id, subject, message]
        );

        if (reminderType === 'EXPIRY_30_DAYS') results.remindersSent.expiry30++;
        else if (reminderType === 'EXPIRY_7_DAYS') results.remindersSent.expiry7++;
        else if (reminderType === 'EXPIRY_1_DAY') results.remindersSent.expiry1++;
        else if (reminderType === 'EXPIRED') results.remindersSent.expired++;

        console.log(`[Subscription Expiry] Sent reminder "${reminderType}" for restaurant "${sub.restaurant_name}" to ${sub.owner_email}`);
      }
    }
  }

  console.log('[Subscription Expiry Job] Scan completed:', results);
  return results;
}

/**
 * Initializes the daily cron job (runs every day at midnight 00:00).
 */
export function initSubscriptionCron() {
  // Cron schedule: At 00:00 every day
  cron.schedule('0 0 * * *', async () => {
    try {
      await runSubscriptionExpiryCheck();
    } catch (err: any) {
      console.error('[Subscription Expiry Cron Error]:', err.message);
    }
  });
  console.log('[Cron Job] Subscription Expiry & Renewal reminders scheduled (daily at 00:00).');
}

