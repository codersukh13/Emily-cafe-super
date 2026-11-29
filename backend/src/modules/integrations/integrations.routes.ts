import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../../middleware/auth';
import { AppError } from '../../middleware/errorhandler';
import {
  getBranchIntegrations,
  getIntegrationLogs,
  getPlatformMenuOverrides,
  getSettlements,
  processWebhookOrder,
  recordSettlement,
  retryIntegrationLog,
  savePlatformConfig,
  savePlatformMenuOverrides,
  syncBranchMenu,
} from './integrations.service';
import { requireBranchPermission } from '../organization/branch-access';

export const integrationsRouter = Router();

// ============================================================
// Public Webhook Ingestion Endpoint (Idempotent)
// ============================================================
integrationsRouter.post(
  '/:platform/webhook/:branchId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const platformRaw = req.params.platform.toUpperCase();
      if (platformRaw !== 'ZOMATO' && platformRaw !== 'SWIGGY') {
        throw new AppError(400, 'Invalid platform for webhook. Supported: zomato, swiggy');
      }

      const branchId = req.params.branchId;
      const result = await processWebhookOrder(platformRaw as 'ZOMATO' | 'SWIGGY', branchId, req.body);

      // Return 200 OK for both initial and idempotent repeat webhook calls
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================
// Protected Management Endpoints
// ============================================================

// GET /api/integrations/branch/:branchId
integrationsRouter.get(
  '/branch/:branchId',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const branchId = req.params.branchId;
      await requireBranchPermission(req.user!.id, branchId, 'integrations.view');

      const integrations = await getBranchIntegrations(branchId);
      res.json({ integrations });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/integrations/branch/:branchId/config
integrationsRouter.post(
  '/branch/:branchId/config',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const branchId = req.params.branchId;
      const access = await requireBranchPermission(req.user!.id, branchId, 'integrations.manage');

      const { platform, outletId, credentials, syncSettings } = req.body;
      if (!platform || !outletId || !credentials) {
        throw new AppError(400, 'platform, outletId, and credentials are required');
      }

      const platformUpper = platform.toUpperCase();
      if (platformUpper !== 'ZOMATO' && platformUpper !== 'SWIGGY') {
        throw new AppError(400, 'Platform must be ZOMATO or SWIGGY');
      }

      const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || null;

      const configured = await savePlatformConfig({
        restaurantId: access.restaurantId,
        branchId,
        platform: platformUpper as 'ZOMATO' | 'SWIGGY',
        outletId,
        credentials,
        syncSettings,
        userId: req.user!.id,
        ipAddress: clientIp || undefined,
      });

      res.json({ success: true, integration: configured });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/integrations/branch/:branchId/sync-menu
integrationsRouter.post(
  '/branch/:branchId/sync-menu',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const branchId = req.params.branchId;
      await requireBranchPermission(req.user!.id, branchId, 'integrations.manage');

      const { platform } = req.body;
      const platformUpper = (platform || 'ZOMATO').toUpperCase();
      if (platformUpper !== 'ZOMATO' && platformUpper !== 'SWIGGY') {
        throw new AppError(400, 'Platform must be ZOMATO or SWIGGY');
      }

      const result = await syncBranchMenu(platformUpper as 'ZOMATO' | 'SWIGGY', branchId);
      res.json({ success: true, result });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/integrations/branch/:branchId/logs
integrationsRouter.get(
  '/branch/:branchId/logs',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const branchId = req.params.branchId;
      await requireBranchPermission(req.user!.id, branchId, 'integrations.view');

      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
      const logs = await getIntegrationLogs(branchId, limit);
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  },
);

integrationsRouter.post(
  '/branch/:branchId/logs/:logId/retry',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const branchId = req.params.branchId;
      await requireBranchPermission(req.user!.id, branchId, 'integrations.manage');
      const result = await retryIntegrationLog(branchId, req.params.logId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

integrationsRouter.get(
  '/branch/:branchId/menu-overrides',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const branchId = req.params.branchId;
      await requireBranchPermission(req.user!.id, branchId, 'integrations.view');
      const items = await getPlatformMenuOverrides(branchId);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  },
);

integrationsRouter.put(
  '/branch/:branchId/menu-overrides',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const branchId = req.params.branchId;
      await requireBranchPermission(req.user!.id, branchId, 'integrations.manage');
      const overrides = Array.isArray(req.body?.overrides) ? req.body.overrides : [];
      const items = await savePlatformMenuOverrides(branchId, overrides);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/integrations/branch/:branchId/settlements
integrationsRouter.get(
  '/branch/:branchId/settlements',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const branchId = req.params.branchId;
      await requireBranchPermission(req.user!.id, branchId, 'integrations.view');

      const settlements = await getSettlements(branchId);
      res.json({ settlements });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/integrations/branch/:branchId/settlements
integrationsRouter.post(
  '/branch/:branchId/settlements',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const branchId = req.params.branchId;
      await requireBranchPermission(req.user!.id, branchId, 'integrations.manage');

      const { platform, periodStart, periodEnd, grossAmount, discounts, platformFees, otherCharges, status } = req.body;
      if (!platform || !periodStart || !periodEnd || grossAmount === undefined) {
        throw new AppError(400, 'platform, periodStart, periodEnd, and grossAmount are required');
      }

      const settlement = await recordSettlement({
        branchId,
        platform: platform.toUpperCase(),
        periodStart,
        periodEnd,
        grossAmount: Number(grossAmount),
        discounts: Number(discounts || 0),
        platformFees: Number(platformFees || 0),
        otherCharges: Number(otherCharges || 0),
        status,
      });

      res.status(201).json({ success: true, settlement });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/integrations/branch/:branchId/simulate
// Convenience route to simulate a new order from Zomato / Swiggy
integrationsRouter.post(
  '/branch/:branchId/simulate',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const branchId = req.params.branchId;
      await requireBranchPermission(req.user!.id, branchId, 'integrations.manage');

      const platform = (req.body.platform || 'ZOMATO').toUpperCase() as 'ZOMATO' | 'SWIGGY';
      const mockOrder = {
        order_id: req.body.orderId || `${platform.slice(0, 3)}-${Date.now()}`,
        customer: {
          name: req.body.customerName || `${platform === 'ZOMATO' ? 'Rohan' : 'Priya'} Sharma`,
          phone: req.body.customerPhone || '9876543210',
          address: 'Flat 402, Green Valley Apartments',
        },
        items: req.body.items || [
          { name: 'Cold Brew Coffee', quantity: 2, price: 180 },
          { name: 'Butter Croissant', quantity: 1, price: 120 },
        ],
        packaging_charge: 25,
        delivery_charge: 0,
        taxes: 24,
        discount: 30,
        grand_total: 499,
      };

      const result = await processWebhookOrder(platform, branchId, mockOrder);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },
);
