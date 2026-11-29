import crypto from 'crypto';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { requireBranchPermission } from '../organization/branch-access';

function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

async function computeShiftMetrics(
  conn: PoolConnection | typeof pool,
  branchId: string,
  openedAt: Date | string,
  closedAt?: Date | string | null,
) {
  const endBound = closedAt ? new Date(closedAt) : new Date();
  const startBound = new Date(openedAt);

  const [payRows] = await conn.query<RowDataPacket[]>(
    `SELECT method, status, COALESCE(SUM(amount), 0) AS total
       FROM order_payments
      WHERE branch_id = ? AND paid_at >= ? AND paid_at <= ?
      GROUP BY method, status`,
    [branchId, startBound, endBound],
  );

  let cashPayments = 0;
  let upiPayments = 0;
  let cardPayments = 0;
  let otherPayments = 0;
  let cashRefunds = 0;

  for (const r of payRows) {
    const amt = Number(r.total || 0);
    if (r.status === 'COMPLETED') {
      if (r.method === 'CASH') cashPayments += amt;
      else if (r.method === 'UPI') upiPayments += amt;
      else if (r.method === 'CARD') cardPayments += amt;
      else otherPayments += amt;
    } else if (r.status === 'REFUNDED' && r.method === 'CASH') {
      cashRefunds += Math.abs(amt);
    }
  }

  const [expRows] = await conn.query<RowDataPacket[]>(
    `SELECT COALESCE(SUM(amount), 0) AS total
       FROM expenses
      WHERE branch_id = ? AND status = 'active' AND payment_method = 'CASH'
        AND created_at >= ? AND created_at <= ?`,
    [branchId, startBound, endBound],
  );
  const cashExpenses = Number(expRows[0]?.total || 0);

  const [voidRows] = await conn.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt
       FROM kot_void_logs
      WHERE branch_id = ? AND created_at >= ? AND created_at <= ?`,
    [branchId, startBound, endBound],
  );

  const totalSales = round2(cashPayments + upiPayments + cardPayments + otherPayments);

  return {
    cashPayments: round2(cashPayments),
    upiPayments: round2(upiPayments),
    cardPayments: round2(cardPayments),
    otherPayments: round2(otherPayments),
    cashRefunds: round2(cashRefunds),
    cashExpenses: round2(cashExpenses),
    totalSales,
    voidCount: Number(voidRows[0]?.cnt || 0),
  };
}

export async function openShift(
  userId: string,
  input: { branchId: string; openingCash: number; notes?: string | null },
) {
  await requireBranchPermission(userId, input.branchId, 'orders.manage');

  const [existing] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM cash_shifts WHERE branch_id = ? AND status = 'OPEN' LIMIT 1",
    [input.branchId],
  );
  if (existing.length > 0) {
    throw new AppError(409, 'A cash shift is already open for this branch. Close it before opening a new one.');
  }

  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO cash_shifts (id, branch_id, opened_by_id, opening_cash, status, notes)
     VALUES (?, ?, ?, ?, 'OPEN', ?)`,
    [id, input.branchId, userId, round2(input.openingCash), input.notes?.trim() || null],
  );

  return getCurrentShift(userId, input.branchId);
}

