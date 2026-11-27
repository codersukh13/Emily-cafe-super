import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import * as svc from './coupons.service';

export const couponsRouter = Router();
couponsRouter.use(requireAuth);

const createCouponSchema = z.object({
  restaurantId: z.string().uuid(),
  code: z.string().trim().min(2).max(40),
  discountType: z.enum(['PERCENT', 'FLAT', 'BOGO']),
  value: z.number().min(0).max(999999),
  minOrderAmount: z.number().min(0).optional(),
  maxDiscount: z.number().min(0).nullable().optional(),
  validFrom: z.string().nullable().optional(),
  validUntil: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
});

const validateCouponSchema = z.object({
  branchId: z.string().uuid(),
  code: z.string().trim().min(1).max(40),
  subtotal: z.number().min(0),
});

couponsRouter.get('/', asyncHandler(async (req, res) => {
  const parsed = z.string().uuid().safeParse(req.query.restaurantId);
  if (!parsed.success) return res.status(400).json({ error: 'Valid restaurantId is required' });
  res.json(await svc.listCoupons(req.user!.id, parsed.data));
}));

couponsRouter.post('/', validate(createCouponSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await svc.createCoupon(req.user!.id, req.body));
}));

couponsRouter.post('/validate', validate(validateCouponSchema), asyncHandler(async (req, res) => {
  res.json(await svc.validateCoupon(req.user!.id, req.body));
}));

couponsRouter.get('/loyalty/:customerId', asyncHandler(async (req, res) => {
  const parsed = z.string().uuid().safeParse(req.params.customerId);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid customer ID' });
  res.json(await svc.getCustomerLoyalty(req.user!.id, parsed.data));
}));

