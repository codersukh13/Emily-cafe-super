import crypto from 'crypto';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import type { z } from 'zod';
import type { createSupplierSchema, updateSupplierSchema } from './suppliers.schemas';

export async function listSuppliers(restaurantId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       s.*,
       COALESCE(SUM(p.grand_total), 0) AS totalPurchases,
       COALESCE(SUM(p.paid_amount), 0) AS totalPaid,
       (s.opening_balance + COALESCE(SUM(p.grand_total), 0) - COALESCE(SUM(p.paid_amount), 0)) AS outstandingBalance
     FROM suppliers s
     LEFT JOIN purchases p ON p.supplier_id = s.id AND p.status != 'CANCELLED'
     WHERE s.restaurant_id = ?
     GROUP BY s.id
     ORDER BY s.name ASC`,
    [restaurantId],
  );

  return rows.map((r) => ({
    id: r.id,
    restaurantId: r.restaurant_id,
    name: r.name,
    companyName: r.company_name,
    mobile: r.mobile,
    email: r.email,
    address: r.address,
    gstNumber: r.gst_number,
    paymentTerms: r.payment_terms,
    openingBalance: Number(r.opening_balance),
    status: r.status,
    totalPurchases: Number(r.totalPurchases),
    totalPaid: Number(r.totalPaid),
    outstandingBalance: Math.round(Number(r.outstandingBalance) * 100) / 100,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function getSupplierById(restaurantId: string, supplierId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       s.*,
       COALESCE(SUM(p.grand_total), 0) AS totalPurchases,
       COALESCE(SUM(p.paid_amount), 0) AS totalPaid,
       (s.opening_balance + COALESCE(SUM(p.grand_total), 0) - COALESCE(SUM(p.paid_amount), 0)) AS outstandingBalance
     FROM suppliers s
     LEFT JOIN purchases p ON p.supplier_id = s.id AND p.status != 'CANCELLED'
     WHERE s.id = ? AND s.restaurant_id = ?
     GROUP BY s.id LIMIT 1`,
    [supplierId, restaurantId],
  );

  const supplier = rows[0];
  if (!supplier) throw new AppError(404, 'Supplier not found');

  const [purchases] = await pool.query<RowDataPacket[]>(
    `SELECT
       p.*,
       b.name AS branchName
     FROM purchases p
     JOIN branches b ON b.id = p.branch_id
     WHERE p.supplier_id = ?
     ORDER BY p.order_date DESC LIMIT 20`,
    [supplierId],
  );

  return {
    id: supplier.id,
    name: supplier.name,
    companyName: supplier.company_name,
    mobile: supplier.mobile,
    email: supplier.email,
    address: supplier.address,
    gstNumber: supplier.gst_number,
    paymentTerms: supplier.payment_terms,
    openingBalance: Number(supplier.opening_balance),
    status: supplier.status,
    totalPurchases: Number(supplier.totalPurchases),
    totalPaid: Number(supplier.totalPaid),
    outstandingBalance: Math.round(Number(supplier.outstandingBalance) * 100) / 100,
    purchases: purchases.map((p) => ({
      id: p.id,
      poNumber: p.po_number,
      branchName: p.branchName,
      orderDate: p.order_date,
      status: p.status,
      paymentStatus: p.payment_status,
      grandTotal: Number(p.grand_total),
      paidAmount: Number(p.paid_amount),
    })),
  };
}

export async function createSupplier(restaurantId: string, input: z.infer<typeof createSupplierSchema>) {
  const id = crypto.randomUUID();
  await pool.query(
    `INSERT INTO suppliers
       (id, restaurant_id, name, company_name, mobile, email, address, gst_number, payment_terms, opening_balance, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
    [
      id,
      restaurantId,
      input.name,
      input.companyName ?? null,
      input.mobile ?? null,
      input.email ? input.email : null,
      input.address ?? null,
      input.gstNumber ?? null,
      input.paymentTerms ?? null,
      input.openingBalance ?? 0,
    ],
  );

  return { id, restaurantId, ...input, status: 'active' };
}

export async function updateSupplier(
  restaurantId: string,
  supplierId: string,
  input: z.infer<typeof updateSupplierSchema>,
) {
  const fields: string[] = [];
  const params: any[] = [];

  if (input.name !== undefined) {
    fields.push('name = ?');
    params.push(input.name);
  }
  if (input.companyName !== undefined) {
    fields.push('company_name = ?');
    params.push(input.companyName);
  }
  if (input.mobile !== undefined) {
    fields.push('mobile = ?');
    params.push(input.mobile);
  }
  if (input.email !== undefined) {
    fields.push('email = ?');
    params.push(input.email ? input.email : null);
  }
  if (input.address !== undefined) {
    fields.push('address = ?');
    params.push(input.address);
  }
  if (input.gstNumber !== undefined) {
    fields.push('gst_number = ?');
    params.push(input.gstNumber);
  }
  if (input.paymentTerms !== undefined) {
    fields.push('payment_terms = ?');
    params.push(input.paymentTerms);
  }
  if (input.openingBalance !== undefined) {
    fields.push('opening_balance = ?');
    params.push(input.openingBalance);
  }
  if (input.status !== undefined) {
    fields.push('status = ?');
    params.push(input.status);
  }

  if (fields.length === 0) return { id: supplierId };

  params.push(supplierId, restaurantId);
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE suppliers SET ${fields.join(', ')} WHERE id = ? AND restaurant_id = ?`,
    params,
  );

  if (result.affectedRows === 0) throw new AppError(404, 'Supplier not found');
  return { id: supplierId, ...input };
}

export async function deleteSupplier(restaurantId: string, supplierId: string) {
  const [result] = await pool.query<ResultSetHeader>(
    'UPDATE suppliers SET status = \'inactive\' WHERE id = ? AND restaurant_id = ?',
    [supplierId, restaurantId],
  );
  if (result.affectedRows === 0) throw new AppError(404, 'Supplier not found');
  return { id: supplierId, status: 'inactive' };
}

