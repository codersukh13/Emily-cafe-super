import crypto from 'crypto';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { requireBranchPermission, roleHasPermission, type BranchRole } from '../organization/branch-access';
import { verifyBranchManagerPin } from '../organization/org.service';
import { deductInventoryForOrder, reverseInventoryForOrder } from '../recipes/recipes.service';
import { logAudit } from '../audit/audit.service';
import { emitBranchEvent } from '../../utils/realtime';

interface RecentOrderRow extends RowDataPacket {
  id: string;
  orderNumber: string;
  tableNumber: string | null;
  status: string;
  orderType: string;
  paymentStatus: string;
  invoiceNumber: string | null;
  grandTotal: string | number;
  createdAt: Date;
  itemNames: string | null;
}

export type OrderStatusFilter = 'PENDING' | 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export async function getOrderHistory(
  userId: string,
  options: {
    branchId?: string;
    status?: OrderStatusFilter;
    orderType?: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
    from?: string;
    to?: string;
    limit: number;
    offset: number;
  },
) {
  const conditions = [
    "r.status = 'active'",
    "b.status = 'active'",
    "(r.owner_user_id = ? OR EXISTS (SELECT 1 FROM branch_users bu WHERE bu.branch_id = o.branch_id AND bu.user_id = ? AND bu.role IN ('BRANCH_MANAGER', 'CASHIER', 'WAITER')))",
  ];
  const values: Array<string | number> = [userId, userId];

  if (options.branchId) {
    conditions.push('o.branch_id = ?');
    values.push(options.branchId);
  }
  if (options.status) {
    conditions.push('o.status = ?');
    values.push(options.status);
  }
  if (options.orderType) {
    conditions.push('o.order_type = ?');
    values.push(options.orderType);
  }
  if (options.from) {
    conditions.push('DATE(o.created_at) >= ?');
    values.push(options.from);
  }
  if (options.to) {
    conditions.push('DATE(o.created_at) <= ?');
    values.push(options.to);
  }

  const where = conditions.join(' AND ');
  const [countRows] = await pool.query<Array<RowDataPacket & { total: number }>>(
    `SELECT COUNT(*) AS total
       FROM orders o
       JOIN branches b ON b.id = o.branch_id AND b.restaurant_id = o.restaurant_id
       JOIN restaurants r ON r.id = o.restaurant_id
      WHERE ${where}`,
    values,
  );
  const [rows] = await pool.query<RecentOrderRow[]>(
    `SELECT o.id,
            o.order_number AS orderNumber,
            t.table_number AS tableNumber,
            o.status,
            o.order_type AS orderType,
            o.payment_status AS paymentStatus,
            o.invoice_number AS invoiceNumber,
            o.grand_total AS grandTotal,
            o.created_at AS createdAt,
            (SELECT GROUP_CONCAT(oi.item_name_snapshot ORDER BY oi.item_name_snapshot SEPARATOR ', ')
               FROM order_items oi
              WHERE oi.order_id = o.id) AS itemNames
       FROM orders o
       JOIN branches b ON b.id = o.branch_id AND b.restaurant_id = o.restaurant_id
       LEFT JOIN restaurant_tables t ON t.id = o.table_id
       JOIN restaurants r ON r.id = o.restaurant_id
      WHERE ${where}
      ORDER BY o.created_at DESC
      LIMIT ? OFFSET ?`,
    [...values, options.limit, options.offset],
  );

  return {
    total: Number(countRows[0]?.total ?? 0),
    items: rows.map((row) => ({
      id: row.id,
      orderNumber: row.orderNumber,
      tableNumber: row.tableNumber,
      title: row.itemNames || `Order ${row.orderNumber}`,
      status: row.status,
      orderType: row.orderType,
      paymentStatus: row.paymentStatus || 'UNPAID',
      invoiceNumber: row.invoiceNumber,
      grandTotal: Number(row.grandTotal),
      createdAt: row.createdAt,
    })),
  };
}

interface OwnedOrderRow extends RowDataPacket {
  status: string;
  tableId: string | null;
}

interface DineInTableRow extends RowDataPacket {
  restaurantId: string;
  branchId: string;
  ownerUserId: string;
  status: string;
}

interface DineInMenuItemRow extends RowDataPacket {
  id: string;
  name: string;
  basePrice: string | number;
  taxRate: string | number;
}

export async function createDineInOrder(input: {
  restaurantId: string;
  tableId: string;
  items: Array<{ menuItemId: string; quantity: number; instructions?: string | null }>;
}) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [tableRows] = await connection.query<DineInTableRow[]>(
      `SELECT r.id AS restaurantId, b.id AS branchId, r.owner_user_id AS ownerUserId, t.status
         FROM restaurant_tables t
         JOIN dining_areas da ON da.id = t.dining_area_id AND da.status = 'active'
         JOIN branches b ON b.id = da.branch_id AND b.status = 'active'
         JOIN restaurants r ON r.id = b.restaurant_id AND r.status = 'active'
        WHERE t.id = ? AND r.id = ?
        LIMIT 1
        FOR UPDATE`,
      [input.tableId, input.restaurantId],
    );
    const table = tableRows[0];
    if (!table || table.status === 'out_of_service') {
      throw new AppError(404, 'This table is unavailable');
    }

    const menuItemIds = [...new Set(input.items.map(({ menuItemId }) => menuItemId))];
    const placeholders = menuItemIds.map(() => '?').join(', ');
    const [menuItems] = await connection.query<Array<DineInMenuItemRow & { isAvailable?: number }>>(
      `SELECT mi.id,
              mi.name,
              COALESCE(bmi.price_override, mi.base_price) AS basePrice,
              mi.tax_rate AS taxRate,
              COALESCE(bmi.is_available, 1) AS isAvailable
         FROM menu_items mi
         JOIN categories c ON c.id = mi.category_id
                           AND c.restaurant_id = mi.restaurant_id
                           AND c.status = 'active'
         LEFT JOIN branch_menu_items bmi ON bmi.menu_item_id = mi.id AND bmi.branch_id = ?
        WHERE mi.restaurant_id = ?
          AND mi.status = 'active'
          AND mi.id IN (${placeholders})`,
      [table.branchId, input.restaurantId, ...menuItemIds],
    );
    if (menuItems.length !== menuItemIds.length) {
      throw new AppError(400, 'One or more menu items are no longer available');
    }
    for (const item of menuItems) {
      if (item.isAvailable === 0) {
        throw new AppError(400, `Item "${item.name}" is currently unavailable at this branch`);
      }
    }

    const menuById = new Map(menuItems.map((item) => [item.id, item]));
    let subtotal = 0;
    let taxTotal = 0;
    const taxesByRate = new Map<number, number>();

    const orderLines = input.items.map(({ menuItemId, quantity, instructions }) => {
      const item = menuById.get(menuItemId)!;
      const unitPrice = Number(item.basePrice);
      const lineSubtotal = roundCurrency(unitPrice * quantity);
      const taxRate = Number(item.taxRate);
      const lineTax = roundCurrency(lineSubtotal * taxRate / 100);

      subtotal += lineSubtotal;
      taxTotal += lineTax;
      taxesByRate.set(taxRate, (taxesByRate.get(taxRate) ?? 0) + lineTax);

      return {
        id: crypto.randomUUID(),
        menuItemId,
        name: item.name,
        unitPrice,
        quantity,
        lineTotal: lineSubtotal,
        instructions: instructions?.trim() || null,
      };
    });

    subtotal = roundCurrency(subtotal);
    taxTotal = roundCurrency(taxTotal);
    const netTotal = roundCurrency(subtotal + taxTotal);
    const grandTotal = Math.round(netTotal);
    const roundOff = roundCurrency(grandTotal - netTotal);

    const orderId = crypto.randomUUID();
    const orderNumber = `D${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    await connection.query(
      `INSERT INTO orders (
         id, restaurant_id, branch_id, table_id, order_number, order_type, status,
         subtotal, tax_total, discount_total, service_charge, round_off, grand_total,
         payment_status, created_by_id
       ) VALUES (?, ?, ?, ?, ?, 'DINE_IN', 'PENDING', ?, ?, 0.00, 0.00, ?, ?, 'UNPAID', NULL)`,
      [orderId, table.restaurantId, table.branchId, input.tableId, orderNumber, subtotal, taxTotal, roundOff, grandTotal],
    );

    for (const line of orderLines) {
      await connection.query(
        `INSERT INTO order_items (
           id, order_id, menu_item_id, item_name_snapshot, unit_price, quantity, line_total, instructions
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [line.id, orderId, line.menuItemId, line.name, line.unitPrice, line.quantity, line.lineTotal, line.instructions],
      );
    }

    for (const [rate, amount] of taxesByRate.entries()) {
      if (amount > 0 && rate > 0) {
        const halfRate = roundCurrency(rate / 2);
        const halfAmount = roundCurrency(amount / 2);
        const remainderAmount = roundCurrency(amount - halfAmount);
        await connection.query(
          `INSERT INTO order_taxes (id, order_id, tax_name, rate, amount) VALUES (?, ?, 'CGST', ?, ?)`,
          [crypto.randomUUID(), orderId, halfRate, halfAmount],
        );
        await connection.query(
          `INSERT INTO order_taxes (id, order_id, tax_name, rate, amount) VALUES (?, ?, 'SGST', ?, ?)`,
          [crypto.randomUUID(), orderId, halfRate, remainderAmount],
        );
      }
    }

    const kotId = crypto.randomUUID();
    const kotNumber = `KOT-${orderNumber}-1`;
    await connection.query(
      `INSERT INTO kots (id, branch_id, order_id, kot_number, kot_sequence, status, sent_by_id)
       VALUES (?, ?, ?, ?, 1, 'New', ?)`,
      [kotId, table.branchId, orderId, kotNumber, table.ownerUserId],
    );

    for (const line of orderLines) {
      await connection.query(
        `INSERT INTO kot_items (id, kot_id, order_item_id, quantity, status, instructions)
         VALUES (?, ?, ?, ?, 'New', ?)`,
        [crypto.randomUUID(), kotId, line.id, line.quantity, line.instructions],
      );
    }

    await connection.query(
      `UPDATE restaurant_tables SET status = 'occupied' WHERE id = ?`,
      [input.tableId],
    );
    await connection.commit();

    emitBranchEvent(table.branchId, 'kot.created', {
      orderId,
      orderNumber,
      tableId: input.tableId,
      kotId,
      kotNumber,
      source: 'QR_MENU',
    });

    return {
      id: orderId,
      orderNumber,
      tableId: input.tableId,
      status: 'PENDING',
      orderType: 'DINE_IN',
      paymentStatus: 'UNPAID',
      subtotal,
      taxTotal,
      discountTotal: 0,
      serviceCharge: 0,
      roundOff,
      grandTotal,
      items: orderLines.map(({ name, quantity, unitPrice, lineTotal, instructions }) => ({
        name,
        quantity,
        unitPrice,
        lineTotal,
        instructions,
      })),
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}


