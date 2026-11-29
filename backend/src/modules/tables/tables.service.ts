import crypto from 'crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { requireBranchPermission, type BranchPermission } from '../organization/branch-access';

interface DiningAreaRow extends RowDataPacket {
  id: string;
  branchId: string;
  name: string;
  description: string | null;
  sortOrder: number;
  status: 'active' | 'inactive';
  createdAt: Date;
  updatedAt: Date;
}

interface RestaurantTableRow extends RowDataPacket {
  id: string;
  restaurantId: string;
  areaId: string;
  areaName: string;
  tableNumber: string;
  capacity: number;
  status: 'available' | 'occupied' | 'reserved' | 'out_of_service';
  createdAt: Date;
  updatedAt: Date;
}

async function assertBranchAccess(branchId: string, userId: string, permission: BranchPermission = 'tables.manage') {
  await requireBranchPermission(userId, branchId, permission);
}

async function assertUniqueAreaName(branchId: string, name: string, exceptId?: string) {
  const [rows] = exceptId
    ? await pool.query<RowDataPacket[]>(
      `SELECT id FROM dining_areas
        WHERE branch_id = ? AND name = ? AND id <> ? LIMIT 1`,
      [branchId, name, exceptId],
    )
    : await pool.query<RowDataPacket[]>(
      `SELECT id FROM dining_areas WHERE branch_id = ? AND name = ? LIMIT 1`,
      [branchId, name],
    );

  if (rows.length > 0) throw new AppError(409, 'An area with this name already exists');
}

export async function listDiningAreas(branchId: string, userId: string) {
  await assertBranchAccess(branchId, userId, 'tables.view');

  const [rows] = await pool.query<DiningAreaRow[]>(
    `SELECT id,
            branch_id AS branchId,
            name,
            description,
            sort_order AS sortOrder,
            status,
            created_at AS createdAt,
            updated_at AS updatedAt
       FROM dining_areas
      WHERE branch_id = ?
      ORDER BY sort_order ASC, name ASC, created_at ASC`,
    [branchId],
  );

  return rows;
}

export async function createDiningArea(
  branchId: string,
  userId: string,
  input: { name: string; description?: string | null },
) {
  await assertBranchAccess(branchId, userId, 'tables.manage');
  await assertUniqueAreaName(branchId, input.name);

  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO dining_areas (id, branch_id, name, description)
     VALUES (?, ?, ?, ?)`,
    [id, branchId, input.name, input.description?.trim() || null],
  );

  return {
    id,
    branchId,
    name: input.name,
    description: input.description?.trim() || null,
    sortOrder: 0,
    status: 'active' as const,
  };
}

export async function updateDiningArea(
  branchId: string,
  areaId: string,
  userId: string,
  input: {
    name?: string;
    description?: string | null;
    status?: 'active' | 'inactive';
  },
) {
  await assertBranchAccess(branchId, userId, 'tables.manage');

  const [existingRows] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM dining_areas WHERE id = ? AND branch_id = ? LIMIT 1',
    [areaId, branchId],
  );
  if (existingRows.length === 0) throw new AppError(404, 'Dining area not found');

  const assignments: string[] = [];
  const values: Array<string | null> = [];

  if (input.name !== undefined) {
    await assertUniqueAreaName(branchId, input.name, areaId);
    assignments.push('name = ?');
    values.push(input.name);
  }
  if (input.description !== undefined) {
    assignments.push('description = ?');
    values.push(input.description?.trim() || null);
  }
  if (input.status !== undefined) {
    assignments.push('status = ?');
    values.push(input.status);
  }

  values.push(areaId, branchId);
  await pool.query<ResultSetHeader>(
    `UPDATE dining_areas
        SET ${assignments.join(', ')}
      WHERE id = ? AND branch_id = ?`,
    values,
  );

  const updated = await listDiningAreas(branchId, userId);
  return updated.find((area) => area.id === areaId)!;
}

export async function deleteDiningArea(branchId: string, areaId: string, userId: string) {
  await assertBranchAccess(branchId, userId, 'tables.manage');
  const [result] = await pool.query<ResultSetHeader>(
    'DELETE FROM dining_areas WHERE id = ? AND branch_id = ?',
    [areaId, branchId],
  );
  if (result.affectedRows === 0) throw new AppError(404, 'Dining area not found');
}

async function assertActiveDiningArea(branchId: string, areaId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id FROM dining_areas
      WHERE id = ? AND branch_id = ? AND status = 'active'
      LIMIT 1`,
    [areaId, branchId],
  );
  if (rows.length === 0) throw new AppError(404, 'Active dining area not found');
}

