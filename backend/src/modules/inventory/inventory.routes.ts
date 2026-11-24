import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  createInventoryItemSchema,
  updateInventoryItemSchema,
  recordMovementSchema,
  createTransferSchema,
  dispatchTransferSchema,
  receiveTransferSchema,
} from './inventory.schemas';
import * as invSvc from './inventory.service';

export const inventoryRouter = Router();
inventoryRouter.use(requireAuth);

// -------------------------------------------------------------
// Inventory Items
// -------------------------------------------------------------

inventoryRouter.get(
  '/items',
  asyncHandler(async (req, res) => {
    const restaurantId = req.query.restaurantId as string;
    if (!restaurantId) return res.status(400).json({ error: 'restaurantId is required' });
    const items = await invSvc.listInventoryItems(restaurantId);
    res.json(items);
  }),
);

inventoryRouter.post(
  '/items',
  validate(createInventoryItemSchema.extend({ restaurantId: z.string().uuid() })),
  asyncHandler(async (req, res) => {
    const { restaurantId, ...data } = req.body;
    const item = await invSvc.createInventoryItem(restaurantId, data);
    res.status(201).json(item);
  }),
);

inventoryRouter.patch(
  '/items/:id',
  validate(updateInventoryItemSchema.extend({ restaurantId: z.string().uuid() })),
  asyncHandler(async (req, res) => {
    const { restaurantId, ...data } = req.body;
    const item = await invSvc.updateInventoryItem(restaurantId, req.params.id, data);
    res.json(item);
  }),
);

// -------------------------------------------------------------
// Branch Stock & Ledger Movements
// -------------------------------------------------------------

inventoryRouter.get(
  '/branches/:branchId/stock',
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const lowStock = req.query.lowStock === 'true';
    const data = await invSvc.getBranchStock(req.user!.id, req.params.branchId, { search, lowStock });
    res.json(data);
  }),
);

inventoryRouter.post(
  '/branches/:branchId/movements',
  validate(recordMovementSchema),
  asyncHandler(async (req, res) => {
    const result = await invSvc.recordBranchMovement(req.user!.id, req.params.branchId, req.body);
    res.status(201).json(result);
  }),
);

inventoryRouter.get(
  '/branches/:branchId/movements',
  asyncHandler(async (req, res) => {
    const itemId = typeof req.query.itemId === 'string' ? req.query.itemId : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const rows = await invSvc.getBranchMovements(req.user!.id, req.params.branchId, { itemId, limit });
    res.json(rows);
  }),
);

// -------------------------------------------------------------
// Stock Transfers
// -------------------------------------------------------------

inventoryRouter.get(
  '/transfers',
  asyncHandler(async (req, res) => {
    const restaurantId = req.query.restaurantId as string;
    if (!restaurantId) return res.status(400).json({ error: 'restaurantId is required' });
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const data = await invSvc.listTransfers(req.user!.id, restaurantId, { branchId, status });
    res.json(data);
  }),
);

inventoryRouter.get(
  '/transfers/:id',
  asyncHandler(async (req, res) => {
    const data = await invSvc.getTransferDetails(req.user!.id, req.params.id);
    res.json(data);
  }),
);

inventoryRouter.post(
  '/transfers',
  validate(createTransferSchema.extend({ restaurantId: z.string().uuid() })),
  asyncHandler(async (req, res) => {
    const { restaurantId, ...data } = req.body;
    const transfer = await invSvc.createTransfer(req.user!.id, restaurantId, data);
    res.status(201).json(transfer);
  }),
);

inventoryRouter.post(
  '/transfers/:id/approve',
  asyncHandler(async (req, res) => {
    const result = await invSvc.approveTransfer(req.user!.id, req.params.id);
    res.json(result);
  }),
);

inventoryRouter.post(
  '/transfers/:id/dispatch',
  validate(dispatchTransferSchema),
  asyncHandler(async (req, res) => {
    const result = await invSvc.dispatchTransfer(req.user!.id, req.params.id, req.body);
    res.json(result);
  }),
);

inventoryRouter.post(
  '/transfers/:id/receive',
  validate(receiveTransferSchema),
  asyncHandler(async (req, res) => {
    const result = await invSvc.receiveTransfer(req.user!.id, req.params.id, req.body);
    res.json(result);
  }),
);

inventoryRouter.post(
  '/transfers/:id/reject',
  asyncHandler(async (req, res) => {
    const notes = req.body?.notes as string | undefined;
    const result = await invSvc.rejectOrCancelTransfer(req.user!.id, req.params.id, 'REJECT', notes);
    res.json(result);
  }),
);

inventoryRouter.post(
  '/transfers/:id/cancel',
  asyncHandler(async (req, res) => {
    const notes = req.body?.notes as string | undefined;
    const result = await invSvc.rejectOrCancelTransfer(req.user!.id, req.params.id, 'CANCEL', notes);
    res.json(result);
  }),
);

