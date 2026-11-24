import crypto from 'crypto';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { requireBranchPermission } from '../organization/branch-access';
import type { z } from 'zod';
import type {
  createInventoryItemSchema,
  updateInventoryItemSchema,
  recordMovementSchema,
  createTransferSchema,
  dispatchTransferSchema,
  receiveTransferSchema,
} from './inventory.schemas';

export interface StockMovementInput {
  restaurantId: string;
  branchId: string;
  inventoryItemId: string;
  movementType:
    | 'OPENING'
    | 'PURCHASE_IN'
    | 'SALE_DEDUCTION'
    | 'ADJUSTMENT'
    | 'WASTAGE'
    | 'TRANSFER_OUT'
    | 'TRANSFER_IN';
  qtyDelta: number;
  unitCost?: number | null;
  referenceType?: string | null;
  referenceId?: string | null;
  notes?: string | null;
  createdById?: string | null;
}

export async function recordStockMovement(connection: PoolConnection, input: StockMovementInput) {
  // 1. Lock item definition
  const [itemRows] = await connection.query<Array<RowDataPacket & {
    id: string;
    name: string;
    allow_negative_stock: number;
  }>>(
    'SELECT id, name, allow_negative_stock FROM inventory_items WHERE id = ? FOR UPDATE',
    [input.inventoryItemId],
  );

  const item = itemRows[0];
  if (!item) throw new AppError(404, 'Inventory item not found');

  // 2. Lock branch inventory row
  const [stockRows] = await connection.query<Array<RowDataPacket & {
    on_hand_qty: number;
    avg_unit_cost: number;
  }>>(
    'SELECT on_hand_qty, avg_unit_cost FROM branch_inventory WHERE branch_id = ? AND inventory_item_id = ? FOR UPDATE',
    [input.branchId, input.inventoryItemId],
  );

  const currentQty = Number(stockRows[0]?.on_hand_qty ?? 0);
  const currentAvgCost = Number(stockRows[0]?.avg_unit_cost ?? 0);
  const newQty = Math.round((currentQty + input.qtyDelta) * 1000) / 1000;

  if (newQty < 0 && !Boolean(item.allow_negative_stock)) {
    throw new AppError(
      400,
      `Insufficient stock for "${item.name}". Current: ${currentQty}, delta: ${input.qtyDelta}`,
    );
  }

  // Calculate moving weighted average unit cost on positive incoming stock
  let newAvgCost = currentAvgCost;
  if (input.qtyDelta > 0 && input.unitCost !== undefined && input.unitCost !== null && input.unitCost > 0) {
    const currentTotalValue = Math.max(0, currentQty) * currentAvgCost;
    const addedValue = input.qtyDelta * input.unitCost;
    newAvgCost = newQty > 0 ? Math.round(((currentTotalValue + addedValue) / newQty) * 100) / 100 : input.unitCost;
  }

  // 3. Upsert branch_inventory
  await connection.query(
    `INSERT INTO branch_inventory (branch_id, inventory_item_id, on_hand_qty, avg_unit_cost)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       on_hand_qty = VALUES(on_hand_qty),
       avg_unit_cost = VALUES(avg_unit_cost)`,
    [input.branchId, input.inventoryItemId, newQty, newAvgCost],
  );

  // 4. Append to immutable ledger
  const txId = crypto.randomUUID();
  await connection.query(
    `INSERT INTO inventory_transactions
       (id, restaurant_id, branch_id, inventory_item_id, movement_type, qty_delta, unit_cost, reference_type, reference_id, notes, created_by_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      txId,
      input.restaurantId,
      input.branchId,
      input.inventoryItemId,
      input.movementType,
      input.qtyDelta,
      input.unitCost ?? null,
      input.referenceType ?? null,
      input.referenceId ?? null,
      input.notes ?? null,
      input.createdById ?? null,
    ],
  );

  return {
    transactionId: txId,
    onHandQty: newQty,
    avgUnitCost: newAvgCost,
  };
}

// -------------------------------------------------------------
// Inventory Items Management
// -------------------------------------------------------------

export async function listInventoryItems(restaurantId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM inventory_items WHERE restaurant_id = ? ORDER BY name ASC',
    [restaurantId],
  );
  return rows.map((r) => ({
    id: r.id,
    restaurantId: r.restaurant_id,
    name: r.name,
    sku: r.sku,
    unit: r.unit,
    reorderLevel: Number(r.reorder_level),
    allowNegativeStock: Boolean(r.allow_negative_stock),
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function createInventoryItem(
  restaurantId: string,
  input: z.infer<typeof createInventoryItemSchema>,
) {
  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO inventory_items (id, restaurant_id, name, sku, unit, reorder_level, allow_negative_stock, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
    [
      id,
      restaurantId,
      input.name,
      input.sku ?? null,
      input.unit,
      input.reorderLevel ?? 0,
      input.allowNegativeStock ?? false,
    ],
  );

  return { id, restaurantId, ...input, status: 'active' };
}

export async function updateInventoryItem(
  restaurantId: string,
  itemId: string,
  input: z.infer<typeof updateInventoryItemSchema>,
) {
  const fields: string[] = [];
  const params: any[] = [];

  if (input.name !== undefined) {
    fields.push('name = ?');
    params.push(input.name);
  }
  if (input.sku !== undefined) {
    fields.push('sku = ?');
    params.push(input.sku);
  }
  if (input.unit !== undefined) {
    fields.push('unit = ?');
    params.push(input.unit);
  }
  if (input.reorderLevel !== undefined) {
    fields.push('reorder_level = ?');
    params.push(input.reorderLevel);
  }
  if (input.allowNegativeStock !== undefined) {
    fields.push('allow_negative_stock = ?');
    params.push(input.allowNegativeStock);
  }
  if (input.status !== undefined) {
    fields.push('status = ?');
    params.push(input.status);
  }

  if (fields.length === 0) return { id: itemId };

  params.push(itemId, restaurantId);
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE inventory_items SET ${fields.join(', ')} WHERE id = ? AND restaurant_id = ?`,
    params,
  );

  if (result.affectedRows === 0) throw new AppError(404, 'Inventory item not found');
  return { id: itemId, ...input };
}

