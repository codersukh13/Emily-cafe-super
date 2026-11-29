import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { subscribeBranchEvents } from '../../utils/realtime';
import { requireBranchPermission } from '../organization/branch-access';
import {
  createKotSchema,
  listKotsSchema,
  updateKotItemStatusSchema,
  voidKotItemSchema,
  createKitchenStationSchema,
  updateKitchenStationSchema,
} from './kot.schemas';
import * as svc from './kot.service';

export const kotRouter = Router();
kotRouter.use(requireAuth);

// Station Endpoints (defined before :itemId / wildcard routes)
kotRouter.get(
  '/stations',
  asyncHandler(async (req, res) => {
    const parsed = listKotsSchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid branch ID' });
    res.json(await svc.listKitchenStations(req.user!.id, parsed.data.branchId));
  }),
);

kotRouter.post(
  '/stations',
  validate(createKitchenStationSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json(await svc.createKitchenStation(req.user!.id, req.body));
  }),
);

kotRouter.patch(
  '/stations/:stationId',
  validate(updateKitchenStationSchema),
  asyncHandler(async (req, res) => {
    const parsedId = z.string().uuid().safeParse(req.params.stationId);
    if (!parsedId.success) return res.status(400).json({ error: 'Invalid station ID' });
    res.json(await svc.updateKitchenStation(req.user!.id, parsedId.data, req.body));
  }),
);

kotRouter.delete(
  '/stations/:stationId',
  asyncHandler(async (req, res) => {
    const parsedId = z.string().uuid().safeParse(req.params.stationId);
    if (!parsedId.success) return res.status(400).json({ error: 'Invalid station ID' });
    res.json(await svc.deleteKitchenStation(req.user!.id, parsedId.data));
  }),
);

// KOT Endpoints
kotRouter.get(
  '/stream',
  asyncHandler(async (req, res) => {
    const parsed = listKotsSchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid branch ID' });

    const branchId = parsed.data.branchId;
    try {
      await requireBranchPermission(req.user!.id, branchId, 'kots.view');
    } catch {
      await requireBranchPermission(req.user!.id, branchId, 'orders.view');
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(`event: connected\ndata: ${JSON.stringify({ branchId })}\n\n`);

    const unsubscribe = subscribeBranchEvents(branchId, (payload) => {
      res.write(`event: ${payload.event}\ndata: ${JSON.stringify(payload)}\n\n`);
    });

    const heartbeat = setInterval(() => {
      res.write(`: ping ${Date.now()}\n\n`);
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  }),
);

kotRouter.get(
  '/void-logs',
  asyncHandler(async (req, res) => {
    const parsed = listKotsSchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid branch ID' });
    res.json(await svc.listVoidLogs(req.user!.id, parsed.data.branchId));
  }),
);

kotRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = listKotsSchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid branch ID' });
    res.json(await svc.listKots(req.user!.id, parsed.data.branchId, parsed.data.stationId));
  }),
);

kotRouter.post(
  '/orders/:orderId',
  asyncHandler(async (req, res) => {
    const parsedOrderId = z.string().uuid().safeParse(req.params.orderId);
    const parsedBody = createKotSchema.safeParse({ ...req.body, orderId: req.params.orderId });
    if (!parsedOrderId.success || !parsedBody.success) {
      return res.status(400).json({
        error: parsedBody.success ? 'Invalid order ID' : parsedBody.error.issues[0]?.message ?? 'Invalid KOT request',
      });
    }
    const result = await svc.createKot(req.user!.id, parsedOrderId.data, parsedBody.data.instructions);
    res.status(201).json(result);
  }),
);

kotRouter.patch(
  '/:kotId/accept',
  asyncHandler(async (req, res) => {
    const parsedId = z.string().uuid().safeParse(req.params.kotId);
    if (!parsedId.success) {
      return res.status(400).json({ error: 'Invalid KOT ID' });
    }
    res.json(await svc.acceptAndClearKot(req.user!.id, parsedId.data));
  }),
);

kotRouter.post(
  '/items/:itemId/void',
  validate(voidKotItemSchema),
  asyncHandler(async (req, res) => {
    const parsedId = z.string().uuid().safeParse(req.params.itemId);
    if (!parsedId.success) return res.status(400).json({ error: 'Invalid KOT item ID' });
    res.json(await svc.voidKotItem(req.user!.id, parsedId.data, req.body.reason, req.body.managerPin));
  }),
);

kotRouter.patch(
  '/items/:itemId/status',
  asyncHandler(async (req, res) => {
    const parsedId = z.string().uuid().safeParse(req.params.itemId);
    const parsedBody = updateKotItemStatusSchema.safeParse(req.body);
    if (!parsedId.success || !parsedBody.success) {
      return res.status(400).json({
        error: parsedBody.success ? 'Invalid KOT item ID' : parsedBody.error.issues[0]?.message ?? 'Invalid status',
      });
    }
    res.json(await svc.updateKotItemStatus(req.user!.id, parsedId.data, parsedBody.data.status));
  }),
);
