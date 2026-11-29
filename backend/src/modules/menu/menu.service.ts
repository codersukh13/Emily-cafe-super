import crypto from 'crypto';
import { AppError } from '../../middleware/errorhandler';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { requireBranchPermission } from '../organization/branch-access';
import { logAudit } from '../audit/audit.service';
import { emitBranchEvent } from '../../utils/realtime';

interface MenuRow extends RowDataPacket {
  id: string | null;
  category_id: string;
  category_name: string;
  category_sort_order: number;
  category_station_id: string | null;
  category_station_name: string | null;
  name: string | null;
  description: string | null;
  base_price: string | number | null;
  tax_rate: string | number | null;
  item_status: 'active' | 'inactive' | null;
  sku: string | null;
  short_code: string | null;
  image_url: string | null;
  cost_price: string | number | null;
  food_type: string | null;
  prep_time_minutes: number | null;
  item_station_id: string | null;
  item_station_name: string | null;
  price_override: string | number | null;
  branch_is_available: number | null;
  cat_available_from: string | null;
  cat_available_to: string | null;
  cat_available_days: string | null;
  item_available_from: string | null;
  item_available_to: string | null;
  item_available_days: string | null;
}

const DAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

function isWithinSchedule(
  availableFrom?: string | null,
  availableTo?: string | null,
  availableDays?: string | null,
): boolean {
  const now = new Date();
  if (availableDays && availableDays.trim()) {
    const today = DAY_CODES[now.getDay()];
    const allowed = availableDays
      .toUpperCase()
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean);
    if (allowed.length > 0 && !allowed.includes(today)) {
      return false;
    }
  }

  if (availableFrom && availableTo) {
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const current = `${hh}:${mm}:${ss}`;
    const from = availableFrom.length === 5 ? `${availableFrom}:00` : availableFrom;
    const to = availableTo.length === 5 ? `${availableTo}:59` : availableTo;
    if (from <= to) {
      if (current < from || current > to) return false;
    } else {
      // Overnight schedule (e.g. 22:00 to 02:00)
      if (current < from && current > to) return false;
    }
  }
  return true;
}

