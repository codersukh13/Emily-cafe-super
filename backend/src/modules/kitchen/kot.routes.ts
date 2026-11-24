import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  createKotSchema,
  listKotsSchema,
  updateKotItemStatusSchema,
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
