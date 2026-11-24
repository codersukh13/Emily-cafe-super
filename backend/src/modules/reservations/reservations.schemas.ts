import { z } from 'zod';

export const reservationStatusEnum = z.enum([
  'PENDING',
  'CONFIRMED',
  'SEATED',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
]);

export const createReservationSchema = z.object({
  branchId: z.string().uuid('Invalid branch ID'),
  customerId: z.string().uuid().optional().nullable(),
  customerName: z.string().trim().min(1, 'Customer name is required').max(120),
  mobile: z.string().trim().min(7, 'Mobile number must be at least 7 digits').max(20),
  tableId: z.string().uuid().optional().nullable(),
  reservationAt: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: 'Invalid reservation datetime',
  }),
  guests: z.coerce.number().int().min(1, 'Guests must be at least 1').max(100),
  specialRequest: z.string().trim().max(1000).optional().nullable(),
  status: reservationStatusEnum.default('CONFIRMED'),
});

export const updateReservationSchema = z.object({
  tableId: z.string().uuid().optional().nullable(),
  customerName: z.string().trim().min(1).max(120).optional(),
  mobile: z.string().trim().min(7).max(20).optional(),
  reservationAt: z.string().refine((val) => !isNaN(Date.parse(val)), {
    message: 'Invalid reservation datetime',
  }).optional(),
  guests: z.coerce.number().int().min(1).max(100).optional(),
  specialRequest: z.string().trim().max(1000).optional().nullable(),
  status: reservationStatusEnum.optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'At least one field must be provided for update',
});

export const listReservationsQuerySchema = z.object({
  branchId: z.string().uuid('branchId query parameter is required'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional(),
  status: reservationStatusEnum.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