export async function getMenu(restaurantId: string, includeInactive = false, branchId?: string) {
  const [rows] = await pool.query<MenuRow[]>(
    `SELECT c.id AS category_id,
            c.name AS category_name,
            c.sort_order AS category_sort_order,
            c.kitchen_station_id AS category_station_id,
            ks_cat.name AS category_station_name,
            c.available_from AS cat_available_from,
            c.available_to AS cat_available_to,
            c.available_days AS cat_available_days,
            mi.id,
            mi.name,
            mi.description,
            mi.base_price,
            mi.tax_rate,
            mi.status AS item_status,
            mi.sku,
            mi.short_code,
            mi.image_url,
            mi.cost_price,
            mi.food_type,
            mi.prep_time_minutes,
            mi.kitchen_station_id AS item_station_id,
            ks_mi.name AS item_station_name,
            mi.available_from AS item_available_from,
            mi.available_to AS item_available_to,
            mi.available_days AS item_available_days,
            bmi.price_override,
            bmi.is_available AS branch_is_available
       FROM categories c
       JOIN restaurants r ON r.id = c.restaurant_id
       LEFT JOIN kitchen_stations ks_cat ON ks_cat.id = c.kitchen_station_id
       LEFT JOIN menu_items mi
         ON mi.category_id = c.id
        AND mi.restaurant_id = c.restaurant_id
        AND (? = 1 OR mi.status = 'active')
       LEFT JOIN kitchen_stations ks_mi ON ks_mi.id = mi.kitchen_station_id
       LEFT JOIN branch_menu_items bmi
         ON bmi.menu_item_id = mi.id
        AND bmi.branch_id = ?
      WHERE c.restaurant_id = ?
        AND c.status = 'active'
        AND r.status = 'active'
      ORDER BY c.sort_order ASC, c.name ASC, mi.name ASC`,
    [includeInactive ? 1 : 0, branchId || null, restaurantId],
  );

  const categories = new Map<string, {
    id: string;
    name: string;
    sortOrder: number;
    kitchenStationId: string | null;
    kitchenStationName: string | null;
    availableFrom: string | null;
    availableTo: string | null;
    availableDays: string | null;
    items: Array<{
      id: string;
      name: string;
      description: string | null;
      price: number;
      basePrice: number;
      priceOverride: number | null;
      taxRate: number;
      status: 'active' | 'inactive';
      isAvailable: boolean;
      sku: string | null;
      shortCode: string | null;
      imageUrl: string | null;
      costPrice: number | null;
      foodType: string | null;
      prepTimeMinutes: number | null;
      kitchenStationId: string | null;
      kitchenStationName: string | null;
      availableFrom: string | null;
      availableTo: string | null;
      availableDays: string | null;
    }>;
  }>();

  for (const row of rows) {
    if (!includeInactive && !isWithinSchedule(row.cat_available_from, row.cat_available_to, row.cat_available_days)) {
      continue;
    }

    let category = categories.get(row.category_id);

    if (!category) {
      category = {
        id: row.category_id,
        name: row.category_name,
        sortOrder: row.category_sort_order,
        kitchenStationId: row.category_station_id,
        kitchenStationName: row.category_station_name,
        availableFrom: row.cat_available_from ? String(row.cat_available_from).slice(0, 5) : null,
        availableTo: row.cat_available_to ? String(row.cat_available_to).slice(0, 5) : null,
        availableDays: row.cat_available_days ?? null,
        items: [],
      };
      categories.set(row.category_id, category);
    }

    if (row.id !== null) {
      if (!includeInactive && !isWithinSchedule(row.item_available_from, row.item_available_to, row.item_available_days)) {
        continue;
      }

      const basePrice = Number(row.base_price);
      const priceOverride = row.price_override !== null && row.price_override !== undefined ? Number(row.price_override) : null;
      const isAvailable = row.branch_is_available !== null && row.branch_is_available !== undefined ? Boolean(row.branch_is_available) : true;

      category.items.push({
        id: row.id,
        name: row.name!,
        description: row.description,
        price: priceOverride !== null ? priceOverride : basePrice,
        basePrice,
        priceOverride,
        taxRate: Number(row.tax_rate),
        status: row.item_status!,
        isAvailable,
        sku: row.sku,
        shortCode: row.short_code,
        imageUrl: row.image_url,
        costPrice: row.cost_price !== null && row.cost_price !== undefined ? Number(row.cost_price) : null,
        foodType: row.food_type,
        prepTimeMinutes: row.prep_time_minutes !== null && row.prep_time_minutes !== undefined ? Number(row.prep_time_minutes) : null,
        kitchenStationId: row.item_station_id || row.category_station_id || null,
        kitchenStationName: row.item_station_name || row.category_station_name || null,
        availableFrom: row.item_available_from ? String(row.item_available_from).slice(0, 5) : null,
        availableTo: row.item_available_to ? String(row.item_available_to).slice(0, 5) : null,
        availableDays: row.item_available_days ?? null,
      });
    }
  }

  const result = [...categories.values()];
  const ids = result.flatMap((category) => category.items.map((item) => item.id));
  if (!ids.length) return result;
  const marks = ids.map(() => '?').join(',');
  const activeClause = includeInactive ? '' : " AND status = 'active'";
  const [variants] = await pool.query<RowDataPacket[]>(`SELECT id, menu_item_id AS itemId, name, price_delta AS priceDelta, status, sort_order AS sortOrder FROM menu_item_variants WHERE menu_item_id IN (${marks})${activeClause} ORDER BY sort_order, name`, ids);
  const [groups] = await pool.query<RowDataPacket[]>(`SELECT id, menu_item_id AS itemId, name, min_selections AS minSelections, max_selections AS maxSelections, status, sort_order AS sortOrder FROM menu_item_addon_groups WHERE menu_item_id IN (${marks})${activeClause} ORDER BY sort_order, name`, ids);
  const groupIds = groups.map((g) => String(g.id));
  const [addons] = groupIds.length ? await pool.query<RowDataPacket[]>(`SELECT id, group_id AS groupId, name, price_delta AS priceDelta, status, sort_order AS sortOrder FROM menu_item_addons WHERE group_id IN (${groupIds.map(() => '?').join(',')})${activeClause} ORDER BY sort_order, name`, groupIds) : [[] as RowDataPacket[], []];
  const addonMap = new Map<string, RowDataPacket[]>();
  for (const addon of addons) addonMap.set(String(addon.groupId), [...(addonMap.get(String(addon.groupId)) ?? []), addon]);
  const groupMap = new Map<string, RowDataPacket[]>();
  for (const group of groups) groupMap.set(String(group.itemId), [...(groupMap.get(String(group.itemId)) ?? []), { ...group, addons: addonMap.get(String(group.id)) ?? [] }]);
  const variantMap = new Map<string, RowDataPacket[]>();
  for (const variant of variants) variantMap.set(String(variant.itemId), [...(variantMap.get(String(variant.itemId)) ?? []), variant]);
  for (const category of result) for (const item of category.items) Object.assign(item, { variants: variantMap.get(item.id) ?? [], addonGroups: groupMap.get(item.id) ?? [] });
  return result;
}

