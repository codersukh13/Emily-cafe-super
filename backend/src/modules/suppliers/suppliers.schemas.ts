import { z } from 'zod';

export const createSupplierSchema = z.object({
  name: z.string().min(2).max(120),
  companyName: z.string().max(160).optional().nullable(),
  mobile: z.string().max(20).optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal('')),
  address: z.string().max(255).optional().nullable(),
  gstNumber: z.string().max(30).optional().nullable(),
  paymentTerms: z.string().max(100).optional().nullable(),
  openingBalance: z.number().default(0),
});

export const updateSupplierSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  companyName: z.string().max(160).optional().nullable(),
  mobile: z.string().max(20).optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal('')),
  address: z.string().max(255).optional().nullable(),
  gstNumber: z.string().max(30).optional().nullable(),
  paymentTerms: z.string().max(100).optional().nullable(),
  openingBalance: z.number().optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

