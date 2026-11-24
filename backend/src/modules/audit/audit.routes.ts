import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../../middleware/auth';
import { getAuditLogs } from './audit.service';
import { AppError } from '../../middleware/errorhandler';
import { pool } from '../../config/db';
import type { RowDataPacket } from 'mysql2/promise';

export const auditRouter = Router();

// GET /api/audit-logs
auditRouter.get(
  '/',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const restaurantId = req.query.restaurantId as string | undefined;
      const branchId = req.query.branchId as string | undefined;
      const moduleFilter = req.query.module as string | undefined;
      const actionFilter = req.query.action as string | undefined;
      const search = req.query.search as string | undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
      const offset = req.query.offset ? parseInt(req.query.offset as string, 10) : 0;

      // Access control:
      // SUPER_ADMIN has access to everything
      // OWNER has access to their restaurants
      // BRANCH_MANAGER has access to their assigned branch
      let targetRestaurantId = restaurantId;

      if (user.role !== 'SUPER_ADMIN') {
        if (!targetRestaurantId) {
          // Find restaurants owned by user or where user is branch manager
          const [owned] = await pool.query<RowDataPacket[]>(
            'SELECT id FROM restaurants WHERE owner_user_id = ? LIMIT 1',
            [user.id],
          );
          if (owned.length > 0) {
            targetRestaurantId = owned[0].id;
          } else {
            const [branchUser] = await pool.query<RowDataPacket[]>(
              'SELECT b.restaurant_id, bu.branch_id FROM branch_users bu JOIN branches b ON b.id = bu.branch_id WHERE bu.user_id = ? LIMIT 1',
              [user.id],
            );
            if (branchUser.length > 0) {
              targetRestaurantId = branchUser[0].restaurant_id;
            } else {
              throw new AppError(403, 'No restaurant access found');
            }
          }
        }
      }

      const result = await getAuditLogs({
        restaurantId: targetRestaurantId,
        branchId,
        module: moduleFilter,
        action: actionFilter,
        search,
        limit,
        offset,
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