export async function saveItemOptions(restaurantId: string, itemId: string, userId: string, input: {
  variants: Array<{ id?: string; name: string; priceDelta: number; status: 'active' | 'inactive'; sortOrder: number }>;
  addonGroups: Array<{ id?: string; name: string; minSelections: number; maxSelections: number; status: 'active' | 'inactive'; sortOrder: number; addons: Array<{ id?: string; name: string; priceDelta: number; status: 'active' | 'inactive'; sortOrder: number }> }>;
}) {
  await assertRestaurantOwnership(restaurantId, userId);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [found] = await connection.query<RowDataPacket[]>('SELECT id, base_price AS basePrice FROM menu_items WHERE id = ? AND restaurant_id = ? FOR UPDATE', [itemId, restaurantId]);
    if (!found.length) throw new AppError(404, 'Menu item not found');
    const checkPrice = (delta: number) => { if (Math.round(Number(found[0].basePrice) * 100) + Math.round(delta * 100) < 0) throw new AppError(400, 'Variant price cannot be below zero'); };
    const keepVariants: string[] = [];
    for (const v of input.variants) {
      checkPrice(v.priceDelta); const id = v.id ?? crypto.randomUUID(); keepVariants.push(id);
      await connection.query(`INSERT INTO menu_item_variants (id, menu_item_id, name, price_delta, status, sort_order) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE name=VALUES(name), price_delta=VALUES(price_delta), status=VALUES(status), sort_order=VALUES(sort_order)`, [id,itemId,v.name,v.priceDelta,v.status,v.sortOrder]);
    }
    if (keepVariants.length) await connection.query(`UPDATE menu_item_variants SET status='inactive' WHERE menu_item_id=? AND id NOT IN (${keepVariants.map(()=>'?').join(',')})`, [itemId,...keepVariants]);
    else await connection.query("UPDATE menu_item_variants SET status='inactive' WHERE menu_item_id=?", [itemId]);
    const keepGroups: string[] = [];
    for (const g of input.addonGroups) {
      const groupId = g.id ?? crypto.randomUUID(); keepGroups.push(groupId);
      await connection.query(`INSERT INTO menu_item_addon_groups (id, menu_item_id, name, min_selections, max_selections, status, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE name=VALUES(name), min_selections=VALUES(min_selections), max_selections=VALUES(max_selections), status=VALUES(status), sort_order=VALUES(sort_order)`, [groupId,itemId,g.name,g.minSelections,g.maxSelections,g.status,g.sortOrder]);
      const keepAddons: string[] = [];
      for (const a of g.addons) { const addonId=a.id??crypto.randomUUID(); keepAddons.push(addonId); await connection.query(`INSERT INTO menu_item_addons (id, group_id, name, price_delta, status, sort_order) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE name=VALUES(name), price_delta=VALUES(price_delta), status=VALUES(status), sort_order=VALUES(sort_order)`, [addonId,groupId,a.name,a.priceDelta,a.status,a.sortOrder]); }
      if (keepAddons.length) await connection.query(`UPDATE menu_item_addons SET status='inactive' WHERE group_id=? AND id NOT IN (${keepAddons.map(()=>'?').join(',')})`, [groupId,...keepAddons]); else await connection.query("UPDATE menu_item_addons SET status='inactive' WHERE group_id=?", [groupId]);
    }
    if (keepGroups.length) await connection.query(`UPDATE menu_item_addon_groups SET status='inactive' WHERE menu_item_id=? AND id NOT IN (${keepGroups.map(()=>'?').join(',')})`, [itemId,...keepGroups]); else await connection.query("UPDATE menu_item_addon_groups SET status='inactive' WHERE menu_item_id=?", [itemId]);
    await connection.commit();
    return { itemId, ...await getMenu(restaurantId, true).then((cats) => ({ item: cats.flatMap((c) => c.items).find((i) => i.id === itemId) })) };
  } catch (error) { await connection.rollback(); throw error; } finally { connection.release(); }
}

