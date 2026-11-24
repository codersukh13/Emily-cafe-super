import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import { createExpenseCategorySchema, createExpenseSchema } from './expenses.schemas';
import * as expenseSvc from './expenses.service';

export const expensesRouter = Router();
expensesRouter.use(requireAuth);

// -------------------------------------------------------------
// Expense Categories
// -------------------------------------------------------------

expensesRouter.get(
  '/categories',
  asyncHandler(async (req, res) => {
    const restaurantId = req.query.restaurantId as string;
    if (!restaurantId) return res.status(400).json({ error: 'restaurantId is required' });

    const categories = await expenseSvc.getExpenseCategories(restaurantId);
    res.json(categories);
  }),
);

expensesRouter.post(
  '/categories',
  validate(createExpenseCategorySchema.extend({ restaurantId: z.string().uuid() })),
  asyncHandler(async (req, res) => {
    const { restaurantId, ...data } = req.body;
    const category = await expenseSvc.createExpenseCategory(req.user!.id, restaurantId, data);
    res.status(201).json(category);
  }),
);

// -------------------------------------------------------------
// Expenses CRUD
// -------------------------------------------------------------

expensesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const branchId = req.query.branchId as string;
    if (!branchId) return res.status(400).json({ error: 'branchId is required' });

    const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const expenses = await expenseSvc.listExpenses(req.user!.id, branchId, {
      categoryId,
      startDate,
      endDate,
    });
    res.json(expenses);
  }),
);

expensesRouter.post(
  '/',
  validate(createExpenseSchema),
  asyncHandler(async (req, res) => {
    const result = await expenseSvc.createExpense(req.user!.id, req.body);
    res.status(201).json(result);
  }),
);

expensesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await expenseSvc.softDeleteExpense(req.user!.id, req.params.id);
    res.json(result);
  }),
);

