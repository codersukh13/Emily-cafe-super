import { z } from 'zod';

export const createInventoryItemSchema = z.object({
  name: z.string().min(2).max(140),
  sku: z.string().max(60).optional().nullable(),
  unit: z.enum(['kg', 'g', 'l', 'ml', 'pcs']),
  reorderLevel: z.number().min(0).default(0),
  allowNegativeStock: z.boolean().default(false),
});

export const updateInventoryItemSchema = z.object({
  name: z.string().min(2).max(140).optional(),
  sku: z.string().max(60).optional().nullable(),
  unit: z.enum(['kg', 'g', 'l', 'ml', 'pcs']).optional(),
  reorderLevel: z.number().min(0).optional(),
  allowNegativeStock: z.boolean().optional(),
  status: z.enum(['active', 'archived']).optional(),
});

export const recordMovementSchema = z.object({
  inventoryItemId: z.string().uuid(),
  movementType: z.enum(['OPENING', 'ADJUSTMENT', 'WASTAGE']),
  qtyDelta: z.number(), // positive to add, negative to deduct
  unitCost: z.number().min(0).optional(),
  notes: z.string().max(255).optional(),
});

export const createTransferSchema = z.object({
  sourceBranchId: z.string().uuid(),
  destinationBranchId: z.string().uuid(),
  notes: z.string().max(255).optional().nullable(),
  items: z.array(
    z.object({
      inventoryItemId: z.string().uuid(),
      requestedQty: z.number().positive(),
    }),
  ).min(1, 'Transfer must contain at least one item'),
});

export const dispatchTransferSchema = z.object({
  items: z.array(
    z.object({
      inventoryItemId: z.string().uuid(),
      dispatchedQty: z.number().positive(),
    }),
  ).optional(),
  notes: z.string().max(255).optional(),
});

export const receiveTransferSchema = z.object({
  items: z.array(
    z.object({
      inventoryItemId: z.string().uuid(),
      receivedQty: z.number().positive(),
    }),
  ).optional(),
  notes: z.string().max(255).optional(),
});