export interface CreatePosOrderInput {
  branchId: string;
  orderType: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
  tableId?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  deliveryAddress?: string | null;
  notes?: string | null;
  serviceCharge?: number;
  discount?: {
    type: 'PERCENT' | 'FLAT';
    value: number;
    reason?: string | null;
  } | null;
  managerPin?: string | null;
  items: Array<{
    menuItemId: string;
    quantity: number;
    variantId?: string | null;
    addonIds: string[];
    instructions?: string | null;
  }>;
  combos?: Array<{
    comboId: string;
    quantity: number;
  }>;
}

export async function createPosOrder(userId: string, input: CreatePosOrderInput) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [branchRows] = await connection.query<Array<RowDataPacket & {
      restaurantId: string;
      role: BranchRole;
      maxCashierDiscountPct: number | string | null;
      managerPin: string | null;
    }>>(
      `SELECT b.restaurant_id AS restaurantId,
              b.max_cashier_discount_pct AS maxCashierDiscountPct,
              b.manager_pin AS managerPin,
              CASE WHEN r.owner_user_id = ? THEN 'OWNER' ELSE bu.role END AS role
         FROM branches b
         JOIN restaurants r ON r.id = b.restaurant_id AND r.status = 'active'
         LEFT JOIN branch_users bu ON bu.branch_id = b.id AND bu.user_id = ?
        WHERE b.id = ? AND b.status = 'active' AND (r.owner_user_id = ? OR bu.user_id = ?)
        LIMIT 1 FOR UPDATE`,
      [userId, userId, input.branchId, userId, userId],
    );
    const branchInfo = branchRows[0];
    if (!branchInfo) throw new AppError(404, 'Branch not found or inactive');
    if (!roleHasPermission(branchInfo.role, 'orders.create')) {
      throw new AppError(403, 'Forbidden: insufficient permission to create orders');
    }
    if (branchInfo.role === 'WAITER' && input.discount) {
      throw new AppError(403, 'Forbidden: Waiters cannot apply discounts');
    }

    const restaurantId = branchInfo.restaurantId;

    if (input.customerId) {
      const [custRows] = await connection.query<Array<RowDataPacket & { name: string; mobile: string }>>(
        'SELECT name, mobile FROM customers WHERE id = ? AND restaurant_id = ? LIMIT 1',
        [input.customerId, restaurantId],
      );
      if (!custRows.length) throw new AppError(404, 'Customer not found');
      if (!input.customerName) input.customerName = custRows[0].name;
      if (!input.customerPhone) input.customerPhone = custRows[0].mobile;
    }

    if (input.orderType === 'DINE_IN') {
      if (!input.tableId) {
        throw new AppError(400, 'Table selection is required for Dine-In orders');
      }
      const [tableRows] = await connection.query<Array<RowDataPacket & { status: string; expiredCleaning: number }>>(
        `SELECT t.status,
                (t.status = 'cleaning' AND t.updated_at <= DATE_SUB(NOW(), INTERVAL 2 MINUTE)) AS expiredCleaning
           FROM restaurant_tables t
           JOIN dining_areas da ON da.id = t.dining_area_id AND da.status = 'active'
          WHERE t.id = ? AND da.branch_id = ?
          LIMIT 1 FOR UPDATE`,
        [input.tableId, input.branchId],
      );
      const table = tableRows[0];
      if (!table) throw new AppError(404, 'Table not found in this branch');
      if (table.expiredCleaning) {
        await connection.query("UPDATE restaurant_tables SET status = 'available' WHERE id = ?", [input.tableId]);
        table.status = 'available';
      }
      if (table.status !== 'available') {
        throw new AppError(409, `Table is currently ${table.status}. Choose an available table.`);
      }
    }

    const menuItemIds = [...new Set(input.items.map((line) => line.menuItemId))];
    let menuItems: Array<DineInMenuItemRow & { isAvailable?: number }> = [];
    if (menuItemIds.length > 0) {
      const placeholders = menuItemIds.map(() => '?').join(', ');
      const [rows] = await connection.query<Array<DineInMenuItemRow & { isAvailable?: number }>>(
        `SELECT mi.id, mi.name,
                COALESCE(bmi.price_override, mi.base_price) AS basePrice,
                mi.tax_rate AS taxRate,
                COALESCE(bmi.is_available, 1) AS isAvailable
           FROM menu_items mi
           JOIN categories c ON c.id = mi.category_id AND c.restaurant_id = mi.restaurant_id AND c.status = 'active'
           LEFT JOIN branch_menu_items bmi ON bmi.menu_item_id = mi.id AND bmi.branch_id = ?
          WHERE mi.restaurant_id = ? AND mi.status = 'active' AND mi.id IN (${placeholders})`,
        [input.branchId, restaurantId, ...menuItemIds],
      );
      if (rows.length !== menuItemIds.length) {
        throw new AppError(400, 'One or more menu items are unavailable or inactive');
      }
      for (const item of rows) {
        if (item.isAvailable === 0) {
          throw new AppError(400, `Item "${item.name}" is currently unavailable at this branch`);
        }
      }
      menuItems = rows;
    }

    const menuById = new Map(menuItems.map((item) => [item.id, item]));
    const configured = new Map<string, Array<{ type: 'variant' | 'addon'; id: string; name: string; delta: number }>>();

    for (const line of input.items) {
      const selected: Array<{ type: 'variant' | 'addon'; id: string; name: string; delta: number }> = [];
      if (line.variantId) {
        const [rows] = await connection.query<Array<RowDataPacket & { id: string; name: string; delta: number }>>(
          "SELECT id, name, price_delta AS delta FROM menu_item_variants WHERE id=? AND menu_item_id=? AND status='active'",
          [line.variantId, line.menuItemId],
        );
        if (!rows.length) throw new AppError(400, 'Selected variant is unavailable');
        selected.push({ type: 'variant', id: rows[0].id, name: rows[0].name, delta: Number(rows[0].delta) });
      }
      if (line.addonIds && line.addonIds.length) {
        const addonPlaceholders = line.addonIds.map(() => '?').join(',');
        const [rows] = await connection.query<Array<RowDataPacket & { id: string; groupId: string; name: string; delta: number }>>(
          `SELECT a.id, a.group_id AS groupId, a.name, a.price_delta AS delta
             FROM menu_item_addons a
             JOIN menu_item_addon_groups g ON g.id=a.group_id
            WHERE a.id IN (${addonPlaceholders}) AND g.menu_item_id=? AND a.status='active' AND g.status='active'`,
          [...line.addonIds, line.menuItemId],
        );
        if (rows.length !== line.addonIds.length) throw new AppError(400, 'One or more add-ons are unavailable');
        selected.push(...rows.map((row) => ({ type: 'addon' as const, id: row.id, name: row.name, delta: Number(row.delta) })));
      }

      const [groups] = await connection.query<Array<RowDataPacket & { id: string; minSelections: number; maxSelections: number }>>(
        "SELECT id, min_selections AS minSelections, max_selections AS maxSelections FROM menu_item_addon_groups WHERE menu_item_id=? AND status='active'",
        [line.menuItemId],
      );
      for (const group of groups) {
        const chosenCount = selected.filter((opt) => opt.type === 'addon' && line.addonIds.includes(opt.id)).length;
        if (chosenCount < Number(group.minSelections) || chosenCount > Number(group.maxSelections)) {
          throw new AppError(400, 'Choose the required number of add-ons for each option group');
        }
      }
      configured.set(line.menuItemId, selected);
    }

    let subtotal = 0;
    const taxesByRate = new Map<number, number>();

    const orderLines = input.items.map(({ menuItemId, quantity, instructions }) => {
      const item = menuById.get(menuItemId)!;
      if (quantity > 20) throw new AppError(400, 'An item quantity cannot exceed 20');
      const options = configured.get(menuItemId) ?? [];
      const unitPrice = roundCurrency(Number(item.basePrice) + options.reduce((sum, opt) => sum + opt.delta, 0));
      if (unitPrice < 0) throw new AppError(400, 'Item price cannot be below zero');

      const lineTotal = roundCurrency(unitPrice * quantity);
      subtotal += lineTotal;

      const taxRate = Number(item.taxRate);
      const lineTax = roundCurrency(lineTotal * (taxRate / 100));
      taxesByRate.set(taxRate, roundCurrency((taxesByRate.get(taxRate) ?? 0) + lineTax));

      return {
        id: crypto.randomUUID(),
        menuItemId,
        name: item.name,
        unitPrice,
        quantity,
        lineTotal,
        instructions: instructions?.trim() || null,
        customizations: options,
      };
    });

    if (input.combos && input.combos.length > 0) {
      const comboIds = [...new Set(input.combos.map((c) => c.comboId))];
      const [comboRows] = await connection.query<Array<RowDataPacket & {
        id: string;
        name: string;
        comboPrice: string | number;
        taxRate: string | number;
        primaryMenuItemId: string | null;
      }>>(
        `SELECT cb.id, cb.name, cb.combo_price AS comboPrice, cb.tax_rate AS taxRate,
                (SELECT ci.menu_item_id FROM combo_items ci WHERE ci.combo_id = cb.id LIMIT 1) AS primaryMenuItemId
           FROM combos cb
          WHERE cb.restaurant_id = ? AND cb.status = 'active' AND cb.id IN (${comboIds.map(() => '?').join(',')})`,
        [restaurantId, ...comboIds],
      );
      const comboMap = new Map(comboRows.map((c) => [c.id, c]));
      for (const reqCombo of input.combos) {
        const combo = comboMap.get(reqCombo.comboId);
        if (!combo || !combo.primaryMenuItemId) {
          throw new AppError(400, 'One or more combos are unavailable or empty');
        }
        const unitPrice = roundCurrency(Number(combo.comboPrice));
        const lineTotal = roundCurrency(unitPrice * reqCombo.quantity);
        subtotal += lineTotal;
        const taxRate = Number(combo.taxRate);
        const lineTax = roundCurrency(lineTotal * (taxRate / 100));
        taxesByRate.set(taxRate, roundCurrency((taxesByRate.get(taxRate) ?? 0) + lineTax));

        orderLines.push({
          id: crypto.randomUUID(),
          menuItemId: combo.primaryMenuItemId,
          name: `[Combo] ${combo.name}`,
          unitPrice,
          quantity: reqCombo.quantity,
          lineTotal,
          instructions: 'Combo Meal',
          customizations: [],
        });
      }
    }

    subtotal = roundCurrency(subtotal);

    let discountAmount = 0;
    if (input.discount) {
      if (input.discount.type === 'PERCENT') {
        discountAmount = roundCurrency(subtotal * (Math.max(0, input.discount.value) / 100));
      } else {
        discountAmount = roundCurrency(Math.min(subtotal, Math.max(0, input.discount.value)));
      }
    }
    const discountTotal = discountAmount;

    if (branchInfo.role === 'CASHIER' && discountTotal > 0 && subtotal > 0) {
      const maxPct = Number(branchInfo.maxCashierDiscountPct ?? 10);
      const effectivePct = (discountTotal / subtotal) * 100;
      if (effectivePct > maxPct + 0.01) {
        const approvedById = await verifyBranchManagerPin(input.branchId, input.managerPin);
        const legacyPinValid = Boolean(input.managerPin && branchInfo.managerPin && input.managerPin === branchInfo.managerPin);
        if (!approvedById && !legacyPinValid) {
          throw new AppError(
            403,
            `Cashier discount (${effectivePct.toFixed(1)}%) exceeds the ${maxPct}% limit. Valid Manager PIN is required.`,
          );
        }
      }
    }

    let taxTotal = 0;
    const adjustedTaxesByRate = new Map<number, number>();
    const discountRatio = subtotal > 0 ? Math.max(0, (subtotal - discountTotal) / subtotal) : 1;

    for (const [rate, unadjustedTax] of taxesByRate.entries()) {
      const adjusted = roundCurrency(unadjustedTax * discountRatio);
      adjustedTaxesByRate.set(rate, adjusted);
      taxTotal += adjusted;
    }
    taxTotal = roundCurrency(taxTotal);

    const serviceCharge = roundCurrency(Math.max(0, input.serviceCharge ?? 0));
    const netBeforeRound = roundCurrency(subtotal - discountTotal + taxTotal + serviceCharge);
    const grandTotal = Math.round(netBeforeRound);
    const roundOff = roundCurrency(grandTotal - netBeforeRound);

    const typePrefix = input.orderType === 'DINE_IN' ? 'D' : (input.orderType === 'TAKEAWAY' ? 'T' : 'DL');
    const orderNumber = `${typePrefix}${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const orderId = crypto.randomUUID();

    let tokenNumber: number | null = null;
    if (input.orderType === 'TAKEAWAY' || input.orderType === 'DELIVERY') {
      const [tokRows] = await connection.query<RowDataPacket[]>(
        `SELECT COALESCE(MAX(token_number), 0) AS maxToken
           FROM orders
          WHERE branch_id = ? AND DATE(created_at) = CURDATE() AND token_number IS NOT NULL
          FOR UPDATE`,
        [input.branchId],
      );
      tokenNumber = Number(tokRows[0]?.maxToken ?? 0) + 1;
    }

    await connection.query(
      `INSERT INTO orders (
         id, restaurant_id, branch_id, table_id, customer_id, order_number, token_number, order_type, status,
         subtotal, tax_total, discount_total, service_charge, round_off, grand_total,
         payment_status, notes, customer_name, customer_phone, delivery_address, created_by_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?, 'UNPAID', ?, ?, ?, ?, ?)`,
      [
        orderId,
        restaurantId,
        input.branchId,
        input.orderType === 'DINE_IN' ? input.tableId : null,
        input.customerId || null,
        orderNumber,
        tokenNumber,
        input.orderType,
        subtotal,
        taxTotal,
        discountTotal,
        serviceCharge,
        roundOff,
        grandTotal,
        input.notes?.trim() || null,
        input.customerName?.trim() || null,
        input.customerPhone?.trim() || null,
        input.deliveryAddress?.trim() || null,
        userId,
      ],
    );

    for (const line of orderLines) {
      await connection.query(
        `INSERT INTO order_items (
           id, order_id, menu_item_id, item_name_snapshot, unit_price, quantity, line_total, instructions
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [line.id, orderId, line.menuItemId, line.name, line.unitPrice, line.quantity, line.lineTotal, line.instructions],
      );
      for (const option of line.customizations) {
        await connection.query(
          `INSERT INTO order_item_customizations (
             id, order_item_id, customization_type, variant_id, addon_id, name_snapshot, price_delta_snapshot
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            line.id,
            option.type,
            option.type === 'variant' ? option.id : null,
            option.type === 'addon' ? option.id : null,
            option.name,
            option.delta,
          ],
        );
      }
    }

    for (const [rate, amount] of adjustedTaxesByRate.entries()) {
      if (amount > 0 && rate > 0) {
        const halfRate = roundCurrency(rate / 2);
        const halfAmount = roundCurrency(amount / 2);
        const remainderAmount = roundCurrency(amount - halfAmount);
        await connection.query(
          `INSERT INTO order_taxes (id, order_id, tax_name, rate, amount) VALUES (?, ?, 'CGST', ?, ?)`,
          [crypto.randomUUID(), orderId, halfRate, halfAmount],
        );
        await connection.query(
          `INSERT INTO order_taxes (id, order_id, tax_name, rate, amount) VALUES (?, ?, 'SGST', ?, ?)`,
          [crypto.randomUUID(), orderId, halfRate, remainderAmount],
        );
      }
    }

    if (discountTotal > 0 && input.discount) {
      await connection.query(
        `INSERT INTO order_discounts (
           id, order_id, discount_type, value, amount, reason, applied_by_id
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          orderId,
          input.discount.type,
          input.discount.value,
          discountTotal,
          input.discount.reason?.trim() || null,
          userId,
        ],
      );
    }

    if (input.orderType === 'DINE_IN' && input.tableId) {
      await connection.query(
        "UPDATE restaurant_tables SET status = 'occupied' WHERE id = ?",
        [input.tableId],
      );
    }

    await connection.commit();

    return {
      id: orderId,
      orderNumber,
      tokenNumber,
      orderType: input.orderType,
      tableId: input.tableId ?? null,
      status: 'PENDING',
      paymentStatus: 'UNPAID',
      subtotal,
      taxTotal,
      discountTotal,
      serviceCharge,
      roundOff,
      grandTotal,
      items: orderLines.map(({ id, name, quantity, unitPrice, lineTotal, instructions, customizations }) => ({
        id,
        name,
        quantity,
        unitPrice,
        lineTotal,
        instructions,
        customizations: customizations.map(({ name, delta, type }) => ({ name, priceDelta: delta, type })),
      })),
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}