export async function setBranchOverrides(
  restaurantId: string,
  branchId: string,
  userId: string,
  overrides: Array<{
    menuItemId: string;
    priceOverride?: number | null;
    isAvailable: boolean;
  }>,
) {
  // Verify access
  await requireBranchPermission(userId, branchId, 'tables.manage');

  const [branchRows] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM branches WHERE id = ? AND restaurant_id = ? AND status = 'active'",
    [branchId, restaurantId],
  );
  if (!branchRows.length) throw new AppError(404, 'Branch not found');

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    for (const ov of overrides) {
      await connection.query(
        `INSERT INTO branch_menu_items (branch_id, menu_item_id, price_override, is_available)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           price_override = VALUES(price_override),
           is_available = VALUES(is_available),
           updated_at = CURRENT_TIMESTAMP`,
        [branchId, ov.menuItemId, ov.priceOverride !== undefined ? ov.priceOverride : null, ov.isAvailable ? 1 : 0],
      );
    }

    await connection.commit();
    emitBranchEvent(branchId, 'menu.stock_changed', { overrides });
    return { success: true, count: overrides.length };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function toggleBranchItemAvailability(
  restaurantId: string,
  branchId: string,
  itemId: string,
  userId: string,
  isAvailable: boolean,
) {
  await requireBranchPermission(userId, branchId, 'kots.manage');

  const [branchRows] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM branches WHERE id = ? AND restaurant_id = ? AND status = 'active'",
    [branchId, restaurantId],
  );
  if (!branchRows.length) throw new AppError(404, 'Branch not found');

  const [itemRows] = await pool.query<RowDataPacket[]>(
    'SELECT id, name FROM menu_items WHERE id = ? AND restaurant_id = ? LIMIT 1',
    [itemId, restaurantId],
  );
  if (!itemRows.length) throw new AppError(404, 'Menu item not found');

  await pool.query(
    `INSERT INTO branch_menu_items (branch_id, menu_item_id, price_override, is_available)
     VALUES (?, ?, NULL, ?)
     ON DUPLICATE KEY UPDATE
       is_available = VALUES(is_available),
       updated_at = CURRENT_TIMESTAMP`,
    [branchId, itemId, isAvailable ? 1 : 0],
  );

  emitBranchEvent(branchId, 'menu.stock_changed', {
    menuItemId: itemId,
    itemName: itemRows[0].name,
    isAvailable,
  });

  return { success: true, branchId, menuItemId: itemId, isAvailable };
}

export async function getManagementMenu(
  restaurantId: string,
  userId: string,
  branchId?: string,
) {
  await assertRestaurantOwnership(restaurantId, userId);
  return getMenu(restaurantId, true, branchId);
}

