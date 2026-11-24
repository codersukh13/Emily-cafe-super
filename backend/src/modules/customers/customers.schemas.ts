import { z } from 'zod';

export const createCustomerSchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(1, 'Name is required').max(120),
  mobile: z.string().trim().min(7, 'Mobile must be at least 7 digits').max(20),
  email: z.string().trim().email('Invalid email address').max(191).optional().nullable(),
  address: z.string().trim().max(1000).optional().nullable(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'DOB must be YYYY-MM-DD').optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const updateCustomerSchema = z.object({
  branchId: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(1).max(120).optional(),
  mobile: z.string().trim().min(7).max(20).optional(),
  email: z.string().trim().email('Invalid email address').max(191).optional().nullable(),
  address: z.string().trim().max(1000).optional().nullable(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'DOB must be YYYY-MM-DD').optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'At least one field must be provided for update',
});

export const listCustomersQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  search: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

