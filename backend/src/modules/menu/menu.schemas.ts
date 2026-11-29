import { z } from 'zod';

const scheduleFields = {
  availableFrom: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Time must be HH:MM').nullable().optional(),
  availableTo: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Time must be HH:MM').nullable().optional(),
  availableDays: z.string().trim().max(40).nullable().optional(),
};

export const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(100),
  sortOrder: z.number().int().min(0).optional(),
  kitchenStationId: z.string().uuid().nullable().optional(),
  ...scheduleFields,
});

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  sortOrder: z.number().int().min(0).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  kitchenStationId: z.string().uuid().nullable().optional(),
  ...scheduleFields,
}).refine((value) => Object.keys(value).length > 0, {
  message: 'At least one field must be provided',
});

export const createMenuItemSchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().trim().min(1).max(180),
  description: z.string().trim().max(5000).nullable().optional(),
  basePrice: z.number().finite().min(0).max(9999999999.99),
  taxRate: z.number().finite().min(0).max(100).optional(),
  sku: z.string().trim().max(60).nullable().optional(),
  shortCode: z.string().trim().max(20).nullable().optional(),
  imageUrl: z.string().trim().max(2000).nullable().optional(),
  costPrice: z.number().finite().min(0).max(9999999999.99).nullable().optional(),
  foodType: z.string().trim().max(20).nullable().optional(),
  prepTimeMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  kitchenStationId: z.string().uuid().nullable().optional(),
  ...scheduleFields,
});

export const updateMenuItemSchema = z.object({
  categoryId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(180).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  basePrice: z.number().finite().min(0).max(9999999999.99).optional(),
  taxRate: z.number().finite().min(0).max(100).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  sku: z.string().trim().max(60).nullable().optional(),
  shortCode: z.string().trim().max(20).nullable().optional(),
  imageUrl: z.string().trim().max(2000).nullable().optional(),
  costPrice: z.number().finite().min(0).max(9999999999.99).nullable().optional(),
  foodType: z.string().trim().max(20).nullable().optional(),
  prepTimeMinutes: z.number().int().min(0).max(1440).nullable().optional(),
  kitchenStationId: z.string().uuid().nullable().optional(),
  ...scheduleFields,
}).refine((value) => Object.keys(value).length > 0, {
  message: 'At least one field must be provided',
});

export const createComboSchema = z.object({
  name: z.string().trim().min(1).max(180),
  description: z.string().trim().max(2000).nullable().optional(),
  comboPrice: z.number().finite().min(0).max(9999999999.99),
  taxRate: z.number().finite().min(0).max(100).default(5),
  items: z.array(z.object({
    menuItemId: z.string().uuid(),
    quantity: z.number().int().min(1).max(20).default(1),
  })).min(1, 'Combo must include at least 1 menu item').max(20),
});

export const updateComboSchema = createComboSchema.partial().extend({
  status: z.enum(['active', 'inactive']).optional(),
});

export const itemOptionsSchema = z.object({
  variants: z.array(z.object({ id: z.string().uuid().optional(), name: z.string().trim().min(1).max(120), priceDelta: z.number().finite().min(-999999).max(999999), status: z.enum(['active', 'inactive']).default('active'), sortOrder: z.number().int().min(0).default(0) })).max(50),
  addonGroups: z.array(z.object({ id: z.string().uuid().optional(), name: z.string().trim().min(1).max(120), minSelections: z.number().int().min(0).max(50), maxSelections: z.number().int().min(0).max(50), status: z.enum(['active', 'inactive']).default('active'), sortOrder: z.number().int().min(0).default(0), addons: z.array(z.object({ id: z.string().uuid().optional(), name: z.string().trim().min(1).max(120), priceDelta: z.number().finite().min(0).max(999999), status: z.enum(['active', 'inactive']).default('active'), sortOrder: z.number().int().min(0).default(0) })).max(50) }).refine((g) => g.minSelections <= g.maxSelections && g.maxSelections <= g.addons.length, { message: 'Selection limits must fit the available add-ons' })).max(30),
});

export const branchMenuOverrideItemSchema = z.object({
  menuItemId: z.string().uuid(),
  priceOverride: z.number().finite().min(0).max(9999999999.99).nullable().optional(),
  isAvailable: z.boolean().default(true),
});

export const branchMenuOverridesSchema = z.object({
  overrides: z.array(branchMenuOverrideItemSchema),
});
