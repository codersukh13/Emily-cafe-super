import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  createPurchaseSchema,
  receivePurchaseSchema,
  recordPurchasePaymentSchema,
} from './purchases.schemas';
import * as purchaseSvc from './purchases.service';

export const purchasesRouter = Router();
purchasesRouter.use(requireAuth);

purchasesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const restaurantId = req.query.restaurantId as string;
    if (!restaurantId) return res.status(400).json({ error: 'restaurantId is required' });
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
    const supplierId = typeof req.query.supplierId === 'string' ? req.query.supplierId : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const paymentStatus = typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus : undefined;

    const purchases = await purchaseSvc.listPurchases(req.user!.id, restaurantId, {
      branchId,
      supplierId,
      status,
      paymentStatus,
    });
    res.json(purchases);
  }),
);

purchasesRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const purchase = await purchaseSvc.getPurchaseById(req.user!.id, req.params.id);
    res.json(purchase);
  }),
);

purchasesRouter.post(
  '/',
  validate(createPurchaseSchema.extend({ restaurantId: z.string().uuid() })),
  asyncHandler(async (req, res) => {
    const { restaurantId, ...data } = req.body;
    const purchase = await purchaseSvc.createPurchase(req.user!.id, restaurantId, data);
    res.status(201).json(purchase);
  }),
);

purchasesRouter.post(
  '/:id/receive',
  validate(receivePurchaseSchema),
  asyncHandler(async (req, res) => {
    const result = await purchaseSvc.receivePurchase(req.user!.id, req.params.id, req.body);
    res.json(result);
  }),
);

purchasesRouter.post(
  '/:id/payment',
  validate(recordPurchasePaymentSchema),
  asyncHandler(async (req, res) => {
    const result = await purchaseSvc.recordPurchasePayment(req.user!.id, req.params.id, req.body);
    res.json(result);
  }),
);

