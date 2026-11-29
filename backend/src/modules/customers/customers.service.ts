import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { requireBranchPermission, getAccessibleBranches } from '../organization/branch-access';

interface CustomerRow extends RowDataPacket {
  id: string;
  restaurantId: string;
  branchId: string | null;
  name: string;
  mobile: string;
  email: string | null;
  address: string | null;
  dob: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  totalOrders: number;
  totalSpent: number | string;
  pointsBalance: number | string;
  lastOrderDate: Date | null;
}

export async function resolveRestaurantForUser(userId: string, branchId?: string): Promise<{ restaurantId: string; branchId?: string }> {
  if (branchId) {
    const access = await requireBranchPermission(userId, branchId, 'customers.view');
    return { restaurantId: access.restaurantId, branchId };
  }

  const branches = await getAccessibleBranches(userId);
  if (!branches.length) {
    throw new AppError(403, 'No accessible branches found for user');
  }
  return { restaurantId: branches[0].restaurantId, branchId: branches[0].id };
}

export async function listCustomers(
  userId: string,
  options: {
    branchId?: string;
    search?: string;
    limit: number;
    offset: number;
  },
) {
  const { restaurantId } = await resolveRestaurantForUser(userId, options.branchId);

  const conditions = ['c.restaurant_id = ?'];
  const params: Array<string | number> = [restaurantId];

  if (options.branchId) {
    conditions.push('(c.branch_id = ? OR c.branch_id IS NULL)');
    params.push(options.branchId);
  }

  if (options.search) {
    conditions.push('(c.name LIKE ? OR c.mobile LIKE ? OR c.email LIKE ?)');
    const searchTerm = `%${options.search}%`;
    params.push(searchTerm, searchTerm, searchTerm);
  }

  const whereClause = conditions.join(' AND ');

  const [countRows] = await pool.query<Array<RowDataPacket & { total: number }>>(
    `SELECT COUNT(*) AS total FROM customers c WHERE ${whereClause}`,
    params,
  );
  const total = Number(countRows[0]?.total ?? 0);

  const [rows] = await pool.query<CustomerRow[]>(
    `SELECT c.id,
            c.restaurant_id AS restaurantId,
            c.branch_id AS branchId,
            c.name,
            c.mobile,
            c.email,
            c.address,
            c.dob,
            c.notes,
            c.created_at AS createdAt,
            c.updated_at AS updatedAt,
            COUNT(DISTINCT o.id) AS totalOrders,
            COALESCE(SUM(CASE WHEN o.payment_status = 'PAID' THEN o.grand_total ELSE 0 END), 0) AS totalSpent,
            COALESCE(MAX(lw.points_balance), 0) AS pointsBalance,
            MAX(o.created_at) AS lastOrderDate
       FROM customers c
       LEFT JOIN loyalty_wallets lw ON lw.customer_id = c.id
       LEFT JOIN orders o ON (o.customer_id = c.id OR (o.restaurant_id = c.restaurant_id AND o.customer_phone = c.mobile))
      WHERE ${whereClause}
      GROUP BY c.id
      ORDER BY lastOrderDate DESC, c.created_at DESC
      LIMIT ? OFFSET ?`,
    [...params, options.limit, options.offset],
  );

  return {
    total,
    items: rows.map((r) => ({
      id: r.id,
      restaurantId: r.restaurantId,
      branchId: r.branchId,
      name: r.name,
      mobile: r.mobile,
      email: r.email,
      address: r.address,
      dob: r.dob,
      notes: r.notes,
      totalOrders: Number(r.totalOrders),
      totalSpent: Number(r.totalSpent),
      pointsBalance: Number(r.pointsBalance ?? 0),
      lastOrderDate: r.lastOrderDate,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    })),
  };
}

