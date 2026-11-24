import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import * as svc from './customers.service';
import {
  createCustomerSchema,
  updateCustomerSchema,
  listCustomersQuerySchema,
} from './customers.schemas';

export const customersRouter = Router();

const customerIdSchema = z.string().uuid();

customersRouter.use(requireAuth);

customersRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = listCustomersQuerySchema.parse(req.query);
    const result = await svc.listCustomers(req.user!.id, query);
    res.json(result);
  }),
);

customersRouter.post(
  '/',
  validate(createCustomerSchema),
  asyncHandler(async (req, res) => {
    const customer = await svc.createCustomer(req.user!.id, req.body);
    res.status(201).json(customer);
  }),
);

customersRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const parsed = customerIdSchema.safeParse(req.params.id);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid customer ID' });
    }
    const customer = await svc.getCustomerById(req.user!.id, parsed.data);
    res.json(customer);
  }),
);

customersRouter.patch(
  '/:id',
  validate(updateCustomerSchema),
  asyncHandler(async (req, res) => {
    const parsed = customerIdSchema.safeParse(req.params.id);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid customer ID' });
    }
    const customer = await svc.updateCustomer(req.user!.id, parsed.data, req.body);
    res.json(customer);
  }),
);

customersRouter.get(
  '/:id/history',
  asyncHandler(async (req, res) => {
    const parsed = customerIdSchema.safeParse(req.params.id);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid customer ID' });
    }
    const history = await svc.getCustomerHistory(req.user!.id, parsed.data);
    res.json(history);
  }),
);