async function assertRestaurantOwnership(
  restaurantId: string,
  userId: string,
) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id
       FROM restaurants
      WHERE id = ? AND owner_user_id = ? AND status = 'active'
      LIMIT 1`,
    [restaurantId, userId],
  );

  if (rows.length === 0) {
    throw new AppError(404, 'Restaurant not found');
  }
}

export async function createCategory(
  restaurantId: string,
  userId: string,
  input: {
    name: string;
    sortOrder?: number;
    kitchenStationId?: string | null;
    availableFrom?: string | null;
    availableTo?: string | null;
    availableDays?: string | null;
  },
) {
  await assertRestaurantOwnership(restaurantId, userId);

  const id = crypto.randomUUID();

  await pool.query(
    `INSERT INTO categories (id, restaurant_id, name, sort_order, kitchen_station_id, available_from, available_to, available_days, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
    [
      id,
      restaurantId,
      input.name,
      input.sortOrder ?? 0,
      input.kitchenStationId ?? null,
      input.availableFrom ?? null,
      input.availableTo ?? null,
      input.availableDays ?? null,
    ],
  );

  return {
    id,
    restaurantId,
    name: input.name,
    sortOrder: input.sortOrder ?? 0,
    kitchenStationId: input.kitchenStationId ?? null,
    availableFrom: input.availableFrom ?? null,
    availableTo: input.availableTo ?? null,
    availableDays: input.availableDays ?? null,
    status: 'active',
  };
}

export async function updateCategory(
  restaurantId: string,
  categoryId: string,
  userId: string,
  input: {
    name?: string;
    sortOrder?: number;
    kitchenStationId?: string | null;
    status?: 'active' | 'inactive';
    availableFrom?: string | null;
    availableTo?: string | null;
    availableDays?: string | null;
  },
) {
  await assertRestaurantOwnership(restaurantId, userId);

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id FROM categories
      WHERE id = ? AND restaurant_id = ?
      LIMIT 1`,
    [categoryId, restaurantId],
  );

  if (rows.length === 0) {
    throw new AppError(404, 'Category not found');
  }

  const updates: string[] = [];
  const values: (string | number | null)[] = [];

  if (input.name !== undefined) {
    updates.push('name = ?');
    values.push(input.name);
  }

  if (input.sortOrder !== undefined) {
    updates.push('sort_order = ?');
    values.push(input.sortOrder);
  }

  if (input.kitchenStationId !== undefined) {
    updates.push('kitchen_station_id = ?');
    values.push(input.kitchenStationId ?? null);
  }

  if (input.status !== undefined) {
    updates.push('status = ?');
    values.push(input.status);
  }
  if (input.availableFrom !== undefined) {
    updates.push('available_from = ?');
    values.push(input.availableFrom ?? null);
  }
  if (input.availableTo !== undefined) {
    updates.push('available_to = ?');
    values.push(input.availableTo ?? null);
  }
  if (input.availableDays !== undefined) {
    updates.push('available_days = ?');
    values.push(input.availableDays ?? null);
  }

  values.push(categoryId, restaurantId);

  await pool.query(
    `UPDATE categories
        SET ${updates.join(', ')}
      WHERE id = ? AND restaurant_id = ?`,
    values,
  );

  return { id: categoryId, ...input };
}

async function assertCategoryBelongsToRestaurant(
  categoryId: string,
  restaurantId: string,
) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id
       FROM categories
      WHERE id = ? AND restaurant_id = ? AND status = 'active'
      LIMIT 1`,
    [categoryId, restaurantId],
  );

  if (rows.length === 0) {
    throw new AppError(400, 'Active category not found for this restaurant');
  }
}

