import { z } from 'zod';

export const posOrderItemSchema = z.object({
  menuItemId: z.string().uuid('Invalid menu item ID'),
  quantity: z.number().int().min(1).max(20),
  variantId: z.string().uuid().optional().nullable(),
  addonIds: z.array(z.string().uuid()).max(50).default([]),
  instructions: z.string().trim().max(255).optional().nullable(),
});

export const orderDiscountInputSchema = z.object({
  type: z.enum(['PERCENT', 'FLAT']),
  value: z.number().min(0, 'Discount value cannot be negative'),
  reason: z.string().trim().max(255).optional().nullable(),
});

const basePosOrderSchema = z.object({
  branchId: z.string().uuid('Invalid branch ID'),
  orderType: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']).default('DINE_IN'),
  tableId: z.string().uuid('Invalid table ID').optional().nullable(),
  customerId: z.string().uuid('Invalid customer ID').optional().nullable(),
  customerName: z.string().trim().max(100).optional().nullable(),
  customerPhone: z.string().trim().max(20).optional().nullable(),
  deliveryAddress: z.string().trim().max(255).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  serviceCharge: z.number().min(0).max(100000).default(0),
  discount: orderDiscountInputSchema.optional().nullable(),
  items: z.array(posOrderItemSchema).min(1, 'Add at least one item').max(40, 'An order can contain up to 40 items'),
});

export const createPosOrderSchema = basePosOrderSchema.superRefine((data, ctx) => {
  if (data.orderType === 'DINE_IN' && !data.tableId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Table ID is required for Dine-In orders',
      path: ['tableId'],
    });
  }
});

export const createPosDineInOrderSchema = basePosOrderSchema.extend({
  orderType: z.literal('DINE_IN').default('DINE_IN'),
  tableId: z.string().uuid('Invalid table ID'),
});

export const createDineInOrderSchema = z.object({
  restaurantId: z.string().uuid('Invalid restaurant ID'),
  tableId: z.string().uuid('Invalid table ID'),
  items: z.array(z.object({
    menuItemId: z.string().uuid('Invalid menu item ID'),
    quantity: z.number().int().min(1).max(20),
    instructions: z.string().trim().max(255).optional().nullable(),
  })).min(1, 'Add at least one item').max(40, 'An order can contain up to 40 items'),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum([
    'DRAFT',
    'CONFIRMED',
    'KOT_SENT',
    'PREPARING',
    'READY',
    'SERVED',
    'COMPLETED',
    'CANCELLED',
    'REFUNDED',
  ]),
});

export const appendOrderItemsSchema = z.object({
  items: z.array(posOrderItemSchema).min(1, 'Add at least one item').max(40, 'Cannot add more than 40 items at once'),
});

const paymentItemSchema = z.object({
  method: z.enum(['CASH', 'CARD', 'UPI', 'OTHER']),
  amount: z.number().positive('Payment amount must be greater than 0'),
  providerRef: z.string().trim().max(120).optional().nullable(),
  idempotencyKey: z.string().trim().max(80).optional().nullable(),
});

export const recordPaymentSchema = z.union([
  z.object({
    payments: z.array(paymentItemSchema).min(1, 'At least one payment entry is required'),
  }),
  paymentItemSchema.transform((val) => ({ payments: [val] })),
]);

export const recordRefundSchema = z.object({
  amount: z.number().positive('Refund amount must be greater than 0'),
  reason: z.string().trim().max(255).optional().nullable(),
  method: z.enum(['CASH', 'CARD', 'UPI', 'OTHER']).optional().nullable(),
});
