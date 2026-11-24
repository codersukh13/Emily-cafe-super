import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { upsertRecipeSchema } from './recipes.schemas';
import * as recipeSvc from './recipes.service';

export const recipesRouter = Router();
recipesRouter.use(requireAuth);

recipesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const restaurantId = req.query.restaurantId as string;
    if (!restaurantId) {
      return res.status(400).json({ error: 'restaurantId is required' });
    }
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    const items = await recipeSvc.listRecipes(restaurantId, { branchId, search, status: 'active' });
    res.json(items);
  }),
);

recipesRouter.get(
  '/menu-item/:menuItemId',
  asyncHandler(async (req, res) => {
    const restaurantId = req.query.restaurantId as string;
    if (!restaurantId) {
      return res.status(400).json({ error: 'restaurantId is required' });
    }
    const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;

    const item = await recipeSvc.getRecipeForMenuItem(restaurantId, req.params.menuItemId, branchId);
    res.json(item);
  }),
);

recipesRouter.put(
  '/menu-item/:menuItemId',
  validate(upsertRecipeSchema.extend({ restaurantId: z.string().uuid() })),
  asyncHandler(async (req, res) => {
    const { restaurantId, ...data } = req.body;
    const result = await recipeSvc.upsertRecipeForMenuItem(
      req.user!.id,
      restaurantId,
      req.params.menuItemId,
      data,
    );
    res.json(result);
  }),
);

recipesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const restaurantId = req.query.restaurantId as string;
    if (!restaurantId) {
      return res.status(400).json({ error: 'restaurantId is required' });
    }
    const result = await recipeSvc.deleteRecipe(req.user!.id, restaurantId, req.params.id);
    res.json(result);
  }),
);