// -------------------------------------------------------------
// Branch Stock & Movements
// -------------------------------------------------------------

export async function getBranchStock(
  userId: string,
  branchId: string,
  query?: { search?: string; lowStock?: boolean },
) {
  const access = await requireBranchPermission(userId, branchId, 'inventory.view');

  let sql = `
    SELECT
      i.id AS itemId,
      i.name AS itemName,
      i.sku,
      i.unit,
      i.reorder_level AS reorderLevel,
      i.allow_negative_stock AS allowNegativeStock,
      COALESCE(bi.on_hand_qty, 0) AS onHandQty,
      COALESCE(bi.avg_unit_cost, 0) AS avgUnitCost,
      (COALESCE(bi.on_hand_qty, 0) * COALESCE(bi.avg_unit_cost, 0)) AS stockValue,
      CASE WHEN COALESCE(bi.on_hand_qty, 0) <= i.reorder_level THEN TRUE ELSE FALSE END AS isLowStock,
      bi.updated_at AS updatedAt
    FROM inventory_items i
    LEFT JOIN branch_inventory bi ON bi.inventory_item_id = i.id AND bi.branch_id = ?
    WHERE i.restaurant_id = ? AND i.status = 'active'
  `;
  const params: any[] = [branchId, access.restaurantId];

  if (query?.search) {
    sql += ' AND (i.name LIKE ? OR i.sku LIKE ?)';
    const term = `%${query.search}%`;
    params.push(term, term);
  }

  if (query?.lowStock) {
    sql += ' AND COALESCE(bi.on_hand_qty, 0) <= i.reorder_level';
  }

  sql += ' ORDER BY isLowStock DESC, i.name ASC';

  const [rows] = await pool.query<RowDataPacket[]>(sql, params);

  let totalValuation = 0;
  let lowStockCount = 0;

  const items = rows.map((r) => {
    const onHand = Number(r.onHandQty);
    const cost = Number(r.avgUnitCost);
    const val = Math.max(0, onHand) * cost;
    totalValuation += val;
    if (Boolean(r.isLowStock)) lowStockCount++;

    return {
      itemId: r.itemId,
      itemName: r.itemName,
      sku: r.sku,
      unit: r.unit,
      reorderLevel: Number(r.reorderLevel),
      allowNegativeStock: Boolean(r.allowNegativeStock),
      onHandQty: onHand,
      avgUnitCost: cost,
      stockValue: Math.round(val * 100) / 100,
      isLowStock: Boolean(r.isLowStock),
      updatedAt: r.updatedAt,
    };
  });

  return {
    branchId,
    totalValuation: Math.round(totalValuation * 100) / 100,
    lowStockCount,
    itemsCount: items.length,
    items,
  };
}

