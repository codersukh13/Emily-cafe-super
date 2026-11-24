import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { requireBranchPermission } from '../organization/branch-access';

interface ReservationRow extends RowDataPacket {
  id: string;
  restaurantId: string;
  branchId: string;
  customerId: string | null;
  customerName: string;
  mobile: string;
  tableId: string | null;
  tableNumber: string | null;
  areaName: string | null;
  tableCapacity: number | null;
  reservationAt: Date;
  guests: number;
  specialRequest: string | null;
  status: string;
  createdById: string | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

async function checkTableConflict(
  connection: any,
  tableId: string,
  reservationAt: Date,
  excludeReservationId?: string,
) {
  // Check for any active reservation on this table within +/- 2 hours
  const [conflicts] = await connection.query(
    `SELECT id, customer_name AS customerName, reservation_at AS reservationAt
       FROM reservations
      WHERE table_id = ?
        AND status IN ('CONFIRMED', 'SEATED')
        AND (? IS NULL OR id <> ?)
        AND reservation_at >= DATE_SUB(?, INTERVAL 2 HOUR)
        AND reservation_at <= DATE_ADD(?, INTERVAL 2 HOUR)
      LIMIT 1`,
    [tableId, excludeReservationId || null, excludeReservationId || null, reservationAt, reservationAt],
  );

  if (conflicts.length > 0) {
    const c = conflicts[0];
    throw new AppError(
      409,
      `Table is already reserved for ${c.customerName} at ${new Date(c.reservationAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    );
  }
}

export async function listReservations(
  userId: string,
  options: {
    branchId: string;
    date?: string;
    status?: string;
    limit: number;
    offset: number;
  },
) {
  await requireBranchPermission(userId, options.branchId, 'reservations.view');

  const conditions = ['r.branch_id = ?'];
  const params: Array<string | number> = [options.branchId];

  if (options.date) {
    conditions.push('DATE(r.reservation_at) = ?');
    params.push(options.date);
  }

  if (options.status) {
    conditions.push('r.status = ?');
    params.push(options.status);
  }

  const whereClause = conditions.join(' AND ');

  const [countRows] = await pool.query<Array<RowDataPacket & { total: number }>>(
    `SELECT COUNT(*) AS total FROM reservations r WHERE ${whereClause}`,
    params,
  );
  const total = Number(countRows[0]?.total ?? 0);

  const [rows] = await pool.query<ReservationRow[]>(
    `SELECT r.id,
            r.restaurant_id AS restaurantId,
            r.branch_id AS branchId,
            r.customer_id AS customerId,
            r.customer_name AS customerName,
            r.mobile,
            r.table_id AS tableId,
            t.table_number AS tableNumber,
            t.capacity AS tableCapacity,
            da.name AS areaName,
            r.reservation_at AS reservationAt,
            r.guests,
            r.special_request AS specialRequest,
            r.status,
            r.created_by_id AS createdById,
            u.name AS createdByName,
            r.created_at AS createdAt,
            r.updated_at AS updatedAt
       FROM reservations r
       LEFT JOIN restaurant_tables t ON t.id = r.table_id
       LEFT JOIN dining_areas da ON da.id = t.dining_area_id
       LEFT JOIN users u ON u.id = r.created_by_id
      WHERE ${whereClause}
      ORDER BY r.reservation_at ASC
      LIMIT ? OFFSET ?`,
    [...params, options.limit, options.offset],
  );

  return {
    total,
    items: rows.map((r) => ({
      id: r.id,
      restaurantId: r.restaurantId,
      branchId: r.branchId,
      customerId: r.customerId,
      customerName: r.customerName,
      mobile: r.mobile,
      tableId: r.tableId,
      tableNumber: r.tableNumber,
      areaName: r.areaName,
      tableCapacity: r.tableCapacity,
      reservationAt: r.reservationAt,
      guests: Number(r.guests),
      specialRequest: r.specialRequest,
      status: r.status,
      createdByName: r.createdByName,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    })),
  };
}

export async function createReservation(
  userId: string,
  input: {
    branchId: string;
    customerId?: string | null;
    customerName: string;
    mobile: string;
    tableId?: string | null;
    reservationAt: string;
    guests: number;
    specialRequest?: string | null;
    status?: string;
  },
) {
  const access = await requireBranchPermission(userId, input.branchId, 'reservations.manage');
  const restaurantId = access.restaurantId;
  const reservationDate = new Date(input.reservationAt);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    if (input.tableId) {
      const [tableRows] = await connection.query<Array<RowDataPacket & { capacity: number; status: string }>>(
        `SELECT t.capacity, t.status
           FROM restaurant_tables t
           JOIN dining_areas da ON da.id = t.dining_area_id
          WHERE t.id = ? AND da.branch_id = ?
          LIMIT 1 FOR UPDATE`,
        [input.tableId, input.branchId],
      );
      if (!tableRows.length) {
        throw new AppError(404, 'Table not found in this branch');
      }

      await checkTableConflict(connection, input.tableId, reservationDate);
    }

    // Auto-link or create customer in `customers` table
    let customerId = input.customerId || null;
    if (!customerId) {
      const [custRows] = await connection.query<RowDataPacket[]>(
        'SELECT id FROM customers WHERE restaurant_id = ? AND mobile = ? LIMIT 1',
        [restaurantId, input.mobile.trim()],
      );
      if (custRows.length > 0) {
        customerId = custRows[0].id as string;
      } else {
        customerId = crypto.randomUUID();
        await connection.query(
          `INSERT INTO customers (id, restaurant_id, branch_id, name, mobile)
           VALUES (?, ?, ?, ?, ?)`,
          [customerId, restaurantId, input.branchId, input.customerName.trim(), input.mobile.trim()],
        );
      }
    }

    const reservationId = crypto.randomUUID();
    const initialStatus = input.status || 'CONFIRMED';

    await connection.query(
      `INSERT INTO reservations (
         id, restaurant_id, branch_id, customer_id, customer_name, mobile,
         table_id, reservation_at, guests, special_request, status, created_by_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        reservationId,
        restaurantId,
        input.branchId,
        customerId,
        input.customerName.trim(),
        input.mobile.trim(),
        input.tableId || null,
        reservationDate,
        input.guests,
        input.specialRequest?.trim() || null,
        initialStatus,
        userId,
      ],
    );

    // If initial status is SEATED and table is assigned, occupy the table
    if (initialStatus === 'SEATED' && input.tableId) {
      await connection.query(
        "UPDATE restaurant_tables SET status = 'occupied' WHERE id = ?",
        [input.tableId],
      );
    }

    await connection.commit();
    return getReservationById(userId, reservationId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function getReservationById(userId: string, reservationId: string) {
  const [rows] = await pool.query<ReservationRow[]>(
    `SELECT r.id,
            r.restaurant_id AS restaurantId,
            r.branch_id AS branchId,
            r.customer_id AS customerId,
            r.customer_name AS customerName,
            r.mobile,
            r.table_id AS tableId,
            t.table_number AS tableNumber,
            t.capacity AS tableCapacity,
            da.name AS areaName,
            r.reservation_at AS reservationAt,
            r.guests,
            r.special_request AS specialRequest,
            r.status,
            r.created_by_id AS createdById,
            u.name AS createdByName,
            r.created_at AS createdAt,
            r.updated_at AS updatedAt
       FROM reservations r
       LEFT JOIN restaurant_tables t ON t.id = r.table_id
       LEFT JOIN dining_areas da ON da.id = t.dining_area_id
       LEFT JOIN users u ON u.id = r.created_by_id
      WHERE r.id = ?
      LIMIT 1`,
    [reservationId],
  );

  const res = rows[0];
  if (!res) throw new AppError(404, 'Reservation not found');

  await requireBranchPermission(userId, res.branchId, 'reservations.view');

  return {
    id: res.id,
    restaurantId: res.restaurantId,
    branchId: res.branchId,
    customerId: res.customerId,
    customerName: res.customerName,
    mobile: res.mobile,
    tableId: res.tableId,
    tableNumber: res.tableNumber,
    areaName: res.areaName,
    tableCapacity: res.tableCapacity,
    reservationAt: res.reservationAt,
    guests: Number(res.guests),
    specialRequest: res.specialRequest,
    status: res.status,
    createdByName: res.createdByName,
    createdAt: res.createdAt,
    updatedAt: res.updatedAt,
  };
}

export async function updateReservation(
  userId: string,
  reservationId: string,
  input: {
    tableId?: string | null;
    customerName?: string;
    mobile?: string;
    reservationAt?: string;
    guests?: number;
    specialRequest?: string | null;
    status?: string;
  },
) {
  const [existingRows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM reservations WHERE id = ? LIMIT 1',
    [reservationId],
  );
  const existing = existingRows[0];
  if (!existing) throw new AppError(404, 'Reservation not found');

  await requireBranchPermission(userId, existing.branch_id, 'reservations.manage');

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const targetTableId = input.tableId !== undefined ? input.tableId : existing.table_id;
    const targetReservationAt = input.reservationAt ? new Date(input.reservationAt) : new Date(existing.reservation_at);

    if (targetTableId && (input.tableId !== undefined || input.reservationAt !== undefined || input.status === 'CONFIRMED' || input.status === 'SEATED')) {
      await checkTableConflict(connection, targetTableId, targetReservationAt, reservationId);
    }

    const updates: string[] = [];
    const values: any[] = [];

    if (input.tableId !== undefined) {
      updates.push('table_id = ?');
      values.push(input.tableId || null);
    }
    if (input.customerName !== undefined) {
      updates.push('customer_name = ?');
      values.push(input.customerName.trim());
    }
    if (input.mobile !== undefined) {
      updates.push('mobile = ?');
      values.push(input.mobile.trim());
    }
    if (input.reservationAt !== undefined) {
      updates.push('reservation_at = ?');
      values.push(targetReservationAt);
    }
    if (input.guests !== undefined) {
      updates.push('guests = ?');
      values.push(input.guests);
    }
    if (input.specialRequest !== undefined) {
      updates.push('special_request = ?');
      values.push(input.specialRequest?.trim() || null);
    }
    if (input.status !== undefined) {
      updates.push('status = ?');
      values.push(input.status);

      // If status transitions to SEATED: update table to occupied
      if (input.status === 'SEATED' && targetTableId) {
        await connection.query(
          "UPDATE restaurant_tables SET status = 'occupied' WHERE id = ?",
          [targetTableId],
        );
      }
    }

    if (updates.length > 0) {
      values.push(reservationId);
      await connection.query(
        `UPDATE reservations SET ${updates.join(', ')} WHERE id = ?`,
        values,
      );
    }

    await connection.commit();
    return getReservationById(userId, reservationId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