export async function createMenuItem(
  restaurantId: string,
  userId: string,
  input: {
    categoryId: string;
    name: string;
    description?: string | null;
    basePrice: number;
    taxRate?: number;
    sku?: string | null;
    shortCode?: string | null;
    imageUrl?: string | null;
    costPrice?: number | null;
    foodType?: string | null;
    prepTimeMinutes?: number | null;
    kitchenStationId?: string | null;
    availableFrom?: string | null;
    availableTo?: string | null;
    availableDays?: string | null;
  },
) {
  await assertRestaurantOwnership(restaurantId, userId);
  await assertCategoryBelongsToRestaurant(input.categoryId, restaurantId);

  const id = crypto.randomUUID();
  const taxRate = input.taxRate ?? 0;
  const shortCode = input.shortCode?.trim() ? input.shortCode.trim().toUpperCase() : null;

  await pool.query(
    `INSERT INTO menu_items
      (id, restaurant_id, category_id, name, description, base_price, tax_rate, status, sku, short_code, image_url, cost_price, food_type, prep_time_minutes, kitchen_station_id, available_from, available_to, available_days)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      restaurantId,
      input.categoryId,
      input.name,
      input.description ?? null,
      input.basePrice,
      taxRate,
      input.sku ?? null,
      shortCode,
      input.imageUrl ?? null,
      input.costPrice ?? null,
      input.foodType ?? null,
      input.prepTimeMinutes ?? null,
      input.kitchenStationId ?? null,
      input.availableFrom ?? null,
      input.availableTo ?? null,
      input.availableDays ?? null,
    ],
  );

  return {
    id,
    restaurantId,
    categoryId: input.categoryId,
    name: input.name,
    description: input.description ?? null,
    basePrice: input.basePrice,
    taxRate,
    status: 'active',
    sku: input.sku ?? null,
    shortCode,
    imageUrl: input.imageUrl ?? null,
    costPrice: input.costPrice ?? null,
    foodType: input.foodType ?? null,
    prepTimeMinutes: input.prepTimeMinutes ?? null,
    kitchenStationId: input.kitchenStationId ?? null,
    availableFrom: input.availableFrom ?? null,
    availableTo: input.availableTo ?? null,
    availableDays: input.availableDays ?? null,
  };
}

export async function updateMenuItem(
  restaurantId: string,
  itemId: string,
  userId: string,
  input: {
    categoryId?: string;
    name?: string;
    description?: string | null;
    basePrice?: number;
    taxRate?: number;
    status?: 'active' | 'inactive';
    sku?: string | null;
    shortCode?: string | null;
    imageUrl?: string | null;
    costPrice?: number | null;
    foodType?: string | null;
    prepTimeMinutes?: number | null;
    kitchenStationId?: string | null;
    availableFrom?: string | null;
    availableTo?: string | null;
    availableDays?: string | null;
  },
) {
  await assertRestaurantOwnership(restaurantId, userId);

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id
       FROM menu_items
      WHERE id = ? AND restaurant_id = ?
      LIMIT 1`,
    [itemId, restaurantId],
  );

  if (rows.length === 0) {
    throw new AppError(404, 'Menu item not found');
  }

  if (input.categoryId !== undefined) {
    await assertCategoryBelongsToRestaurant(input.categoryId, restaurantId);
  }

  const columns: Record<string, string> = {
    categoryId: 'category_id',
    name: 'name',
    description: 'description',
    basePrice: 'base_price',
    taxRate: 'tax_rate',
    status: 'status',
    sku: 'sku',
    shortCode: 'short_code',
    imageUrl: 'image_url',
    costPrice: 'cost_price',
    foodType: 'food_type',
    prepTimeMinutes: 'prep_time_minutes',
    kitchenStationId: 'kitchen_station_id',
    availableFrom: 'available_from',
    availableTo: 'available_to',
    availableDays: 'available_days',
  };

  const updates: string[] = [];
  const values: (string | number | null)[] = [];

  for (const [key, column] of Object.entries(columns)) {
    if (input[key as keyof typeof input] !== undefined) {
      updates.push(`${column} = ?`);
      values.push(input[key as keyof typeof input] as string | number | null);
    }
  }

  values.push(itemId, restaurantId);

  await pool.query(
    `UPDATE menu_items
        SET ${updates.join(', ')}
      WHERE id = ? AND restaurant_id = ?`,
    values,
  );

  await logAudit({
    actorUserId: userId,
    restaurantId,
    module: 'MENU',
    action: 'UPDATE_MENU_ITEM',
    recordId: itemId,
    newValue: input,
  });

  return { id: itemId, ...input };
}