export async function createCustomer(
  userId: string,
  input: {
    branchId?: string | null;
    name: string;
    mobile: string;
    email?: string | null;
    address?: string | null;
    dob?: string | null;
    notes?: string | null;
  },
) {
  const { restaurantId } = await resolveRestaurantForUser(userId, input.branchId || undefined);

  if (input.branchId) {
    await requireBranchPermission(userId, input.branchId, 'customers.manage');
  }

  // Check if customer with this mobile exists in this restaurant
  const [existing] = await pool.query<RowDataPacket[]>(
    'SELECT id FROM customers WHERE restaurant_id = ? AND mobile = ? LIMIT 1',
    [restaurantId, input.mobile.trim()],
  );

  if (existing.length > 0) {
    const existingId = existing[0].id as string;
    // Update existing customer record with provided details
    await pool.query(
      `UPDATE customers
          SET name = ?,
              email = COALESCE(?, email),
              address = COALESCE(?, address),
              dob = COALESCE(?, dob),
              notes = COALESCE(?, notes),
              branch_id = COALESCE(?, branch_id)
        WHERE id = ?`,
      [
        input.name.trim(),
        input.email?.trim() || null,
        input.address?.trim() || null,
        input.dob || null,
        input.notes?.trim() || null,
        input.branchId || null,
        existingId,
      ],
    );
    return getCustomerById(userId, existingId);
  }

  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO customers (
       id, restaurant_id, branch_id, name, mobile, email, address, dob, notes
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      restaurantId,
      input.branchId || null,
      input.name.trim(),
      input.mobile.trim(),
      input.email?.trim() || null,
      input.address?.trim() || null,
      input.dob || null,
      input.notes?.trim() || null,
    ],
  );

  return getCustomerById(userId, id);
}

export async function getCustomerById(userId: string, customerId: string) {
  const [rows] = await pool.query<CustomerRow[]>(
    `SELECT c.id,
            c.restaurant_id AS restaurantId,
            c.branch_id AS branchId,
            c.name,
            c.mobile,
            c.email,
            c.address,
            c.dob,
            c.notes,
            c.created_at AS createdAt,
            c.updated_at AS updatedAt,
            COUNT(DISTINCT o.id) AS totalOrders,
            COALESCE(SUM(CASE WHEN o.payment_status = 'PAID' THEN o.grand_total ELSE 0 END), 0) AS totalSpent,
            COALESCE(MAX(lw.points_balance), 0) AS pointsBalance,
            MAX(o.created_at) AS lastOrderDate
       FROM customers c
       LEFT JOIN loyalty_wallets lw ON lw.customer_id = c.id
       LEFT JOIN orders o ON (o.customer_id = c.id OR (o.restaurant_id = c.restaurant_id AND o.customer_phone = c.mobile))
      WHERE c.id = ?
      GROUP BY c.id
      LIMIT 1`,
    [customerId],
  );

  const customer = rows[0];
  if (!customer) throw new AppError(404, 'Customer not found');

  // Verify access to customer's restaurant
  await resolveRestaurantForUser(userId, customer.branchId || undefined);

  return {
    id: customer.id,
    restaurantId: customer.restaurantId,
    branchId: customer.branchId,
    name: customer.name,
    mobile: customer.mobile,
    email: customer.email,
    address: customer.address,
    dob: customer.dob,
    notes: customer.notes,
    totalOrders: Number(customer.totalOrders),
    totalSpent: Number(customer.totalSpent),
    lastOrderDate: customer.lastOrderDate,
    createdAt: customer.createdAt,
    updatedAt: customer.updatedAt,
  };
}

