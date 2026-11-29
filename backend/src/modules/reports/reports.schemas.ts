import { z } from 'zod';

export const reportQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  restaurantId: z.string().uuid().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  categoryId: z.string().uuid().optional(),
  paymentMethod: z.string().optional(),
  orderType: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  sortBy: z.string().optional(),
});

export const reportExportQuerySchema = z.object({
  type: z.enum([
    'sales',
    'products',
    'categories',
    'payments',
    'taxes',
    'expenses',
    'profit-loss',
    'inventory',
    'purchases',
    'customers',
    'branches-comparison',
  ]),
  format: z.enum(['csv', 'json', 'xlsx']).default('csv'),
  branchId: z.string().uuid().optional(),
  restaurantId: z.string().uuid().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  categoryId: z.string().uuid().optional(),
  paymentMethod: z.string().optional(),
  orderType: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']).optional(),
});

export type ReportQuery = z.infer<typeof reportQuerySchema>;
export type ReportExportQuery = z.infer<typeof reportExportQuerySchema>;

