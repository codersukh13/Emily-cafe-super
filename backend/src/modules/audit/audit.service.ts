import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';

export interface AuditLogEntry {
  actorUserId?: string | null;
  restaurantId?: string | null;
  branchId?: string | null;
  action: string;
  module: string;
  recordId?: string | null;
  oldValue?: any;
  newValue?: any;
  ipAddress?: string | null;
}

export interface AuditLogFilter {
  restaurantId?: string;
  branchId?: string;
  module?: string;
  action?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

/**
 * Append an entry to the immutable audit log table
 */
export async function logAudit(entry: AuditLogEntry): Promise<void> {
  try {
    const id = crypto.randomUUID();
    await pool.query(
      `INSERT INTO audit_logs 
        (id, actor_user_id, restaurant_id, branch_id, action, module, record_id, old_value_json, new_value_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        entry.actorUserId ?? null,
        entry.restaurantId ?? null,
        entry.branchId ?? null,
        entry.action,
        entry.module,
        entry.recordId ?? null,
        entry.oldValue ? JSON.stringify(entry.oldValue) : null,
        entry.newValue ? JSON.stringify(entry.newValue) : null,
        entry.ipAddress ?? null,
      ],
    );
  } catch (err) {
    // Log error but do not break caller operations
    console.error('Failed to write audit log:', err);
  }
}

/**
 * Query immutable audit logs (Read-only)
 */
export async function getAuditLogs(filters: AuditLogFilter) {
  const whereClauses: string[] = ['1=1'];
  const params: any[] = [];

  if (filters.restaurantId) {
    whereClauses.push('(a.restaurant_id = ? OR a.restaurant_id IS NULL)');
    params.push(filters.restaurantId);
  }

  if (filters.branchId) {
    whereClauses.push('(a.branch_id = ? OR a.branch_id IS NULL)');
    params.push(filters.branchId);
  }

  if (filters.module) {
    whereClauses.push('a.module = ?');
    params.push(filters.module);
  }

  if (filters.action) {
    whereClauses.push('a.action = ?');
    params.push(filters.action);
  }

  if (filters.search) {
    whereClauses.push('(a.action LIKE ? OR a.module LIKE ? OR u.name LIKE ? OR u.email LIKE ?)');
    const searchTerm = `%${filters.search}%`;
    params.push(searchTerm, searchTerm, searchTerm, searchTerm);
  }

  const whereSql = whereClauses.join(' AND ');

  // Total count
  const [countResult] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE ${whereSql}`,
    params,
  );
  const total = Number(countResult[0]?.total ?? 0);

  const limit = Math.min(Math.max(Number(filters.limit || 50), 1), 200);
  const offset = Math.max(Number(filters.offset || 0), 0);

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT a.id,
            a.actor_user_id AS actorUserId,
            u.name AS actorName,
            u.email AS actorEmail,
            a.restaurant_id AS restaurantId,
            a.branch_id AS branchId,
            b.name AS branchName,
            a.action,
            a.module,
            a.record_id AS recordId,
            a.old_value_json AS oldValueJson,
            a.new_value_json AS newValueJson,
            a.ip_address AS ipAddress,
            a.created_at AS createdAt
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id
       LEFT JOIN branches b ON b.id = a.branch_id
      WHERE ${whereSql}
      ORDER BY a.created_at DESC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  const logs = rows.map((r) => ({
    id: r.id,
    actorUserId: r.actorUserId,
    actorName: r.actorName || 'System',
    actorEmail: r.actorEmail,
    restaurantId: r.restaurantId,
    branchId: r.branchId,
    branchName: r.branchName,
    action: r.action,
    module: r.module,
    recordId: r.recordId,
    oldValue: r.oldValueJson ? (typeof r.oldValueJson === 'string' ? JSON.parse(r.oldValueJson) : r.oldValueJson) : null,
    newValue: r.newValueJson ? (typeof r.newValueJson === 'string' ? JSON.parse(r.newValueJson) : r.newValueJson) : null,
    ipAddress: r.ipAddress,
    createdAt: r.createdAt,
  }));

  return {
    logs,
    pagination: {
      total,
      limit,
      offset,
      hasMore: offset + limit < total,
    },
  };
}

