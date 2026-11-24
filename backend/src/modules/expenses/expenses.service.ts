import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { requireBranchPermission } from '../organization/branch-access';
import { logAudit } from '../audit/audit.service';
import type { z } from 'zod';
import type { createExpenseCategorySchema, createExpenseSchema } from './expenses.schemas';

function roundCurrency(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

const DEFAULT_EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Salary',
  'Maintenance',
  'Marketing',
  'Transportation',
  'Raw Material',
  'Miscellaneous',
];

// -------------------------------------------------------------
// Expense Categories
// -------------------------------------------------------------

export async function getExpenseCategories(restaurantId: string) {
  // Check if categories already exist
  const [existing] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM expense_categories WHERE restaurant_id = ? AND is_active = TRUE ORDER BY name ASC',
    [restaurantId],
  );

  if (existing.length > 0) {
    return existing.map((r) => ({
      id: r.id,
      restaurantId: r.restaurant_id,
      name: r.name,
      isActive: Boolean(r.is_active),
      createdAt: r.created_at,
    }));
  }

  // Auto-seed default expense categories
  for (const catName of DEFAULT_EXPENSE_CATEGORIES) {
    const id = crypto.randomUUID();
    await pool.query(
      `INSERT INTO expense_categories (id, restaurant_id, name, is_active)
       VALUES (?, ?, ?, TRUE)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [id, restaurantId, catName],
    );
  }

  const [seeded] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM expense_categories WHERE restaurant_id = ? AND is_active = TRUE ORDER BY name ASC',
    [restaurantId],
  );

  return seeded.map((r) => ({
    id: r.id,
    restaurantId: r.restaurant_id,
    name: r.name,
    isActive: Boolean(r.is_active),
    createdAt: r.created_at,
  }));
}

export async function createExpenseCategory(
  userId: string,
  restaurantId: string,
  input: z.infer<typeof createExpenseCategorySchema>,
) {
  // Verify user has owner access or permission
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM restaurants r
      WHERE r.id = ? AND r.status = 'active'
        AND (
          r.owner_user_id = ?
          OR EXISTS (
            SELECT 1 FROM branches b
              JOIN branch_users bu ON bu.branch_id = b.id
             WHERE b.restaurant_id = r.id AND bu.user_id = ?
               AND bu.role IN ('BRANCH_MANAGER', 'ACCOUNTANT')
          )
        )
      LIMIT 1`,
    [restaurantId, userId, userId],
  );
  if (!rows[0]) throw new AppError(403, 'Permission denied: Cannot manage expense categories');

  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO expense_categories (id, restaurant_id, name, is_active)
     VALUES (?, ?, ?, TRUE)`,
    [id, restaurantId, input.name.trim()],
  );

  return { id, restaurantId, name: input.name.trim(), isActive: true };
}

// -------------------------------------------------------------
// Expenses CRUD & Financial Reports
// -------------------------------------------------------------

export async function listExpenses(
  userId: string,
  branchId: string,
  options?: {
    categoryId?: string;
    startDate?: string;
    endDate?: string;
    limit?: number;
    offset?: number;
  },
) {
  await requireBranchPermission(userId, branchId, 'expenses.view');

  let sql = `
    SELECT
      e.id,
      e.restaurant_id AS restaurantId,
      e.branch_id AS branchId,
      e.category_id AS categoryId,
      e.amount,
      e.expense_date AS expenseDate,
      e.payment_method AS paymentMethod,
      e.description,
      e.attachment_url AS attachmentUrl,
      e.status,
      e.created_at AS createdAt,
      ec.name AS categoryName,
      u.name AS createdByName
    FROM expenses e
    JOIN expense_categories ec ON ec.id = e.category_id
    LEFT JOIN users u ON u.id = e.created_by_id
    WHERE e.branch_id = ? AND e.status = 'active'
  `;
  const params: any[] = [branchId];

  if (options?.categoryId) {
    sql += ' AND e.category_id = ?';
    params.push(options.categoryId);
  }
  if (options?.startDate) {
    sql += ' AND e.expense_date >= ?';
    params.push(options.startDate);
  }
  if (options?.endDate) {
    sql += ' AND e.expense_date <= ?';
    params.push(options.endDate);
  }

  sql += ' ORDER BY e.expense_date DESC, e.created_at DESC';

  const [rows] = await pool.query<RowDataPacket[]>(sql, params);

  // Compute summary metrics
  let totalAmount = 0;
  const categoryTotals = new Map<string, { categoryId: string; categoryName: string; amount: number; count: number }>();

  const items = rows.map((r) => {
    const amount = Number(r.amount);
    totalAmount += amount;

    const existingCat = categoryTotals.get(r.categoryId) ?? {
      categoryId: r.categoryId,
      categoryName: r.categoryName,
      amount: 0,
      count: 0,
    };
    existingCat.amount = roundCurrency(existingCat.amount + amount);
    existingCat.count += 1;
    categoryTotals.set(r.categoryId, existingCat);

    return {
      id: r.id,
      restaurantId: r.restaurantId,
      branchId: r.branchId,
      categoryId: r.categoryId,
      categoryName: r.categoryName,
      amount,
      expenseDate: r.expenseDate instanceof Date ? r.expenseDate.toISOString().split('T')[0] : r.expenseDate,
      paymentMethod: r.paymentMethod,
      description: r.description,
      attachmentUrl: r.attachmentUrl,
      status: r.status,
      createdByName: r.createdByName || 'System',
      createdAt: r.createdAt,
    };
  });

  return {
    branchId,
    totalAmount: roundCurrency(totalAmount),
    count: items.length,
    categoryBreakdown: Array.from(categoryTotals.values()),
    items,
  };
}

export async function createExpense(
  userId: string,
  input: z.infer<typeof createExpenseSchema>,
) {
  const access = await requireBranchPermission(userId, input.branchId, 'expenses.manage');

  // Verify category exists and belongs to this restaurant
  const [catRows] = await pool.query<RowDataPacket[]>(
    'SELECT id, name FROM expense_categories WHERE id = ? AND restaurant_id = ? AND is_active = TRUE',
    [input.categoryId, access.restaurantId],
  );
  if (!catRows[0]) throw new AppError(400, 'Invalid expense category');

  const id = crypto.randomUUID();
  const amount = roundCurrency(input.amount);

  await pool.query(
    `INSERT INTO expenses (
       id, restaurant_id, branch_id, category_id, amount, expense_date,
       payment_method, description, attachment_url, status, created_by_id
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
    [
      id,
      access.restaurantId,
      input.branchId,
      input.categoryId,
      amount,
      input.expenseDate,
      input.paymentMethod,
      input.description || null,
      input.attachmentUrl || null,
      userId,
    ],
  );

  return {
    id,
    restaurantId: access.restaurantId,
    branchId: input.branchId,
    categoryId: input.categoryId,
    categoryName: catRows[0].name,
    amount,
    expenseDate: input.expenseDate,
    paymentMethod: input.paymentMethod,
    description: input.description || null,
    attachmentUrl: input.attachmentUrl || null,
    status: 'active',
  };
}

export async function softDeleteExpense(userId: string, expenseId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, branch_id, amount, description FROM expenses WHERE id = ? AND status = 'active'",
    [expenseId],
  );
  const expense = rows[0];
  if (!expense) throw new AppError(404, 'Expense not found or already deleted');

  await requireBranchPermission(userId, expense.branch_id, 'expenses.manage');

  // Soft delete: never hard delete financial records
  await pool.query("UPDATE expenses SET status = 'deleted' WHERE id = ?", [expenseId]);

  await logAudit({
    actorUserId: userId,
    branchId: expense.branch_id,
    module: 'EXPENSES',
    action: 'DELETE_EXPENSE',
    recordId: expenseId,
    oldValue: { amount: expense.amount, description: expense.description, status: 'active' },
    newValue: { status: 'deleted' },
  });

  return { success: true, id: expenseId, message: 'Expense soft-deleted successfully' };
}
