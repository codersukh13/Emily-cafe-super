import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  appendOrderItemsSchema,
  createDineInOrderSchema,
  createPosDineInOrderSchema,
  createPosOrderSchema,
  mergeOrdersSchema,
  recordPaymentSchema,
  recordRefundSchema,
  splitOrderSchema,
  transferTableSchema,
  updateOrderStatusSchema,
} from './orders.schemas';
import * as svc from './orders.service';
import * as billingSvc from '../billing/billing.service';
import { rateLimit } from 'express-rate-limit';

export const ordersRouter = Router();

const dineInOrderLimiter = rateLimit({ windowMs: 60_000, max: 20, standardHeaders: true, legacyHeaders: false });

ordersRouter.post(
  '/dine-in',
  dineInOrderLimiter,
  validate(createDineInOrderSchema),
  asyncHandler(async (req, res) => {
    const order = await svc.createDineInOrder(req.body);
    res.status(201).json(order);
  }),
);

ordersRouter.get(
  '/tokens/:branchId',
  asyncHandler(async (req, res) => {
    const branchId = z.string().uuid().safeParse(req.params.branchId);
    if (!branchId.success) return res.status(400).json({ error: 'Invalid branch ID' });
    res.json(await svc.getLiveTokens(branchId.data));
  }),
);

ordersRouter.use(requireAuth);

ordersRouter.post(
  '/pos/dine-in',
  validate(createPosDineInOrderSchema),
  asyncHandler(async (req, res) => {
    const order = await svc.createPosDineInOrder(req.user!.id, req.body);
    res.status(201).json(order);
  }),
);

ordersRouter.post(
  '/pos',
  validate(createPosOrderSchema),
  asyncHandler(async (req, res) => {
    const order = await svc.createPosOrder(req.user!.id, req.body);
    res.status(201).json(order);
  }),
);

ordersRouter.get('/open', asyncHandler(async (req, res) => {
  const rawBranchId = req.query.branchId;
  const parsed = z.string().uuid().safeParse(rawBranchId);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Valid branch ID is required' });
  }
  res.json(await svc.getOpenDineInOrders(req.user!.id, parsed.data));
}));

ordersRouter.post(
  '/:orderId/items',
  validate(appendOrderItemsSchema),
  asyncHandler(async (req, res) => {
    const orderId = z.string().uuid().safeParse(req.params.orderId);
    if (!orderId.success) return res.status(400).json({ error: 'Invalid order ID' });

    res.status(200).json(await svc.appendOrderItems(req.user!.id, orderId.data, req.body.items));
  }),
);

ordersRouter.get('/recent', asyncHandler(async (req, res) => {
  const rawBranchId = req.query.branchId;
  const branchId = typeof rawBranchId === 'string' ? rawBranchId : undefined;
  if (rawBranchId !== undefined && branchId === undefined) {
    return res.status(400).json({ error: 'Invalid branch ID' });
  }

  const parsed = z.string().uuid().optional().safeParse(branchId);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid branch ID' });
  }

  res.json(await svc.getRecentOrders(req.user!.id, parsed.data));
}));

ordersRouter.get('/history', asyncHandler(async (req, res) => {
  const querySchema = z.object({
    branchId: z.string().uuid().optional(),
    status: z.enum(['PENDING', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED']).optional(),
    orderType: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']).optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    offset: z.coerce.number().int().min(0).default(0),
  });
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid order history filters' });

  res.json(await svc.getOrderHistory(req.user!.id, parsed.data));
}));

ordersRouter.post(
  '/merge',
  validate(mergeOrdersSchema),
  asyncHandler(async (req, res) => {
    res.json(await svc.mergeOrders(req.user!.id, req.body.sourceOrderId, req.body.targetOrderId));
  }),
);

ordersRouter.post(
  '/:orderId/transfer-table',
  validate(transferTableSchema),
  asyncHandler(async (req, res) => {
    const orderId = z.string().uuid().safeParse(req.params.orderId);
    if (!orderId.success) return res.status(400).json({ error: 'Invalid order ID' });
    res.json(await svc.transferOrderTable(req.user!.id, orderId.data, req.body.targetTableId));
  }),
);

ordersRouter.post(
  '/:orderId/split',
  validate(splitOrderSchema),
  asyncHandler(async (req, res) => {
    const orderId = z.string().uuid().safeParse(req.params.orderId);
    if (!orderId.success) return res.status(400).json({ error: 'Invalid order ID' });
    res.status(201).json(await svc.splitOrder(req.user!.id, orderId.data, req.body));
  }),
);

ordersRouter.patch(
  '/:orderId/status',
  validate(updateOrderStatusSchema),
  asyncHandler(async (req, res) => {
    const orderId = z.string().uuid().safeParse(req.params.orderId);
    if (!orderId.success) return res.status(400).json({ error: 'Invalid order ID' });

    res.json(await svc.updateOrderStatus(req.user!.id, orderId.data, req.body.status));
  }),
);

// Billing Endpoints
ordersRouter.post(
  '/:orderId/payments',
  validate(recordPaymentSchema),
  asyncHandler(async (req, res) => {
    const orderId = z.string().uuid().safeParse(req.params.orderId);
    if (!orderId.success) return res.status(400).json({ error: 'Invalid order ID' });

    const result = await billingSvc.recordOrderPayments(
      req.user!.id,
      orderId.data,
      req.body.payments ?? [],
      req.body.redeemPoints ?? 0,
    );
    res.status(201).json(result);
  }),
);

ordersRouter.post(
  '/:orderId/refund',
  validate(recordRefundSchema),
  asyncHandler(async (req, res) => {
    const orderId = z.string().uuid().safeParse(req.params.orderId);
    if (!orderId.success) return res.status(400).json({ error: 'Invalid order ID' });

    const result = await billingSvc.refundOrderPayment(req.user!.id, orderId.data, req.body);
    res.status(200).json(result);
  }),
);

ordersRouter.get(
  '/:orderId/invoice',
  asyncHandler(async (req, res) => {
    const orderId = z.string().uuid().safeParse(req.params.orderId);
    if (!orderId.success) return res.status(400).json({ error: 'Invalid order ID' });

    const invoice = await billingSvc.getOrderInvoice(req.user!.id, orderId.data);
    res.json(invoice);
  }),
);
