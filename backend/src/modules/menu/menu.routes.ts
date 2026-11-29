import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import * as svc from './menu.service';
import {
  createCategorySchema,
  updateCategorySchema,
  createMenuItemSchema,
  updateMenuItemSchema,
  itemOptionsSchema,
  branchMenuOverridesSchema,
  createComboSchema,
  updateComboSchema,
} from './menu.schemas';

export const menuRouter = Router();

const restaurantIdSchema = z.string().uuid();
const branchIdSchema = z.string().uuid();
const resourceIdSchema = z.string().uuid();

menuRouter.get('/:restaurantId', asyncHandler(async (req, res) => {
  const parsed = restaurantIdSchema.safeParse(req.params.restaurantId);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid restaurant ID' });
  }

  const branchId = typeof req.query.branchId === 'string' && branchIdSchema.safeParse(req.query.branchId).success
    ? req.query.branchId
    : undefined;

  res.json({ categories: await svc.getMenu(parsed.data, false, branchId) });
}));

menuRouter.use(requireAuth);

menuRouter.get(
  '/:restaurantId/manage',
  asyncHandler(async (req, res) => {
    const restaurant = restaurantIdSchema.safeParse(req.params.restaurantId);
    if (!restaurant.success) {
      return res.status(400).json({ error: 'Invalid restaurant ID' });
    }

    const branchId = typeof req.query.branchId === 'string' && branchIdSchema.safeParse(req.query.branchId).success
      ? req.query.branchId
      : undefined;

    res.json({
      categories: await svc.getManagementMenu(restaurant.data, req.user!.id, branchId),
    });
  }),
);

menuRouter.put(
  '/:restaurantId/branches/:branchId/overrides',
  validate(branchMenuOverridesSchema),
  asyncHandler(async (req, res) => {
    const restaurant = restaurantIdSchema.safeParse(req.params.restaurantId);
    const branch = branchIdSchema.safeParse(req.params.branchId);
    if (!restaurant.success || !branch.success) {
      return res.status(400).json({ error: 'Invalid restaurant or branch ID' });
    }

    const result = await svc.setBranchOverrides(
      restaurant.data,
      branch.data,
      req.user!.id,
      req.body.overrides,
    );
    res.json(result);
  }),
);

menuRouter.patch(
  '/:restaurantId/branches/:branchId/items/:itemId/availability',
  validate(z.object({ isAvailable: z.boolean() })),
  asyncHandler(async (req, res) => {
    const restaurant = restaurantIdSchema.safeParse(req.params.restaurantId);
    const branch = branchIdSchema.safeParse(req.params.branchId);
    const item = resourceIdSchema.safeParse(req.params.itemId);
    if (!restaurant.success || !branch.success || !item.success) {
      return res.status(400).json({ error: 'Invalid restaurant, branch, or item ID' });
    }

    res.json(
      await svc.toggleBranchItemAvailability(
        restaurant.data,
        branch.data,
        item.data,
        req.user!.id,
        req.body.isAvailable,
      ),
    );
  }),
);

menuRouter.post(
  '/:restaurantId/categories',
  validate(createCategorySchema),
  asyncHandler(async (req, res) => {
    const restaurant = restaurantIdSchema.safeParse(req.params.restaurantId);
    if (!restaurant.success) {
      return res.status(400).json({ error: 'Invalid restaurant ID' });
    }

    const category = await svc.createCategory(
      restaurant.data,
      req.user!.id,
      req.body,
    );
    res.status(201).json(category);
  }),
);

menuRouter.patch(
  '/:restaurantId/categories/:categoryId',
  validate(updateCategorySchema),
  asyncHandler(async (req, res) => {
    const restaurant = restaurantIdSchema.safeParse(req.params.restaurantId);
    const category = resourceIdSchema.safeParse(req.params.categoryId);

    if (!restaurant.success || !category.success) {
      return res.status(400).json({ error: 'Invalid restaurant or category ID' });
    }

    const result = await svc.updateCategory(
      restaurant.data,
      category.data,
      req.user!.id,
      req.body,
    );
    res.json(result);
  }),
);

menuRouter.put('/:restaurantId/items/:itemId/options', validate(itemOptionsSchema), asyncHandler(async (req, res) => {
  const restaurant = restaurantIdSchema.safeParse(req.params.restaurantId);
  const item = resourceIdSchema.safeParse(req.params.itemId);
  if (!restaurant.success || !item.success) return res.status(400).json({ error: 'Invalid restaurant or item ID' });
  res.json(await svc.saveItemOptions(restaurant.data, item.data, req.user!.id, req.body));
}));

menuRouter.post(
  '/:restaurantId/items',
  validate(createMenuItemSchema),
  asyncHandler(async (req, res) => {
    const restaurant = restaurantIdSchema.safeParse(req.params.restaurantId);
    if (!restaurant.success) {
      return res.status(400).json({ error: 'Invalid restaurant ID' });
    }

    const item = await svc.createMenuItem(
      restaurant.data,
      req.user!.id,
      req.body,
    );
    res.status(201).json(item);
  }),
);

menuRouter.patch(
  '/:restaurantId/items/:itemId',
  validate(updateMenuItemSchema),
  asyncHandler(async (req, res) => {
    const restaurant = restaurantIdSchema.safeParse(req.params.restaurantId);
    const item = resourceIdSchema.safeParse(req.params.itemId);

    if (!restaurant.success || !item.success) {
      return res.status(400).json({ error: 'Invalid restaurant or item ID' });
    }

    const result = await svc.updateMenuItem(
      restaurant.data,
      item.data,
      req.user!.id,
      req.body,
    );
    res.json(result);
  }),
);

menuRouter.get(
  '/:restaurantId/combos',
  asyncHandler(async (req, res) => {
    const restaurant = restaurantIdSchema.safeParse(req.params.restaurantId);
    if (!restaurant.success) return res.status(400).json({ error: 'Invalid restaurant ID' });
    const includeInactive = req.query.includeInactive === 'true';
    res.json({ combos: await svc.listCombos(restaurant.data, includeInactive) });
  }),
);

menuRouter.post(
  '/:restaurantId/combos',
  validate(createComboSchema),
  asyncHandler(async (req, res) => {
    const restaurant = restaurantIdSchema.safeParse(req.params.restaurantId);
    if (!restaurant.success) return res.status(400).json({ error: 'Invalid restaurant ID' });
    res.status(201).json(await svc.createCombo(restaurant.data, req.user!.id, req.body));
  }),
);

menuRouter.patch(
  '/:restaurantId/combos/:comboId',
  validate(updateComboSchema),
  asyncHandler(async (req, res) => {
    const restaurant = restaurantIdSchema.safeParse(req.params.restaurantId);
    const comboId = resourceIdSchema.safeParse(req.params.comboId);
    if (!restaurant.success || !comboId.success) return res.status(400).json({ error: 'Invalid restaurant or combo ID' });
    res.json(await svc.updateCombo(restaurant.data, comboId.data, req.user!.id, req.body));
  }),
);

menuRouter.delete(
  '/:restaurantId/combos/:comboId',
  asyncHandler(async (req, res) => {
    const restaurant = restaurantIdSchema.safeParse(req.params.restaurantId);
    const comboId = resourceIdSchema.safeParse(req.params.comboId);
    if (!restaurant.success || !comboId.success) return res.status(400).json({ error: 'Invalid restaurant or combo ID' });
    res.json(await svc.deleteCombo(restaurant.data, comboId.data, req.user!.id));
  }),
);