export async function createPosDineInOrder(
  userId: string,
  input: {
    branchId: string;
    tableId: string;
    items: Array<{
      menuItemId: string;
      quantity: number;
      variantId?: string | null;
      addonIds: string[];
      instructions?: string | null;
    }>;
    discount?: { type: 'PERCENT' | 'FLAT'; value: number; reason?: string | null } | null;
    serviceCharge?: number;
    notes?: string | null;
  },
) {
  return createPosOrder(userId, {
    ...input,
    orderType: 'DINE_IN',
  });
}

export async function getOpenDineInOrders(userId: string, branchId: string) {
  const [branchRows] = await pool.query<Array<RowDataPacket & { restaurantId: string; role: BranchRole }>>(
    `SELECT b.restaurant_id AS restaurantId,
            CASE WHEN r.owner_user_id = ? THEN 'OWNER' ELSE bu.role END AS role
       FROM branches b
       JOIN restaurants r ON r.id = b.restaurant_id AND r.status = 'active'
       LEFT JOIN branch_users bu ON bu.branch_id = b.id AND bu.user_id = ?
      WHERE b.id = ? AND b.status = 'active' AND (r.owner_user_id = ? OR bu.user_id = ?)
      LIMIT 1`,
    [userId, userId, branchId, userId, userId],
  );
  if (!branchRows.length) throw new AppError(404, 'Branch not found or inactive');
  if (!roleHasPermission(branchRows[0].role, 'orders.view')) {
    throw new AppError(403, 'Forbidden: insufficient permission to view orders');
  }

  const [orders] = await pool.query<RowDataPacket[]>(
    `SELECT o.id, o.order_number AS orderNumber, o.order_type AS orderType,
            o.status, o.payment_status AS paymentStatus,
            o.table_id AS tableId, t.table_number AS tableNumber, da.name AS areaName,
            o.customer_id AS customerId, o.customer_name AS customerName, o.customer_phone AS customerPhone,
            o.subtotal, o.tax_total AS taxTotal, o.discount_total AS discountTotal,
            o.service_charge AS serviceCharge, o.round_off AS roundOff, o.grand_total AS grandTotal,
            o.notes, o.created_at AS createdAt,
            (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id AND oi.kot_sent = FALSE AND oi.is_voided = FALSE) AS unsentItemCount,
            (SELECT COUNT(*) FROM kots k WHERE k.order_id = o.id) AS kotCount
       FROM orders o
       JOIN restaurant_tables t ON t.id = o.table_id
       LEFT JOIN dining_areas da ON da.id = t.dining_area_id
      WHERE o.branch_id = ?
        AND o.order_type = 'DINE_IN'
        AND o.status IN ('DRAFT', 'CONFIRMED', 'KOT_SENT', 'PREPARING', 'READY', 'SERVED', 'PENDING')
        AND o.payment_status <> 'PAID'
      ORDER BY t.table_number ASC, o.created_at DESC`,
    [branchId],
  );

  const orderIds = orders.map((o) => o.id as string);
  if (!orderIds.length) return [];

  const placeholders = orderIds.map(() => '?').join(',');
  const [items] = await pool.query<RowDataPacket[]>(
    `SELECT oi.id, oi.order_id AS orderId, oi.menu_item_id AS menuItemId,
            oi.item_name_snapshot AS name, oi.unit_price AS unitPrice,
            oi.quantity, oi.line_total AS lineTotal, oi.instructions,
            oi.kot_sent AS kotSent, oi.is_voided AS isVoided,
            (SELECT ki.id FROM kot_items ki WHERE ki.order_item_id = oi.id AND ki.status <> 'Cancelled' ORDER BY ki.created_at DESC LIMIT 1) AS kotItemId,
            COALESCE((
              SELECT JSON_ARRAYAGG(JSON_OBJECT('name', oc.name_snapshot, 'type', oc.customization_type, 'priceDelta', oc.price_delta_snapshot))
                FROM order_item_customizations oc
               WHERE oc.order_item_id = oi.id
            ), JSON_ARRAY()) AS customizations
       FROM order_items oi
      WHERE oi.order_id IN (${placeholders})
      ORDER BY oi.id ASC`,
    orderIds,
  );

  const [kots] = await pool.query<RowDataPacket[]>(
    `SELECT k.id, k.order_id AS orderId, k.kot_number AS kotNumber,
            k.kot_sequence AS kotSequence, k.status, k.sent_at AS sentAt,
            k.station_id AS stationId, ks.name AS stationName, ks.code AS stationCode
       FROM kots k
       LEFT JOIN kitchen_stations ks ON ks.id = k.station_id
      WHERE k.order_id IN (${placeholders})
      ORDER BY k.kot_sequence ASC`,
    orderIds,
  );

  const itemsByOrder = new Map<string, any[]>();
  for (const item of items) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push({
      id: item.id,
      menuItemId: item.menuItemId,
      name: item.name,
      unitPrice: Number(item.unitPrice),
      quantity: Number(item.quantity),
      lineTotal: Number(item.lineTotal),
      instructions: item.instructions,
      kotSent: Boolean(item.kotSent),
      isVoided: Boolean(item.isVoided),
      kotItemId: item.kotItemId ?? null,
      customizations: typeof item.customizations === 'string' ? JSON.parse(item.customizations) : item.customizations,
    });
    itemsByOrder.set(item.orderId, list);
  }

  const kotsByOrder = new Map<string, any[]>();
  for (const kot of kots) {
    const list = kotsByOrder.get(kot.orderId) ?? [];
    list.push({
      id: kot.id,
      kotNumber: kot.kotNumber,
      kotSequence: Number(kot.kotSequence),
      status: kot.status,
      sentAt: kot.sentAt,
      stationId: kot.stationId,
      stationName: kot.stationName,
      stationCode: kot.stationCode,
    });
    kotsByOrder.set(kot.orderId, list);
  }

  return orders.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    orderType: o.orderType,
    status: o.status,
    paymentStatus: o.paymentStatus,
    tableId: o.tableId,
    tableNumber: o.tableNumber,
    areaName: o.areaName,
    customerId: o.customerId,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    subtotal: Number(o.subtotal),
    taxTotal: Number(o.taxTotal),
    discountTotal: Number(o.discountTotal),
    serviceCharge: Number(o.serviceCharge),
    roundOff: Number(o.roundOff),
    grandTotal: Number(o.grandTotal),
    notes: o.notes,
    createdAt: o.createdAt,
    unsentItemCount: Number(o.unsentItemCount),
    kotCount: Number(o.kotCount),
    items: itemsByOrder.get(o.id) ?? [],
    kots: kotsByOrder.get(o.id) ?? [],
  }));
}

