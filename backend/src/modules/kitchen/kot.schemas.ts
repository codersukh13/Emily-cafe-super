import { z } from 'zod';

export const listKotsSchema = z.object({
  branchId: z.string().uuid('Invalid branch ID'),
  stationId: z.string().uuid('Invalid station ID').optional(),
});

export const createKotSchema = z.object({
  orderId: z.string().uuid('Invalid order ID'),
  instructions: z.record(z.string().uuid(), z.string().trim().max(500)).optional().default({}),
});

export const updateKotItemStatusSchema = z.object({
  status: z.enum(['Accepted', 'Preparing', 'Ready', 'Completed', 'Cancelled']),
});

export const voidKotItemSchema = z.object({
  reason: z.string().trim().min(2, 'Void reason is required').max(255),
  managerPin: z.string().trim().min(4).max(12).optional().nullable(),
});

export const createKitchenStationSchema = z.object({
  branchId: z.string().uuid('Invalid branch ID'),
  name: z.string().trim().min(1, 'Station name is required').max(80),
  code: z.string().trim().min(1, 'Station code is required').max(30),
  isActive: z.boolean().default(true),
});

export const updateKitchenStationSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  code: z.string().trim().min(1).max(30).optional(),
  isActive: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, { message: 'At least one field required' });
