import crypto from 'crypto';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { recordStockMovement } from '../inventory/inventory.service';
import type { UpsertRecipeInput } from './recipes.schemas';

function roundCurrency(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function roundQty(val: number): number {
  return Math.round((val + Number.EPSILON) * 1000) / 1000;
}

// -------------------------------------------------------------
// Authorization Helper
// -------------------------------------------------------------

export async function requireRecipeManagePermission(userId: string, restaurantId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM restaurants r
      WHERE r.id = ? AND r.status = 'active'
        AND (
          r.owner_user_id = ?
          OR EXISTS (
            SELECT 1 FROM branches b
              JOIN branch_users bu ON bu.branch_id = b.id
             WHERE b.restaurant_id = r.id AND bu.user_id = ?
               AND bu.role IN ('BRANCH_MANAGER', 'INVENTORY_MANAGER')
          )
        )
      LIMIT 1`,
    [restaurantId, userId, userId],
  );

  if (!rows[0]) {
    throw new AppError(403, 'Permission denied: Recipe and inventory management access required');
  }
}

// -------------------------------------------------------------
// Recipe Queries & Calculations
// -------------------------------------------------------------

export async function listRecipes(
  restaurantId: string,
  options?: { branchId?: string; search?: string; status?: string },
) {
  // 1. Fetch all active menu items with category
  let menuSql = `
    SELECT mi.id, mi.restaurant_id AS restaurantId, mi.category_id AS categoryId,
           mi.name, mi.base_price AS basePrice, mi.food_type AS foodType,
           c.name AS categoryName
      FROM menu_items mi
      JOIN categories c ON c.id = mi.category_id AND c.status = 'active'
     WHERE mi.restaurant_id = ? AND mi.status = 'active'
  `;
  const menuParams: any[] = [restaurantId];
  if (options?.search) {
    menuSql += ' AND (mi.name LIKE ? OR c.name LIKE ?)';
    menuParams.push(`%${options.search}%`, `%${options.search}%`);
  }
  menuSql += ' ORDER BY c.sort_order ASC, mi.name ASC';

  const [menuItems] = await pool.query<RowDataPacket[]>(menuSql, menuParams);
  if (menuItems.length === 0) return [];

  const menuItemIds = menuItems.map((m) => m.id);
  const placeholders = menuItemIds.map(() => '?').join(',');

  // 2. Fetch variants for these menu items
  const [variants] = await pool.query<RowDataPacket[]>(
    `SELECT id, menu_item_id AS menuItemId, name, price_delta AS priceDelta
       FROM menu_item_variants
      WHERE menu_item_id IN (${placeholders}) AND status = 'active'
      ORDER BY sort_order ASC`,
    menuItemIds,
  );

  const variantsByMenuItem = new Map<string, Array<{ id: string; name: string; priceDelta: number }>>();
  for (const v of variants) {
    const list = variantsByMenuItem.get(v.menuItemId) ?? [];
    list.push({ id: v.id, name: v.name, priceDelta: Number(v.priceDelta) });
    variantsByMenuItem.set(v.menuItemId, list);
  }

  // 3. Fetch active recipes for these menu items
  const [recipes] = await pool.query<RowDataPacket[]>(
    `SELECT r.id, r.restaurant_id AS restaurantId, r.menu_item_id AS menuItemId,
            r.variant_id AS variantId, r.version, r.wastage_percent AS wastagePercent,
            r.status, r.created_at AS createdAt, r.updated_at AS updatedAt,
            mv.name AS variantName
       FROM recipes r
       LEFT JOIN menu_item_variants mv ON mv.id = r.variant_id
      WHERE r.restaurant_id = ? AND r.menu_item_id IN (${placeholders})
        AND (? IS NULL OR r.status = ?)`,
    [restaurantId, ...menuItemIds, options?.status ?? null, options?.status ?? null],
  );

  const recipeIds = recipes.map((r) => r.id);
  let recipeItems: RowDataPacket[] = [];
  if (recipeIds.length > 0) {
    const rPlaceholders = recipeIds.map(() => '?').join(',');
    const [rItems] = await pool.query<RowDataPacket[]>(
      `SELECT ri.id, ri.recipe_id AS recipeId, ri.inventory_item_id AS inventoryItemId,
              ri.quantity, ri.unit, ii.name AS inventoryItemName, ii.sku
         FROM recipe_items ri
         JOIN inventory_items ii ON ii.id = ri.inventory_item_id
        WHERE ri.recipe_id IN (${rPlaceholders})`,
      recipeIds,
    );
    recipeItems = rItems;
  }

  // 4. If branchId is specified, fetch branch inventory avg_unit_cost for cost calculations
  const avgCostByItem = new Map<string, number>();
  if (options?.branchId) {
    const [stockRows] = await pool.query<RowDataPacket[]>(
      `SELECT inventory_item_id AS itemId, avg_unit_cost AS avgCost
         FROM branch_inventory
        WHERE branch_id = ?`,
      [options.branchId],
    );
    for (const s of stockRows) {
      avgCostByItem.set(s.itemId, Number(s.avgCost));
    }
  }

  // Map items to recipes
  const itemsByRecipe = new Map<string, Array<{
    id: string;
    inventoryItemId: string;
    inventoryItemName: string;
    sku: string | null;
    quantity: number;
    unit: string;
    avgUnitCost: number;
    lineCost: number;
  }>>();

  for (const ri of recipeItems) {
    const list = itemsByRecipe.get(ri.recipeId) ?? [];
    const avgCost = avgCostByItem.get(ri.inventoryItemId) ?? 0;
    const qty = Number(ri.quantity);
    const lineCost = roundCurrency(qty * avgCost);
    list.push({
      id: ri.id,
      inventoryItemId: ri.inventoryItemId,
      inventoryItemName: ri.inventoryItemName,
      sku: ri.sku,
      quantity: qty,
      unit: ri.unit,
      avgUnitCost: avgCost,
      lineCost,
    });
    itemsByRecipe.set(ri.recipeId, list);
  }

  // Group recipes by menu item
  const recipesByMenuItem = new Map<string, any[]>();
  for (const r of recipes) {
    const ingredients = itemsByRecipe.get(r.id) ?? [];
    const wastagePercent = Number(r.wastagePercent);
    const rawCost = roundCurrency(ingredients.reduce((sum, item) => sum + item.lineCost, 0));
    const wastageCost = roundCurrency(rawCost * (wastagePercent / 100));
    const foodCost = roundCurrency(rawCost + wastageCost);

    const recipeData = {
      id: r.id,
      restaurantId: r.restaurantId,
      menuItemId: r.menuItemId,
      variantId: r.variantId,
      variantName: r.variantName,
      version: Number(r.version),
      wastagePercent,
      status: r.status,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      rawCost,
      wastageCost,
      foodCost,
      items: ingredients,
    };

    const list = recipesByMenuItem.get(r.menuItemId) ?? [];
    list.push(recipeData);
    recipesByMenuItem.set(r.menuItemId, list);
  }

  // Assemble response per menu item
  return menuItems.map((mi) => {
    const itemRecipes = recipesByMenuItem.get(mi.id) ?? [];
    const itemVariants = variantsByMenuItem.get(mi.id) ?? [];
    const basePrice = Number(mi.basePrice);

    // Primary recipe (base or first variant)
    const primaryRecipe = itemRecipes.find((r) => !r.variantId) ?? itemRecipes[0] ?? null;
    const foodCost = primaryRecipe ? primaryRecipe.foodCost : 0;
    const sellingPrice = basePrice;
    const grossMargin = roundCurrency(sellingPrice - foodCost);
    const grossMarginPercent = sellingPrice > 0 ? roundCurrency((grossMargin / sellingPrice) * 100) : 0;

    return {
      id: mi.id,
      restaurantId: mi.restaurantId,
      categoryId: mi.categoryId,
      categoryName: mi.categoryName,
      name: mi.name,
      basePrice,
      foodType: mi.foodType,
      hasRecipe: itemRecipes.length > 0,
      recipeCount: itemRecipes.length,
      primaryRecipe,
      recipes: itemRecipes,
      variants: itemVariants,
      estimatedFoodCost: foodCost,
      estimatedSellingPrice: sellingPrice,
      estimatedMargin: grossMargin,
      estimatedMarginPercent: grossMarginPercent,
    };
  });
}

export async function getRecipeForMenuItem(
  restaurantId: string,
  menuItemId: string,
  branchId?: string,
) {
  const items = await listRecipes(restaurantId, { branchId, status: 'active' });
  const item = items.find((i) => i.id === menuItemId);
  if (!item) throw new AppError(404, 'Menu item not found');
  return item;
}

// -------------------------------------------------------------
// Recipe CRUD Operations
// -------------------------------------------------------------

export async function upsertRecipeForMenuItem(
  userId: string,
  restaurantId: string,
  menuItemId: string,
  input: UpsertRecipeInput,
) {
  await requireRecipeManagePermission(userId, restaurantId);

  // 1. Verify menu item exists and belongs to restaurant
  const [menuRows] = await pool.query<RowDataPacket[]>(
    "SELECT id, name, base_price FROM menu_items WHERE id = ? AND restaurant_id = ? AND status = 'active'",
    [menuItemId, restaurantId],
  );
  if (!menuRows[0]) throw new AppError(404, 'Menu item not found');

  // 2. If variantId provided, verify it belongs to this menu item
  if (input.variantId) {
    const [varRows] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM menu_item_variants WHERE id = ? AND menu_item_id = ? AND status = 'active'",
      [input.variantId, menuItemId],
    );
    if (!varRows[0]) throw new AppError(400, 'Invalid variant for this menu item');
  }

  // 3. Verify all inventory items belong to this restaurant
  const itemIds = input.items.map((i) => i.inventoryItemId);
  const placeholders = itemIds.map(() => '?').join(',');
  const [invRows] = await pool.query<RowDataPacket[]>(
    `SELECT id, name FROM inventory_items WHERE id IN (${placeholders}) AND restaurant_id = ? AND status = 'active'`,
    [...itemIds, restaurantId],
  );
  if (invRows.length !== itemIds.length) {
    throw new AppError(400, 'One or more inventory raw materials are invalid or inactive');
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    // Check for existing recipe matching (restaurant, menuItemId, variantId)
    const [existingRecipes] = await connection.query<RowDataPacket[]>(
      `SELECT id, version FROM recipes
        WHERE restaurant_id = ? AND menu_item_id = ? AND (? IS NULL AND variant_id IS NULL OR variant_id = ?)
        FOR UPDATE`,
      [restaurantId, menuItemId, input.variantId ?? null, input.variantId ?? null],
    );

    let recipeId: string;
    let newVersion = 1;

    if (existingRecipes.length > 0) {
      recipeId = existingRecipes[0].id;
      newVersion = Number(existingRecipes[0].version) + 1;
      await connection.query(
        `UPDATE recipes
            SET version = ?,
                wastage_percent = ?,
                status = ?,
                updated_at = CURRENT_TIMESTAMP
          WHERE id = ?`,
        [newVersion, input.wastagePercent, input.status, recipeId],
      );

      // Remove existing items and re-insert
      await connection.query('DELETE FROM recipe_items WHERE recipe_id = ?', [recipeId]);
    } else {
      recipeId = crypto.randomUUID();
      await connection.query(
        `INSERT INTO recipes (id, restaurant_id, menu_item_id, variant_id, version, wastage_percent, status)
         VALUES (?, ?, ?, ?, 1, ?, ?)`,
        [
          recipeId,
          restaurantId,
          menuItemId,
          input.variantId ?? null,
          input.wastagePercent,
          input.status,
        ],
      );
    }

    // Insert recipe items
    for (const item of input.items) {
      await connection.query(
        `INSERT INTO recipe_items (id, recipe_id, inventory_item_id, quantity, unit)
         VALUES (?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), recipeId, item.inventoryItemId, item.quantity, item.unit],
      );
    }

    await connection.commit();

    return {
      id: recipeId,
      restaurantId,
      menuItemId,
      variantId: input.variantId ?? null,
      version: newVersion,
      wastagePercent: input.wastagePercent,
      status: input.status,
      items: input.items,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function deleteRecipe(userId: string, restaurantId: string, recipeId: string) {
  await requireRecipeManagePermission(userId, restaurantId);

  const [recipes] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM recipes WHERE id = ? AND restaurant_id = ?',
    [recipeId, restaurantId],
  );
  if (!recipes[0]) throw new AppError(404, 'Recipe not found');

  await pool.query('DELETE FROM recipes WHERE id = ?', [recipeId]);
  return { success: true, id: recipeId };
}

