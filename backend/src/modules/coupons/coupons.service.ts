import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { requireBranchPermission } from '../organization/branch-access';

async function assertRestaurantAccess(userId: string, restaurantId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT r.id
       FROM restaurants r
       LEFT JOIN branches b ON b.restaurant_id = r.id
       LEFT JOIN branch_users bu ON bu.branch_id = b.id AND bu.user_id = ?
      WHERE r.id = ? AND (r.owner_user_id = ? OR bu.user_id = ?)
      LIMIT 1`,
    [userId, restaurantId, userId, userId],
  );
  if (!rows.length) throw new AppError(403, 'Forbidden: no access to this restaurant');
}

export async function listCoupons(userId: string, restaurantId: string) {
  await assertRestaurantAccess(userId, restaurantId);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, restaurant_id AS restaurantId, code, discount_type AS discountType,
            value, min_order_amount AS minOrderAmount, max_discount AS maxDiscount,
            valid_from AS validFrom, valid_until AS validUntil, is_active AS isActive,
            created_at AS createdAt
       FROM coupons
      WHERE restaurant_id = ?
      ORDER BY created_at DESC`,
    [restaurantId],
  );
  return rows.map((r) => ({
    ...r,
    value: Number(r.value),
    minOrderAmount: Number(r.minOrderAmount || 0),
    maxDiscount: r.maxDiscount !== null ? Number(r.maxDiscount) : null,
    isActive: Boolean(r.isActive),
  }));
}

export async function createCoupon(
  userId: string,
  input: {
    restaurantId: string;
    code: string;
    discountType: 'PERCENT' | 'FLAT' | 'BOGO';
    value: number;
    minOrderAmount?: number;
    maxDiscount?: number | null;
    validFrom?: string | null;
    validUntil?: string | null;
    isActive?: boolean;
  },
) {
  const [ownerRows] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM restaurants WHERE id = ? AND owner_user_id = ? AND status = 'active' LIMIT 1",
    [input.restaurantId, userId],
  );
  if (!ownerRows.length) throw new AppError(403, 'Only restaurant owners can create coupons');

  const id = crypto.randomUUID();
  const code = input.code.trim().toUpperCase();
  await pool.query(
    `INSERT INTO coupons (id, restaurant_id, code, discount_type, value, min_order_amount, max_discount, valid_from, valid_until, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.restaurantId,
      code,
      input.discountType,
      input.value,
      input.minOrderAmount ?? 0,
      input.maxDiscount ?? null,
      input.validFrom ? new Date(input.validFrom) : null,
      input.validUntil ? new Date(input.validUntil) : null,
      input.isActive ?? true,
    ],
  );

  return { id, ...input, code };
}

export async function validateCoupon(
  userId: string,
  input: { branchId: string; code: string; subtotal: number },
) {
  const access = await requireBranchPermission(userId, input.branchId, 'orders.create');
  const code = input.code.trim().toUpperCase();

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM coupons WHERE restaurant_id = ? AND code = ? LIMIT 1`,
    [access.restaurantId, code],
  );
  const c = rows[0];
  if (!c || !c.is_active) {
    throw new AppError(404, 'Coupon code is invalid or inactive');
  }

  const now = Date.now();
  if (c.valid_from && new Date(c.valid_from).getTime() > now) {
    throw new AppError(400, 'This coupon is not active yet');
  }
  if (c.valid_until && new Date(c.valid_until).getTime() < now) {
    throw new AppError(400, 'This coupon has expired');
  }

  const minAmt = Number(c.min_order_amount || 0);
  if (input.subtotal < minAmt) {
    throw new AppError(400, `Minimum order subtotal of ₹${minAmt.toFixed(2)} is required for ${code}`);
  }

  let discountAmount = 0;
  const val = Number(c.value);
  if (c.discount_type === 'PERCENT') {
    discountAmount = Math.round(input.subtotal * (val / 100) * 100) / 100;
    if (c.max_discount !== null) {
      discountAmount = Math.min(discountAmount, Number(c.max_discount));
    }
  } else {
    discountAmount = Math.min(input.subtotal, val);
  }

  return {
    valid: true,
    coupon: {
      id: c.id,
      code: c.code,
      discountType: c.discount_type as 'PERCENT' | 'FLAT' | 'BOGO',
      value: val,
    },
    discountAmount,
  };
}

export async function getCustomerLoyalty(userId: string, customerId: string) {
  const [custRows] = await pool.query<RowDataPacket[]>(
    'SELECT id, restaurant_id AS restaurantId, name, mobile FROM customers WHERE id = ? LIMIT 1',
    [customerId],
  );
  const customer = custRows[0];
  if (!customer) throw new AppError(404, 'Customer not found');
  await assertRestaurantAccess(userId, customer.restaurantId);

  const [walletRows] = await pool.query<RowDataPacket[]>(
    'SELECT points_balance AS pointsBalance, updated_at AS updatedAt FROM loyalty_wallets WHERE customer_id = ? LIMIT 1',
    [customerId],
  );
  const [txRows] = await pool.query<RowDataPacket[]>(
    `SELECT id, order_id AS orderId, type, points, created_at AS createdAt
       FROM loyalty_transactions
      WHERE customer_id = ?
      ORDER BY created_at DESC
      LIMIT 30`,
    [customerId],
  );

  return {
    customerId,
    pointsBalance: Number(walletRows[0]?.pointsBalance ?? 0),
    transactions: txRows.map((t) => ({ ...t, points: Number(t.points) })),
  };
}

