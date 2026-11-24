import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import * as svc from './reservations.service';
import {
  createReservationSchema,
  updateReservationSchema,
  listReservationsQuerySchema,
} from './reservations.schemas';

export const reservationsRouter = Router();

const reservationIdSchema = z.string().uuid();

reservationsRouter.use(requireAuth);

reservationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = listReservationsQuerySchema.parse(req.query);
    const result = await svc.listReservations(req.user!.id, query);
    res.json(result);
  }),
);

reservationsRouter.post(
  '/',
  validate(createReservationSchema),
  asyncHandler(async (req, res) => {
    const reservation = await svc.createReservation(req.user!.id, req.body);
    res.status(201).json(reservation);
  }),
);

reservationsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const parsed = reservationIdSchema.safeParse(req.params.id);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid reservation ID' });
    }
    const reservation = await svc.getReservationById(req.user!.id, parsed.data);
    res.json(reservation);
  }),
);

reservationsRouter.patch(
  '/:id',
  validate(updateReservationSchema),
  asyncHandler(async (req, res) => {
    const parsed = reservationIdSchema.safeParse(req.params.id);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid reservation ID' });
    }
    const reservation = await svc.updateReservation(req.user!.id, parsed.data, req.body);
    res.json(reservation);
  }),
);

