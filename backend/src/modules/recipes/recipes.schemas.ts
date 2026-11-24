import { z } from 'zod';

export const recipeItemInputSchema = z.object({
  inventoryItemId: z.string().uuid(),
  quantity: z.number().positive('Quantity must be greater than zero'),
  unit: z.string().min(1).max(24),
});

export const upsertRecipeSchema = z.object({
  variantId: z.string().uuid().nullable().optional(),
  wastagePercent: z.number().min(0).max(100).default(0),
  status: z.enum(['active', 'inactive']).default('active'),
  items: z.array(recipeItemInputSchema).min(1, 'At least one ingredient is required in a recipe'),
});

export type UpsertRecipeInput = z.infer<typeof upsertRecipeSchema>;