export async function updateCustomer(
  userId: string,
  customerId: string,
  input: {
    branchId?: string | null;
    name?: string;
    mobile?: string;
    email?: string | null;
    address?: string | null;
    dob?: string | null;
    notes?: string | null;
  },
) {
  const customer = await getCustomerById(userId, customerId);

  const updates: string[] = [];
  const values: any[] = [];

  if (input.name !== undefined) {
    updates.push('name = ?');
    values.push(input.name.trim());
  }
  if (input.mobile !== undefined) {
    // Check if new mobile conflicts
    const [conflict] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM customers WHERE restaurant_id = ? AND mobile = ? AND id <> ? LIMIT 1',
      [customer.restaurantId, input.mobile.trim(), customerId],
    );
    if (conflict.length > 0) {
      throw new AppError(409, 'Another customer with this mobile number already exists');
    }
    updates.push('mobile = ?');
    values.push(input.mobile.trim());
  }
  if (input.email !== undefined) {
    updates.push('email = ?');
    values.push(input.email?.trim() || null);
  }
  if (input.address !== undefined) {
    updates.push('address = ?');
    values.push(input.address?.trim() || null);
  }
  if (input.dob !== undefined) {
    updates.push('dob = ?');
    values.push(input.dob || null);
  }
  if (input.notes !== undefined) {
    updates.push('notes = ?');
    values.push(input.notes?.trim() || null);
  }
  if (input.branchId !== undefined) {
    updates.push('branch_id = ?');
    values.push(input.branchId || null);
  }

  if (updates.length > 0) {
    values.push(customerId);
    await pool.query(
      `UPDATE customers SET ${updates.join(', ')} WHERE id = ?`,
      values,
    );
  }

  return getCustomerById(userId, customerId);
}

export async function getCustomerHistory(userId: string, customerId: string) {
  const customer = await getCustomerById(userId, customerId);

  const [orders] = await pool.query<RowDataPacket[]>(
    `SELECT o.id,
            o.order_number AS orderNumber,
            o.order_type AS orderType,
            o.status,
            o.payment_status AS paymentStatus,
            o.invoice_number AS invoiceNumber,
            o.subtotal,
            o.grand_total AS grandTotal,
            o.created_at AS createdAt,
            t.table_number AS tableNumber,
            b.name AS branchName,
            (SELECT GROUP_CONCAT(oi.item_name_snapshot ORDER BY oi.id SEPARATOR ', ')
               FROM order_items oi WHERE oi.order_id = o.id) AS itemsSummary
       FROM orders o
       JOIN branches b ON b.id = o.branch_id
       LEFT JOIN restaurant_tables t ON t.id = o.table_id
      WHERE (o.customer_id = ? OR (o.restaurant_id = ? AND o.customer_phone = ?))
      ORDER BY o.created_at DESC
      LIMIT 50`,
    [customerId, customer.restaurantId, customer.mobile],
  );

  const [reservations] = await pool.query<RowDataPacket[]>(
    `SELECT r.id,
            r.reservation_at AS reservationAt,
            r.guests,
            r.status,
            r.special_request AS specialRequest,
            r.created_at AS createdAt,
            t.table_number AS tableNumber,
            b.name AS branchName
       FROM reservations r
       JOIN branches b ON b.id = r.branch_id
       LEFT JOIN restaurant_tables t ON t.id = r.table_id
      WHERE (r.customer_id = ? OR (r.restaurant_id = ? AND r.mobile = ?))
      ORDER BY r.reservation_at DESC
      LIMIT 20`,
    [customerId, customer.restaurantId, customer.mobile],
  );

  return {
    customer,
    orders: orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      orderType: o.orderType,
      status: o.status,
      paymentStatus: o.paymentStatus,
      invoiceNumber: o.invoiceNumber,
      subtotal: Number(o.subtotal),
      grandTotal: Number(o.grandTotal),
      tableNumber: o.tableNumber,
      branchName: o.branchName,
      itemsSummary: o.itemsSummary || 'Order',
      createdAt: o.createdAt,
    })),
    reservations: reservations.map((res) => ({
      id: res.id,
      reservationAt: res.reservationAt,
      guests: Number(res.guests),
      status: res.status,
      specialRequest: res.specialRequest,
      tableNumber: res.tableNumber,
      branchName: res.branchName,
      createdAt: res.createdAt,
    })),
  };
}

