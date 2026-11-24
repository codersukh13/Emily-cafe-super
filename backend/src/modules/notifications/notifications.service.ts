import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';

export interface CreateNotificationInput {
  restaurantId: string;
  branchId?: string | null;
  userId?: string | null;
  type: 'LOW_STOCK' | 'NEW_ORDER' | 'KOT_READY' | 'NEW_RESERVATION' | 'SUBSCRIPTION_EXPIRY' | 'INTEGRATION_ERROR' | string;
  title: string;
  message: string;
  payload?: any;
}

export interface GetNotificationsFilter {
  restaurantId: string;
  branchId?: string | null;
  userId?: string | null;
  unreadOnly?: boolean;
  limit?: number;
}

/**
 * Create a new in-app notification
 */
export async function createNotification(input: CreateNotificationInput) {
  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO notifications (id, restaurant_id, branch_id, user_id, type, title, message, payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.restaurantId,
      input.branchId ?? null,
      input.userId ?? null,
      input.type,
      input.title,
      input.message,
      input.payload ? JSON.stringify(input.payload) : null,
    ],
  );

  return {
    id,
    restaurantId: input.restaurantId,
    branchId: input.branchId ?? null,
    userId: input.userId ?? null,
    type: input.type,
    title: input.title,
    message: input.message,
    payload: input.payload ?? null,
    readAt: null,
    createdAt: new Date(),
  };
}

/**
 * Fetch notifications matching restaurant, branch and user
 */
export async function getNotifications(filters: GetNotificationsFilter) {
  const whereClauses: string[] = ['restaurant_id = ?'];
  const params: any[] = [filters.restaurantId];

  if (filters.branchId) {
    whereClauses.push('(branch_id = ? OR branch_id IS NULL)');
    params.push(filters.branchId);
  }

  if (filters.userId) {
    whereClauses.push('(user_id = ? OR user_id IS NULL)');
    params.push(filters.userId);
  }

  if (filters.unreadOnly) {
    whereClauses.push('read_at IS NULL');
  }

  const whereSql = whereClauses.join(' AND ');
  const limit = Math.min(Math.max(Number(filters.limit || 30), 1), 100);

  // Get unread count
  const countParams: any[] = [filters.restaurantId];
  let countSql = 'SELECT COUNT(*) as unreadCount FROM notifications WHERE restaurant_id = ? AND read_at IS NULL';
  if (filters.branchId) {
    countSql += ' AND (branch_id = ? OR branch_id IS NULL)';
    countParams.push(filters.branchId);
  }
  if (filters.userId) {
    countSql += ' AND (user_id = ? OR user_id IS NULL)';
    countParams.push(filters.userId);
  }

  const [countResult] = await pool.query<RowDataPacket[]>(countSql, countParams);
  const unreadCount = Number(countResult[0]?.unreadCount ?? 0);

  // Fetch list
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, restaurant_id, branch_id, user_id, type, title, message, payload_json, read_at, created_at
       FROM notifications
      WHERE ${whereSql}
      ORDER BY created_at DESC
      LIMIT ?`,
    [...params, limit],
  );

  const notifications = rows.map((r) => ({
    id: r.id,
    restaurantId: r.restaurant_id,
    branchId: r.branch_id,
    userId: r.user_id,
    type: r.type,
    title: r.title,
    message: r.message,
    payload: r.payload_json ? (typeof r.payload_json === 'string' ? JSON.parse(r.payload_json) : r.payload_json) : null,
    readAt: r.read_at,
    createdAt: r.created_at,
  }));

  return {
    notifications,
    unreadCount,
  };
}

/**
 * Mark a single notification as read
 */
export async function markAsRead(notificationId: string, restaurantId: string) {
  const [result] = await pool.query<any>(
    'UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE id = ? AND restaurant_id = ? AND read_at IS NULL',
    [notificationId, restaurantId],
  );
  return result.affectedRows > 0;
}

/**
 * Mark all matching notifications as read
 */
export async function markAllAsRead(restaurantId: string, branchId?: string | null, userId?: string | null) {
  const whereClauses: string[] = ['restaurant_id = ?', 'read_at IS NULL'];
  const params: any[] = [restaurantId];

  if (branchId) {
    whereClauses.push('(branch_id = ? OR branch_id IS NULL)');
    params.push(branchId);
  }

  if (userId) {
    whereClauses.push('(user_id = ? OR user_id IS NULL)');
    params.push(userId);
  }

  const [result] = await pool.query<any>(
    `UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE ${whereClauses.join(' AND ')}`,
    params,
  );

  return { markedCount: result.affectedRows };
}

