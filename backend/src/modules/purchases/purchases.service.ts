import crypto from 'crypto';
import type { RowDataPacket } from 'mysql2/promise';
import { pool } from '../../config/db';
import { AppError } from '../../middleware/errorhandler';
import { requireBranchPermission } from '../organization/branch-access';
import { recordStockMovement } from '../inventory/inventory.service';
import type { z } from 'zod';
import type {
  createPurchaseSchema,
  receivePurchaseSchema,
  recordPurchasePaymentSchema,
} from './purchases.schemas';

export async function listPurchases(
  userId: string,
  restaurantId: string,
  query?: { branchId?: string; supplierId?: string; status?: string; paymentStatus?: string },
) {
  let sql = `
    SELECT
      p.*,
      b.name AS branchName,
      s.name AS supplierName,
      s.company_name AS supplierCompanyName,
      u.name AS createdByName,
      COUNT(pi.id) AS itemsCount,
      COALESCE(SUM(pi.ordered_qty), 0) AS totalOrderedQty,
      COALESCE(SUM(pi.received_qty), 0) AS totalReceivedQty
    FROM purchases p
    JOIN branches b ON b.id = p.branch_id
    JOIN suppliers s ON s.id = p.supplier_id
    LEFT JOIN purchase_items pi ON pi.purchase_id = p.id
    LEFT JOIN users u ON u.id = p.created_by_id
    WHERE p.restaurant_id = ?
  `;
  const params: any[] = [restaurantId];

  if (query?.branchId) {
    sql += ' AND p.branch_id = ?';
    params.push(query.branchId);
  }
  if (query?.supplierId) {
    sql += ' AND p.supplier_id = ?';
    params.push(query.supplierId);
  }
  if (query?.status) {
    sql += ' AND p.status = ?';
    params.push(query.status);
  }
  if (query?.paymentStatus) {
    sql += ' AND p.payment_status = ?';
    params.push(query.paymentStatus);
  }

  sql += ' GROUP BY p.id ORDER BY p.order_date DESC, p.created_at DESC';

  const [rows] = await pool.query<RowDataPacket[]>(sql, params);
  return rows.map((r) => ({
    id: r.id,
    branchId: r.branch_id,
    branchName: r.branchName,
    supplierId: r.supplier_id,
    supplierName: r.supplierName,
    supplierCompanyName: r.supplierCompanyName,
    poNumber: r.po_number,
    orderDate: r.order_date,
    expectedDeliveryDate: r.expected_delivery_date,
    status: r.status,
    paymentStatus: r.payment_status,
    subtotal: Number(r.subtotal),
    taxTotal: Number(r.tax_total),
    grandTotal: Number(r.grand_total),
    paidAmount: Number(r.paid_amount),
    notes: r.notes,
    createdByName: r.createdByName,
    itemsCount: Number(r.itemsCount),
    totalOrderedQty: Number(r.totalOrderedQty),
    totalReceivedQty: Number(r.totalReceivedQty),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function getPurchaseById(userId: string, purchaseId: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       p.*,
       b.name AS branchName,
       s.name AS supplierName,
       s.company_name AS supplierCompanyName,
       s.mobile AS supplierMobile,
       s.email AS supplierEmail,
       s.address AS supplierAddress,
       s.gst_number AS supplierGst,
       u.name AS createdByName
     FROM purchases p
     JOIN branches b ON b.id = p.branch_id
     JOIN suppliers s ON s.id = p.supplier_id
     LEFT JOIN users u ON u.id = p.created_by_id
     WHERE p.id = ? LIMIT 1`,
    [purchaseId],
  );

  const purchase = rows[0];
  if (!purchase) throw new AppError(404, 'Purchase order not found');

  const [items] = await pool.query<RowDataPacket[]>(
    `SELECT
       pi.*,
       i.name AS itemName,
       i.sku,
       i.unit
     FROM purchase_items pi
     JOIN inventory_items i ON i.id = pi.inventory_item_id
     WHERE pi.purchase_id = ?
     ORDER BY i.name ASC`,
    [purchaseId],
  );

  return {
    purchase: {
      ...purchase,
      subtotal: Number(purchase.subtotal),
      taxTotal: Number(purchase.tax_total),
      grandTotal: Number(purchase.grand_total),
      paidAmount: Number(purchase.paid_amount),
    },
    items: items.map((i) => ({
      id: i.id,
      inventoryItemId: i.inventory_item_id,
      itemName: i.itemName,
      sku: i.sku,
      unit: i.unit,
      orderedQty: Number(i.ordered_qty),
      receivedQty: Number(i.received_qty),
      unitCost: Number(i.unit_cost),
      taxRate: Number(i.tax_rate),
      lineTotal: Number(i.line_total),
    })),
  };
}

export async function createPurchase(
  userId: string,
  restaurantId: string,
  input: z.infer<typeof createPurchaseSchema>,
) {
  await requireBranchPermission(userId, input.branchId, 'purchases.manage');

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    let subtotal = 0;
    let taxTotal = 0;
    const computedItems = input.items.map((item) => {
      const lineSub = Math.round(item.orderedQty * item.unitCost * 100) / 100;
      const lineTax = Math.round(lineSub * (item.taxRate / 100) * 100) / 100;
      const lineTot = Math.round((lineSub + lineTax) * 100) / 100;
      subtotal += lineSub;
      taxTotal += lineTax;
      return {
        ...item,
        lineTotal: lineTot,
      };
    });

    const grandTotal = Math.round((subtotal + taxTotal) * 100) / 100;

    const purchaseId = crypto.randomUUID();
    const randNum = Math.floor(1000 + Math.random() * 9000);
    const poNumber = `PO-${Date.now().toString().slice(-6)}-${randNum}`;

    await connection.query(
      `INSERT INTO purchases
         (id, restaurant_id, branch_id, supplier_id, po_number, order_date, expected_delivery_date, status, payment_status, subtotal, tax_total, grand_total, paid_amount, notes, created_by_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ORDERED', 'UNPAID', ?, ?, ?, 0.00, ?, ?)`,
      [
        purchaseId,
        restaurantId,
        input.branchId,
        input.supplierId,
        poNumber,
        input.orderDate,
        input.expectedDeliveryDate ?? null,
        subtotal,
        taxTotal,
        grandTotal,
        input.notes ?? null,
        userId,
      ],
    );

    for (const item of computedItems) {
      const itemId = crypto.randomUUID();
      await connection.query(
        `INSERT INTO purchase_items
           (id, purchase_id, inventory_item_id, ordered_qty, received_qty, unit_cost, tax_rate, line_total)
         VALUES (?, ?, ?, ?, 0.000, ?, ?, ?)`,
        [itemId, purchaseId, item.inventoryItemId, item.orderedQty, item.unitCost, item.taxRate, item.lineTotal],
      );
    }

    await connection.commit();
    return {
      id: purchaseId,
      poNumber,
      status: 'ORDERED',
      paymentStatus: 'UNPAID',
      grandTotal,
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

export async function receivePurchase(
  userId: string,
  purchaseId: string,
  input: z.infer<typeof receivePurchaseSchema>,
) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [purchases] = await connection.query<RowDataPacket[]>(
      'SELECT * FROM purchases WHERE id = ? FOR UPDATE',
      [purchaseId],
    );
    const purchase = purchases[0];
    if (!purchase) throw new AppError(404, 'Purchase order not found');
    if (purchase.status === 'CANCELLED') {
      throw new AppError(400, 'Cannot receive items for a cancelled purchase order');
    }

    await requireBranchPermission(userId, purchase.branch_id, 'purchases.manage');

    const [allItems] = await connection.query<RowDataPacket[]>(
      'SELECT * FROM purchase_items WHERE purchase_id = ? FOR UPDATE',
      [purchaseId],
    );

    // Process incoming received items
    for (const received of input.items) {
      const pi = allItems.find((item) => item.id === received.purchaseItemId);
      if (!pi) {
        throw new AppError(404, `Purchase item ${received.purchaseItemId} not found in this order`);
      }

      const currentReceived = Number(pi.received_qty);
      const newReceived = Math.round((currentReceived + received.receivedQty) * 1000) / 1000;
      const unitCost = received.unitCost !== undefined ? received.unitCost : Number(pi.unit_cost);

      await connection.query(
        'UPDATE purchase_items SET received_qty = ?, unit_cost = ? WHERE id = ?',
        [newReceived, unitCost, pi.id],
      );

      // Increment branch inventory via append-only ledger
      await recordStockMovement(connection, {
        restaurantId: purchase.restaurant_id,
        branchId: purchase.branch_id,
        inventoryItemId: pi.inventory_item_id,
        movementType: 'PURCHASE_IN',
        qtyDelta: received.receivedQty,
        unitCost,
        referenceType: 'PURCHASE_ORDER',
        referenceId: purchase.id,
        notes: `PO Received: ${purchase.po_number}${input.notes ? ` - ${input.notes}` : ''}`,
        createdById: userId,
      });

      // Update in-memory row to re-check completion
      pi.received_qty = newReceived;
    }

    // Determine purchase status: full vs partial
    const allCompleted = allItems.every((item) => Number(item.received_qty) >= Number(item.ordered_qty));
    const newStatus = allCompleted ? 'RECEIVED' : 'PARTIALLY_RECEIVED';

    await connection.query(
      'UPDATE purchases SET status = ? WHERE id = ?',
      [newStatus, purchaseId],
    );

    await connection.commit();
    return {
      id: purchaseId,
      status: newStatus,
      poNumber: purchase.po_number,
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

export async function recordPurchasePayment(
  userId: string,
  purchaseId: string,
  input: z.infer<typeof recordPurchasePaymentSchema>,
) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [purchases] = await connection.query<RowDataPacket[]>(
      'SELECT * FROM purchases WHERE id = ? FOR UPDATE',
      [purchaseId],
    );
    const purchase = purchases[0];
    if (!purchase) throw new AppError(404, 'Purchase order not found');

    await requireBranchPermission(userId, purchase.branch_id, 'purchases.manage');

    const currentPaid = Number(purchase.paid_amount);
    const grandTotal = Number(purchase.grand_total);
    const newPaid = Math.round((currentPaid + input.amount) * 100) / 100;
    const newPaymentStatus = newPaid >= grandTotal ? 'PAID' : 'PARTIAL';

    await connection.query(
      'UPDATE purchases SET paid_amount = ?, payment_status = ? WHERE id = ?',
      [newPaid, newPaymentStatus, purchaseId],
    );

    await connection.commit();
    return {
      id: purchaseId,
      paidAmount: newPaid,
      grandTotal,
      paymentStatus: newPaymentStatus,
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

