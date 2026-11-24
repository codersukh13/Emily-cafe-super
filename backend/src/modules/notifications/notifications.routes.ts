import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../../middleware/auth';
import { AppError } from '../../middleware/errorhandler';
import { pool } from '../../config/db';
import type { RowDataPacket } from 'mysql2/promise';
import {
  createNotification,
  getNotifications,
  markAllAsRead,
  markAsRead,
} from './notifications.service';

export const notificationsRouter = Router();

// Helper to resolve user's restaurant context
async function resolveRestaurantId(userId: string, requestedRestaurantId?: string): Promise<string> {
  if (requestedRestaurantId) return requestedRestaurantId;

  const [owned] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM restaurants WHERE owner_user_id = ? LIMIT 1',
    [userId],
  );
  if (owned.length > 0) return owned[0].id;

  const [bu] = await pool.query<RowDataPacket[]>(
    'SELECT b.restaurant_id FROM branch_users bu JOIN branches b ON b.id = bu.branch_id WHERE bu.user_id = ? LIMIT 1',
    [userId],
  );
  if (bu.length > 0) return bu[0].restaurant_id;

  // Fallback to first active restaurant
  const [anyRest] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM restaurants WHERE status = 'active' LIMIT 1",
  );
  if (anyRest.length > 0) return anyRest[0].id;

  throw new AppError(404, 'No active restaurant found');
}

// GET /api/notifications
notificationsRouter.get(
  '/',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const restaurantId = await resolveRestaurantId(user.id, req.query.restaurantId as string | undefined);
      const branchId = req.query.branchId as string | undefined;
      const unreadOnly = req.query.unreadOnly === 'true';
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 30;

      const result = await getNotifications({
        restaurantId,
        branchId,
        userId: user.id,
        unreadOnly,
        limit,
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

// PATCH /api/notifications/:id/read
notificationsRouter.patch(
  '/:id/read',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const restaurantId = await resolveRestaurantId(user.id, req.query.restaurantId as string | undefined);
      const success = await markAsRead(req.params.id, restaurantId);

      res.json({ success });
    } catch (err) {
      next(err);
    }
  },
);

// PATCH /api/notifications/read-all
notificationsRouter.patch(
  '/read-all',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const restaurantId = await resolveRestaurantId(user.id, req.query.restaurantId as string | undefined);
      const branchId = (req.query.branchId as string | undefined) || (req.body.branchId as string | undefined);

      const result = await markAllAsRead(restaurantId, branchId, user.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/notifications/test
notificationsRouter.post(
  '/test',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const restaurantId = await resolveRestaurantId(user.id, req.body.restaurantId);
      const { type = 'NEW_ORDER', title = 'Test Notification', message = 'This is a test notification', branchId } = req.body;

      const created = await createNotification({
        restaurantId,
        branchId,
        userId: user.id,
        type,
        title,
        message,
        payload: { test: true, timestamp: Date.now() },
      });

      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  },
);

