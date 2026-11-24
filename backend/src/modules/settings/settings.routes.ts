import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../../middleware/auth';
import { AppError } from '../../middleware/errorhandler';
import { pool } from '../../config/db';
import type { RowDataPacket } from 'mysql2/promise';
import {
  getEffectiveSettings,
  getScopedSettings,
  saveScopedSettings,
  ScopeType,
} from './settings.service';

export const settingsRouter = Router();

async function resolveContext(userId: string, requestedRestaurantId?: string, requestedBranchId?: string) {
  let restaurantId = requestedRestaurantId;
  let branchId = requestedBranchId;

  if (!restaurantId) {
    const [owned] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM restaurants WHERE owner_user_id = ? LIMIT 1',
      [userId],
    );
    if (owned.length > 0) {
      restaurantId = owned[0].id;
    } else {
      const [bu] = await pool.query<RowDataPacket[]>(
        'SELECT b.restaurant_id, bu.branch_id FROM branch_users bu JOIN branches b ON b.id = bu.branch_id WHERE bu.user_id = ? LIMIT 1',
        [userId],
      );
      if (bu.length > 0) {
        restaurantId = bu[0].restaurant_id;
        if (!branchId) branchId = bu[0].branch_id;
      }
    }
  }

  return { restaurantId, branchId };
}

// GET /api/settings
settingsRouter.get(
  '/',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const scopeType = req.query.scopeType as ScopeType | undefined;
      const scopeId = req.query.scopeId as string | undefined;

      const { restaurantId, branchId } = await resolveContext(
        user.id,
        req.query.restaurantId as string | undefined,
        req.query.branchId as string | undefined,
      );

      if (scopeType && scopeId) {
        const scoped = await getScopedSettings(scopeType, scopeId);
        return res.json({ scopeType, scopeId, settings: scoped });
      }

      // Return effective cascade
      const effective = await getEffectiveSettings(restaurantId || '', branchId);
      res.json({
        restaurantId,
        branchId,
        settings: effective,
      });
    } catch (err) {
      next(err);
    }
  },
);

// PUT /api/settings
settingsRouter.put(
  '/',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const { scopeType = 'RESTAURANT', scopeId, settings, restaurantId, branchId } = req.body;

      if (!scopeId || !settings || typeof settings !== 'object') {
        throw new AppError(400, 'scopeId and settings object are required');
      }

      if (!['SYSTEM', 'RESTAURANT', 'BRANCH'].includes(scopeType)) {
        throw new AppError(400, 'Invalid scopeType. Must be SYSTEM, RESTAURANT, or BRANCH');
      }

      const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || null;

      const updated = await saveScopedSettings({
        scopeType,
        scopeId,
        restaurantId,
        branchId,
        settings,
        userId: user.id,
        ipAddress: clientIp || undefined,
      });

      res.json({
        success: true,
        scopeType,
        scopeId,
        settings: updated,
      });
    } catch (err) {
      next(err);
    }
  },
);
