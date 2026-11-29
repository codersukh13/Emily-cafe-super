import { Request, Response, NextFunction } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { verifyAccessToken } from '../utils/tokens';
import { AppError } from './errorhandler';

declare global {
  namespace Express {
    interface Request {
      user?: { id: string; email: string; role: string };
    }
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  if (!token) return next(new AppError(401, 'Not authenticated'));

  try {
    const payload = verifyAccessToken(token);
    if (payload.is2faPending) {
      return next(new AppError(401, 'Two-factor authentication verification is required'));
    }
    if (payload.isOtpPending) {
      return next(new AppError(401, 'Email OTP verification is required'));
    }
    req.user = { id: payload.sub, email: payload.email, role: payload.role };
    next();
  } catch {
    next(new AppError(401, 'Invalid or expired token'));
  }
}

export const requireRole = (...roles: string[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new AppError(403, 'Forbidden'));
  }
  next();
};

type RestaurantSummary = {
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantStatus: 'pending_approval' | 'active' | 'inactive' | null;
};

const restaurantSummaryCache = new Map<string, { value: RestaurantSummary; expiresAt: number }>();
const SUMMARY_CACHE_TTL_MS = 10_000;

export function invalidateRestaurantSummaryCache(userId?: string) {
  if (userId) restaurantSummaryCache.delete(userId);
  else restaurantSummaryCache.clear();
}

export async function getUserRestaurantSummary(userId: string, skipCache = false): Promise<RestaurantSummary> {
  if (!skipCache) {
    const cached = restaurantSummaryCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
  }

  const [ownedRows] = await pool.query<Array<RowDataPacket & { id: string; name: string; status: string }>>(
    `SELECT id, name, status
       FROM restaurants
      WHERE owner_user_id = ?
      ORDER BY FIELD(status, 'active', 'pending_approval', 'inactive', 'suspended'), created_at DESC
      LIMIT 1`,
    [userId],
  );
  if (ownedRows[0]) {
    const rawStatus = ownedRows[0].status;
    const normalized: 'pending_approval' | 'active' | 'inactive' =
      rawStatus === 'active'
        ? 'active'
        : rawStatus === 'pending_approval'
          ? 'pending_approval'
          : 'inactive';
    const summary: RestaurantSummary = {
      restaurantId: ownedRows[0].id,
      restaurantName: ownedRows[0].name,
      restaurantStatus: normalized,
    };
    restaurantSummaryCache.set(userId, { value: summary, expiresAt: Date.now() + SUMMARY_CACHE_TTL_MS });
    return summary;
  }

  const [staffRows] = await pool.query<Array<RowDataPacket & { id: string; name: string; status: string }>>(
    `SELECT r.id, r.name, r.status
       FROM branch_users bu
       JOIN branches b ON b.id = bu.branch_id
       JOIN restaurants r ON r.id = b.restaurant_id
      WHERE bu.user_id = ?
      ORDER BY FIELD(r.status, 'active', 'pending_approval', 'inactive', 'suspended'), r.created_at DESC
      LIMIT 1`,
    [userId],
  );
  if (staffRows[0]) {
    const rawStatus = staffRows[0].status;
    const normalized: 'pending_approval' | 'active' | 'inactive' =
      rawStatus === 'active'
        ? 'active'
        : rawStatus === 'pending_approval'
          ? 'pending_approval'
          : 'inactive';
    const summary: RestaurantSummary = {
      restaurantId: staffRows[0].id,
      restaurantName: staffRows[0].name,
      restaurantStatus: normalized,
    };
    restaurantSummaryCache.set(userId, { value: summary, expiresAt: Date.now() + SUMMARY_CACHE_TTL_MS });
    return summary;
  }

  const empty: RestaurantSummary = { restaurantId: null, restaurantName: null, restaurantStatus: null };
  restaurantSummaryCache.set(userId, { value: empty, expiresAt: Date.now() + SUMMARY_CACHE_TTL_MS });
  return empty;
}

/**
 * Blocks authenticated non-SUPER_ADMIN users from accessing operational APIs
 * when their restaurant is pending Super Admin activation or inactive.
 * Unauthenticated/public requests (no Bearer token) pass through to route handlers.
 */
export async function requireActiveRestaurant(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  if (!token) return next();

  try {
    const payload = verifyAccessToken(token);
    if (payload.is2faPending || payload.isOtpPending) return next();
    if (payload.role === 'SUPER_ADMIN') return next();

    const summary = await getUserRestaurantSummary(payload.sub);
    if (summary.restaurantStatus && summary.restaurantStatus !== 'active') {
      return next(
        new AppError(
          403,
          'Account pending Super Admin activation',
          'ACCOUNT_PENDING_ACTIVATION',
        ),
      );
    }
    next();
  } catch {
    next();
  }
}