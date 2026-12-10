import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { requireBranchPermission } from '../organization/branch-access';
import { verifyBranchManagerPin } from '../organization/org.service';
import { recalculateOrderFinancials } from '../orders/orders.service';
import { logAudit } from '../audit/audit.service';
import { emitBranchEvent } from '../../utils/realtime';

interface OrderRow extends RowDataPacket {
  id: string;
  branchId: string;
  orderNumber: string;
  status: string;
}

const allowedNext: Record<string, string[]> = {
  New: ['Accepted', 'Completed', 'Cancelled'],
  Accepted: ['Preparing', 'Completed', 'Cancelled'],
  Preparing: ['Ready', 'Completed', 'Cancelled'],
  Ready: ['Completed'],
  Completed: [],
  Cancelled: [],
};

export async function listKots(userId: string, branchId: string, stationId?: string) {
  const access = await requireBranchPermission(userId, branchId, 'kots.view');
  const isKitchenStaff = access.role === 'KITCHEN_STAFF';
  const params: any[] = [branchId];
  let stationClause = '';
  if (stationId) {
    stationClause = ' AND k.station_id = ?';
    params.push(stationId);
  }

  const [kotRows] = await pool.query<RowDataPacket[]>(
    `SELECT k.id, k.branch_id AS branchId, k.order_id AS orderId,
            k.kot_number AS kotNumber, k.kot_sequence AS kotSequence,
            k.station_id AS stationId, ks.name AS stationName, ks.code AS stationCode,
            k.status, k.transfer_note AS transferNote, k.sent_at AS sentAt,
            k.ready_at AS readyAt, k.sent_by_id AS sentById,
            o.order_number AS orderNumber, t.table_number AS tableNumber,
            sender.name AS sentBy
       FROM kots k
       JOIN orders o ON o.id = k.order_id AND o.branch_id = k.branch_id
       LEFT JOIN restaurant_tables t ON t.id = o.table_id
       LEFT JOIN kitchen_stations ks ON ks.id = k.station_id
       JOIN users sender ON sender.id = k.sent_by_id
      WHERE k.branch_id = ? ${stationClause}
      ORDER BY k.sent_at ASC`,
    params,
  );

  if (kotRows.length === 0) return [];

  const kotIds = kotRows.map((r) => String(r.id));
  const kotPlaceholders = kotIds.map(() => '?').join(',');
  const [itemRows] = await pool.query<RowDataPacket[]>(
    `SELECT ki.id, ki.kot_id AS kotId, ki.order_item_id AS orderItemId,
            oi.item_name_snapshot AS name, ki.quantity,
            ki.status, ki.instructions, ki.void_reason AS voidReason
       FROM kot_items ki
       JOIN order_items oi ON oi.id = ki.order_item_id
      WHERE ki.kot_id IN (${kotPlaceholders})
      ORDER BY ki.id ASC`,
    kotIds,
  );

  const orderItemIds = [...new Set(itemRows.map((it) => String(it.orderItemId)))];
  const customizationsByOrderItem = new Map<string, Array<Record<string, unknown>>>();

  if (orderItemIds.length > 0) {
    const oiPlaceholders = orderItemIds.map(() => '?').join(',');
    const [custRows] = await pool.query<RowDataPacket[]>(
      `SELECT oc.order_item_id AS orderItemId,
              oc.name_snapshot AS name,
              oc.customization_type AS type,
              oc.price_delta_snapshot AS priceDelta
         FROM order_item_customizations oc
        WHERE oc.order_item_id IN (${oiPlaceholders})`,
      orderItemIds,
    );
    for (const c of custRows) {
      const key = String(c.orderItemId);
      const list = customizationsByOrderItem.get(key) ?? [];
      list.push(
        isKitchenStaff
          ? { name: c.name, type: c.type }
          : { name: c.name, type: c.type, priceDelta: c.priceDelta },
      );
      customizationsByOrderItem.set(key, list);
    }
  }

  const itemsByKot = new Map<string, Array<Record<string, unknown>>>();
  for (const it of itemRows) {
    const kId = String(it.kotId);
    const list = itemsByKot.get(kId) ?? [];
    list.push({
      id: it.id,
      orderItemId: it.orderItemId,
      name: it.name,
      quantity: it.quantity,
      status: it.status,
      instructions: it.instructions,
      voidReason: it.voidReason,
      customizations: customizationsByOrderItem.get(String(it.orderItemId)) ?? [],
    });
    itemsByKot.set(kId, list);
  }

  return kotRows.map((row) => ({
    ...row,
    kotSequence: Number(row.kotSequence || 1),
    items: itemsByKot.get(String(row.id)) ?? [],
  }));
}

