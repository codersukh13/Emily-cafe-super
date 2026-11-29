import argon2 from 'argon2';
import crypto from 'crypto';
import type { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { invalidateRestaurantSummaryCache } from '../../middleware/auth';
import { invalidateBranchAccessCache } from '../organization/branch-access';
import { sendMail } from '../../utils/mailer';
import type { z } from 'zod';
import type {
  createRestaurantSchema,
  updateRestaurantSchema,
  createPlanSchema,
  updatePlanSchema,
  assignSubscriptionSchema,
} from './super-admin.schemas';

export async function getSuperAdminDashboard() {
  // 1. Restaurant metrics
  const [restRows] = await pool.query<RowDataPacket[]>(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspended,
      SUM(CASE WHEN status = 'inactive' THEN 1 ELSE 0 END) AS inactive
    FROM restaurants
  `);
  const restStats = restRows[0] || { total: 0, active: 0, suspended: 0, inactive: 0 };

  // 2. Branch metrics
  const [branchRows] = await pool.query<RowDataPacket[]>(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active
    FROM branches
  `);
  const branchStats = branchRows[0] || { total: 0, active: 0 };

  // 3. User metrics
  const [userRows] = await pool.query<RowDataPacket[]>('SELECT COUNT(*) AS total FROM users');
  const userTotal = userRows[0]?.total || 0;

  // 4. Today orders & revenue
  const [todayRows] = await pool.query<RowDataPacket[]>(`
    SELECT
      COUNT(*) AS count,
      COALESCE(SUM(grand_total), 0) AS revenue
    FROM orders
    WHERE DATE(created_at) = CURDATE() AND payment_status = 'PAID'
  `);
  const todayStats = todayRows[0] || { count: 0, revenue: 0 };

  // 5. Monthly orders & revenue (last 30 days)
  const [monthRows] = await pool.query<RowDataPacket[]>(`
    SELECT
      COUNT(*) AS count,
      COALESCE(SUM(grand_total), 0) AS revenue
    FROM orders
    WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY) AND payment_status = 'PAID'
  `);
  const monthStats = monthRows[0] || { count: 0, revenue: 0 };

  // 6. Subscription revenue
  const [subRevRows] = await pool.query<RowDataPacket[]>(`
    SELECT COALESCE(SUM(amount), 0) AS totalRevenue
    FROM subscription_payments
    WHERE status = 'COMPLETED'
  `);
  const subscriptionRevenue = Number(subRevRows[0]?.totalRevenue || 0);

  // 7. Expiring subscriptions (next 7 days)
  const [expiringRows] = await pool.query<RowDataPacket[]>(`
    SELECT
      s.id,
      s.restaurant_id AS restaurantId,
      r.name AS restaurantName,
      p.name AS planName,
      s.expires_at AS expiresAt,
      DATEDIFF(s.expires_at, NOW()) AS daysRemaining,
      s.status
    FROM subscriptions s
    JOIN restaurants r ON r.id = s.restaurant_id
    JOIN subscription_plans p ON p.id = s.plan_id
    WHERE s.status IN ('ACTIVE', 'EXPIRING')
      AND s.expires_at BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 7 DAY)
    ORDER BY s.expires_at ASC
  `);

  // 8. Expired subscriptions
  const [expiredRows] = await pool.query<RowDataPacket[]>(`
    SELECT
      s.id,
      s.restaurant_id AS restaurantId,
      r.name AS restaurantName,
      p.name AS planName,
      s.expires_at AS expiresAt,
      s.status
    FROM subscriptions s
    JOIN restaurants r ON r.id = s.restaurant_id
    JOIN subscription_plans p ON p.id = s.plan_id
    WHERE s.expires_at < NOW() OR s.status = 'EXPIRED'
    ORDER BY s.expires_at DESC
    LIMIT 20
  `);

  // 9. Recent signups
  const [recentSignups] = await pool.query<RowDataPacket[]>(`
    SELECT
      r.id,
      r.name,
      r.status,
      r.created_at AS createdAt,
      u.name AS ownerName,
      u.email AS ownerEmail
    FROM restaurants r
    JOIN users u ON u.id = r.owner_user_id
    ORDER BY r.created_at DESC
    LIMIT 5
  `);

  // 10. Plan distribution
  const [planDist] = await pool.query<RowDataPacket[]>(`
    SELECT
      p.name AS planName,
      COUNT(s.id) AS activeCount
    FROM subscription_plans p
    LEFT JOIN subscriptions s ON s.plan_id = p.id AND s.status IN ('ACTIVE', 'EXPIRING')
    GROUP BY p.id, p.name
  `);

  return {
    restaurants: {
      total: Number(restStats.total || 0),
      active: Number(restStats.active || 0),
      suspended: Number(restStats.suspended || 0),
      inactive: Number(restStats.inactive || 0),
    },
    branches: {
      total: Number(branchStats.total || 0),
      active: Number(branchStats.active || 0),
    },
    users: {
      total: Number(userTotal || 0),
    },
    today: {
      ordersCount: Number(todayStats.count || 0),
      revenue: Number(todayStats.revenue || 0),
    },
    month: {
      ordersCount: Number(monthStats.count || 0),
      revenue: Number(monthStats.revenue || 0),
    },
    subscriptionRevenue,
    expiringSubscriptions: expiringRows,
    expiredSubscriptions: expiredRows,
    recentSignups,
    planDistribution: planDist,
  };
}

export async function listRestaurants(query?: { search?: string; status?: string }) {
  let sql = `
    SELECT
      r.id,
      r.name,
      r.status,
      r.address,
      r.phone,
      r.email,
      r.created_at AS createdAt,
      u.id AS ownerId,
      u.name AS ownerName,
      u.email AS ownerEmail,
      (SELECT COUNT(*) FROM branches b WHERE b.restaurant_id = r.id AND b.status != 'deleted') AS branchCount,
      s.id AS subscriptionId,
      s.status AS subscriptionStatus,
      s.expires_at AS subscriptionExpiresAt,
      s.grace_days AS subscriptionGraceDays,
      p.id AS planId,
      p.name AS planName,
      p.branch_limit AS branchLimit,
      p.user_limit AS userLimit
    FROM restaurants r
    JOIN users u ON u.id = r.owner_user_id
    LEFT JOIN subscriptions s ON s.restaurant_id = r.id AND s.id = (
      SELECT s2.id FROM subscriptions s2 WHERE s2.restaurant_id = r.id ORDER BY s2.expires_at DESC LIMIT 1
    )
    LEFT JOIN subscription_plans p ON p.id = s.plan_id
    WHERE 1=1
  `;
  const params: any[] = [];

  if (query?.status) {
    sql += ' AND r.status = ?';
    params.push(query.status);
  }

  if (query?.search) {
    sql += ' AND (r.name LIKE ? OR u.name LIKE ? OR u.email LIKE ?)';
    const term = `%${query.search}%`;
    params.push(term, term, term);
  }

  sql += " ORDER BY FIELD(r.status, 'pending_approval', 'active', 'inactive', 'suspended'), r.created_at DESC";

  const [rows] = await pool.query<RowDataPacket[]>(sql, params);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    status: r.status,
    address: r.address,
    phone: r.phone,
    email: r.email,
    createdAt: r.createdAt,
    owner: {
      id: r.ownerId,
      name: r.ownerName,
      email: r.ownerEmail,
    },
    branchCount: Number(r.branchCount || 0),
    currentSubscription: r.subscriptionId
      ? {
          id: r.subscriptionId,
          status: r.subscriptionStatus,
          expiresAt: r.subscriptionExpiresAt,
          graceDays: r.subscriptionGraceDays,
          plan: {
            id: r.planId,
            name: r.planName,
            branchLimit: r.branchLimit,
            userLimit: r.userLimit,
          },
        }
      : null,
  }));
}