export async function getCurrentShift(userId: string, branchId: string) {
  const access = await requireBranchPermission(userId, branchId, 'orders.view');
  const isCashier = access.role === 'CASHIER';

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT cs.*, u1.name AS openedByName, u2.name AS closedByName
       FROM cash_shifts cs
       JOIN users u1 ON u1.id = cs.opened_by_id
       LEFT JOIN users u2 ON u2.id = cs.closed_by_id
      WHERE cs.branch_id = ? AND cs.status = 'OPEN'
      ORDER BY cs.opened_at DESC
      LIMIT 1`,
    [branchId],
  );

  const [historyRows] = await pool.query<RowDataPacket[]>(
    `SELECT cs.*, u1.name AS openedByName, u2.name AS closedByName
       FROM cash_shifts cs
       JOIN users u1 ON u1.id = cs.opened_by_id
       LEFT JOIN users u2 ON u2.id = cs.closed_by_id
      WHERE cs.branch_id = ? AND cs.status = 'CLOSED'
      ORDER BY cs.closed_at DESC
      LIMIT 15`,
    [branchId],
  );

  let current = null;
  if (rows.length > 0) {
    const s = rows[0];
    const metrics = await computeShiftMetrics(pool, branchId, s.opened_at);
    const openingCash = Number(s.opening_cash);
    const expectedCash = round2(openingCash + metrics.cashPayments - metrics.cashRefunds - metrics.cashExpenses);
    current = {
      id: s.id,
      branchId: s.branch_id,
      openedById: s.opened_by_id,
      openedByName: s.openedByName,
      openingCash,
      ...(isCashier ? {} : { expectedCash }),
      status: s.status,
      notes: s.notes,
      openedAt: s.opened_at,
      metrics,
    };
  }

  return {
    current,
    history: historyRows.map((h) => ({
      id: h.id,
      branchId: h.branch_id,
      openedByName: h.openedByName,
      closedByName: h.closedByName,
      openingCash: Number(h.opening_cash),
      ...(isCashier
        ? {}
        : {
            expectedCash: h.expected_cash !== null ? Number(h.expected_cash) : null,
            cashVariance: h.cash_variance !== null ? Number(h.cash_variance) : null,
          }),
      actualCash: h.actual_cash !== null ? Number(h.actual_cash) : null,
      status: h.status,
      notes: h.notes,
      openedAt: h.opened_at,
      closedAt: h.closed_at,
    })),
  };
}

export async function closeShift(
  userId: string,
  shiftId: string,
  input: { actualCash: number; notes?: string | null },
) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      'SELECT * FROM cash_shifts WHERE id = ? FOR UPDATE',
      [shiftId],
    );
    const shift = rows[0];
    if (!shift) throw new AppError(404, 'Cash shift not found');
    if (shift.status === 'CLOSED') throw new AppError(409, 'This shift is already closed');

    const access = await requireBranchPermission(userId, shift.branch_id, 'orders.manage');
    const isCashier = access.role === 'CASHIER';

    const closedAt = new Date();
    const metrics = await computeShiftMetrics(connection, shift.branch_id, shift.opened_at, closedAt);
    const openingCash = Number(shift.opening_cash);
    const expectedCash = round2(openingCash + metrics.cashPayments - metrics.cashRefunds - metrics.cashExpenses);
    const actualCash = round2(input.actualCash);
    const cashVariance = round2(actualCash - expectedCash);

    await connection.query(
      `UPDATE cash_shifts
          SET closed_by_id = ?, expected_cash = ?, actual_cash = ?, cash_variance = ?,
              status = 'CLOSED', notes = COALESCE(?, notes), closed_at = ?
        WHERE id = ?`,
      [userId, expectedCash, actualCash, cashVariance, input.notes?.trim() || null, closedAt, shiftId],
    );

    await connection.commit();
    return {
      id: shiftId,
      branchId: shift.branch_id,
      openingCash,
      actualCash,
      ...(isCashier ? {} : { expectedCash, cashVariance }),
      status: 'CLOSED',
      openedAt: shift.opened_at,
      closedAt,
      metrics,
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

export async function getZReport(userId: string, branchId: string, date?: string) {
  const access = await requireBranchPermission(userId, branchId, 'orders.view');
  if (!['OWNER', 'BRANCH_MANAGER'].includes(access.role)) {
    throw new AppError(403, 'Only Owner or Branch Manager can access Z-Report');
  }

  const targetDate = date || new Date().toISOString().slice(0, 10);

  const [payRows] = await pool.query<RowDataPacket[]>(
    `SELECT method, status, COALESCE(SUM(amount), 0) AS total
       FROM order_payments
      WHERE branch_id = ? AND DATE(paid_at) = ?
      GROUP BY method, status`,
    [branchId, targetDate],
  );

  let cashTotal = 0;
  let upiTotal = 0;
  let cardTotal = 0;
  let otherTotal = 0;
  let refundsTotal = 0;

  for (const r of payRows) {
    const amt = Number(r.total || 0);
    if (r.status === 'COMPLETED') {
      if (r.method === 'CASH') cashTotal += amt;
      else if (r.method === 'UPI') upiTotal += amt;
      else if (r.method === 'CARD') cardTotal += amt;
      else otherTotal += amt;
    } else if (r.status === 'REFUNDED') {
      refundsTotal += Math.abs(amt);
    }
  }

  const [voidRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS voidCount, COALESCE(SUM(l.voided_qty), 0) AS voidedQty
       FROM kot_void_logs l
      WHERE l.branch_id = ? AND DATE(l.created_at) = ?`,
    [branchId, targetDate],
  );

  const [shiftRows] = await pool.query<RowDataPacket[]>(
    `SELECT cs.id, cs.status, cs.opening_cash AS openingCash,
            cs.expected_cash AS expectedCash, cs.actual_cash AS actualCash,
            cs.cash_variance AS cashVariance, cs.opened_at AS openedAt, cs.closed_at AS closedAt,
            u1.name AS openedByName, u2.name AS closedByName
       FROM cash_shifts cs
       JOIN users u1 ON u1.id = cs.opened_by_id
       LEFT JOIN users u2 ON u2.id = cs.closed_by_id
      WHERE cs.branch_id = ? AND DATE(cs.opened_at) = ?
      ORDER BY cs.opened_at ASC`,
    [branchId, targetDate],
  );

  return {
    branchId,
    date: targetDate,
    payments: {
      cash: round2(cashTotal),
      upi: round2(upiTotal),
      card: round2(cardTotal),
      other: round2(otherTotal),
      grossTotal: round2(cashTotal + upiTotal + cardTotal + otherTotal),
      refunds: round2(refundsTotal),
    },
    voids: {
      count: Number(voidRows[0]?.voidCount || 0),
      totalQty: Number(voidRows[0]?.voidedQty || 0),
    },
    shifts: shiftRows.map((s) => ({
      id: s.id,
      status: s.status,
      openingCash: Number(s.openingCash),
      expectedCash: s.expectedCash !== null ? Number(s.expectedCash) : null,
      actualCash: s.actualCash !== null ? Number(s.actualCash) : null,
      cashVariance: s.cashVariance !== null ? Number(s.cashVariance) : null,
      openedAt: s.openedAt,
      closedAt: s.closedAt,
      openedByName: s.openedByName,
      closedByName: s.closedByName,
    })),
  };
}

