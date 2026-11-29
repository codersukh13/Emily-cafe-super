import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import * as svc from './shifts.service';

export const shiftsRouter = Router();
shiftsRouter.use(requireAuth);

const openShiftSchema = z.object({
  branchId: z.string().uuid(),
  openingCash: z.number().min(0).max(99999999),
  notes: z.string().trim().max(500).nullable().optional(),
});

const closeShiftSchema = z.object({
  actualCash: z.number().min(0).max(99999999),
  notes: z.string().trim().max(500).nullable().optional(),
});

shiftsRouter.get('/current', asyncHandler(async (req, res) => {
  const parsed = z.string().uuid().safeParse(req.query.branchId);
  if (!parsed.success) return res.status(400).json({ error: 'Valid branchId is required' });
  res.json(await svc.getCurrentShift(req.user!.id, parsed.data));
}));

shiftsRouter.get('/z-report', asyncHandler(async (req, res) => {
  const branchId = z.string().uuid().safeParse(req.query.branchId);
  if (!branchId.success) return res.status(400).json({ error: 'Valid branchId is required' });
  const dateStr = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
    ? req.query.date
    : undefined;
  res.json(await svc.getZReport(req.user!.id, branchId.data, dateStr));
}));

shiftsRouter.post('/open', validate(openShiftSchema), asyncHandler(async (req, res) => {
  res.status(201).json(await svc.openShift(req.user!.id, req.body));
}));

shiftsRouter.post('/:id/close', validate(closeShiftSchema), asyncHandler(async (req, res) => {
  const parsed = z.string().uuid().safeParse(req.params.id);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid shift ID' });
  res.json(await svc.closeShift(req.user!.id, parsed.data, req.body));
}));