async function assertUniqueTableNumber(areaId: string, tableNumber: string, exceptId?: string) {
  const [rows] = exceptId
    ? await pool.query<RowDataPacket[]>(
      `SELECT id FROM restaurant_tables
        WHERE dining_area_id = ? AND table_number = ? AND id <> ? LIMIT 1`,
      [areaId, tableNumber, exceptId],
    )
    : await pool.query<RowDataPacket[]>(
      `SELECT id FROM restaurant_tables
        WHERE dining_area_id = ? AND table_number = ? LIMIT 1`,
      [areaId, tableNumber],
    );
  if (rows.length > 0) throw new AppError(409, 'A table with this name already exists in the selected area');
}

const lastCleaningSweepByBranch = new Map<string, number>();
const CLEANING_SWEEP_INTERVAL_MS = 30_000;

async function fetchBranchTablesInternal(branchId: string) {
  const now = Date.now();
  const lastSweep = lastCleaningSweepByBranch.get(branchId) ?? 0;
  if (now - lastSweep > CLEANING_SWEEP_INTERVAL_MS) {
    lastCleaningSweepByBranch.set(branchId, now);
    await pool.query(
      `UPDATE restaurant_tables t
         JOIN dining_areas da ON da.id = t.dining_area_id
          SET t.status = 'available'
        WHERE da.branch_id = ?
          AND t.status = 'cleaning'
          AND t.updated_at <= DATE_SUB(NOW(), INTERVAL 2 MINUTE)`,
      [branchId],
    );
  }

  const [[rows], [openOrderRows]] = await Promise.all([
    pool.query<RestaurantTableRow[]>(
      `SELECT t.id,
              r.id AS restaurantId,
              t.dining_area_id AS areaId,
              da.name AS areaName,
              t.table_number AS tableNumber,
              t.capacity,
              t.status,
              t.created_at AS createdAt,
              t.updated_at AS updatedAt
         FROM restaurant_tables t
         JOIN dining_areas da ON da.id = t.dining_area_id
         JOIN branches b ON b.id = da.branch_id
         JOIN restaurants r ON r.id = b.restaurant_id
        WHERE b.id = ?
        ORDER BY da.sort_order ASC, da.name ASC, t.table_number ASC`,
      [branchId],
    ),
    pool.query<RowDataPacket[]>(
      `SELECT o.id AS openOrderId,
              o.table_id AS tableId,
              o.order_number AS openOrderNumber,
              o.grand_total AS runningTotal,
              o.created_at AS openedAt,
              o.invoice_number AS invoiceNumber,
              o.status AS orderStatus,
              (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi WHERE oi.order_id = o.id) AS itemCount
         FROM orders o
        WHERE o.branch_id = ?
          AND o.order_type = 'DINE_IN'
          AND o.table_id IS NOT NULL
          AND o.status IN ('DRAFT', 'CONFIRMED', 'KOT_SENT', 'PREPARING', 'READY', 'SERVED', 'PENDING')
          AND o.payment_status <> 'PAID'
        ORDER BY o.created_at DESC`,
      [branchId],
    ),
  ]);

  const openByTable = new Map<string, {
    openOrderId: string;
    openOrderNumber: string;
    runningTotal: number;
    itemCount: number;
    openedAt: Date;
    billPrinted: boolean;
  }>();

  for (const ord of openOrderRows) {
    if (!openByTable.has(ord.tableId)) {
      openByTable.set(ord.tableId, {
        openOrderId: ord.openOrderId,
        openOrderNumber: ord.openOrderNumber,
        runningTotal: Number(ord.runningTotal || 0),
        itemCount: Number(ord.itemCount || 0),
        openedAt: ord.openedAt,
        billPrinted: Boolean(ord.invoiceNumber) || ord.orderStatus === 'SERVED',
      });
    }
  }

  return rows.map((table) => {
    const summary = openByTable.get(table.id);
    return {
      ...table,
      openOrderId: summary?.openOrderId ?? null,
      openOrderNumber: summary?.openOrderNumber ?? null,
      runningTotal: summary?.runningTotal ?? null,
      itemCount: summary?.itemCount ?? 0,
      openedAt: summary?.openedAt ?? null,
      billPrinted: summary?.billPrinted ?? false,
    };
  });
}

export async function listRestaurantTables(branchId: string, userId: string) {
  await assertBranchAccess(branchId, userId, 'tables.view');
  return fetchBranchTablesInternal(branchId);
}