export async function getRestaurantDetails(restaurantId: string) {
  const [restRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       r.*,
       u.id AS ownerId,
       u.name AS ownerName,
       u.email AS ownerEmail,
       u.mobile_number AS ownerPhone
     FROM restaurants r
     JOIN users u ON u.id = r.owner_user_id
     WHERE r.id = ? LIMIT 1`,
    [restaurantId],
  );

  const restaurant = restRows[0];
  if (!restaurant) throw new AppError(404, 'Restaurant not found');

  const [branches] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM branches WHERE restaurant_id = ? ORDER BY created_at ASC',
    [restaurantId],
  );

  const [subscriptions] = await pool.query<RowDataPacket[]>(
    `SELECT s.*, p.name AS planName, p.branch_limit AS branchLimit, p.user_limit AS userLimit
     FROM subscriptions s
     JOIN subscription_plans p ON p.id = s.plan_id
     WHERE s.restaurant_id = ?
     ORDER BY s.created_at DESC`,
    [restaurantId],
  );

  const [payments] = await pool.query<RowDataPacket[]>(
    `SELECT sp.*, p.name AS planName
     FROM subscription_payments sp
     JOIN subscriptions s ON s.id = sp.subscription_id
     JOIN subscription_plans p ON p.id = s.plan_id
     WHERE s.restaurant_id = ?
     ORDER BY sp.paid_at DESC`,
    [restaurantId],
  );

  const [orderSummary] = await pool.query<RowDataPacket[]>(
    `SELECT
       COUNT(*) AS totalOrders,
       COALESCE(SUM(grand_total), 0) AS totalRevenue
     FROM orders
     WHERE restaurant_id = ? AND payment_status = 'PAID'`,
    [restaurantId],
  );

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      status: restaurant.status,
      address: restaurant.address,
      phone: restaurant.phone,
      email: restaurant.email,
      gstNumber: restaurant.gst_number,
      createdAt: restaurant.created_at,
    },
    owner: {
      id: restaurant.ownerId,
      name: restaurant.ownerName,
      email: restaurant.ownerEmail,
      phone: restaurant.ownerPhone,
    },
    branches,
    subscriptions,
    payments,
    orderSummary: {
      totalOrders: Number(orderSummary[0]?.totalOrders || 0),
      totalRevenue: Number(orderSummary[0]?.totalRevenue || 0),
    },
  };
}

export async function createRestaurant(input: z.infer<typeof createRestaurantSchema>) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [existing] = await connection.query<RowDataPacket[]>('SELECT id FROM users WHERE email = ?', [input.ownerEmail]);
    if (existing.length > 0) {
      throw new AppError(409, 'This owner email is already registered');
    }

    const planId = input.planId || 'plan-basic-default';
    const [planRows] = await connection.query<RowDataPacket[]>('SELECT * FROM subscription_plans WHERE id = ?', [planId]);
    const plan = planRows[0];
    if (!plan) throw new AppError(404, 'Subscription plan not found');

    const userId = crypto.randomUUID();
    const passwordHash = await argon2.hash(input.ownerPassword);
    await connection.query(
      'INSERT INTO users (id, name, email, mobile_number, password_hash, role) VALUES (?, ?, ?, ?, ?, ?)',
      [userId, input.ownerName, input.ownerEmail, input.ownerPhone ?? null, passwordHash, 'OWNER'],
    );

    const restaurantId = crypto.randomUUID();
    await connection.query(
      'INSERT INTO restaurants (id, name, owner_user_id, address, status) VALUES (?, ?, ?, ?, ?)',
      [restaurantId, input.name, userId, input.address ?? null, 'active'],
    );

    // Initial branch
    const branchId = crypto.randomUUID();
    await connection.query(
      'INSERT INTO branches (id, restaurant_id, code, name, status) VALUES (?, ?, ?, ?, ?)',
      [branchId, restaurantId, 'MAIN', `${input.name} - Main Branch`, 'active'],
    );

    // Initial subscription
    const subId = crypto.randomUUID();
    await connection.query(
      `INSERT INTO subscriptions (id, restaurant_id, plan_id, starts_at, expires_at, grace_days, status, payment_status)
       VALUES (?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), 3, 'ACTIVE', 'PAID')`,
      [subId, restaurantId, planId],
    );

    // Initial payment record
    const payId = crypto.randomUUID();
    await connection.query(
      `INSERT INTO subscription_payments (id, subscription_id, amount, currency, provider_ref, status)
       VALUES (?, ?, ?, 'INR', 'MANUAL_SUPER_ADMIN_SEED', 'COMPLETED')`,
      [payId, subId, Number(plan.price)],
    );

    await connection.commit();

    return {
      restaurantId,
      branchId,
      ownerId: userId,
      name: input.name,
      plan: {
        id: plan.id,
        name: plan.name,
      },
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

export async function updateRestaurant(id: string, input: z.infer<typeof updateRestaurantSchema>) {
  const fields: string[] = [];
  const params: any[] = [];

  if (input.name !== undefined) {
    fields.push('name = ?');
    params.push(input.name);
  }
  if (input.address !== undefined) {
    fields.push('address = ?');
    params.push(input.address);
  }
  if (input.status !== undefined) {
    fields.push('status = ?');
    params.push(input.status);
  }
  if (input.phone !== undefined) {
    fields.push('phone = ?');
    params.push(input.phone);
  }
  if (input.email !== undefined) {
    fields.push('email = ?');
    params.push(input.email);
  }
  if (input.gstNumber !== undefined) {
    fields.push('gst_number = ?');
    params.push(input.gstNumber);
  }

  if (fields.length === 0) return { id };

  params.push(id);
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE restaurants SET ${fields.join(', ')} WHERE id = ?`,
    params,
  );

  if (result.affectedRows === 0) throw new AppError(404, 'Restaurant not found');
  return { id, ...input };
}

