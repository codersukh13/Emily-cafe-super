import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { AppError } from './errorhandler';

export interface ActiveSubscriptionRow extends RowDataPacket {
  id: string;
  restaurant_id: string;
  plan_id: string;
  starts_at: Date;
  expires_at: Date;
  grace_days: number;
  status: 'ACTIVE' | 'EXPIRING' | 'EXPIRED' | 'CANCELLED';
  payment_status: 'PAID' | 'PENDING' | 'FAILED';
  plan_name: string;
  branch_limit: number;
  user_limit: number;
  features_json: any;
  price: number;
  billing_cycle: string;
}

export async function getActiveSubscription(restaurantId: string): Promise<ActiveSubscriptionRow> {
  const [rows] = await pool.query<ActiveSubscriptionRow[]>(
    `SELECT s.*, p.name AS plan_name, p.branch_limit, p.user_limit, p.features_json, p.price, p.billing_cycle
     FROM subscriptions s
     JOIN subscription_plans p ON p.id = s.plan_id
     WHERE s.restaurant_id = ?
     ORDER BY s.expires_at DESC
     LIMIT 1`,
    [restaurantId],
  );

  const sub = rows[0];
  if (!sub) {
    throw new AppError(402, 'No active subscription found for this restaurant. Please contact super admin or choose a plan.');
  }

  const now = new Date();
  const graceExpiry = new Date(sub.expires_at.getTime() + sub.grace_days * 24 * 60 * 60 * 1000);

  if (now > graceExpiry) {
    if (sub.status !== 'EXPIRED') {
      await pool.query('UPDATE subscriptions SET status = \'EXPIRED\' WHERE id = ?', [sub.id]);
    }
    throw new AppError(402, `Subscription expired for plan ${sub.plan_name}. Please renew your plan.`);
  }

  if (sub.status === 'EXPIRED') {
    throw new AppError(402, `Subscription expired for plan ${sub.plan_name}. Please renew your plan.`);
  }

  return sub;
}

export async function checkBranchLimit(restaurantId: string): Promise<ActiveSubscriptionRow> {
  const sub = await getActiveSubscription(restaurantId);

  // -1 means unlimited branches
  if (sub.branch_limit === -1) {
    return sub;
  }

  const [branchRows] = await pool.query<Array<RowDataPacket & { count: number }>>(
    'SELECT COUNT(*) AS count FROM branches WHERE restaurant_id = ? AND status != \'deleted\'',
    [restaurantId],
  );

  const currentBranches = branchRows[0]?.count ?? 0;
  if (currentBranches >= sub.branch_limit) {
    throw new AppError(
      403,
      `Branch limit reached (${sub.branch_limit} branch max on ${sub.plan_name} plan). You currently have ${currentBranches} branch(es). Please upgrade your subscription to add more branches.`,
    );
  }

  return sub;
}

export async function checkUserLimit(restaurantId: string): Promise<ActiveSubscriptionRow> {
  const sub = await getActiveSubscription(restaurantId);

  // -1 means unlimited users
  if (sub.user_limit === -1) {
    return sub;
  }

  const [userRows] = await pool.query<Array<RowDataPacket & { count: number }>>(
    `SELECT COUNT(DISTINCT bu.user_id) AS count
     FROM branch_users bu
     JOIN branches b ON b.id = bu.branch_id
     WHERE b.restaurant_id = ?`,
    [restaurantId],
  );

  // Include the owner (+1)
  const currentMembers = (userRows[0]?.count ?? 0) + 1;
  if (currentMembers >= sub.user_limit) {
    throw new AppError(
      403,
      `User limit reached (${sub.user_limit} users max on ${sub.plan_name} plan). You currently have ${currentMembers} user(s). Please upgrade your subscription.`,
    );
  }

  return sub;
}