export async function appendOrderItems(
  userId: string,
  orderId: string,
  newItems: Array<{
    menuItemId: string;
    quantity: number;
    variantId?: string | null;
    addonIds: string[];
    instructions?: string | null;
  }>,
) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [orderRows] = await connection.query<Array<RowDataPacket & {
      id: string;
      restaurantId: string;
      branchId: string;
      status: string;
      orderNumber: string;
      orderType: string;
      tableId: string | null;
      serviceCharge: number;
      discountTotal: number;
    }>>(
      `SELECT o.id, o.restaurant_id AS restaurantId, o.branch_id AS branchId,
              o.status, o.order_number AS orderNumber, o.order_type AS orderType,
              o.table_id AS tableId, o.service_charge AS serviceCharge,
              o.discount_total AS discountTotal
         FROM orders o
        WHERE o.id = ?
        FOR UPDATE`,
      [orderId],
    );
    const order = orderRows[0];
    if (!order) throw new AppError(404, 'Order not found');

    const [branchRows] = await connection.query<Array<RowDataPacket & { role: BranchRole }>>(
      `SELECT CASE WHEN r.owner_user_id = ? THEN 'OWNER' ELSE bu.role END AS role
         FROM branches b
         JOIN restaurants r ON r.id = b.restaurant_id
         LEFT JOIN branch_users bu ON bu.branch_id = b.id AND bu.user_id = ?
        WHERE b.id = ? AND (r.owner_user_id = ? OR bu.user_id = ?)
        LIMIT 1`,
      [userId, userId, order.branchId, userId, userId],
    );
    const role = branchRows[0]?.role;
    if (!role || !roleHasPermission(role, 'orders.create')) {
      throw new AppError(403, 'Forbidden: insufficient permission to update order');
    }

    if (['COMPLETED', 'CANCELLED', 'REFUNDED'].includes(order.status)) {
      throw new AppError(409, `Cannot add items to an order with status "${order.status}"`);
    }

    const menuItemIds = [...new Set(newItems.map((line) => line.menuItemId))];
    const placeholders = menuItemIds.map(() => '?').join(', ');
    const [menuItems] = await connection.query<Array<DineInMenuItemRow & { isAvailable?: number }>>(
      `SELECT mi.id, mi.name,
              COALESCE(bmi.price_override, mi.base_price) AS basePrice,
              mi.tax_rate AS taxRate,
              COALESCE(bmi.is_available, 1) AS isAvailable
         FROM menu_items mi
         JOIN categories c ON c.id = mi.category_id AND c.restaurant_id = mi.restaurant_id AND c.status = 'active'
         LEFT JOIN branch_menu_items bmi ON bmi.menu_item_id = mi.id AND bmi.branch_id = ?
        WHERE mi.restaurant_id = ? AND mi.status = 'active' AND mi.id IN (${placeholders})`,
      [order.branchId, order.restaurantId, ...menuItemIds],
    );
    if (menuItems.length !== menuItemIds.length) {
      throw new AppError(400, 'One or more menu items are unavailable or inactive');
    }
    for (const item of menuItems) {
      if (item.isAvailable === 0) {
        throw new AppError(400, `Item "${item.name}" is currently unavailable at this branch`);
      }
    }

    const menuById = new Map(menuItems.map((item) => [item.id, item]));
    const configured = new Map<string, Array<{ type: 'variant' | 'addon'; id: string; name: string; delta: number }>>();

    for (const line of newItems) {
      const selected: Array<{ type: 'variant' | 'addon'; id: string; name: string; delta: number }> = [];
      if (line.variantId) {
        const [rows] = await connection.query<Array<RowDataPacket & { id: string; name: string; delta: number }>>(
          "SELECT id, name, price_delta AS delta FROM menu_item_variants WHERE id=? AND menu_item_id=? AND status='active'",
          [line.variantId, line.menuItemId],
        );
        if (!rows.length) throw new AppError(400, 'Selected variant is unavailable');
        selected.push({ type: 'variant', id: rows[0].id, name: rows[0].name, delta: Number(rows[0].delta) });
      }
      if (line.addonIds && line.addonIds.length) {
        const addonPlaceholders = line.addonIds.map(() => '?').join(',');
        const [rows] = await connection.query<Array<RowDataPacket & { id: string; groupId: string; name: string; delta: number }>>(
          `SELECT a.id, a.group_id AS groupId, a.name, a.price_delta AS delta
             FROM menu_item_addons a
             JOIN menu_item_addon_groups g ON g.id=a.group_id
            WHERE a.id IN (${addonPlaceholders}) AND g.menu_item_id=? AND a.status='active' AND g.status='active'`,
          [...line.addonIds, line.menuItemId],
        );
        if (rows.length !== line.addonIds.length) throw new AppError(400, 'One or more add-ons are unavailable');
        selected.push(...rows.map((row) => ({ type: 'addon' as const, id: row.id, name: row.name, delta: Number(row.delta) })));
      }
      configured.set(line.menuItemId, selected);
    }

    for (const line of newItems) {
      const item = menuById.get(line.menuItemId)!;
      const options = configured.get(line.menuItemId) ?? [];
      const unitPrice = roundCurrency(Number(item.basePrice) + options.reduce((sum, opt) => sum + opt.delta, 0));
      const lineTotal = roundCurrency(unitPrice * line.quantity);
      const orderItemId = crypto.randomUUID();

      await connection.query(
        `INSERT INTO order_items (
           id, order_id, menu_item_id, item_name_snapshot, unit_price, quantity, line_total, instructions, kot_sent
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, FALSE)`,
        [orderItemId, orderId, line.menuItemId, item.name, unitPrice, line.quantity, lineTotal, line.instructions?.trim() || null],
      );

      for (const option of options) {
        await connection.query(
          `INSERT INTO order_item_customizations (
             id, order_item_id, customization_type, variant_id, addon_id, name_snapshot, price_delta_snapshot
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            orderItemId,
            option.type === 'variant' ? 'VARIANT' : 'ADDON',
            option.type === 'variant' ? option.id : null,
            option.type === 'addon' ? option.id : null,
            option.name,
            option.delta,
          ],
        );
      }
    }

    const totals = await recalculateOrderFinancials(connection, orderId, Number(order.serviceCharge) || 0);

    await connection.commit();

    const [updatedItems] = await pool.query<RowDataPacket[]>(
      `SELECT oi.id, oi.menu_item_id AS menuItemId, oi.item_name_snapshot AS name,
              oi.unit_price AS unitPrice, oi.quantity, oi.line_total AS lineTotal,
              oi.instructions, oi.kot_sent AS kotSent
         FROM order_items oi
        WHERE oi.order_id = ?
        ORDER BY oi.id ASC`,
      [orderId],
    );

    return {
      orderId,
      orderNumber: order.orderNumber,
      orderType: order.orderType,
      status: order.status,
      ...totals,
      items: updatedItems.map((row) => ({
        id: row.id,
        menuItemId: row.menuItemId,
        name: row.name,
        unitPrice: Number(row.unitPrice),
        quantity: Number(row.quantity),
        lineTotal: Number(row.lineTotal),
        instructions: row.instructions,
        kotSent: Boolean(row.kotSent),
      })),
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}


export async function getRecentOrders(userId: string, branchId?: string) {
  const [rows] = await pool.query<RecentOrderRow[]>(
    `SELECT o.id,
            o.order_number AS orderNumber,
            t.table_number AS tableNumber,
            o.status,
            o.order_type AS orderType,
            o.payment_status AS paymentStatus,
            o.invoice_number AS invoiceNumber,
            o.grand_total AS grandTotal,
            o.created_at AS createdAt,
            (SELECT GROUP_CONCAT(oi.item_name_snapshot ORDER BY oi.item_name_snapshot SEPARATOR ', ')
               FROM order_items oi
              WHERE oi.order_id = o.id) AS itemNames
       FROM orders o
       JOIN branches b ON b.id = o.branch_id
       LEFT JOIN restaurant_tables t ON t.id = o.table_id
       JOIN restaurants r ON r.id = o.restaurant_id
                         AND r.id = b.restaurant_id
      WHERE (r.owner_user_id = ? OR EXISTS (
          SELECT 1 FROM branch_users bu
           WHERE bu.branch_id = o.branch_id AND bu.user_id = ?
             AND bu.role IN ('BRANCH_MANAGER', 'CASHIER', 'WAITER')
        ))
        AND r.status = 'active'
        AND b.status = 'active'
        AND (? IS NULL OR o.branch_id = ?)
      ORDER BY o.created_at DESC
      LIMIT 10`,
    [userId, userId, branchId ?? null, branchId ?? null],
  );

  return rows.map((row) => ({
    id: row.id,
    orderNumber: row.orderNumber,
    tableNumber: row.tableNumber,
    title: row.itemNames || `Order ${row.orderNumber}`,
    status: row.status,
    orderType: row.orderType,
    paymentStatus: row.paymentStatus || 'UNPAID',
    invoiceNumber: row.invoiceNumber,
    grandTotal: Number(row.grandTotal),
    createdAt: row.createdAt,
  }));
}

const allowedOrderTransitions: Record<string, string[]> = {
  DRAFT: ['CONFIRMED', 'KOT_SENT', 'CANCELLED'],
  CONFIRMED: ['KOT_SENT', 'PREPARING', 'CANCELLED'],
  KOT_SENT: ['PREPARING', 'READY', 'CANCELLED'],
  PREPARING: ['READY', 'SERVED', 'CANCELLED'],
  READY: ['SERVED', 'COMPLETED', 'CANCELLED'],
  SERVED: ['COMPLETED', 'CANCELLED'],
  COMPLETED: ['REFUNDED', 'CANCELLED'],
  PENDING: ['CONFIRMED', 'KOT_SENT', 'PREPARING', 'READY', 'SERVED', 'COMPLETED', 'CANCELLED'],
  CANCELLED: [],
  REFUNDED: [],
};

export async function updateOrderStatus(
  userId: string,
  orderId: string,
  nextStatus: string,
) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<OwnedOrderRow[]>(
      `SELECT o.status, o.table_id AS tableId
         FROM orders o
         JOIN branches b ON b.id = o.branch_id
         JOIN restaurants r ON r.id = b.restaurant_id AND r.id = o.restaurant_id
        WHERE o.id = ? AND b.status = 'active' AND r.status = 'active'
          AND (r.owner_user_id = ? OR EXISTS (
            SELECT 1 FROM branch_users bu
             WHERE bu.branch_id = o.branch_id AND bu.user_id = ?
               AND bu.role IN ('BRANCH_MANAGER', 'CASHIER', 'WAITER')
          ))
        LIMIT 1
        FOR UPDATE`,
      [orderId, userId, userId],
    );
    const order = rows[0];
    if (!order) throw new AppError(404, 'Order not found');
    if (!allowedOrderTransitions[order.status]?.includes(nextStatus)) {
      throw new AppError(409, `Order cannot move from ${order.status} to ${nextStatus}`);
    }

    await connection.query('UPDATE orders SET status = ? WHERE id = ?', [nextStatus, orderId]);

    // Automatic Stock Deduction Engine hook
    if (nextStatus === 'COMPLETED') {
      await deductInventoryForOrder(connection, orderId, userId);
    } else if (nextStatus === 'CANCELLED' || nextStatus === 'REFUNDED') {
      await reverseInventoryForOrder(connection, orderId, userId);
    }

    if ((nextStatus === 'COMPLETED' || nextStatus === 'CANCELLED' || nextStatus === 'REFUNDED') && order.tableId) {
      const [openOrders] = await connection.query<RowDataPacket[]>(
        `SELECT id FROM orders
          WHERE table_id = ? AND id <> ? AND status IN ('DRAFT', 'CONFIRMED', 'KOT_SENT', 'PREPARING', 'READY', 'SERVED', 'PENDING')
          LIMIT 1`,
        [order.tableId, orderId],
      );
      if (openOrders.length === 0) {
        await connection.query(
          `UPDATE restaurant_tables SET status = 'available' WHERE id = ? AND status IN ('occupied', 'cleaning')`,
          [order.tableId],
        );
      }
    }

    await connection.commit();
    return { id: orderId, status: nextStatus };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}


export async function recalculateOrderFinancials(
  connection: PoolConnection,
  orderId: string,
  serviceChargeRaw?: number,
) {
  const [ordRows] = await connection.query<Array<RowDataPacket & { serviceCharge: number }>>(
    'SELECT service_charge AS serviceCharge FROM orders WHERE id = ? LIMIT 1',
    [orderId],
  );
  const serviceCharge = roundCurrency(Math.max(0, serviceChargeRaw ?? Number(ordRows[0]?.serviceCharge ?? 0)));

  const [allItemRows] = await connection.query<Array<RowDataPacket & {
    lineTotal: number;
    taxRate: number;
  }>>(
    `SELECT oi.line_total AS lineTotal, COALESCE(mi.tax_rate, 5.00) AS taxRate
       FROM order_items oi
       LEFT JOIN menu_items mi ON mi.id = oi.menu_item_id
      WHERE oi.order_id = ? AND oi.is_voided = FALSE`,
    [orderId],
  );

  let subtotal = 0;
  const taxesByRate = new Map<number, number>();
  for (const item of allItemRows) {
    const lineTotal = Number(item.lineTotal);
    subtotal += lineTotal;
    const rate = Number(item.taxRate);
    const lineTax = roundCurrency(lineTotal * (rate / 100));
    taxesByRate.set(rate, roundCurrency((taxesByRate.get(rate) ?? 0) + lineTax));
  }
  subtotal = roundCurrency(subtotal);

  const [discountRows] = await connection.query<Array<RowDataPacket & {
    id: string;
    discountType: 'PERCENT' | 'FLAT';
    value: number;
  }>>(
    'SELECT id, discount_type AS discountType, value FROM order_discounts WHERE order_id = ? LIMIT 1',
    [orderId],
  );
  let discountTotal = 0;
  if (discountRows.length) {
    const disc = discountRows[0];
    if (disc.discountType === 'PERCENT') {
      discountTotal = roundCurrency(subtotal * (Math.max(0, Number(disc.value)) / 100));
    } else {
      discountTotal = roundCurrency(Math.min(subtotal, Math.max(0, Number(disc.value))));
    }
    await connection.query('UPDATE order_discounts SET amount = ? WHERE id = ?', [discountTotal, disc.id]);
  }

  let taxTotal = 0;
  const adjustedTaxesByRate = new Map<number, number>();
  const discountRatio = subtotal > 0 ? Math.max(0, (subtotal - discountTotal) / subtotal) : 1;

  for (const [rate, unadjustedTax] of taxesByRate.entries()) {
    const adjusted = roundCurrency(unadjustedTax * discountRatio);
    adjustedTaxesByRate.set(rate, adjusted);
    taxTotal += adjusted;
  }
  taxTotal = roundCurrency(taxTotal);

  const netBeforeRound = roundCurrency(subtotal - discountTotal + taxTotal + serviceCharge);
  const grandTotal = Math.round(netBeforeRound);
  const roundOff = roundCurrency(grandTotal - netBeforeRound);

  await connection.query(
    `UPDATE orders
        SET subtotal = ?, tax_total = ?, discount_total = ?,
            service_charge = ?, round_off = ?, grand_total = ?
      WHERE id = ?`,
    [subtotal, taxTotal, discountTotal, serviceCharge, roundOff, grandTotal, orderId],
  );

  await connection.query('DELETE FROM order_taxes WHERE order_id = ?', [orderId]);
  for (const [rate, taxAmount] of adjustedTaxesByRate.entries()) {
    if (taxAmount > 0) {
      const halfRate = roundCurrency(rate / 2);
      const halfAmount = roundCurrency(taxAmount / 2);
      const remainderAmount = roundCurrency(taxAmount - halfAmount);
      await connection.query(
        `INSERT INTO order_taxes (id, order_id, tax_name, rate, amount) VALUES (?, ?, 'CGST', ?, ?)`,
        [crypto.randomUUID(), orderId, halfRate, halfAmount],
      );
      await connection.query(
        `INSERT INTO order_taxes (id, order_id, tax_name, rate, amount) VALUES (?, ?, 'SGST', ?, ?)`,
        [crypto.randomUUID(), orderId, halfRate, remainderAmount],
      );
    }
  }

  return { subtotal, taxTotal, discountTotal, serviceCharge, roundOff, grandTotal };
}

export async function transferOrderTable(userId: string, orderId: string, targetTableId: string) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [orderRows] = await connection.query<RowDataPacket[]>(
      `SELECT o.id, o.branch_id AS branchId, o.table_id AS oldTableId, o.order_type AS orderType,
              o.status, o.payment_status AS paymentStatus, t.table_number AS oldTableNumber
         FROM orders o
         LEFT JOIN restaurant_tables t ON t.id = o.table_id
        WHERE o.id = ? FOR UPDATE`,
      [orderId],
    );
    const order = orderRows[0];
    if (!order) throw new AppError(404, 'Order not found');
    await requireBranchPermission(userId, order.branchId, 'orders.manage');

    if (order.orderType !== 'DINE_IN') throw new AppError(400, 'Only Dine-In orders can be transferred');
    if (order.paymentStatus === 'PAID' || ['COMPLETED', 'CANCELLED', 'MERGED'].includes(order.status)) {
      throw new AppError(409, 'Cannot transfer a closed or paid order');
    }
    if (order.oldTableId === targetTableId) {
      throw new AppError(400, 'Order is already on this table');
    }

    const [targetRows] = await connection.query<RowDataPacket[]>(
      `SELECT t.id, t.table_number AS tableNumber, t.status
         FROM restaurant_tables t
         JOIN dining_areas da ON da.id = t.dining_area_id
        WHERE t.id = ? AND da.branch_id = ? LIMIT 1 FOR UPDATE`,
      [targetTableId, order.branchId],
    );
    const targetTable = targetRows[0];
    if (!targetTable) throw new AppError(404, 'Target table not found in this branch');
    if (targetTable.status !== 'available') {
      throw new AppError(409, `Target table T${targetTable.tableNumber} is currently ${targetTable.status}`);
    }

    if (order.oldTableId) {
      await connection.query(
        `UPDATE restaurant_tables SET status = 'available' WHERE id = ?`,
        [order.oldTableId],
      );
    }
    await connection.query(
      `UPDATE restaurant_tables SET status = 'occupied' WHERE id = ?`,
      [targetTableId],
    );
    await connection.query('UPDATE orders SET table_id = ? WHERE id = ?', [targetTableId, orderId]);

    const transferNote = `Moved from T${order.oldTableNumber || '?'} → T${targetTable.tableNumber}`;
    await connection.query(
      `UPDATE kots SET transfer_note = ? WHERE order_id = ? AND status NOT IN ('Completed', 'Cancelled')`,
      [transferNote, orderId],
    );

    await connection.commit();
    emitBranchEvent(order.branchId, 'order.updated', { orderId, action: 'transfer', targetTableId, transferNote });
    await logAudit({
      actorUserId: userId,
      branchId: order.branchId,
      module: 'ORDERS',
      action: 'TRANSFER_TABLE',
      recordId: orderId,
      oldValue: { tableId: order.oldTableId, tableNumber: order.oldTableNumber },
      newValue: { tableId: targetTableId, tableNumber: targetTable.tableNumber },
    });

    return { orderId, targetTableId, targetTableNumber: targetTable.tableNumber, transferNote };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}


export async function mergeOrders(userId: string, sourceOrderId: string, targetOrderId: string) {
  if (sourceOrderId === targetOrderId) {
    throw new AppError(400, 'Source and target orders must be different');
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT id, branch_id AS branchId, table_id AS tableId, status, payment_status AS paymentStatus,
              order_number AS orderNumber
         FROM orders WHERE id IN (?, ?) FOR UPDATE`,
      [sourceOrderId, targetOrderId],
    );
    const source = rows.find((r) => r.id === sourceOrderId);
    const target = rows.find((r) => r.id === targetOrderId);
    if (!source || !target) throw new AppError(404, 'One or both orders not found');
    if (source.branchId !== target.branchId) throw new AppError(400, 'Orders belong to different branches');

    await requireBranchPermission(userId, source.branchId, 'orders.manage');

    for (const o of [source, target]) {
      if (o.paymentStatus === 'PAID' || ['COMPLETED', 'CANCELLED', 'MERGED'].includes(o.status)) {
        throw new AppError(409, `Order #${o.orderNumber} is already closed or paid`);
      }
    }

    await connection.query('UPDATE order_items SET order_id = ? WHERE order_id = ?', [targetOrderId, sourceOrderId]);

    const [maxSeqRows] = await connection.query<RowDataPacket[]>(
      'SELECT COALESCE(MAX(kot_sequence), 0) AS maxSeq FROM kots WHERE order_id = ?',
      [targetOrderId],
    );
    let nextSeq = Number(maxSeqRows[0]?.maxSeq ?? 0) + 1;
    const [sourceKots] = await connection.query<RowDataPacket[]>(
      'SELECT id FROM kots WHERE order_id = ? ORDER BY kot_sequence ASC',
      [sourceOrderId],
    );
    for (const k of sourceKots) {
      await connection.query(
        'UPDATE kots SET order_id = ?, kot_sequence = ? WHERE id = ?',
        [targetOrderId, nextSeq++, k.id],
      );
    }

    const updatedTotals = await recalculateOrderFinancials(connection, targetOrderId);

    await connection.query(
      `UPDATE orders
          SET status = 'MERGED', subtotal = 0, tax_total = 0, discount_total = 0, service_charge = 0, round_off = 0, grand_total = 0
        WHERE id = ?`,
      [sourceOrderId],
    );
    if (source.tableId && source.tableId !== target.tableId) {
      await connection.query(`UPDATE restaurant_tables SET status = 'available' WHERE id = ?`, [source.tableId]);
    }

    await connection.commit();
    emitBranchEvent(source.branchId, 'order.updated', { sourceOrderId, targetOrderId, action: 'merge' });
    await logAudit({
      actorUserId: userId,
      branchId: source.branchId,
      module: 'ORDERS',
      action: 'MERGE_ORDERS',
      recordId: targetOrderId,
      oldValue: { sourceOrderId, sourceOrderNumber: source.orderNumber },
      newValue: { targetOrderId, targetOrderNumber: target.orderNumber, ...updatedTotals },
    });

    return { sourceOrderId, targetOrderId, ...updatedTotals };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}


export async function splitOrder(
  userId: string,
  orderId: string,
  input: { mode: 'ITEMS' | 'EQUAL'; itemIds?: string[]; equalParts?: number },
) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [orders] = await connection.query<RowDataPacket[]>(
      `SELECT * FROM orders WHERE id = ? FOR UPDATE`,
      [orderId],
    );
    const parent = orders[0];
    if (!parent) throw new AppError(404, 'Order not found');
    await requireBranchPermission(userId, parent.branch_id, 'orders.manage');

    if (parent.payment_status === 'PAID' || ['COMPLETED', 'CANCELLED', 'MERGED'].includes(parent.status)) {
      throw new AppError(409, 'Cannot split a closed or paid order');
    }

    const createdChildOrders: Array<{ id: string; orderNumber: string; grandTotal: number }> = [];

    if (input.mode === 'EQUAL') {
      const parts = input.equalParts ?? 2;
      const origGrand = Number(parent.grand_total);
      const origSub = Number(parent.subtotal);
      const origTax = Number(parent.tax_total);
      const origDisc = Number(parent.discount_total);
      const origSvc = Number(parent.service_charge);

      const perGrand = Math.floor(origGrand / parts);
      const perSub = roundCurrency(origSub / parts);
      const perTax = roundCurrency(origTax / parts);
      const perDisc = roundCurrency(origDisc / parts);
      const perSvc = roundCurrency(origSvc / parts);

      for (let i = 1; i < parts; i++) {
        const childId = crypto.randomUUID();
        const childNumber = `${parent.order_number}-S${i}`;
        await connection.query(
          `INSERT INTO orders (
             id, restaurant_id, branch_id, table_id, customer_id, order_number, order_type, status,
             subtotal, tax_total, discount_total, service_charge, round_off, grand_total,
             payment_status, notes, customer_name, customer_phone, created_by_id
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0.00, ?, 'UNPAID', ?, ?, ?, ?)`,
          [
            childId,
            parent.restaurant_id,
            parent.branch_id,
            parent.table_id,
            parent.customer_id,
            childNumber,
            parent.order_type,
            parent.status,
            perSub,
            perTax,
            perDisc,
            perSvc,
            perGrand,
            `Split ${i + 1}/${parts} from #${parent.order_number}`,
            parent.customer_name,
            parent.customer_phone,
            userId,
          ],
        );
        createdChildOrders.push({ id: childId, orderNumber: childNumber, grandTotal: perGrand });
      }

      const remGrand = origGrand - perGrand * (parts - 1);
      const remSub = roundCurrency(origSub - perSub * (parts - 1));
      const remTax = roundCurrency(origTax - perTax * (parts - 1));
      const remDisc = roundCurrency(origDisc - perDisc * (parts - 1));
      const remSvc = roundCurrency(origSvc - perSvc * (parts - 1));

      await connection.query(
        `UPDATE orders
            SET subtotal = ?, tax_total = ?, discount_total = ?, service_charge = ?, grand_total = ?
          WHERE id = ?`,
        [remSub, remTax, remDisc, remSvc, remGrand, orderId],
      );
    } else {
      const itemIds = input.itemIds ?? [];
      if (itemIds.length === 0) throw new AppError(400, 'Select at least one item to split into a new bill');

      const [allItems] = await connection.query<RowDataPacket[]>(
        'SELECT id FROM order_items WHERE order_id = ? AND is_voided = FALSE',
        [orderId],
      );
      if (itemIds.length >= allItems.length) {
        throw new AppError(400, 'Cannot move all items; leave at least one item on the original order');
      }

      const childId = crypto.randomUUID();
      const childNumber = `${parent.order_number}-S${Date.now().toString(36).slice(-3).toUpperCase()}`;

      await connection.query(
        `INSERT INTO orders (
           id, restaurant_id, branch_id, table_id, customer_id, order_number, order_type, status,
           subtotal, tax_total, discount_total, service_charge, round_off, grand_total,
           payment_status, notes, customer_name, customer_phone, created_by_id
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 'UNPAID', ?, ?, ?, ?)`,
        [
          childId,
          parent.restaurant_id,
          parent.branch_id,
          parent.table_id,
          parent.customer_id,
          childNumber,
          parent.order_type,
          parent.status,
          `Split bill from #${parent.order_number}`,
          parent.customer_name,
          parent.customer_phone,
          userId,
        ],
      );

      const marks = itemIds.map(() => '?').join(',');
      await connection.query(
        `UPDATE order_items SET order_id = ? WHERE order_id = ? AND id IN (${marks})`,
        [childId, orderId, ...itemIds],
      );

      await recalculateOrderFinancials(connection, orderId);
      const childTotals = await recalculateOrderFinancials(connection, childId, 0);
      createdChildOrders.push({ id: childId, orderNumber: childNumber, grandTotal: childTotals.grandTotal });
    }

    await connection.commit();
    emitBranchEvent(parent.branch_id, 'order.updated', { orderId, action: 'split', childOrders: createdChildOrders });
    return { parentOrderId: orderId, childOrders: createdChildOrders };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function getLiveTokens(branchId: string) {
  const [branchRows] = await pool.query<RowDataPacket[]>(
    "SELECT id, name FROM branches WHERE id = ? AND status = 'active' LIMIT 1",
    [branchId],
  );
  if (!branchRows.length) throw new AppError(404, 'Branch not found');

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT o.id, o.token_number AS tokenNumber, o.order_number AS orderNumber,
            o.order_type AS orderType, o.status, o.created_at AS createdAt,
            CASE
              WHEN EXISTS (SELECT 1 FROM kots k WHERE k.order_id = o.id AND k.status IN ('New', 'Accepted', 'Preparing')) THEN 'PREPARING'
              WHEN EXISTS (SELECT 1 FROM kots k WHERE k.order_id = o.id AND k.status IN ('Ready', 'Completed')) THEN 'READY'
              WHEN o.status IN ('READY', 'SERVED', 'COMPLETED') THEN 'READY'
              ELSE 'PREPARING'
            END AS displayStage
       FROM orders o
      WHERE o.branch_id = ?
        AND o.token_number IS NOT NULL
        AND DATE(o.created_at) = CURDATE()
        AND o.status NOT IN ('CANCELLED', 'MERGED')
      ORDER BY o.token_number DESC
      LIMIT 40`,
    [branchId],
  );

  const preparing = rows
    .filter((r) => r.displayStage === 'PREPARING')
    .map((r) => ({
      id: r.id,
      tokenNumber: Number(r.tokenNumber),
      orderNumber: r.orderNumber,
      orderType: r.orderType,
      createdAt: r.createdAt,
    }));

  const ready = rows
    .filter((r) => r.displayStage === 'READY')
    .map((r) => ({
      id: r.id,
      tokenNumber: Number(r.tokenNumber),
      orderNumber: r.orderNumber,
      orderType: r.orderType,
      createdAt: r.createdAt,
    }));

  return {
    branchId,
    branchName: branchRows[0].name,
    preparing,
    ready,
  };
}