// -------------------------------------------------------------
// Automatic Stock Deduction Engine
// -------------------------------------------------------------

export async function deductInventoryForOrder(
  connection: PoolConnection,
  orderId: string,
  userId?: string | null,
) {
  // 1. Fetch order details with row lock
  const [orderRows] = await connection.query<RowDataPacket[]>(
    `SELECT o.id, o.restaurant_id, o.branch_id, o.order_number, o.status, o.created_by_id
       FROM orders o
      WHERE o.id = ?
      FOR UPDATE`,
    [orderId],
  );
  const order = orderRows[0];
  if (!order) return;

  // 2. Idempotency Check: if SALE_DEDUCTION already exists for this order, do not deduct again
  const [existingDeductions] = await connection.query<RowDataPacket[]>(
    `SELECT 1 FROM inventory_transactions
      WHERE reference_type = 'ORDER'
        AND reference_id = ?
        AND movement_type = 'SALE_DEDUCTION'
      LIMIT 1
      FOR UPDATE`,
    [orderId],
  );
  if (existingDeductions.length > 0) {
    return;
  }

  // 3. Fetch order items and their variant customizations
  const [orderItems] = await connection.query<RowDataPacket[]>(
    `SELECT oi.id, oi.menu_item_id, oi.quantity,
            (SELECT oic.variant_id
               FROM order_item_customizations oic
              WHERE oic.order_item_id = oi.id AND oic.customization_type = 'variant'
              LIMIT 1) AS variant_id
       FROM order_items oi
      WHERE oi.order_id = ?`,
    [orderId],
  );

  if (orderItems.length === 0) return;

  // 4. Aggregate required raw materials across all items in this order
  // Key: inventory_item_id -> total deduction quantity
  const deductionsByItem = new Map<string, number>();

  for (const item of orderItems) {
    const orderItemQty = Number(item.quantity);
    if (orderItemQty <= 0) continue;

    // Look for variant-specific recipe first, then fall back to base recipe (variant_id IS NULL)
    let recipeRows: RowDataPacket[] = [];
    if (item.variant_id) {
      const [vRows] = await connection.query<RowDataPacket[]>(
        `SELECT id, wastage_percent
           FROM recipes
          WHERE restaurant_id = ? AND menu_item_id = ? AND variant_id = ? AND status = 'active'
          LIMIT 1`,
        [order.restaurant_id, item.menu_item_id, item.variant_id],
      );
      recipeRows = vRows;
    }

    if (recipeRows.length === 0) {
      const [bRows] = await connection.query<RowDataPacket[]>(
        `SELECT id, wastage_percent
           FROM recipes
          WHERE restaurant_id = ? AND menu_item_id = ? AND variant_id IS NULL AND status = 'active'
          LIMIT 1`,
        [order.restaurant_id, item.menu_item_id],
      );
      recipeRows = bRows;
    }

    if (recipeRows.length === 0) {
      // Menu item has no configured active recipe; skip
      continue;
    }

    const recipe = recipeRows[0];
    const wastageMultiplier = 1 + (Number(recipe.wastage_percent) / 100);

    const [recipeItems] = await connection.query<RowDataPacket[]>(
      `SELECT inventory_item_id, quantity
         FROM recipe_items
        WHERE recipe_id = ?`,
      [recipe.id],
    );

    for (const rItem of recipeItems) {
      const ingredientQty = Number(rItem.quantity);
      const totalIngredientDeduction = roundQty(orderItemQty * ingredientQty * wastageMultiplier);

      const currentTotal = deductionsByItem.get(rItem.inventory_item_id) ?? 0;
      deductionsByItem.set(rItem.inventory_item_id, roundQty(currentTotal + totalIngredientDeduction));
    }
  }

  // 5. Execute stock deduction for each aggregate ingredient
  const actorId = userId ?? order.created_by_id ?? null;
  for (const [inventoryItemId, totalDeductQty] of deductionsByItem.entries()) {
    if (totalDeductQty <= 0) continue;

    await recordStockMovement(connection, {
      restaurantId: order.restaurant_id,
      branchId: order.branch_id,
      inventoryItemId,
      movementType: 'SALE_DEDUCTION',
      qtyDelta: -totalDeductQty,
      referenceType: 'ORDER',
      referenceId: orderId,
      notes: `Sale deduction for Order ${order.order_number}`,
      createdById: actorId,
    });
  }
}