export async function createKot(userId: string, orderId: string, instructions: Record<string, string> = {}) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [orders] = await connection.query<OrderRow[]>(
      `SELECT id, branch_id AS branchId, order_number AS orderNumber, status
         FROM orders WHERE id = ? FOR UPDATE`,
      [orderId],
    );
    const order = orders[0];
    if (!order) throw new AppError(404, 'Order not found');
    await requireBranchPermission(userId, order.branchId, 'kots.send');

    const validOrderStatuses = ['DRAFT', 'CONFIRMED', 'KOT_SENT', 'PREPARING', 'READY', 'SERVED', 'PENDING'];
    if (!validOrderStatuses.includes(order.status)) {
      throw new AppError(409, `Cannot send KOT for order in ${order.status} status`);
    }

    // Fetch ONLY unsent items (kot_sent = FALSE)
    const [unsentItems] = await connection.query<Array<RowDataPacket & {
      id: string;
      menuItemId: string;
      quantity: number;
      instructions: string | null;
      stationId: string | null;
      stationName: string | null;
      stationCode: string | null;
    }>>(
      `SELECT oi.id, oi.menu_item_id AS menuItemId, oi.quantity, oi.instructions,
              COALESCE(mi.kitchen_station_id, c.kitchen_station_id) AS stationId,
              ks.name AS stationName, ks.code AS stationCode
         FROM order_items oi
         JOIN menu_items mi ON mi.id = oi.menu_item_id
         LEFT JOIN categories c ON c.id = mi.category_id
         LEFT JOIN kitchen_stations ks ON ks.id = COALESCE(mi.kitchen_station_id, c.kitchen_station_id)
        WHERE oi.order_id = ? AND oi.kot_sent = FALSE
        ORDER BY oi.id
        FOR UPDATE`,
      [orderId],
    );

    if (!unsentItems.length) {
      throw new AppError(400, 'All items for this order have already been sent to the kitchen');
    }

    // Get current maximum kot_sequence for this order
    const [seqRows] = await connection.query<Array<RowDataPacket & { maxSeq: number }>>(
      'SELECT COALESCE(MAX(kot_sequence), 0) AS maxSeq FROM kots WHERE order_id = ?',
      [orderId],
    );
    let nextSeq = Number(seqRows[0]?.maxSeq ?? 0) + 1;

    // Group items by stationId (can be null for general/main kitchen)
    const stationGroups = new Map<string | null, typeof unsentItems>();
    for (const item of unsentItems) {
      const key = item.stationId || null;
      const list = stationGroups.get(key) ?? [];
      list.push(item);
      stationGroups.set(key, list);
    }

    const createdKots: Array<{
      id: string;
      branchId: string;
      orderId: string;
      kotNumber: string;
      kotSequence: number;
      stationId: string | null;
      stationName: string | null;
      status: string;
      itemCount: number;
    }> = [];

    for (const [stationId, groupItems] of stationGroups.entries()) {
      const kotId = crypto.randomUUID();
      const stationCode = groupItems[0]?.stationCode ? `${groupItems[0].stationCode}-` : '';
      const kotNumber = `KOT-${order.orderNumber}-${stationCode}${nextSeq}`;

      await connection.query(
        `INSERT INTO kots (id, branch_id, order_id, kot_number, kot_sequence, station_id, status, sent_by_id)
         VALUES (?, ?, ?, ?, ?, ?, 'New', ?)`,
        [kotId, order.branchId, orderId, kotNumber, nextSeq, stationId, userId],
      );

      for (const item of groupItems) {
        const itemInstructions = instructions[item.id] ?? item.instructions ?? null;
        await connection.query(
          `INSERT INTO kot_items (id, kot_id, order_item_id, quantity, status, instructions)
           VALUES (?, ?, ?, ?, 'New', ?)`,
          [crypto.randomUUID(), kotId, item.id, item.quantity, itemInstructions],
        );
      }

      createdKots.push({
        id: kotId,
        branchId: order.branchId,
        orderId,
        kotNumber,
        kotSequence: nextSeq,
        stationId,
        stationName: groupItems[0]?.stationName ?? null,
        status: 'New',
        itemCount: groupItems.length,
      });

      nextSeq++;
    }

    // Mark all these items as kot_sent = TRUE
    const unsentIds = unsentItems.map((i) => i.id);
    const idPlaceholders = unsentIds.map(() => '?').join(',');
    await connection.query(
      `UPDATE order_items SET kot_sent = TRUE WHERE id IN (${idPlaceholders})`,
      unsentIds,
    );

    // Advance order status to KOT_SENT if currently DRAFT, CONFIRMED, or PENDING
    let newOrderStatus = order.status;
    if (['DRAFT', 'CONFIRMED', 'PENDING'].includes(order.status)) {
      await connection.query("UPDATE orders SET status = 'KOT_SENT' WHERE id = ?", [orderId]);
      newOrderStatus = 'KOT_SENT';
    }

    await connection.commit();
    emitBranchEvent(order.branchId, 'kot.created', {
      orderId,
      kots: createdKots,
      kotNumber: createdKots[0]?.kotNumber ?? '',
    });
    return {
      kots: createdKots,
      kotNumber: createdKots[0]?.kotNumber ?? '', // backward compatibility
      kotSequence: createdKots[0]?.kotSequence ?? 1,
      totalSentItems: unsentItems.length,
      orderStatus: newOrderStatus,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function updateKotItemStatus(userId: string, itemId: string, nextStatus: string) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT ki.status AS itemStatus, ki.kot_id AS kotId, k.branch_id AS branchId
         FROM kot_items ki JOIN kots k ON k.id = ki.kot_id
        WHERE ki.id = ? FOR UPDATE`,
      [itemId],
    );
    const item = rows[0];
    if (!item) throw new AppError(404, 'KOT item not found');
    const access = await requireBranchPermission(userId, item.branchId, 'kots.manage');
    if (!allowedNext[item.itemStatus]?.includes(nextStatus)) {
      throw new AppError(409, `KOT item cannot move from ${item.itemStatus} to ${nextStatus}`);
    }
    if (nextStatus === 'Cancelled' && access.role === 'KITCHEN_STAFF') {
      throw new AppError(403, 'Only a branch manager can cancel a KOT item');
    }

    await connection.query('UPDATE kot_items SET status = ? WHERE id = ?', [nextStatus, itemId]);
    const [items] = await connection.query<RowDataPacket[]>(
      'SELECT status FROM kot_items WHERE kot_id = ?', [item.kotId],
    );
    const activeItems = items.filter((row) => row.status !== 'Cancelled');
    const progression = ['New', 'Accepted', 'Preparing', 'Ready', 'Completed'];
    const kotStatus = activeItems.length === 0
      ? 'Cancelled'
      : progression.find((status) => activeItems.some((row) => row.status === status)) ?? 'New';
    await connection.query(
      `UPDATE kots SET status = ?, ready_at =
         CASE WHEN ? IN ('Ready', 'Completed') THEN COALESCE(ready_at, CURRENT_TIMESTAMP) ELSE ready_at END
       WHERE id = ?`,
      [kotStatus, kotStatus, item.kotId],
    );
    await connection.commit();
    emitBranchEvent(item.branchId, 'kot.updated', { itemId, status: nextStatus, kotStatus });
    return { id: itemId, status: nextStatus, kotStatus };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function voidKotItem(userId: string, itemId: string, reason: string, managerPin?: string | null) {
  const cleanReason = reason.trim();
  if (!cleanReason) throw new AppError(400, 'Void reason is required');

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT ki.id, ki.status AS itemStatus, ki.kot_id AS kotId, ki.order_item_id AS orderItemId,
              ki.quantity AS voidedQty, k.branch_id AS branchId, k.order_id AS orderId,
              oi.item_name_snapshot AS itemName, o.payment_status AS paymentStatus
         FROM kot_items ki
         JOIN kots k ON k.id = ki.kot_id
         JOIN order_items oi ON oi.id = ki.order_item_id
         JOIN orders o ON o.id = k.order_id
        WHERE ki.id = ? FOR UPDATE`,
      [itemId],
    );
    const row = rows[0];
    if (!row) throw new AppError(404, 'KOT item not found');
    const access = await requireBranchPermission(userId, row.branchId, 'orders.manage');
    if (['WAITER', 'KITCHEN_STAFF'].includes(access.role)) {
      throw new AppError(403, 'Forbidden: Waiters and Kitchen staff cannot void KOT items');
    }

    let approvedById: string | null = null;
    if (access.role === 'CASHIER') {
      approvedById = await verifyBranchManagerPin(row.branchId, managerPin);
      if (!approvedById) {
        throw new AppError(403, 'Valid Manager PIN is required for Cashier to void a KOT item');
      }
    }

    if (row.paymentStatus === 'PAID') {
      throw new AppError(409, 'Cannot void an item on an already paid order');
    }
    if (row.itemStatus === 'Cancelled') {
      throw new AppError(409, 'This KOT item is already voided');
    }

    await connection.query(
      `UPDATE kot_items SET status = 'Cancelled', void_reason = ? WHERE id = ?`,
      [cleanReason, itemId],
    );
    await connection.query(
      `UPDATE order_items SET is_voided = TRUE WHERE id = ?`,
      [row.orderItemId],
    );

    const voidLogId = crypto.randomUUID();
    await connection.query(
      `INSERT INTO kot_void_logs (id, branch_id, order_id, kot_item_id, item_name, voided_qty, reason, voided_by_id, approved_by_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [voidLogId, row.branchId, row.orderId, itemId, row.itemName, row.voidedQty, cleanReason, userId, approvedById],
    );

    const [kotItems] = await connection.query<RowDataPacket[]>(
      'SELECT status FROM kot_items WHERE kot_id = ?',
      [row.kotId],
    );
    const activeItems = kotItems.filter((i) => i.status !== 'Cancelled');
    const progression = ['New', 'Accepted', 'Preparing', 'Ready', 'Completed'];
    const kotStatus = activeItems.length === 0
      ? 'Cancelled'
      : progression.find((s) => activeItems.some((i) => i.status === s)) ?? 'New';

    await connection.query('UPDATE kots SET status = ? WHERE id = ?', [kotStatus, row.kotId]);

    const totals = await recalculateOrderFinancials(connection, row.orderId);
    await connection.commit();

    await logAudit({
      actorUserId: userId,
      branchId: row.branchId,
      module: 'KOT',
      action: 'VOID_KOT_ITEM',
      recordId: itemId,
      newValue: { orderId: row.orderId, itemName: row.itemName, voidedQty: row.voidedQty, reason: cleanReason },
    });

    emitBranchEvent(row.branchId, 'kot.voided', {
      itemId,
      orderId: row.orderId,
      kotStatus,
      reason: cleanReason,
    });

    return { id: itemId, voidLogId, status: 'Cancelled', kotStatus, reason: cleanReason, ...totals };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function listVoidLogs(userId: string, branchId: string) {
  const access = await requireBranchPermission(userId, branchId, 'kots.manage');
  if (!['OWNER', 'BRANCH_MANAGER'].includes(access.role)) {
    throw new AppError(403, 'Only Owner or Branch Manager can view KOT void logs');
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT l.id, l.branch_id AS branchId, l.order_id AS orderId, l.kot_item_id AS kotItemId,
            l.item_name AS itemName, l.voided_qty AS voidedQty, l.reason,
            l.created_at AS createdAt, u.name AS voidedByName,
            au.name AS approvedByName, o.order_number AS orderNumber
       FROM kot_void_logs l
       JOIN users u ON u.id = l.voided_by_id
       LEFT JOIN users au ON au.id = l.approved_by_id
       JOIN orders o ON o.id = l.order_id
      WHERE l.branch_id = ?
      ORDER BY l.created_at DESC
      LIMIT 100`,
    [branchId],
  );
  return rows.map((r) => ({ ...r, voidedQty: Number(r.voidedQty) }));
}

