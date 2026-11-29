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
  managerPin: z.string().trim().min(4).max(20).optional().nullable(),
  items: z.array(posOrderItemSchema).max(40, 'An order can contain up to 40 items').default([]),
  combos: z.array(z.object({
    comboId: z.string().uuid('Invalid combo ID'),
    quantity: z.number().int().min(1).max(20).default(1),
  })).max(20).optional().default([]),
});

export const createPosOrderSchema = basePosOrderSchema.superRefine((data, ctx) => {
  if (data.items.length === 0 && (data.combos?.length ?? 0) === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Add at least one item or combo',
      path: ['items'],
    });
  }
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
    payments: z.array(paymentItemSchema).default([]),
    redeemPoints: z.number().int().min(0).default(0).optional(),
  }).refine((v) => v.payments.length > 0 || (v.redeemPoints ?? 0) > 0, {
    message: 'At least one payment entry or loyalty redemption is required',
  }),
  paymentItemSchema.transform((val) => ({ payments: [val], redeemPoints: 0 })),
]);

export const recordRefundSchema = z.object({
  amount: z.number().positive('Refund amount must be greater than 0'),
  reason: z.string().trim().max(255).optional().nullable(),
  method: z.enum(['CASH', 'CARD', 'UPI', 'OTHER']).optional().nullable(),
  managerPin: z.string().trim().min(4).max(12).optional().nullable(),
});

export const transferTableSchema = z.object({
  targetTableId: z.string().uuid('Invalid target table ID'),
});

export const mergeOrdersSchema = z.object({
  sourceOrderId: z.string().uuid('Invalid source order ID'),
  targetOrderId: z.string().uuid('Invalid target order ID'),
}).refine((v) => v.sourceOrderId !== v.targetOrderId, {
  message: 'Source and target orders must be different',
});

export const splitOrderSchema = z.object({
  mode: z.enum(['ITEMS', 'EQUAL']).default('ITEMS'),
  itemIds: z.array(z.string().uuid()).optional(),
  equalParts: z.number().int().min(2).max(10).optional(),
});
