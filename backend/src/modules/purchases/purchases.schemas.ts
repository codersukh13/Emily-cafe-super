import { z } from 'zod';

export const createPurchaseSchema = z.object({
  branchId: z.string().uuid(),
  supplierId: z.string().uuid(),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format must be YYYY-MM-DD').default(() => new Date().toISOString().slice(0, 10)),
  expectedDeliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  notes: z.string().max(255).optional().nullable(),
  items: z.array(
    z.object({
      inventoryItemId: z.string().uuid(),
      orderedQty: z.number().positive('Ordered quantity must be greater than 0'),
      unitCost: z.number().min(0, 'Unit cost cannot be negative'),
      taxRate: z.number().min(0).max(100).default(0),
    }),
  ).min(1, 'Purchase order must have at least one item'),
});

export const receivePurchaseSchema = z.object({
  notes: z.string().max(255).optional().nullable(),
  items: z.array(
    z.object({
      purchaseItemId: z.string().uuid(),
      receivedQty: z.number().positive('Received quantity must be positive'),
      unitCost: z.number().min(0).optional(),
    }),
  ).min(1, 'Must specify at least one received item'),
});

export const recordPurchasePaymentSchema = z.object({
  amount: z.number().positive('Payment amount must be greater than 0'),
  notes: z.string().max(255).optional().nullable(),
});