export async function recordBranchMovement(
  userId: string,
  branchId: string,
  input: z.infer<typeof recordMovementSchema>,
) {
  const access = await requireBranchPermission(userId, branchId, 'inventory.manage');

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const movement = await recordStockMovement(connection, {
      restaurantId: access.restaurantId,
      branchId,
      inventoryItemId: input.inventoryItemId,
      movementType: input.movementType,
      qtyDelta: input.qtyDelta,
      unitCost: input.unitCost,
      referenceType: 'MANUAL_ADJUSTMENT',
      referenceId: null,
      notes: input.notes,
      createdById: userId,
    });

    await connection.commit();
    return movement;
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

export async function getBranchMovements(
  userId: string,
  branchId: string,
  query?: { itemId?: string; limit?: number },
) {
  await requireBranchPermission(userId, branchId, 'inventory.view');

  let sql = `
    SELECT
      t.*,
      i.name AS itemName,
      i.unit,
      u.name AS createdByName
    FROM inventory_transactions t
    JOIN inventory_items i ON i.id = t.inventory_item_id
    LEFT JOIN users u ON u.id = t.created_by_id
    WHERE t.branch_id = ?
  `;
  const params: any[] = [branchId];

  if (query?.itemId) {
    sql += ' AND t.inventory_item_id = ?';
    params.push(query.itemId);
  }

  sql += ' ORDER BY t.created_at DESC LIMIT ?';
  params.push(query?.limit ? Number(query.limit) : 100);

  const [rows] = await pool.query<RowDataPacket[]>(sql, params);
  return rows.map((r) => ({
    id: r.id,
    inventoryItemId: r.inventory_item_id,
    itemName: r.itemName,
    unit: r.unit,
    movementType: r.movement_type,
    qtyDelta: Number(r.qty_delta),
    unitCost: r.unit_cost !== null ? Number(r.unit_cost) : null,
    referenceType: r.reference_type,
    referenceId: r.reference_id,
    notes: r.notes,
    createdByName: r.createdByName,
    createdAt: r.created_at,
  }));
}

// -------------------------------------------------------------
// Inter-Branch Stock Transfers Workflow
// -------------------------------------------------------------

export async function listTransfers(
  userId: string,
  restaurantId: string,
  query?: { branchId?: string; status?: string },
) {
  let sql = `
    SELECT
      st.*,
      sb.name AS sourceBranchName,
      db.name AS destinationBranchName,
      ru.name AS requestedByName,
      au.name AS approvedByName,
      du.name AS dispatchedByName,
      rcu.name AS receivedByName,
      COUNT(sti.id) AS itemsCount,
      COALESCE(SUM(sti.requested_qty), 0) AS totalRequestedQty
    FROM stock_transfers st
    JOIN branches sb ON sb.id = st.source_branch_id
    JOIN branches db ON db.id = st.destination_branch_id
    LEFT JOIN stock_transfer_items sti ON sti.transfer_id = st.id
    LEFT JOIN users ru ON ru.id = st.requested_by_id
    LEFT JOIN users au ON au.id = st.approved_by_id
    LEFT JOIN users du ON du.id = st.dispatched_by_id
    LEFT JOIN users rcu ON rcu.id = st.received_by_id
    WHERE st.restaurant_id = ?
  `;
  const params: any[] = [restaurantId];

  if (query?.branchId) {
    sql += ' AND (st.source_branch_id = ? OR st.destination_branch_id = ?)';
    params.push(query.branchId, query.branchId);
  }

  if (query?.status) {
    sql += ' AND st.status = ?';
    params.push(query.status);
  }

  sql += ' GROUP BY st.id ORDER BY st.created_at DESC';

  const [rows] = await pool.query<RowDataPacket[]>(sql, params);
  return rows.map((r) => ({
    id: r.id,
    transferNumber: r.transfer_number,
    sourceBranchId: r.source_branch_id,
    sourceBranchName: r.sourceBranchName,
    destinationBranchId: r.destination_branch_id,
    destinationBranchName: r.destinationBranchName,
    status: r.status,
    notes: r.notes,
    itemsCount: Number(r.itemsCount || 0),
    totalRequestedQty: Number(r.totalRequestedQty || 0),
    requestedByName: r.requestedByName,
    approvedByName: r.approvedByName,
    dispatchedByName: r.dispatchedByName,
    receivedByName: r.receivedByName,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function getTransferDetails(userId: string, transferId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       st.*,
       sb.name AS sourceBranchName,
       db.name AS destinationBranchName,
       ru.name AS requestedByName,
       au.name AS approvedByName,
       du.name AS dispatchedByName,
       rcu.name AS receivedByName
     FROM stock_transfers st
     JOIN branches sb ON sb.id = st.source_branch_id
     JOIN branches db ON db.id = st.destination_branch_id
     LEFT JOIN users ru ON ru.id = st.requested_by_id
     LEFT JOIN users au ON au.id = st.approved_by_id
     LEFT JOIN users du ON du.id = st.dispatched_by_id
     LEFT JOIN users rcu ON rcu.id = st.received_by_id
     WHERE st.id = ? LIMIT 1`,
    [transferId],
  );

  const transfer = rows[0];
  if (!transfer) throw new AppError(404, 'Stock transfer not found');

  const [items] = await pool.query<RowDataPacket[]>(
    `SELECT
       sti.*,
       i.name AS itemName,
       i.sku,
       i.unit
     FROM stock_transfer_items sti
     JOIN inventory_items i ON i.id = sti.inventory_item_id
     WHERE sti.transfer_id = ?
     ORDER BY i.name ASC`,
    [transferId],
  );

  return {
    transfer,
    items: items.map((i) => ({
      id: i.id,
      inventoryItemId: i.inventory_item_id,
      itemName: i.itemName,
      sku: i.sku,
      unit: i.unit,
      requestedQty: Number(i.requested_qty),
      dispatchedQty: Number(i.dispatched_qty),
      receivedQty: Number(i.received_qty),
    })),
  };
}

export async function createTransfer(
  userId: string,
  restaurantId: string,
  input: z.infer<typeof createTransferSchema>,
) {
  await requireBranchPermission(userId, input.sourceBranchId, 'transfers.manage');

  if (input.sourceBranchId === input.destinationBranchId) {
    throw new AppError(400, 'Source and destination branches cannot be the same');
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const transferId = crypto.randomUUID();
    const randNum = Math.floor(1000 + Math.random() * 9000);
    const transferNumber = `TRF-${Date.now().toString().slice(-6)}-${randNum}`;

    await connection.query(
      `INSERT INTO stock_transfers
         (id, restaurant_id, transfer_number, source_branch_id, destination_branch_id, status, requested_by_id, notes)
       VALUES (?, ?, ?, ?, ?, 'REQUESTED', ?, ?)`,
      [
        transferId,
        restaurantId,
        transferNumber,
        input.sourceBranchId,
        input.destinationBranchId,
        userId,
        input.notes ?? null,
      ],
    );

    for (const item of input.items) {
      const itemId = crypto.randomUUID();
      await connection.query(
        `INSERT INTO stock_transfer_items
           (id, transfer_id, inventory_item_id, requested_qty)
         VALUES (?, ?, ?, ?)`,
        [itemId, transferId, item.inventoryItemId, item.requestedQty],
      );
    }

    await connection.commit();
    return {
      id: transferId,
      transferNumber,
      status: 'REQUESTED',
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

export async function approveTransfer(userId: string, transferId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT source_branch_id, status FROM stock_transfers WHERE id = ? FOR UPDATE',
    [transferId],
  );
  const transfer = rows[0];
  if (!transfer) throw new AppError(404, 'Stock transfer not found');
  if (transfer.status !== 'REQUESTED') {
    throw new AppError(400, `Cannot approve transfer in ${transfer.status} state`);
  }

  await requireBranchPermission(userId, transfer.source_branch_id, 'transfers.manage');

  await pool.query(
    'UPDATE stock_transfers SET status = \'APPROVED\', approved_by_id = ? WHERE id = ?',
    [userId, transferId],
  );

  return { id: transferId, status: 'APPROVED' };
}

export async function dispatchTransfer(
  userId: string,
  transferId: string,
  input?: z.infer<typeof dispatchTransferSchema>,
) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query<RowDataPacket[]>(
      'SELECT * FROM stock_transfers WHERE id = ? FOR UPDATE',
      [transferId],
    );
    const transfer = rows[0];
    if (!transfer) throw new AppError(404, 'Stock transfer not found');
    if (!['REQUESTED', 'APPROVED'].includes(transfer.status)) {
      throw new AppError(400, `Cannot dispatch transfer in ${transfer.status} state`);
    }

    await requireBranchPermission(userId, transfer.source_branch_id, 'transfers.manage');

    const [items] = await connection.query<RowDataPacket[]>(
      'SELECT * FROM stock_transfer_items WHERE transfer_id = ? FOR UPDATE',
      [transferId],
    );

    // Update dispatched quantities and atomically deduct stock from source branch
    for (const item of items) {
      const override = input?.items?.find((i) => i.inventoryItemId === item.inventory_item_id);
      const dispatchedQty = override ? override.dispatchedQty : Number(item.requested_qty);

      await connection.query(
        'UPDATE stock_transfer_items SET dispatched_qty = ? WHERE id = ?',
        [dispatchedQty, item.id],
      );

      // Deduct from source branch
      await recordStockMovement(connection, {
        restaurantId: transfer.restaurant_id,
        branchId: transfer.source_branch_id,
        inventoryItemId: item.inventory_item_id,
        movementType: 'TRANSFER_OUT',
        qtyDelta: -dispatchedQty,
        referenceType: 'STOCK_TRANSFER',
        referenceId: transferId,
        notes: `Dispatched in transfer ${transfer.transfer_number}`,
        createdById: userId,
      });
    }

    await connection.query(
      `UPDATE stock_transfers
       SET status = 'DISPATCHED', dispatched_by_id = ?, notes = COALESCE(?, notes)
       WHERE id = ?`,
      [userId, input?.notes ?? null, transferId],
    );

    await connection.commit();
    return { id: transferId, status: 'DISPATCHED' };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

export async function receiveTransfer(
  userId: string,
  transferId: string,
  input?: z.infer<typeof receiveTransferSchema>,
) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query<RowDataPacket[]>(
      'SELECT * FROM stock_transfers WHERE id = ? FOR UPDATE',
      [transferId],
    );
    const transfer = rows[0];
    if (!transfer) throw new AppError(404, 'Stock transfer not found');
    if (transfer.status !== 'DISPATCHED') {
      throw new AppError(400, `Cannot receive transfer in ${transfer.status} state (must be DISPATCHED)`);
    }

    await requireBranchPermission(userId, transfer.destination_branch_id, 'transfers.manage');

    const [items] = await connection.query<RowDataPacket[]>(
      'SELECT * FROM stock_transfer_items WHERE transfer_id = ? FOR UPDATE',
      [transferId],
    );

    // Atomically add stock into destination branch
    for (const item of items) {
      const override = input?.items?.find((i) => i.inventoryItemId === item.inventory_item_id);
      const receivedQty = override ? override.receivedQty : Number(item.dispatched_qty);

      await connection.query(
        'UPDATE stock_transfer_items SET received_qty = ? WHERE id = ?',
        [receivedQty, item.id],
      );

      // Get avg unit cost from source branch for inventory valuation
      const [sourceStock] = await connection.query<RowDataPacket[]>(
        'SELECT avg_unit_cost FROM branch_inventory WHERE branch_id = ? AND inventory_item_id = ?',
        [transfer.source_branch_id, item.inventory_item_id],
      );
      const unitCost = Number(sourceStock[0]?.avg_unit_cost || 0);

      // Add to destination branch
      await recordStockMovement(connection, {
        restaurantId: transfer.restaurant_id,
        branchId: transfer.destination_branch_id,
        inventoryItemId: item.inventory_item_id,
        movementType: 'TRANSFER_IN',
        qtyDelta: receivedQty,
        unitCost,
        referenceType: 'STOCK_TRANSFER',
        referenceId: transferId,
        notes: `Received in transfer ${transfer.transfer_number}`,
        createdById: userId,
      });
    }

    await connection.query(
      `UPDATE stock_transfers
       SET status = 'RECEIVED', received_by_id = ?, notes = COALESCE(?, notes)
       WHERE id = ?`,
      [userId, input?.notes ?? null, transferId],
    );

    await connection.commit();
    return { id: transferId, status: 'RECEIVED' };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

export async function rejectOrCancelTransfer(
  userId: string,
  transferId: string,
  action: 'REJECT' | 'CANCEL',
  notes?: string,
) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query<RowDataPacket[]>(
      'SELECT * FROM stock_transfers WHERE id = ? FOR UPDATE',
      [transferId],
    );
    const transfer = rows[0];
    if (!transfer) throw new AppError(404, 'Stock transfer not found');

    if (action === 'CANCEL') {
      await requireBranchPermission(userId, transfer.source_branch_id, 'transfers.manage');
    } else {
      await requireBranchPermission(userId, transfer.destination_branch_id, 'transfers.manage');
    }

    if (transfer.status === 'RECEIVED') {
      throw new AppError(400, 'Cannot cancel or reject an already received transfer');
    }

    // If already dispatched, reverse deducted stock back into source branch
    if (transfer.status === 'DISPATCHED') {
      const [items] = await connection.query<RowDataPacket[]>(
        'SELECT * FROM stock_transfer_items WHERE transfer_id = ? FOR UPDATE',
        [transferId],
      );
      for (const item of items) {
        const qtyToReturn = Number(item.dispatched_qty);
        if (qtyToReturn > 0) {
          await recordStockMovement(connection, {
            restaurantId: transfer.restaurant_id,
            branchId: transfer.source_branch_id,
            inventoryItemId: item.inventory_item_id,
            movementType: 'TRANSFER_IN',
            qtyDelta: qtyToReturn,
            referenceType: 'STOCK_TRANSFER_REVERSAL',
            referenceId: transferId,
            notes: `Stock returned from ${action.toLowerCase()}ed transfer ${transfer.transfer_number}`,
            createdById: userId,
          });
        }
      }
    }

    const nextStatus = action === 'CANCEL' ? 'CANCELLED' : 'REJECTED';
    await connection.query(
      'UPDATE stock_transfers SET status = ?, notes = COALESCE(?, notes) WHERE id = ?',
      [nextStatus, notes ?? null, transferId],
    );

    await connection.commit();
    return { id: transferId, status: nextStatus };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

