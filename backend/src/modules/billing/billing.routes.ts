import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { recordPaymentSchema, recordRefundSchema } from '../orders/orders.schemas';
import * as billingSvc from './billing.service';

export const billingRouter = Router();
billingRouter.use(requireAuth);

billingRouter.post(
  '/orders/:orderId/payments',
  validate(recordPaymentSchema),
  asyncHandler(async (req, res) => {
    const orderId = z.string().uuid().safeParse(req.params.orderId);
    if (!orderId.success) return res.status(400).json({ error: 'Invalid order ID' });

    const result = await billingSvc.recordOrderPayments(req.user!.id, orderId.data, req.body.payments);
    res.status(201).json(result);
  }),
);

billingRouter.post(
  '/orders/:orderId/refund',
  validate(recordRefundSchema),
  asyncHandler(async (req, res) => {
    const orderId = z.string().uuid().safeParse(req.params.orderId);
    if (!orderId.success) return res.status(400).json({ error: 'Invalid order ID' });

    const result = await billingSvc.refundOrderPayment(req.user!.id, orderId.data, req.body);
    res.status(200).json(result);
  }),
);

billingRouter.get(
  '/orders/:orderId/invoice',
  asyncHandler(async (req, res) => {
    const orderId = z.string().uuid().safeParse(req.params.orderId);
    if (!orderId.success) return res.status(400).json({ error: 'Invalid order ID' });

    const invoice = await billingSvc.getOrderInvoice(req.user!.id, orderId.data);
    res.json(invoice);
  }),
);