export async function acceptAndClearKot(userId: string, kotId: string) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      'SELECT id, branch_id AS branchId, status FROM kots WHERE id = ? FOR UPDATE',
      [kotId],
    );
    const kot = rows[0];
    if (!kot) throw new AppError(404, 'KOT not found');
    await requireBranchPermission(userId, kot.branchId, 'kots.manage');

    if (kot.status === 'Cancelled') {
      throw new AppError(409, 'Cancelled KOT cannot be accepted');
    }

    await connection.query(
      `UPDATE kot_items SET status = 'Completed' WHERE kot_id = ? AND status <> 'Cancelled'`,
      [kotId],
    );
    await connection.query(
      `UPDATE kots SET status = 'Completed', ready_at = COALESCE(ready_at, CURRENT_TIMESTAMP) WHERE id = ?`,
      [kotId],
    );

    await connection.commit();
    emitBranchEvent(kot.branchId, 'kot.updated', { kotId, status: 'Completed' });
    return { id: kotId, status: 'Completed' };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// Kitchen Stations CRUD
export async function listKitchenStations(userId: string, branchId: string) {
  await requireBranchPermission(userId, branchId, 'kots.view');
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, branch_id AS branchId, name, code, is_active AS isActive, created_at AS createdAt
       FROM kitchen_stations
      WHERE branch_id = ?
      ORDER BY name ASC`,
    [branchId],
  );
  return rows.map((r) => ({
    id: r.id,
    branchId: r.branchId,
    name: r.name,
    code: r.code,
    isActive: Boolean(r.isActive),
    createdAt: r.createdAt,
  }));
}

export async function createKitchenStation(
  userId: string,
  input: { branchId: string; name: string; code: string; isActive?: boolean },
) {
  await requireBranchPermission(userId, input.branchId, 'kots.manage');
  const id = crypto.randomUUID();
  const code = input.code.trim().toUpperCase();
  await pool.query(
    `INSERT INTO kitchen_stations (id, branch_id, name, code, is_active)
     VALUES (?, ?, ?, ?, ?)`,
    [id, input.branchId, input.name.trim(), code, input.isActive ?? true],
  );
  return { id, branchId: input.branchId, name: input.name.trim(), code, isActive: input.isActive ?? true };
}

export async function updateKitchenStation(
  userId: string,
  stationId: string,
  input: { name?: string; code?: string; isActive?: boolean },
) {
  const [stationRows] = await pool.query<RowDataPacket[]>(
    'SELECT branch_id AS branchId FROM kitchen_stations WHERE id = ?',
    [stationId],
  );
  if (!stationRows.length) throw new AppError(404, 'Kitchen station not found');
  await requireBranchPermission(userId, stationRows[0].branchId, 'kots.manage');

  const updates: string[] = [];
  const values: any[] = [];
  if (input.name !== undefined) {
    updates.push('name = ?');
    values.push(input.name.trim());
  }
  if (input.code !== undefined) {
    updates.push('code = ?');
    values.push(input.code.trim().toUpperCase());
  }
  if (input.isActive !== undefined) {
    updates.push('is_active = ?');
    values.push(input.isActive);
  }
  if (updates.length) {
    values.push(stationId);
    await pool.query(`UPDATE kitchen_stations SET ${updates.join(', ')} WHERE id = ?`, values);
  }
  return { id: stationId, ...input };
}

export async function deleteKitchenStation(userId: string, stationId: string) {
  const [stationRows] = await pool.query<RowDataPacket[]>(
    'SELECT branch_id AS branchId FROM kitchen_stations WHERE id = ?',
    [stationId],
  );
  if (!stationRows.length) throw new AppError(404, 'Kitchen station not found');
  await requireBranchPermission(userId, stationRows[0].branchId, 'kots.manage');
  await pool.query('DELETE FROM kitchen_stations WHERE id = ?', [stationId]);
  return { success: true, id: stationId };
}