export async function getFloorState(branchId: string, userId: string) {
  await assertBranchAccess(branchId, userId, 'tables.view');
  const [[areas], tables] = await Promise.all([
    pool.query<DiningAreaRow[]>(
      `SELECT id,
              branch_id AS branchId,
              name,
              description,
              sort_order AS sortOrder,
              status,
              created_at AS createdAt,
              updated_at AS updatedAt
         FROM dining_areas
        WHERE branch_id = ?
        ORDER BY sort_order ASC, name ASC, created_at ASC`,
      [branchId],
    ),
    fetchBranchTablesInternal(branchId),
  ]);

  const tablesByArea = new Map<string, typeof tables>();
  for (const table of tables) {
    const list = tablesByArea.get(table.areaId) ?? [];
    list.push(table);
    tablesByArea.set(table.areaId, list);
  }

  const groupedAreas = areas.map((area) => ({
    ...area,
    tables: tablesByArea.get(area.id) ?? [],
  }));

  return { areas, tables, groupedAreas };
}

export async function createRestaurantTable(
  branchId: string,
  userId: string,
  input: { areaId: string; tableNumber: string; capacity: number },
) {
  await assertBranchAccess(branchId, userId, 'tables.manage');
  await assertActiveDiningArea(branchId, input.areaId);
  await assertUniqueTableNumber(input.areaId, input.tableNumber);

  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO restaurant_tables (id, dining_area_id, table_number, capacity)
     VALUES (?, ?, ?, ?)`,
    [id, input.areaId, input.tableNumber, input.capacity],
  );

  const created = await listRestaurantTables(branchId, userId);
  return created.find((table) => table.id === id)!;
}

export async function updateRestaurantTable(
  branchId: string,
  tableId: string,
  userId: string,
  input: {
    areaId?: string;
    tableNumber?: string;
    capacity?: number;
    status?: 'available' | 'occupied' | 'reserved' | 'out_of_service' | 'cleaning';
  },
) {
  const permission = input.status !== undefined
    && input.areaId === undefined
    && input.tableNumber === undefined
    && input.capacity === undefined
    ? 'tables.status'
    : 'tables.manage';
  await assertBranchAccess(branchId, userId, permission);
  const [existingRows] = await pool.query<RowDataPacket[]>(
    `SELECT t.dining_area_id AS areaId
       FROM restaurant_tables t
       JOIN dining_areas da ON da.id = t.dining_area_id
      WHERE t.id = ? AND da.branch_id = ?
      LIMIT 1`,
    [tableId, branchId],
  );
  if (existingRows.length === 0) throw new AppError(404, 'Table not found');

  const existingAreaId = existingRows[0].areaId as string;
  const areaId = input.areaId ?? existingAreaId;
  if (input.areaId !== undefined && areaId !== existingAreaId) {
    await assertActiveDiningArea(branchId, areaId);
  }
  if (input.tableNumber !== undefined) {
    await assertUniqueTableNumber(areaId, input.tableNumber, tableId);
  }

  const assignments: string[] = [];
  const values: Array<string | number> = [];
  if (input.areaId !== undefined) {
    assignments.push('dining_area_id = ?');
    values.push(input.areaId);
  }
  if (input.tableNumber !== undefined) {
    assignments.push('table_number = ?');
    values.push(input.tableNumber);
  }
  if (input.capacity !== undefined) {
    assignments.push('capacity = ?');
    values.push(input.capacity);
  }
  if (input.status !== undefined) {
    assignments.push('status = ?');
    values.push(input.status);
  }
  values.push(tableId);
  await pool.query<ResultSetHeader>(
    `UPDATE restaurant_tables SET ${assignments.join(', ')} WHERE id = ?`,
    values,
  );

  const [updatedRows] = await pool.query<RestaurantTableRow[]>(
    `SELECT t.id,
            r.id AS restaurantId,
            t.dining_area_id AS areaId,
            da.name AS areaName,
            t.table_number AS tableNumber,
            t.capacity,
            t.status,
            t.created_at AS createdAt,
            t.updated_at AS updatedAt
       FROM restaurant_tables t
       JOIN dining_areas da ON da.id = t.dining_area_id
       JOIN branches b ON b.id = da.branch_id
       JOIN restaurants r ON r.id = b.restaurant_id
      WHERE t.id = ?
      LIMIT 1`,
    [tableId],
  );
  return updatedRows[0]!;
}

export async function deleteRestaurantTable(branchId: string, tableId: string, userId: string) {
  await assertBranchAccess(branchId, userId, 'tables.manage');
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT t.id
       FROM restaurant_tables t
       JOIN dining_areas da ON da.id = t.dining_area_id
      WHERE t.id = ? AND da.branch_id = ?
      LIMIT 1`,
    [tableId, branchId],
  );
  if (rows.length === 0) throw new AppError(404, 'Table not found');
  await pool.query('DELETE FROM restaurant_tables WHERE id = ?', [tableId]);
}