export async function toggleRestaurantStatus(id: string, status: 'pending_approval' | 'active' | 'suspended' | 'inactive') {
  const [result] = await pool.query<ResultSetHeader>(
    'UPDATE restaurants SET status = ? WHERE id = ?',
    [status, id],
  );
  if (result.affectedRows === 0) throw new AppError(404, 'Restaurant not found');
  invalidateRestaurantSummaryCache();
  invalidateBranchAccessCache();
  return { id, status };
}

export async function activateRestaurant(id: string, adminUserId: string) {
  const [rows] = await pool.query<Array<RowDataPacket & { id: string; name: string; status: string; ownerEmail: string; ownerName: string }>>(
    `SELECT r.id, r.name, r.status, u.email AS ownerEmail, u.name AS ownerName
       FROM restaurants r
       JOIN users u ON u.id = r.owner_user_id
      WHERE r.id = ?
      LIMIT 1`,
    [id],
  );
  const restaurant = rows[0];
  if (!restaurant) throw new AppError(404, 'Restaurant not found');

  await pool.query("UPDATE restaurants SET status = 'active' WHERE id = ?", [id]);
  invalidateRestaurantSummaryCache();
  invalidateBranchAccessCache();

  await pool.query(
    `INSERT INTO audit_logs (id, restaurant_id, actor_user_id, action, module, record_id, old_value_json, new_value_json)
     VALUES (?, ?, ?, 'RESTAURANT_ACTIVATED', 'SUPER_ADMIN', ?, ?, ?)`,
    [
      crypto.randomUUID(),
      id,
      adminUserId,
      id,
      JSON.stringify({ status: restaurant.status }),
      JSON.stringify({ status: 'active' }),
    ],
  );

  await Promise.race([
    sendMail(
      restaurant.ownerEmail,
      `Emily Cafe — ${restaurant.name} Account Activated`,
      [
        `Hello ${restaurant.ownerName},`,
        '',
        `Great news! Your restaurant "${restaurant.name}" has been approved and activated by the Super Admin.`,
        'You can now access your full Dashboard, POS Terminal, Kitchen KDS, Menu, and Reports.',
        '',
        'Thank you for choosing Emily Cafe!',
      ].join('\n'),
    ),
    new Promise<void>((resolve) => setTimeout(resolve, 5000)),
  ]);

  return { id, name: restaurant.name, status: 'active' as const };
}