export async function reverseInventoryForOrder(
  connection: PoolConnection,
  orderId: string,
  userId?: string | null,
) {
  // 1. Fetch order details with row lock
  const [orderRows] = await connection.query<RowDataPacket[]>(
    `SELECT o.id, o.restaurant_id, o.branch_id, o.order_number
       FROM orders o
      WHERE o.id = ?
      FOR UPDATE`,
    [orderId],
  );
  const order = orderRows[0];
  if (!order) return;

  // 2. Fetch past sale deductions for this order
  const [deductions] = await connection.query<RowDataPacket[]>(
    `SELECT inventory_item_id, ABS(qty_delta) AS qty, unit_cost
       FROM inventory_transactions
      WHERE reference_type = 'ORDER'
        AND reference_id = ?
        AND movement_type = 'SALE_DEDUCTION'
      FOR UPDATE`,
    [orderId],
  );
  if (deductions.length === 0) {
    return;
  }

  // 3. Idempotency Check: if ORDER_CANCEL adjustment already exists, do not reverse again
  const [existingReversals] = await connection.query<RowDataPacket[]>(
    `SELECT 1 FROM inventory_transactions
      WHERE reference_type = 'ORDER_CANCEL'
        AND reference_id = ?
        AND movement_type = 'ADJUSTMENT'
      LIMIT 1
      FOR UPDATE`,
    [orderId],
  );
  if (existingReversals.length > 0) {
    return;
  }

  // 4. Reverse each deduction by adding back the stock as ADJUSTMENT
  for (const d of deductions) {
    const qtyToAdd = roundQty(Number(d.qty));
    if (qtyToAdd <= 0) continue;

    await recordStockMovement(connection, {
      restaurantId: order.restaurant_id,
      branchId: order.branch_id,
      inventoryItemId: d.inventory_item_id,
      movementType: 'ADJUSTMENT',
      qtyDelta: qtyToAdd,
      unitCost: d.unit_cost ? Number(d.unit_cost) : undefined,
      referenceType: 'ORDER_CANCEL',
      referenceId: orderId,
      notes: `Reversal of sale deduction for cancelled Order ${order.order_number}`,
      createdById: userId ?? null,
    });
  }
}
