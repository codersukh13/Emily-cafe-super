import { z } from 'zod';

export const createExpenseCategorySchema = z.object({
  name: z.string().trim().min(2, 'Category name must be at least 2 characters').max(80),
});

export const createExpenseSchema = z.object({
  branchId: z.string().uuid(),
  categoryId: z.string().uuid(),
  amount: z.number().positive('Amount must be greater than zero'),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  paymentMethod: z.enum(['CASH', 'CARD', 'UPI', 'BANK_TRANSFER', 'OTHER']),
  description: z.string().max(1000).optional().nullable(),
  attachmentUrl: z.string().url().max(255).optional().nullable(),
});

export const updateExpenseSchema = createExpenseSchema.partial();