export async function listPlans() {
  const [plans] = await pool.query<RowDataPacket[]>(`
    SELECT
      p.*,
      COUNT(s.id) AS activeSubscribersCount
    FROM subscription_plans p
    LEFT JOIN subscriptions s ON s.plan_id = p.id AND s.status IN ('ACTIVE', 'EXPIRING')
    GROUP BY p.id
    ORDER BY p.price ASC
  `);

  return plans.map((p) => ({
    id: p.id,
    name: p.name,
    price: Number(p.price),
    billingCycle: p.billing_cycle,
    branchLimit: p.branch_limit,
    userLimit: p.user_limit,
    features: typeof p.features_json === 'string' ? JSON.parse(p.features_json) : p.features_json,
    isActive: Boolean(p.is_active),
    activeSubscribersCount: Number(p.activeSubscribersCount || 0),
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  }));
}

export async function createPlan(input: z.infer<typeof createPlanSchema>) {
  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO subscription_plans (id, name, price, billing_cycle, branch_limit, user_limit, features_json, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.name,
      input.price,
      input.billingCycle,
      input.branchLimit,
      input.userLimit,
      JSON.stringify(input.features),
      input.isActive,
    ],
  );

  return { id, ...input };
}

export async function updatePlan(id: string, input: z.infer<typeof updatePlanSchema>) {
  const fields: string[] = [];
  const params: any[] = [];

  if (input.name !== undefined) {
    fields.push('name = ?');
    params.push(input.name);
  }
  if (input.price !== undefined) {
    fields.push('price = ?');
    params.push(input.price);
  }
  if (input.billingCycle !== undefined) {
    fields.push('billing_cycle = ?');
    params.push(input.billingCycle);
  }
  if (input.branchLimit !== undefined) {
    fields.push('branch_limit = ?');
    params.push(input.branchLimit);
  }
  if (input.userLimit !== undefined) {
    fields.push('user_limit = ?');
    params.push(input.userLimit);
  }
  if (input.features !== undefined) {
    fields.push('features_json = ?');
    params.push(JSON.stringify(input.features));
  }
  if (input.isActive !== undefined) {
    fields.push('is_active = ?');
    params.push(input.isActive);
  }

  if (fields.length === 0) return { id };

  params.push(id);
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE subscription_plans SET ${fields.join(', ')} WHERE id = ?`,
    params,
  );

  if (result.affectedRows === 0) throw new AppError(404, 'Subscription plan not found');
  return { id, ...input };
}

export async function assignSubscription(restaurantId: string, input: z.infer<typeof assignSubscriptionSchema>) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rest] = await connection.query<RowDataPacket[]>('SELECT id, name FROM restaurants WHERE id = ?', [restaurantId]);
    if (rest.length === 0) throw new AppError(404, 'Restaurant not found');

    const [planRows] = await connection.query<RowDataPacket[]>('SELECT * FROM subscription_plans WHERE id = ?', [input.planId]);
    const plan = planRows[0];
    if (!plan) throw new AppError(404, 'Subscription plan not found');

    const durationMonths = input.durationMonths || 1;
    const amount = input.amount !== undefined ? input.amount : Number(plan.price) * durationMonths;

    // Check existing active subscription to update or archive
    const [existing] = await connection.query<RowDataPacket[]>(
      'SELECT id FROM subscriptions WHERE restaurant_id = ? AND status IN (\'ACTIVE\', \'EXPIRING\') LIMIT 1',
      [restaurantId],
    );

    let subscriptionId: string;
    if (existing.length > 0) {
      subscriptionId = existing[0].id;
      await connection.query(
        `UPDATE subscriptions
         SET plan_id = ?,
             starts_at = NOW(),
             expires_at = DATE_ADD(NOW(), INTERVAL ? MONTH),
             grace_days = ?,
             status = 'ACTIVE',
             payment_status = ?
         WHERE id = ?`,
        [input.planId, durationMonths, input.graceDays, input.paymentStatus, subscriptionId],
      );
    } else {
      subscriptionId = crypto.randomUUID();
      await connection.query(
        `INSERT INTO subscriptions (id, restaurant_id, plan_id, starts_at, expires_at, grace_days, status, payment_status)
         VALUES (?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL ? MONTH), ?, 'ACTIVE', ?)`,
        [subscriptionId, restaurantId, input.planId, durationMonths, input.graceDays, input.paymentStatus],
      );
    }

    // Record subscription payment
    const paymentId = crypto.randomUUID();
    await connection.query(
      `INSERT INTO subscription_payments (id, subscription_id, amount, currency, provider_ref, status)
       VALUES (?, ?, ?, 'INR', ?, ?)`,
      [
        paymentId,
        subscriptionId,
        amount,
        input.providerRef ?? 'SUPER_ADMIN_MANUAL',
        input.paymentStatus === 'PAID' ? 'COMPLETED' : 'PENDING',
      ],
    );

    await connection.commit();

    return {
      subscriptionId,
      restaurantId,
      plan: {
        id: plan.id,
        name: plan.name,
        price: Number(plan.price),
        branchLimit: plan.branch_limit,
        userLimit: plan.user_limit,
      },
      durationMonths,
      amount,
      paymentId,
      status: 'ACTIVE',
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}