export async function listCombos(restaurantId: string, includeInactive = false) {
  const [combos] = await pool.query<RowDataPacket[]>(
    `SELECT id, restaurant_id AS restaurantId, name, description,
            combo_price AS comboPrice, tax_rate AS taxRate, status, created_at AS createdAt
       FROM combos
      WHERE restaurant_id = ? ${includeInactive ? '' : "AND status = 'active'"}
      ORDER BY name ASC`,
    [restaurantId],
  );

  if (combos.length === 0) return [];
  const comboIds = combos.map((c) => c.id as string);
  const [items] = await pool.query<RowDataPacket[]>(
    `SELECT ci.id, ci.combo_id AS comboId, ci.menu_item_id AS menuItemId,
            ci.quantity, mi.name AS itemName, mi.base_price AS itemBasePrice
       FROM combo_items ci
       JOIN menu_items mi ON mi.id = ci.menu_item_id
      WHERE ci.combo_id IN (${comboIds.map(() => '?').join(',')})`,
    comboIds,
  );

  const itemsByCombo = new Map<string, Array<{ id: string; menuItemId: string; quantity: number; itemName: string; itemBasePrice: number }>>();
  for (const it of items) {
    const arr = itemsByCombo.get(it.comboId) ?? [];
    arr.push({
      id: it.id,
      menuItemId: it.menuItemId,
      quantity: Number(it.quantity),
      itemName: it.itemName,
      itemBasePrice: Number(it.itemBasePrice),
    });
    itemsByCombo.set(it.comboId, arr);
  }

  return combos.map((c) => ({
    id: c.id,
    restaurantId: c.restaurantId,
    name: c.name,
    description: c.description,
    comboPrice: Number(c.comboPrice),
    taxRate: Number(c.taxRate),
    status: c.status,
    createdAt: c.createdAt,
    items: itemsByCombo.get(c.id) ?? [],
  }));
}

export async function createCombo(
  restaurantId: string,
  userId: string,
  input: {
    name: string;
    description?: string | null;
    comboPrice: number;
    taxRate?: number;
    items: Array<{ menuItemId: string; quantity: number }>;
  },
) {
  await assertRestaurantOwnership(restaurantId, userId);
  const comboId = crypto.randomUUID();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      `INSERT INTO combos (id, restaurant_id, name, description, combo_price, tax_rate, status)
       VALUES (?, ?, ?, ?, ?, ?, 'active')`,
      [comboId, restaurantId, input.name.trim(), input.description?.trim() || null, input.comboPrice, input.taxRate ?? 5],
    );
    for (const item of input.items) {
      await conn.query(
        `INSERT INTO combo_items (id, combo_id, menu_item_id, quantity) VALUES (?, ?, ?, ?)`,
        [crypto.randomUUID(), comboId, item.menuItemId, item.quantity],
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  const all = await listCombos(restaurantId, true);
  return all.find((c) => c.id === comboId);
}

export async function updateCombo(
  restaurantId: string,
  comboId: string,
  userId: string,
  input: {
    name?: string;
    description?: string | null;
    comboPrice?: number;
    taxRate?: number;
    status?: 'active' | 'inactive';
    items?: Array<{ menuItemId: string; quantity: number }>;
  },
) {
  await assertRestaurantOwnership(restaurantId, userId);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const updates: string[] = [];
    const params: Array<string | number | null> = [];
    if (input.name !== undefined) { updates.push('name = ?'); params.push(input.name.trim()); }
    if (input.description !== undefined) { updates.push('description = ?'); params.push(input.description?.trim() || null); }
    if (input.comboPrice !== undefined) { updates.push('combo_price = ?'); params.push(input.comboPrice); }
    if (input.taxRate !== undefined) { updates.push('tax_rate = ?'); params.push(input.taxRate); }
    if (input.status !== undefined) { updates.push('status = ?'); params.push(input.status); }
    if (updates.length > 0) {
      params.push(comboId, restaurantId);
      await conn.query(`UPDATE combos SET ${updates.join(', ')} WHERE id = ? AND restaurant_id = ?`, params);
    }
    if (input.items) {
      await conn.query('DELETE FROM combo_items WHERE combo_id = ?', [comboId]);
      for (const item of input.items) {
        await conn.query(
          `INSERT INTO combo_items (id, combo_id, menu_item_id, quantity) VALUES (?, ?, ?, ?)`,
          [crypto.randomUUID(), comboId, item.menuItemId, item.quantity],
        );
      }
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  const all = await listCombos(restaurantId, true);
  return all.find((c) => c.id === comboId);
}

export async function deleteCombo(restaurantId: string, comboId: string, userId: string) {
  await assertRestaurantOwnership(restaurantId, userId);
  await pool.query('DELETE FROM combos WHERE id = ? AND restaurant_id = ?', [comboId, restaurantId]);
  return { ok: true };
}
