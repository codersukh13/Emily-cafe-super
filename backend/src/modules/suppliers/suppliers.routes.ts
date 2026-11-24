import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { createSupplierSchema, updateSupplierSchema } from './suppliers.schemas';
import * as supplierSvc from './suppliers.service';

export const suppliersRouter = Router();
suppliersRouter.use(requireAuth);

suppliersRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const restaurantId = req.query.restaurantId as string;
    if (!restaurantId) return res.status(400).json({ error: 'restaurantId is required' });
    const suppliers = await supplierSvc.listSuppliers(restaurantId);
    res.json(suppliers);
  }),
);

suppliersRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const restaurantId = req.query.restaurantId as string;
    if (!restaurantId) return res.status(400).json({ error: 'restaurantId is required' });
    const supplier = await supplierSvc.getSupplierById(restaurantId, req.params.id);
    res.json(supplier);
  }),
);

suppliersRouter.post(
  '/',
  validate(createSupplierSchema.extend({ restaurantId: z.string().uuid() })),
  asyncHandler(async (req, res) => {
    const { restaurantId, ...data } = req.body;
    const supplier = await supplierSvc.createSupplier(restaurantId, data);
    res.status(201).json(supplier);
  }),
);

suppliersRouter.patch(
  '/:id',
  validate(updateSupplierSchema.extend({ restaurantId: z.string().uuid() })),
  asyncHandler(async (req, res) => {
    const { restaurantId, ...data } = req.body;
    const supplier = await supplierSvc.updateSupplier(restaurantId, req.params.id, data);
    res.json(supplier);
  }),
);

suppliersRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const restaurantId = req.query.restaurantId as string;
    if (!restaurantId) return res.status(400).json({ error: 'restaurantId is required' });
    const result = await supplierSvc.deleteSupplier(restaurantId, req.params.id);
    res.json(result);
  }),
);

